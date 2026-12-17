import pytest
from conftest import META, handoff_body, idem, pub, upload

from zerotray.model import PRINT_SESSIONS, ApiError


def err(fn, *args):
    with pytest.raises(ApiError) as e:
        fn(*args)
    return e.value.status, e.value.body["error"]


def scan(zerotray, sub="sub-a"):
    qr = zerotray.open_qr(sub, {"vendor_pub": pub()})
    return qr, zerotray.create_session({"shop_session_id": qr["shop_session_id"]})


def handed_off(zerotray, blobs):
    qr, created = scan(zerotray)
    sha = upload(zerotray, blobs, created)
    zerotray.handoff(created["customer_token"], idem(), created["session_id"], handoff_body(sha))
    return qr, created, sha


def test_qr_is_single_use_and_bound_server_side(env):
    zerotray, _, _ = env
    assert err(zerotray.open_qr, None, {"vendor_pub": pub()}) == (401, "unauthenticated")
    assert err(zerotray.open_qr, "sub-unknown", {"vendor_pub": pub()}) == (403, "vendor_not_onboarded")
    qr, created = scan(zerotray)
    assert created["vendor_account_id"] == "sharma-xerox"
    assert err(zerotray.create_session, {"shop_session_id": qr["shop_session_id"]}) == (410, "qr_expired")
    before_restart = zerotray.open_qr("sub-a", {"vendor_pub": pub()})
    after_restart = zerotray.open_qr("sub-a", {"vendor_pub": pub(), "reset": True})
    assert err(zerotray.create_session, {"shop_session_id": before_restart["shop_session_id"]}) == (410, "qr_expired")
    assert zerotray.create_session({"shop_session_id": after_restart["shop_session_id"]})["vendor_pub"]


def test_rotated_qr_still_works_for_a_slow_customer(env, monkeypatch):
    zerotray, _, _ = env
    scanned = zerotray.open_qr("sub-a", {"vendor_pub": pub()})
    too_slow = zerotray.open_qr("sub-a", {"vendor_pub": pub()})
    zerotray.open_qr("sub-a", {"vendor_pub": pub()})
    monkeypatch.setattr("zerotray.service.now", lambda: scanned["expires_at"] + 80)
    assert zerotray.create_session({"shop_session_id": scanned["shop_session_id"]})["pairing_tag"] == scanned["pairing_tag"]
    monkeypatch.setattr("zerotray.service.now", lambda: too_slow["expires_at"] + 91)
    assert err(zerotray.create_session, {"shop_session_id": too_slow["shop_session_id"]}) == (410, "qr_expired")


def test_shop_code_finds_the_live_qr_only(env):
    zerotray, _, _ = env
    key = pub()
    qr = zerotray.open_qr("sub-a", {"vendor_pub": key})
    found = zerotray.lookup_code(qr["pairing_tag"])
    assert (found["shop_session_id"], found["vendor_pub"], found["shop_name"]) == (qr["shop_session_id"], key, "Sharma Xerox")
    assert err(zerotray.lookup_code, "code#x") == (400, "invalid_code")
    assert err(zerotray.lookup_code, "000-000") == (404, "unknown_code")
    zerotray.create_session({"shop_session_id": found["shop_session_id"]})
    assert err(zerotray.lookup_code, qr["pairing_tag"]) == (410, "qr_expired")


def test_full_lifecycle_with_immediate_cloud_delete(env):
    zerotray, blobs, sched = env
    qr, created, sha = handed_off(zerotray, blobs)
    sid, token = created["session_id"], created["customer_token"]
    assert err(zerotray.status, "wrong-token", sid) == (401, "invalid_customer_token")
    assert zerotray.status(token, sid)["status"] == "HANDED_OFF"

    jobs = zerotray.vendor_jobs("sub-a", {})
    assert [j["session_id"] for j in jobs["jobs"]] == [sid]
    assert "wrapped_dek" not in jobs["jobs"][0]
    assert jobs["qr"]["status"] == "CONSUMED"
    assert zerotray.vendor_jobs("sub-b", {})["jobs"] == []
    assert err(zerotray.claim, "sub-b", sid) == (404, "not_found")

    claim = zerotray.claim("sub-a", sid)
    assert claim["expected_sha256"] == sha
    assert claim["shop_session_id"] == qr["shop_session_id"]
    assert sched.live[f"shred-{sid}"] == claim["deadline"]
    assert err(zerotray.claim, "sub-a", sid) == (409, "bad_state")

    assert zerotray.confirm_fetch("sub-a", sid) == {"status": "FETCHED"}
    assert blobs.head_sha256(f"sessions/{sid}.bin") is None
    assert zerotray.confirm_fetch("sub-a", sid) == {"status": "FETCHED"}

    ext = zerotray.extend("sub-a", sid)
    assert ext["deadline"] == claim["deadline"] + 120 and sched.live[f"shred-{sid}"] == ext["deadline"]
    assert err(zerotray.extend, "sub-a", sid) == (409, "extension_already_used")

    assert zerotray.vendor_status("sub-a", sid)["status"] == "FETCHED"
    assert err(zerotray.vendor_status, "sub-b", sid) == (404, "not_found")
    assert zerotray.customer_shred(token, sid) == {"status": "SHREDDED"}
    assert zerotray.vendor_status("sub-a", sid)["status"] == "SHREDDED"
    assert zerotray.vendor_shred("sub-a", sid) == {"status": "SHREDDED"}
    assert sched.live == {}
    row = zerotray.db.get(PRINT_SESSIONS, {"session_id": sid})
    assert not {"wrapped_dek", "customer_pub", "gsi1pk", "gsi2pk"} & row.keys()


