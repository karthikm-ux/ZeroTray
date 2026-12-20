import pytest
from conftest import META, handoff_body, idem, pub, upload

from vault.model import PRINT_SESSIONS, ApiError


def err(fn, *args):
    with pytest.raises(ApiError) as e:
        fn(*args)
    return e.value.status, e.value.body["error"]


def scan(vault, sub="sub-a"):
    qr = vault.open_qr(sub, {"vendor_pub": pub()})
    return qr, vault.create_session({"shop_session_id": qr["shop_session_id"]})


def handed_off(vault, blobs):
    qr, created = scan(vault)
    sha = upload(vault, blobs, created)
    vault.handoff(created["customer_token"], idem(), created["session_id"], handoff_body(sha))
    return qr, created, sha


def test_qr_is_single_use_and_bound_server_side(env):
    vault, _, _ = env
    assert err(vault.open_qr, None, {"vendor_pub": pub()}) == (401, "unauthenticated")
    assert err(vault.open_qr, "sub-unknown", {"vendor_pub": pub()}) == (403, "vendor_not_onboarded")
    qr, created = scan(vault)
    assert created["vendor_account_id"] == "sharma-xerox"
    assert err(vault.create_session, {"shop_session_id": qr["shop_session_id"]}) == (410, "qr_expired")
    before_restart = vault.open_qr("sub-a", {"vendor_pub": pub()})
    after_restart = vault.open_qr("sub-a", {"vendor_pub": pub(), "reset": True})
    assert err(vault.create_session, {"shop_session_id": before_restart["shop_session_id"]}) == (410, "qr_expired")
    assert vault.create_session({"shop_session_id": after_restart["shop_session_id"]})["vendor_pub"]


def test_rotated_qr_still_works_for_a_slow_customer(env, monkeypatch):
    vault, _, _ = env
    scanned = vault.open_qr("sub-a", {"vendor_pub": pub()})
    too_slow = vault.open_qr("sub-a", {"vendor_pub": pub()})
    vault.open_qr("sub-a", {"vendor_pub": pub()})
    monkeypatch.setattr("vault.service.now", lambda: scanned["expires_at"] + 80)
    assert vault.create_session({"shop_session_id": scanned["shop_session_id"]})["pairing_tag"] == scanned["pairing_tag"]
    monkeypatch.setattr("vault.service.now", lambda: too_slow["expires_at"] + 91)
    assert err(vault.create_session, {"shop_session_id": too_slow["shop_session_id"]}) == (410, "qr_expired")


def test_shop_code_finds_the_live_qr_only(env):
    vault, _, _ = env
    key = pub()
    qr = vault.open_qr("sub-a", {"vendor_pub": key})
    found = vault.lookup_code(qr["pairing_tag"])
    assert (found["shop_session_id"], found["vendor_pub"], found["shop_name"]) == (qr["shop_session_id"], key, "Sharma Xerox")
    assert err(vault.lookup_code, "code#x") == (400, "invalid_code")
    assert err(vault.lookup_code, "000-000") == (404, "unknown_code")
    vault.create_session({"shop_session_id": found["shop_session_id"]})
    assert err(vault.lookup_code, qr["pairing_tag"]) == (410, "qr_expired")


def test_full_lifecycle_with_immediate_cloud_delete(env):
    vault, blobs, sched = env
    qr, created, sha = handed_off(vault, blobs)
    sid, token = created["session_id"], created["customer_token"]
    assert err(vault.status, "wrong-token", sid) == (401, "invalid_customer_token")
    assert vault.status(token, sid)["status"] == "HANDED_OFF"

    jobs = vault.vendor_jobs("sub-a", {})
    assert [j["session_id"] for j in jobs["jobs"]] == [sid]
    assert "wrapped_dek" not in jobs["jobs"][0]
    assert jobs["qr"]["status"] == "CONSUMED"
    assert vault.vendor_jobs("sub-b", {})["jobs"] == []
    assert err(vault.claim, "sub-b", sid) == (404, "not_found")

    claim = vault.claim("sub-a", sid)
    assert claim["expected_sha256"] == sha
    assert claim["shop_session_id"] == qr["shop_session_id"]
    assert sched.live[f"shred-{sid}"] == claim["deadline"]
    assert err(vault.claim, "sub-a", sid) == (409, "bad_state")

    assert vault.confirm_fetch("sub-a", sid) == {"status": "FETCHED"}
    assert blobs.head_sha256(f"sessions/{sid}.bin") is None
    assert vault.confirm_fetch("sub-a", sid) == {"status": "FETCHED"}

    ext = vault.extend("sub-a", sid)
    assert ext["deadline"] == claim["deadline"] + 120 and sched.live[f"shred-{sid}"] == ext["deadline"]
    assert err(vault.extend, "sub-a", sid) == (409, "extension_already_used")

    assert vault.vendor_status("sub-a", sid)["status"] == "FETCHED"
    assert err(vault.vendor_status, "sub-b", sid) == (404, "not_found")
    assert vault.customer_shred(token, sid) == {"status": "SHREDDED"}
    assert vault.vendor_status("sub-a", sid)["status"] == "SHREDDED"
    assert vault.vendor_shred("sub-a", sid) == {"status": "SHREDDED"}
    assert sched.live == {}
    row = vault.db.get(PRINT_SESSIONS, {"session_id": sid})
    assert not {"wrapped_dek", "customer_pub", "gsi1pk", "gsi2pk"} & row.keys()


