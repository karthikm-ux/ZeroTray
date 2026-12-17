import hashlib
import hmac
import json
import secrets
import uuid

from zerotray.model import (
    DOWNLOAD_GET_TTL,
    EXTEND_SECONDS,
    IDEM_KEY_RE,
    IDEMPOTENCY,
    IDEMPOTENCY_TTL,
    MAX_CIPHERTEXT,
    MAX_PAGES,
    MAX_PENDING,
    NON_TERMINAL,
    PAIRING_TAG_RE,
    PRINT_SECONDS,
    PRINT_SESSIONS,
    PROTOCOL,
    QR_GRACE,
    QR_TTL,
    RETENTION,
    UPLOAD_POST_TTL,
    VENDOR_HELD,
    VENDOR_SESSIONS,
    VENDORS,
    WAIT_TTL,
    ApiError,
    Blobs,
    ConditionFailed,
    Db,
    Scheduler,
    as_choice,
    as_int,
    as_uuid,
    b64url_bytes,
    index_attrs,
    iso,
    now,
    require,
    sha256_b64,
)

PAIRING_ALPHABET = "ACDEFHJKMNPRTUVWXY34679"
CRYPTO_FIELDS = ["customer_pub", "hkdf_salt", "wrap_iv", "wrapped_dek"]


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def pairing_tag() -> str:
    chars = "".join(secrets.choice(PAIRING_ALPHABET) for _ in range(6))
    return f"{chars[:3]}-{chars[3:]}"


def op_update(
    key: str,
    expect: dict,
    set_: dict,
    remove: list[str] | None = None,
    expect_gt: dict | None = None,
    table: str = PRINT_SESSIONS,
) -> dict:
    return {
        "op": "update",
        "table": table,
        "key": key,
        "expect": expect,
        "expect_gt": expect_gt or {},
        "set": set_,
        "remove": remove or [],
    }


