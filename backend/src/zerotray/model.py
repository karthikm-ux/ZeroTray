import base64
import binascii
import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol

PROTOCOL = "ZFPV-1"
QR_TTL = 120
QR_GRACE = 90
UPLOAD_POST_TTL = 60
DOWNLOAD_GET_TTL = 30
WAIT_TTL = 900
PRINT_SECONDS = 180
EXTEND_SECONDS = 120
STALE_TIMER_SLACK = 60
RETENTION = 48 * 3600
IDEMPOTENCY_TTL = 3600
MAX_BYTES = 10 * 1024 * 1024
MAX_CIPHERTEXT = MAX_BYTES + 4096 + 64
MAX_PAGES = 50
MAX_PENDING = 5
SIGNUPS_PER_DAY = 20
SIGNUPS_PER_IP_PER_DAY = 5
INVITE_RESEND_AFTER = 24 * 3600
QUOTA_TTL = 2 * 24 * 3600

VENDORS = "vendors"
VENDOR_SESSIONS = "vendor_sessions"
PRINT_SESSIONS = "print_sessions"
IDEMPOTENCY = "idempotency"
APPLICATIONS = "applications"
KEYS = {
    VENDORS: "sub",
    VENDOR_SESSIONS: "shop_session_id",
    PRINT_SESSIONS: "session_id",
    IDEMPOTENCY: "idempotency_pk",
    APPLICATIONS: "application_id",
}

NON_TERMINAL = ("CREATED", "HANDED_OFF", "CLAIMED", "FETCHED")
# Why the shop app stopped a print it had already sent to Windows (desktop/main/spooler.js). Shown to the customer.
PRINT_ALERTS = (
    "printer_paused",
    "printer_offline",
    "printer_problem",
    "keeps_copies",
    "redirected",
    "spools_to_disk",
    "printer_removed",
    "not_started",
    "app_closed",
)
VENDOR_HELD = ("CLAIMED", "FETCHED")
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
B64URL_RE = re.compile(r"^[A-Za-z0-9_-]+$")
PAIRING_TAG_RE = re.compile(r"^[A-Z0-9]{3}-[A-Z0-9]{3}$")
IDEM_KEY_RE = re.compile(r"^[A-Za-z0-9-]{16,64}$")
EMAIL_RE = re.compile(r"^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$")
PHONE_RE = re.compile(r"^\+?[0-9][0-9 ()-]{6,18}$")
PAGE_RANGE_RE = re.compile(r"^\d{1,2}(-\d{1,2})?(,\d{1,2}(-\d{1,2})?)*$")


@dataclass
class ApiError(Exception):
    status: int
    body: dict[str, Any]


class ConditionFailed(Exception):
    def __init__(self, index: int):
        super().__init__(f"transaction condition {index} failed")
        self.index = index


class Db(Protocol):
    def get(self, table: str, key: dict) -> dict | None: ...
    def put(self, table: str, item: dict) -> None: ...
    def transact(self, ops: list[dict]) -> None: ...
    def query_queue(self, gsi1pk: str, limit: int, cursor: str | None) -> tuple[list[dict], str | None]: ...
    def query_overdue(self, gsi2pk: str, before_epoch: int) -> list[dict]: ...


class Blobs(Protocol):
    def presign_post(self, key: str, sha256_b64: str, size: int, expires_in: int) -> dict: ...
    def presign_get(self, key: str, expires_in: int) -> str: ...
    def head_sha256(self, key: str) -> str | None: ...
    def delete(self, key: str) -> None: ...


class Scheduler(Protocol):
    def schedule(self, name: str, at_epoch: int, session_id: str) -> None: ...
    def cancel(self, name: str) -> None: ...


class Notifier(Protocol):
    def notify(self, subject: str, message: str) -> None: ...


class Accounts(Protocol):
    def invite(self, email: str, shop_name: str) -> str:
        """Create the shop's login and email it a temporary password; return its sub. Existing login: return its sub, send nothing."""
        ...

    def resend_invite(self, email: str) -> bool:
        """Email a fresh temporary password if the login was never used; return whether one was sent."""
        ...


def now() -> int:
    return int(time.time())


def iso(epoch: int) -> str:
    return datetime.fromtimestamp(epoch, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def require(cond: bool, code: int, error: str, **extra: Any) -> None:
    if not cond:
        raise ApiError(code, {"error": error, **extra})


def b64url_bytes(value: Any, field: str, length: int | None = None, max_len: int = 4096) -> bytes:
    require(isinstance(value, str) and 0 < len(value) <= max_len and bool(B64URL_RE.match(value)), 400, f"invalid_{field}")
    try:
        raw = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    except (binascii.Error, ValueError):
        raise ApiError(400, {"error": f"invalid_{field}"}) from None
    require(length is None or len(raw) == length, 400, f"invalid_{field}")
    return raw


def sha256_b64(value: Any, field: str) -> str:
    require(isinstance(value, str) and len(value) == 44, 400, f"invalid_{field}")
    try:
        require(len(base64.b64decode(value, validate=True)) == 32, 400, f"invalid_{field}")
    except binascii.Error:
        raise ApiError(400, {"error": f"invalid_{field}"}) from None
    return value


def as_line(body: dict, field: str, lo: int, hi: int) -> str:
    v = body.get(field)
    require(isinstance(v, str), 400, f"invalid_{field}")
    v = v.strip()
    require(lo <= len(v) <= hi and v.isprintable(), 400, f"invalid_{field}")
    return v


def as_int(body: dict, field: str, lo: int, hi: int) -> int:
    v = body.get(field)
    require(isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi, 400, f"invalid_{field}")
    return v


def as_choice(body: dict, field: str, choices: tuple) -> Any:
    v = body.get(field)
    require(v in choices, 400, f"invalid_{field}")
    return v


def as_uuid(value: Any, field: str) -> str:
    require(isinstance(value, str) and bool(UUID_RE.match(value)), 400, f"invalid_{field}")
    return value


def page_range_ok(page_range: Any, pages: int) -> bool:
    if not isinstance(page_range, str) or not PAGE_RANGE_RE.match(page_range):
        return False
    for part in page_range.split(","):
        lo, _, hi = part.partition("-")
        a, b = int(lo), int(hi or lo)
        if not 1 <= a <= b <= pages:
            return False
    return True


def index_attrs(session: dict, status: str) -> tuple[dict, list[str]]:
    if status not in NON_TERMINAL:
        return {"status": status}, ["gsi1pk", "gsi1sk", "gsi2pk", "gsi2sk"]
    return {
        "status": status,
        "gsi1pk": f"{session['target_vendor_id']}#{status}",
        "gsi1sk": f"{session['created_at']}#{session['session_id']}",
        "gsi2pk": f"0#{status}",
        "gsi2sk": f"{session['expires_at']:010d}#{session['session_id']}",
    }, []