def test_handoff_idempotency_and_checksums(env):
    vault, blobs, _ = env
    _, created = scan(vault)
    sid, token = created["session_id"], created["customer_token"]
    sha = upload(vault, blobs, created)
    body = handoff_body(sha)
    key = idem()
    assert err(vault.handoff, token, key, sid, {**body, "ciphertext_sha256": "A" * 43 + "="}) == (409, "checksum_mismatch")
    first = vault.handoff(token, key, sid, body)
    assert vault.handoff(token, key, sid, body) == first
    assert err(vault.handoff, token, key, sid, {**body, "wrap_iv": handoff_body(sha)["wrap_iv"]}) == (
        409,
        "idempotency_key_reused",
    )
    assert err(vault.handoff, token, idem(), sid, body) == (409, "bad_state")

    _, other = scan(vault)
    other_sha = upload(vault, blobs, other, b"z" * 64)
    blobs.path(f"sessions/{other['session_id']}.bin").with_suffix(".sha256").write_text(sha)
    assert err(vault.handoff, other["customer_token"], idem(), other["session_id"], handoff_body(other_sha)) == (
        409,
        "checksum_mismatch",
    )


def test_upload_policy_binds_exact_bytes(env):
    vault, blobs, _ = env
    _, created = scan(vault)
    upload(vault, blobs, created)
    post = vault.upload_url(
        created["customer_token"], created["session_id"], {"ciphertext_sha256": "B" * 43 + "=", "size": 64, **META}
    )["upload"]
    assert blobs.accept_upload(post["fields"], b"y" * 64) == "BadDigest"
    assert blobs.accept_upload(post["fields"], b"y" * 65) == "EntityTooLarge"


def test_vendor_reload_marks_key_lost_and_cancels_unclaimed(env):
    vault, blobs, sched = env
    _, claimed, _ = handed_off(vault, blobs)
    vault.claim("sub-a", claimed["session_id"])
    _, waiting, _ = handed_off(vault, blobs)
    vault.open_qr("sub-a", {"vendor_pub": pub(), "reset": True})
    assert vault.status(claimed["customer_token"], claimed["session_id"])["status"] == "FAILED_KEY_LOST"
    assert vault.status(waiting["customer_token"], waiting["session_id"])["status"] == "CANCELLED"
    assert blobs.head_sha256(f"sessions/{waiting['session_id']}.bin") is None
    assert sched.live == {}


def test_reject_and_reconcile(env):
    vault, blobs, _ = env
    _, rejected, _ = handed_off(vault, blobs)
    assert err(vault.reject, "sub-b", rejected["session_id"]) == (404, "not_found")
    assert vault.reject("sub-a", rejected["session_id"]) == {"status": "REJECTED"}
    _, stale, _ = handed_off(vault, blobs)
    row = vault.db.get(PRINT_SESSIONS, {"session_id": stale["session_id"]})
    vault.db.put(PRINT_SESSIONS, {**row, "expires_at": 1, "gsi2sk": f"{1:010d}#{stale['session_id']}"})
    assert vault.reconcile() == 1
    assert vault.status(stale["customer_token"], stale["session_id"])["status"] == "EXPIRED"
    assert vault.reconcile() == 0


def test_abuse_limits(env):
    vault = env[0]
    assert err(vault.open_qr, "sub-a", {"vendor_pub": "AAAA"}) == (400, "invalid_vendor_pub")
    for _ in range(5):
        scan(vault)
    qr = vault.open_qr("sub-a", {"vendor_pub": pub()})
    assert err(vault.create_session, {"shop_session_id": qr["shop_session_id"]}) == (429, "queue_full")
    _, created = scan(vault, "sub-b")
    token, sid = created["customer_token"], created["session_id"]
    sha = "A" * 43 + "="
    assert err(vault.upload_url, token, sid, {"ciphertext_sha256": sha, "size": 11 * 1024 * 1024, **META}) == (
        413,
        "file_too_large",
    )
    assert err(vault.upload_url, token, sid, {"ciphertext_sha256": sha, "size": 64, **META, "pages": 51}) == (
        400,
        "invalid_pages",
    )