def test_handoff_idempotency_and_checksums(env):
    zerotray, blobs, _ = env
    _, created = scan(zerotray)
    sid, token = created["session_id"], created["customer_token"]
    sha = upload(zerotray, blobs, created)
    body = handoff_body(sha)
    key = idem()
    assert err(zerotray.handoff, token, key, sid, {**body, "ciphertext_sha256": "A" * 43 + "="}) == (409, "checksum_mismatch")
    first = zerotray.handoff(token, key, sid, body)
    assert zerotray.handoff(token, key, sid, body) == first
    assert err(zerotray.handoff, token, key, sid, {**body, "wrap_iv": handoff_body(sha)["wrap_iv"]}) == (
        409,
        "idempotency_key_reused",
    )
    assert err(zerotray.handoff, token, idem(), sid, body) == (409, "bad_state")

    _, other = scan(zerotray)
    other_sha = upload(zerotray, blobs, other, b"z" * 64)
    blobs.path(f"sessions/{other['session_id']}.bin").with_suffix(".sha256").write_text(sha)
    assert err(zerotray.handoff, other["customer_token"], idem(), other["session_id"], handoff_body(other_sha)) == (
        409,
        "checksum_mismatch",
    )


def test_upload_policy_binds_exact_bytes(env):
    zerotray, blobs, _ = env
    _, created = scan(zerotray)
    upload(zerotray, blobs, created)
    post = zerotray.upload_url(
        created["customer_token"], created["session_id"], {"ciphertext_sha256": "B" * 43 + "=", "size": 64, **META}
    )["upload"]
    assert blobs.accept_upload(post["fields"], b"y" * 64) == "BadDigest"
    assert blobs.accept_upload(post["fields"], b"y" * 65) == "EntityTooLarge"


def test_vendor_reload_marks_key_lost_and_cancels_unclaimed(env):
    zerotray, blobs, sched = env
    _, claimed, _ = handed_off(zerotray, blobs)
    zerotray.claim("sub-a", claimed["session_id"])
    _, waiting, _ = handed_off(zerotray, blobs)
    zerotray.open_qr("sub-a", {"vendor_pub": pub(), "reset": True})
    assert zerotray.status(claimed["customer_token"], claimed["session_id"])["status"] == "FAILED_KEY_LOST"
    assert zerotray.status(waiting["customer_token"], waiting["session_id"])["status"] == "CANCELLED"
    assert blobs.head_sha256(f"sessions/{waiting['session_id']}.bin") is None
    assert sched.live == {}


def test_reject_and_reconcile(env):
    zerotray, blobs, _ = env
    _, rejected, _ = handed_off(zerotray, blobs)
    assert err(zerotray.reject, "sub-b", rejected["session_id"]) == (404, "not_found")
    assert zerotray.reject("sub-a", rejected["session_id"]) == {"status": "REJECTED"}
    _, stale, _ = handed_off(zerotray, blobs)
    row = zerotray.db.get(PRINT_SESSIONS, {"session_id": stale["session_id"]})
    zerotray.db.put(PRINT_SESSIONS, {**row, "expires_at": 1, "gsi2sk": f"{1:010d}#{stale['session_id']}"})
    assert zerotray.reconcile() == 1
    assert zerotray.status(stale["customer_token"], stale["session_id"])["status"] == "EXPIRED"
    assert zerotray.reconcile() == 0


def test_abuse_limits(env):
    zerotray = env[0]
    assert err(zerotray.open_qr, "sub-a", {"vendor_pub": "AAAA"}) == (400, "invalid_vendor_pub")
    for _ in range(5):
        scan(zerotray)
    qr = zerotray.open_qr("sub-a", {"vendor_pub": pub()})
    assert err(zerotray.create_session, {"shop_session_id": qr["shop_session_id"]}) == (429, "queue_full")
    _, created = scan(zerotray, "sub-b")
    token, sid = created["customer_token"], created["session_id"]
    sha = "A" * 43 + "="
    assert err(zerotray.upload_url, token, sid, {"ciphertext_sha256": sha, "size": 11 * 1024 * 1024, **META}) == (
        413,
        "file_too_large",
    )
    assert err(zerotray.upload_url, token, sid, {"ciphertext_sha256": sha, "size": 64, **META, "pages": 51}) == (
        400,
        "invalid_pages",
    )
