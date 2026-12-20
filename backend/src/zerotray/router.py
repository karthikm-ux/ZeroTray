import json
import re
from collections.abc import Callable
from dataclasses import dataclass

from zerotray.model import ApiError
from zerotray.service import ZeroTray


@dataclass
class Request:
    sub: str | None
    token: str | None
    idem: str | None
    body: dict
    query: dict
    params: dict
    source_ip: str | None = None


Handler = Callable[[ZeroTray, Request], dict]
APPLY_PATH = "/vendor/apply"
SID = r"(?P<sid>[^/]+)"

ROUTES: list[tuple[str, re.Pattern, Handler]] = [
    ("POST", re.compile(r"^/vendor/sessions$"), lambda v, r: v.open_qr(r.sub, r.body)),
    ("GET", re.compile(r"^/vendor/jobs$"), lambda v, r: v.vendor_jobs(r.sub, r.query)),
    ("GET", re.compile(rf"^/vendor/sessions/{SID}$"), lambda v, r: v.vendor_status(r.sub, r.params["sid"])),
    ("POST", re.compile(rf"^/vendor/sessions/{SID}/claim$"), lambda v, r: v.claim(r.sub, r.params["sid"])),
    ("POST", re.compile(rf"^/vendor/sessions/{SID}/confirm-fetch$"), lambda v, r: v.confirm_fetch(r.sub, r.params["sid"])),
    ("POST", re.compile(rf"^/vendor/sessions/{SID}/extend$"), lambda v, r: v.extend(r.sub, r.params["sid"])),
    ("POST", re.compile(rf"^/vendor/sessions/{SID}/reject$"), lambda v, r: v.reject(r.sub, r.params["sid"])),
    ("POST", re.compile(rf"^/vendor/sessions/{SID}/shred$"), lambda v, r: v.vendor_shred(r.sub, r.params["sid"])),
    (
        "POST",
        re.compile(rf"^/vendor/sessions/{SID}/print-alert$"),
        lambda v, r: v.print_alert(r.sub, r.params["sid"], r.body),
    ),
    ("POST", re.compile(rf"^{APPLY_PATH}$"), lambda v, r: v.apply(r.body, r.source_ip)),
    ("GET", re.compile(r"^/codes/(?P<code>[^/]+)$"), lambda v, r: v.lookup_code(r.params["code"])),
    ("POST", re.compile(r"^/sessions$"), lambda v, r: v.create_session(r.body)),
    ("POST", re.compile(rf"^/sessions/{SID}/upload-url$"), lambda v, r: v.upload_url(r.token, r.params["sid"], r.body)),
    ("POST", re.compile(rf"^/sessions/{SID}/handoff$"), lambda v, r: v.handoff(r.token, r.idem, r.params["sid"], r.body)),
    ("GET", re.compile(rf"^/sessions/{SID}/status$"), lambda v, r: v.status(r.token, r.params["sid"])),
    ("POST", re.compile(rf"^/sessions/{SID}/shred$"), lambda v, r: v.customer_shred(r.token, r.params["sid"])),
]


def needs_sign_in(path: str) -> bool:
    return path.startswith("/vendor/") and path != APPLY_PATH


def dispatch(
    zerotray: ZeroTray,
    method: str,
    path: str,
    headers: dict,
    body: bytes | str | None,
    query: dict,
    sub: str | None,
    source_ip: str | None = None,
) -> tuple[int, dict]:
    for m, pattern, handler in ROUTES:
        match = pattern.match(path)
        if match and m == method:
            break
    else:
        return 404, {"error": "no_route"}
    try:
        parsed = json.loads(body) if body else {}
    except ValueError:
        return 400, {"error": "invalid_json"}
    if not isinstance(parsed, dict):
        return 400, {"error": "invalid_json"}
    lower = {k.lower(): v for k, v in headers.items()}
    request = Request(
        sub, lower.get("x-customer-token"), lower.get("x-idempotency-key"), parsed, query, match.groupdict(), source_ip
    )
    try:
        return 201 if path == APPLY_PATH else 200, handler(zerotray, request)
    except ApiError as e:
        return e.status, e.body
