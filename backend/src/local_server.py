import argparse
import json
import re
from email import message_from_bytes
from email.policy import HTTP
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from zerotray.devauth import DevAuth
from zerotray.local import DiskBlobs, local_zerotray, start_reconciler
from zerotray.model import MAX_CIPHERTEXT
from zerotray.router import dispatch, needs_sign_in
from zerotray.service import ZeroTray

MAX_BODY = MAX_CIPHERTEXT + 64 * 1024
# Browser pages allowed to call the relay by default: the web app on this PC (any port) and the shop app.
# Any other website a developer happens to open gets no CORS headers, so it cannot drive the relay.
LOCAL_ORIGIN = re.compile(r"^(https?://(localhost|127\.0\.0\.1)(:\d{1,5})?|zerotray://app)$")


def allowed_origin(setting: str, request_origin: str | None) -> str | None:
    """The Access-Control-Allow-Origin value to send: '*' only when asked for, else the caller's own origin if allowed."""
    if setting == "*":
        return "*"
    if not request_origin:
        return None
    if setting == "local":
        return request_origin if LOCAL_ORIGIN.match(request_origin) else None
    return request_origin if request_origin in setting.split(",") else None


def parse_multipart(content_type: str, body: bytes) -> tuple[dict[str, str], bytes | None, list[str]]:
    msg = message_from_bytes(f"Content-Type: {content_type}\r\n\r\n".encode() + body, policy=HTTP)
    fields: dict[str, str] = {}
    order: list[str] = []
    data = None
    for part in msg.iter_parts():
        name = str(part.get_param("name", header="content-disposition"))
        order.append(name)
        payload = part.get_payload(decode=True) or b""
        if name == "file":
            data = payload
        else:
            fields[name] = payload.decode()
    return fields, data, order


def make_handler(zerotray: ZeroTray, blobs: DiskBlobs, auth: DevAuth, origin: str):
    class Handler(BaseHTTPRequestHandler):
        def send(self, status: int, body: bytes, content_type: str) -> None:
            self.send_response(status)
            allow = allowed_origin(origin, self.headers.get("Origin"))
            if allow:
                self.send_header("Access-Control-Allow-Origin", allow)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Customer-Token, X-Idempotency-Key")
            self.send_header("Access-Control-Max-Age", "600")
            self.send_header("Content-Type", content_type)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def json(self, status: int, payload: dict) -> None:
            self.send(status, json.dumps(payload).encode(), "application/json")

        def do_OPTIONS(self) -> None:
            self.send(204, b"", "text/plain")

        def do_GET(self) -> None:
            self.route("GET")

        def do_POST(self) -> None:
            self.route("POST")

        def route(self, method: str) -> None:
            url = urlparse(self.path)
            query = {k: v[0] for k, v in parse_qs(url.query).items()}
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                self.json(413, {"error": "file_too_large"})
                return
            body = self.rfile.read(length)
            if url.path == "/_blob/upload" and method == "POST":
                fields, data, order = parse_multipart(self.headers.get("Content-Type", ""), body)
                if data is None or order[-1] != "file":
                    self.send(400, b"InvalidArgument: file must be the last field", "text/plain")
                    return
                err = blobs.accept_upload(fields, data)
                self.send(400 if err else 204, (err or "").encode(), "text/plain")
            elif url.path == "/_blob/get" and method == "GET":
                result = blobs.read_signed(query.get("key", ""), int(query.get("expires", "0")), query.get("signature", ""))
                if isinstance(result, str):
                    self.send(403, result.encode(), "text/plain")
                elif result is None:
                    self.send(404, b"NoSuchKey", "text/plain")
                else:
                    self.send(200, result, "application/octet-stream")
            elif url.path == "/config" and method == "GET":
                self.json(200, {"cognito": None})
            elif url.path == "/_dev/login" and method == "POST":
                creds = json.loads(body or b"{}")
                token = auth.login(str(creds.get("username", "")), str(creds.get("password", "")))
                self.json(200, {"id_token": token}) if token else self.json(401, {"error": "invalid_credentials"})
            else:
                sub = auth.verify(self.headers.get("Authorization")) if needs_sign_in(url.path) else None
                if needs_sign_in(url.path) and sub is None:
                    self.json(401, {"message": "Unauthorized"})
                    return
                status, payload = dispatch(
                    zerotray, method, url.path, dict(self.headers), body, query, sub, self.client_address[0]
                )
                self.json(status, payload)

        def log_message(self, fmt: str, *args: object) -> None:
            path = urlparse(self.path).path
            ref = next((p[:8] for p in path.split("/") if len(p) == 36), "")
            route = "/".join("{id}" if len(p) == 36 else p for p in path.split("/"))
            print(
                json.dumps({"event": f"{self.command} {route}", "session_ref": ref, "result": args[1] if len(args) > 1 else ""}),
                flush=True,
            )

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="ZeroTray relay: passes encrypted jobs from customers to the shop app")
    parser.add_argument("--data", type=Path, default=Path("../.localdata"))
    # This PC only by default. Phones reach the relay through the web app's /api proxy and a tunnel (README), so
    # nothing needs it on the network; on shared wifi that would expose the dev logins and stored files.
    # Pass --host 0.0.0.0 only on a network you trust.
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument(
        "--origin",
        default="local",
        help="pages allowed to call the relay: 'local' (this PC's web app and the shop app), a comma-separated list, or '*'",
    )
    parser.add_argument("--reconcile-every", type=float, default=15.0, help="seconds between overdue-session sweeps")
    sub = parser.add_subparsers(dest="cmd")
    create = sub.add_parser("create-vendor", help="onboard a vendor and print its one-time password")
    create.add_argument("vendor_account_id")
    create.add_argument("shop_name")
    create.add_argument("username")
    args = parser.parse_args()

    args.data.mkdir(parents=True, exist_ok=True)
    zerotray, db, blobs = local_zerotray(args.data)
    auth = DevAuth(db, args.data)
    zerotray.accounts = auth
    if args.cmd == "create-vendor":
        password = auth.create_vendor(args.vendor_account_id, args.shop_name, args.username)
        print(
            json.dumps({"username": args.username, "password": password, "vendor_account_id": args.vendor_account_id}, indent=2)
        )
        return
    zerotray.reconcile()
    start_reconciler(zerotray, args.reconcile_every)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(zerotray, blobs, auth, args.origin))
    print(f"ZeroTray relay on http://localhost:{args.port} (data: {args.data})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
