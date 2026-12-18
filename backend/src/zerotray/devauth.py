import base64
import hashlib
import hmac
import json
import re
import secrets
import time
import uuid
from pathlib import Path

from zerotray.model import VENDORS, Db

TOKEN_TTL = 12 * 3600
VENDOR_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,31}$")


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def password_hash(password: str, salt: bytes) -> str:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1).hex()


class DevAuth:
    def __init__(self, db: Db, data_dir: Path):
        self.db = db
        path = data_dir / "dev-jwt.key"
        if not path.exists():
            path.write_bytes(secrets.token_bytes(32))
            path.chmod(0o600)
        self.key = path.read_bytes()
        self.users_path = data_dir / "dev-users.json"

    def _users(self) -> dict:
        return json.loads(self.users_path.read_text()) if self.users_path.exists() else {}

    def create_vendor(self, vendor_account_id: str, shop_name: str, username: str) -> str:
        if not VENDOR_ID_RE.match(vendor_account_id):
            raise SystemExit("vendor_account_id must be lowercase letters, digits or '-', 3-32 chars")
        users = self._users()
        if username in users:
            raise SystemExit(f"user {username} already exists")
        password = secrets.token_urlsafe(12)
        salt = secrets.token_bytes(16)
        sub = str(uuid.uuid4())
        users[username] = {"sub": sub, "salt": salt.hex(), "hash": password_hash(password, salt)}
        self.users_path.write_text(json.dumps(users, indent=1))
        self.db.put(VENDORS, {"sub": sub, "vendor_account_id": vendor_account_id, "shop_name": shop_name})
        return password

    def invite(self, email: str, shop_name: str) -> str:
        """Local stand-in for Cognito's invite email: prints the password instead of sending it."""
        users = self._users()
        if email in users:
            return users[email]["sub"]
        password = secrets.token_urlsafe(12)
        salt = secrets.token_bytes(16)
        sub = str(uuid.uuid4())
        users[email] = {"sub": sub, "salt": salt.hex(), "hash": password_hash(password, salt)}
        self.users_path.write_text(json.dumps(users, indent=1))
        print(f"[email] to {email}: {shop_name} can sign in to the shop app with password {password}", flush=True)
        return sub

    def resend_invite(self, email: str) -> bool:
        return False

    def login(self, username: str, password: str) -> str | None:
        user = self._users().get(username)
        if not user or not hmac.compare_digest(password_hash(password, bytes.fromhex(user["salt"])), user["hash"]):
            return None
        header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
        claims = b64(json.dumps({"sub": user["sub"], "exp": int(time.time()) + TOKEN_TTL, "iss": "zerotray-local"}).encode())
        sig = b64(hmac.new(self.key, f"{header}.{claims}".encode(), hashlib.sha256).digest())
        return f"{header}.{claims}.{sig}"

    def verify(self, authorization: str | None) -> str | None:
        if not authorization or not authorization.startswith("Bearer "):
            return None
        parts = authorization[7:].split(".")
        if len(parts) != 3:
            return None
        expected = b64(hmac.new(self.key, f"{parts[0]}.{parts[1]}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, parts[2]):
            return None
        claims = json.loads(unb64(parts[1]))
        return claims["sub"] if claims.get("exp", 0) > time.time() else None
