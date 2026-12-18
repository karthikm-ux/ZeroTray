import base64
import copy
import hashlib
import hmac
import json
import secrets
import threading
import time
from pathlib import Path
from urllib.parse import urlencode

from zerotray.model import KEYS, ConditionFailed
from zerotray.service import ZeroTray


def check(item: dict | None, op: dict) -> bool:
    if item is None:
        return False
    for attr, allowed in op["expect"].items():
        if item.get(attr) not in allowed:
            return False
    return all(item.get(attr, 0) > bound for attr, bound in op["expect_gt"].items())


class JsonDb:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.RLock()
        path.parent.mkdir(parents=True, exist_ok=True)
        self.tables: dict[str, dict[str, dict]] = json.loads(path.read_text()) if path.exists() else {}
        for t in KEYS:
            self.tables.setdefault(t, {})

    def _save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.tables, indent=1))
        tmp.replace(self.path)

    def get(self, table: str, key: dict) -> dict | None:
        with self.lock:
            return copy.deepcopy(self.tables[table].get(key[KEYS[table]]))

    def put(self, table: str, item: dict) -> None:
        with self.lock:
            self.tables[table][item[KEYS[table]]] = copy.deepcopy(item)
            self._save()

    def transact(self, ops: list[dict]) -> None:
        with self.lock:
            for i, op in enumerate(ops):
                rows = self.tables[op["table"]]
                if op["op"] == "put_new":
                    if op["item"][KEYS[op["table"]]] in rows:
                        raise ConditionFailed(i)
                elif not check(rows.get(op["key"]), op):
                    raise ConditionFailed(i)
            for op in ops:
                rows = self.tables[op["table"]]
                if op["op"] == "put_new":
                    rows[op["item"][KEYS[op["table"]]]] = copy.deepcopy(op["item"])
                else:
                    row = rows[op["key"]]
                    row.update(copy.deepcopy(op["set"]))
                    for attr in op["remove"]:
                        row.pop(attr, None)
            self._save()

    def query_queue(self, gsi1pk: str, limit: int, cursor: str | None) -> tuple[list[dict], str | None]:
        with self.lock:
            rows = sorted(
                (r for r in self.tables["print_sessions"].values() if r.get("gsi1pk") == gsi1pk), key=lambda r: r["gsi1sk"]
            )
            if cursor:
                rows = [r for r in rows if r["gsi1sk"] > cursor]
            page = rows[:limit]
            more = len(rows) > limit
            return copy.deepcopy(page), page[-1]["gsi1sk"] if more else None

    def query_overdue(self, gsi2pk: str, before_epoch: int) -> list[dict]:
        bound = f"{before_epoch:010d}"
        with self.lock:
            rows = [r for r in self.tables["print_sessions"].values() if r.get("gsi2pk") == gsi2pk and r["gsi2sk"] < bound]
            return copy.deepcopy(rows)


class DiskBlobs:
    def __init__(self, root: Path):
        self.root = root
        self.key = secrets.token_bytes(32)
        root.mkdir(parents=True, exist_ok=True)

    def sign(self, *parts: object) -> str:
        return hmac.new(self.key, "|".join(map(str, parts)).encode(), hashlib.sha256).hexdigest()

    def path(self, key: str) -> Path:
        p = (self.root / key).resolve()
        if not key.startswith("sessions/") or not p.is_relative_to(self.root.resolve()):
            raise ValueError(f"bad blob key {key!r}")
        return p

    def presign_post(self, key: str, sha256_b64: str, size: int, expires_in: int) -> dict:
        exp = int(time.time()) + expires_in
        fields = {
            "key": key,
            "Content-Type": "application/octet-stream",
            "x-amz-checksum-algorithm": "SHA256",
            "x-amz-checksum-sha256": sha256_b64,
            "expires": str(exp),
            "size": str(size),
        }
        fields["signature"] = self.sign("put", key, sha256_b64, size, exp)
        return {"url": "/_blob/upload", "fields": fields}

    def accept_upload(self, fields: dict[str, str], data: bytes) -> str | None:
        try:
            key, sha, size, exp = fields["key"], fields["x-amz-checksum-sha256"], int(fields["size"]), int(fields["expires"])
        except (KeyError, ValueError):
            return "missing_fields"
        if exp < time.time() or not hmac.compare_digest(self.sign("put", key, sha, size, exp), fields.get("signature", "")):
            return "AccessDenied"
        if len(data) != size:
            return "EntityTooLarge" if len(data) > size else "EntityTooSmall"
        if base64.b64encode(hashlib.sha256(data).digest()).decode() != sha:
            return "BadDigest"
        p = self.path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        p.with_suffix(".sha256").write_text(sha)
        return None

    def presign_get(self, key: str, expires_in: int) -> str:
        exp = int(time.time()) + expires_in
        return "/_blob/get?" + urlencode({"key": key, "expires": exp, "signature": self.sign("get", key, exp)})

    def read_signed(self, key: str, exp: int, sig: str) -> bytes | None | str:
        if exp < time.time() or not hmac.compare_digest(self.sign("get", key, exp), sig):
            return "AccessDenied"
        p = self.path(key)
        return p.read_bytes() if p.exists() else None

    def head_sha256(self, key: str) -> str | None:
        p = self.path(key).with_suffix(".sha256")
        return p.read_text() if p.exists() else None

    def delete(self, key: str) -> None:
        p = self.path(key)
        p.unlink(missing_ok=True)
        p.with_suffix(".sha256").unlink(missing_ok=True)


class TimerScheduler:
    def __init__(self):
        self.timers: dict[str, threading.Timer] = {}
        self.lock = threading.Lock()
        self.zerotray: ZeroTray | None = None

    def schedule(self, name: str, at_epoch: int, session_id: str) -> None:
        def fire() -> None:
            with self.lock:
                self.timers.pop(name, None)
            assert self.zerotray is not None
            result = self.zerotray.expire(session_id)
            print(f"[scheduler] {name} -> {result['status']}", flush=True)

        timer = threading.Timer(max(0.0, at_epoch - time.time()), fire)
        timer.daemon = True
        with self.lock:
            self.timers[name] = timer
        timer.start()

    def cancel(self, name: str) -> None:
        with self.lock:
            timer = self.timers.pop(name, None)
        if timer:
            timer.cancel()


class PrintNotifier:
    def notify(self, subject: str, message: str) -> None:
        print(f"[notify] {subject}\n{message}", flush=True)


def start_reconciler(zerotray: ZeroTray, every_seconds: float) -> None:
    def loop() -> None:
        while True:
            time.sleep(every_seconds)
            n = zerotray.reconcile()
            if n:
                print(f"[reconcile] expired {n} overdue session(s)", flush=True)

    threading.Thread(target=loop, daemon=True).start()


def local_zerotray(data_dir: Path) -> tuple[ZeroTray, JsonDb, DiskBlobs]:
    db = JsonDb(data_dir / "state.json")
    blobs = DiskBlobs(data_dir / "blobs")
    scheduler = TimerScheduler()
    zerotray = ZeroTray(db, blobs, scheduler, PrintNotifier())
    scheduler.zerotray = zerotray
    return zerotray, db, blobs