class ZeroTray:
    def __init__(self, db: Db, blobs: Blobs, scheduler: Scheduler):
        self.db = db
        self.blobs = blobs
        self.scheduler = scheduler

    def _vendor(self, sub: str | None) -> dict:
        require(bool(sub), 401, "unauthenticated")
        vendor = self.db.get(VENDORS, {"sub": sub})
        require(vendor is not None, 403, "vendor_not_onboarded")
        return vendor

    def _session(self, session_id: str) -> dict:
        s = self.db.get(PRINT_SESSIONS, {"session_id": as_uuid(session_id, "session_id")})
        require(s is not None, 404, "not_found")
        return s

    def _owned(self, sub: str | None, session_id: str) -> tuple[dict, dict]:
        vendor = self._vendor(sub)
        s = self._session(session_id)
        require(s["target_vendor_id"] == vendor["vendor_account_id"], 404, "not_found")
        return vendor, s

    def _customer(self, token: str | None, session_id: str) -> dict:
        s = self._session(session_id)
        ok = isinstance(token, str) and hmac.compare_digest(token_hash(token), s["customer_token_hash"])
        require(ok, 401, "invalid_customer_token")
        return s

    def _transition(
        self, s: dict, from_states: tuple, to: str, extra: dict | None = None, remove: list[str] | None = None
    ) -> dict:
        merged = {**s, **(extra or {})}
        attrs, drop = index_attrs(merged, to)
        try:
            self.db.transact(
                [op_update(s["session_id"], {"status": from_states}, {**(extra or {}), **attrs}, drop + (remove or []))]
            )
        except ConditionFailed:
            current = self._session(s["session_id"])
            raise ApiError(409, {"error": "bad_state", "status": current["status"]}) from None
        return {**merged, **attrs}

    def _count(self, vendor_id: str, statuses: tuple) -> list[dict]:
        found = []
        for st in statuses:
            cursor = None
            while True:
                items, cursor = self.db.query_queue(f"{vendor_id}#{st}", 100, cursor)
                found += items
                if not cursor:
                    break
        return found

    def open_qr(self, sub: str | None, body: dict) -> dict:
        vendor = self._vendor(sub)
        vendor_pub = body.get("vendor_pub")
        raw = b64url_bytes(vendor_pub, "vendor_pub", 65)
        require(raw[0] == 4, 400, "invalid_vendor_pub")
        t = now()
        previous = vendor.get("active_shop_session_id")
        if body.get("reset") is True:
            self._reset_vendor(vendor)
        if body.get("reset") is True and previous:
            try:
                self.db.transact([op_update(previous, {"status": ("ACTIVE",)}, {"status": "CANCELLED"}, table=VENDOR_SESSIONS)])
            except ConditionFailed:
                pass
        qr = {
            "shop_session_id": str(uuid.uuid4()),
            "vendor_account_id": vendor["vendor_account_id"],
            "vendor_pub": vendor_pub,
            "pairing_tag": pairing_tag(),
            "status": "ACTIVE",
            "created_at": iso(t),
            "expires_at": t + QR_TTL,
            "ttl": t + QR_TTL + RETENTION,
        }
        self.db.put(VENDOR_SESSIONS, qr)
        shop_code = {
            "shop_session_id": f"code#{qr['pairing_tag']}",
            "target": qr["shop_session_id"],
            "shop_name": vendor["shop_name"],
            "ttl": qr["ttl"],
        }
        self.db.put(VENDOR_SESSIONS, shop_code)
        self.db.put(VENDORS, {**vendor, "active_shop_session_id": qr["shop_session_id"]})
        return {
            "protocol_version": PROTOCOL,
            "shop_session_id": qr["shop_session_id"],
            "vendor_account_id": vendor["vendor_account_id"],
            "shop_name": vendor["shop_name"],
            "pairing_tag": qr["pairing_tag"],
            "expires_at": qr["expires_at"],
        }

    def lookup_code(self, code: str) -> dict:
        require(bool(PAIRING_TAG_RE.match(code)), 400, "invalid_code")
        shop_code = self.db.get(VENDOR_SESSIONS, {"shop_session_id": f"code#{code}"})
        require(shop_code is not None, 404, "unknown_code")
        qr = self.db.get(VENDOR_SESSIONS, {"shop_session_id": shop_code["target"]})
        require(qr is not None and qr["status"] == "ACTIVE" and qr["expires_at"] + QR_GRACE > now(), 410, "qr_expired")
        return {
            "protocol_version": PROTOCOL,
            "shop_session_id": qr["shop_session_id"],
            "vendor_account_id": qr["vendor_account_id"],
            "vendor_pub": qr["vendor_pub"],
            "expiry": qr["expires_at"],
            "pairing_tag": code,
            "shop_name": shop_code["shop_name"],
        }

    def _reset_vendor(self, vendor: dict) -> None:
        vid = vendor["vendor_account_id"]
        for s in self._count(vid, ("CREATED", "HANDED_OFF")):
            self._terminate(s, "CANCELLED")
        for s in self._count(vid, VENDOR_HELD):
            self._terminate(s, "FAILED_KEY_LOST")

    def vendor_jobs(self, sub: str | None, query: dict) -> dict:
        vendor = self._vendor(sub)
        items, cursor = self.db.query_queue(f"{vendor['vendor_account_id']}#HANDED_OFF", 20, query.get("cursor") or None)
        fields = (
            "session_id",
            "shop_session_id",
            "counter_tag",
            "pages",
            "copies",
            "duplex",
            "color_mode",
            "privacy_mode",
            "created_at",
        )
        qr = None
        if vendor.get("active_shop_session_id"):
            vs = self.db.get(VENDOR_SESSIONS, {"shop_session_id": vendor["active_shop_session_id"]})
            if vs:
                qr = {"shop_session_id": vs["shop_session_id"], "status": vs["status"], "expires_at": vs["expires_at"]}
        return {"jobs": [{f: j[f] for f in fields} for j in items], "next_cursor": cursor, "qr": qr}

    def create_session(self, body: dict) -> dict:
        shop_session_id = as_uuid(body.get("shop_session_id"), "shop_session_id")
        t = now()
        vs = self.db.get(VENDOR_SESSIONS, {"shop_session_id": shop_session_id})
        require(vs is not None, 404, "unknown_qr")
        require(vs["status"] == "ACTIVE" and vs["expires_at"] + QR_GRACE > t, 410, "qr_expired")
        vid = vs["vendor_account_id"]
        active = self._count(vid, NON_TERMINAL)
        require(sum(s["status"] in ("CREATED", "HANDED_OFF") for s in active) < MAX_PENDING, 429, "queue_full")
        used = {s["counter_tag"] for s in active}
        tag = secrets.choice([f"{n:02d}" for n in range(10, 100) if f"{n:02d}" not in used])
        token = secrets.token_urlsafe(32)
        sid = str(uuid.uuid4())
        session = {
            "session_id": sid,
            "shop_session_id": shop_session_id,
            "target_vendor_id": vid,
            "customer_token_hash": token_hash(token),
            "counter_tag": tag,
            "s3_key": f"sessions/{sid}.bin",
            "extension_used": False,
            "schedule_name": f"shred-{sid}",
            "created_at": iso(t),
            "expires_at": t + WAIT_TTL,
            "ttl": t + WAIT_TTL + RETENTION,
        }
        attrs, _ = index_attrs(session, "CREATED")
        session.update(attrs)
        consume = op_update(
            shop_session_id,
            {"status": ("ACTIVE",)},
            {"status": "CONSUMED", "consumed_at": iso(t)},
            expect_gt={"expires_at": t - QR_GRACE},
            table=VENDOR_SESSIONS,
        )
        try:
            self.db.transact([consume, {"op": "put_new", "table": PRINT_SESSIONS, "item": session}])
        except ConditionFailed:
            raise ApiError(410, {"error": "qr_expired"}) from None
        return {
            "session_id": sid,
            "customer_token": token,
            "counter_tag": tag,
            "vendor_account_id": vid,
            "vendor_pub": vs["vendor_pub"],
            "pairing_tag": vs["pairing_tag"],
            "expires_at": session["expires_at"],
        }

    def upload_url(self, token: str | None, session_id: str, body: dict) -> dict:
        s = self._customer(token, session_id)
        require(s["status"] == "CREATED" and s["expires_at"] > now(), 409, "bad_state", status=s["status"])
        sha = sha256_b64(body.get("ciphertext_sha256"), "ciphertext_sha256")
        size = body.get("size")
        require(isinstance(size, int) and 29 <= size <= MAX_CIPHERTEXT, 413, "file_too_large")
        meta = {
            "pages": as_int(body, "pages", 1, MAX_PAGES),
            "copies": as_int(body, "copies", 1, 20),
            "duplex": as_choice(body, "duplex", (True, False)),
            "color_mode": as_choice(body, "color_mode", ("bw", "color")),
            "privacy_mode": as_choice(body, "privacy_mode", ("full_blind", "safe_preview")),
        }
        try:
            self.db.transact(
                [
                    op_update(
                        s["session_id"], {"status": ("CREATED",)}, {"ciphertext_sha256": sha, "ciphertext_size": size, **meta}
                    )
                ]
            )
        except ConditionFailed:
            raise ApiError(409, {"error": "bad_state"}) from None
        return {"upload": self.blobs.presign_post(s["s3_key"], sha, size, UPLOAD_POST_TTL)}

    def handoff(self, token: str | None, idem_key: str | None, session_id: str, body: dict) -> dict:
        require(isinstance(idem_key, str) and bool(IDEM_KEY_RE.match(idem_key)), 400, "invalid_idempotency_key")
        s = self._customer(token, session_id)
        request_hash = hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        idem_pk = f"{s['session_id']}#{idem_key}"
        cached = self._replay(idem_pk, request_hash)
        if cached is not None:
            return cached
        fields = {
            "customer_pub": body.get("customer_pub"),
            "hkdf_salt": body.get("hkdf_salt"),
            "wrap_iv": body.get("wrap_iv"),
            "wrapped_dek": body.get("wrapped_dek"),
        }
        require(b64url_bytes(fields["customer_pub"], "customer_pub", 65)[0] == 4, 400, "invalid_customer_pub")
        b64url_bytes(fields["hkdf_salt"], "hkdf_salt", 16)
        b64url_bytes(fields["wrap_iv"], "wrap_iv", 12)
        b64url_bytes(fields["wrapped_dek"], "wrapped_dek", 48)
        sha = sha256_b64(body.get("ciphertext_sha256"), "ciphertext_sha256")
        require(s["status"] == "CREATED" and s["expires_at"] > now(), 409, "bad_state", status=s["status"])
        require(s.get("ciphertext_sha256") == sha, 409, "checksum_mismatch")
        stored = self.blobs.head_sha256(s["s3_key"])
        require(stored is not None, 409, "blob_missing")
        require(hmac.compare_digest(stored, sha), 409, "checksum_mismatch")
        response = {"status": "HANDED_OFF", "counter_tag": s["counter_tag"]}
        attrs, _ = index_attrs(s, "HANDED_OFF")
        idem = {
            "idempotency_pk": idem_pk,
            "request_hash": request_hash,
            "response": json.dumps(response),
            "ttl": now() + IDEMPOTENCY_TTL,
        }
        try:
            self.db.transact(
                [
                    op_update(s["session_id"], {"status": ("CREATED",)}, {**fields, **attrs, "handed_off_at": iso(now())}),
                    {"op": "put_new", "table": IDEMPOTENCY, "item": idem},
                ]
            )
        except ConditionFailed:
            cached = self._replay(idem_pk, request_hash)
            if cached is not None:
                return cached
            raise ApiError(409, {"error": "bad_state", "status": self._session(s["session_id"])["status"]}) from None
        return response

    def _replay(self, idem_pk: str, request_hash: str) -> dict | None:
        record = self.db.get(IDEMPOTENCY, {"idempotency_pk": idem_pk})
        if record is None:
            return None
        require(hmac.compare_digest(record["request_hash"], request_hash), 409, "idempotency_key_reused")
        return json.loads(record["response"])

    def status(self, token: str | None, session_id: str) -> dict:
        s = self._customer(token, session_id)
        out = {"status": s["status"], "counter_tag": s["counter_tag"]}
        if s["status"] in NON_TERMINAL:
            out["expires_at"] = s["expires_at"]
        return out

    def claim(self, sub: str | None, session_id: str) -> dict:
        _, s = self._owned(sub, session_id)
        t = now()
        require(s["status"] == "HANDED_OFF", 409, "bad_state", status=s["status"])
        require(s["expires_at"] > t, 410, "expired")
        stored = self.blobs.head_sha256(s["s3_key"])
        require(stored is not None and hmac.compare_digest(stored, s["ciphertext_sha256"]), 409, "checksum_mismatch")
        deadline = t + PRINT_SECONDS
        s = self._transition(s, ("HANDED_OFF",), "CLAIMED", {"expires_at": deadline, "claimed_at": iso(t)})
        self.scheduler.schedule(s["schedule_name"], deadline, s["session_id"])
        return {
            "download_url": self.blobs.presign_get(s["s3_key"], DOWNLOAD_GET_TTL),
            "expected_sha256": s["ciphertext_sha256"],
            "session_id": s["session_id"],
            "shop_session_id": s["shop_session_id"],
            "vendor_account_id": s["target_vendor_id"],
            "customer_pub": s["customer_pub"],
            "hkdf_salt": s["hkdf_salt"],
            "wrap_iv": s["wrap_iv"],
            "wrapped_dek": s["wrapped_dek"],
            "counter_tag": s["counter_tag"],
            "meta": {k: s[k] for k in ("pages", "copies", "duplex", "color_mode", "privacy_mode")},
            "deadline": deadline,
            "extension_used": s["extension_used"],
        }

    def vendor_status(self, sub: str | None, session_id: str) -> dict:
        _, s = self._owned(sub, session_id)
        return {"status": s["status"], "expires_at": s["expires_at"]}

    def confirm_fetch(self, sub: str | None, session_id: str) -> dict:
        _, s = self._owned(sub, session_id)
        if s["status"] != "FETCHED":
            s = self._transition(s, ("CLAIMED",), "FETCHED", {"fetched_at": iso(now())})
        self.blobs.delete(s["s3_key"])
        return {"status": "FETCHED"}

    def extend(self, sub: str | None, session_id: str) -> dict:
        _, s = self._owned(sub, session_id)
        require(s["status"] in VENDOR_HELD, 409, "bad_state", status=s["status"])
        require(not s["extension_used"], 409, "extension_already_used")
        deadline = s["expires_at"] + EXTEND_SECONDS
        s = self._transition(s, VENDOR_HELD, s["status"], {"expires_at": deadline, "extension_used": True})
        self.scheduler.cancel(s["schedule_name"])
        self.scheduler.schedule(s["schedule_name"], deadline, s["session_id"])
        return {"deadline": deadline, "extension_used": True}

    def reject(self, sub: str | None, session_id: str) -> dict:
        _, s = self._owned(sub, session_id)
        require(s["status"] == "HANDED_OFF", 409, "bad_state", status=s["status"])
        return self._terminate(s, "REJECTED")

    def vendor_shred(self, sub: str | None, session_id: str) -> dict:
        _, s = self._owned(sub, session_id)
        return self._terminate(s, "SHREDDED")

    def customer_shred(self, token: str | None, session_id: str) -> dict:
        s = self._customer(token, session_id)
        return self._terminate(s, "SHREDDED" if s["status"] in VENDOR_HELD else "CANCELLED")

    def _terminate(self, s: dict, final: str) -> dict:
        self.blobs.delete(s["s3_key"])
        if s["status"] in NON_TERMINAL:
            attrs, drop = index_attrs(s, final)
            try:
                self.db.transact(
                    [
                        op_update(
                            s["session_id"],
                            {"status": (s["status"],)},
                            {**attrs, "terminal_at": iso(now())},
                            drop + CRYPTO_FIELDS,
                        )
                    ]
                )
            except ConditionFailed:
                return self._terminate(self._session(s["session_id"]), final)
            self.scheduler.cancel(s["schedule_name"])
            return {"status": final}
        return {"status": s["status"]}

    def expire(self, session_id: str) -> dict:
        s = self.db.get(PRINT_SESSIONS, {"session_id": session_id})
        if s is None or s["status"] not in NON_TERMINAL:
            return {"status": s["status"] if s else "GONE"}
        return self._terminate(s, "SHREDDED" if s["status"] in VENDOR_HELD else "EXPIRED")

    def reconcile(self) -> int:
        t = now()
        done = 0
        for status in NON_TERMINAL:
            for s in self.db.query_overdue(f"0#{status}", t):
                self.expire(s["session_id"])
                done += 1
        return done
