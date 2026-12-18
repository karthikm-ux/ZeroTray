import base64
import hashlib
import os
import uuid

import pytest

from zerotray.local import DiskBlobs, JsonDb
from zerotray.model import VENDORS
from zerotray.service import ZeroTray


class RecordingScheduler:
    def __init__(self):
        self.live: dict[str, int] = {}

    def schedule(self, name, at_epoch, session_id):
        assert name not in self.live, "schedule created twice without cancel"
        self.live[name] = at_epoch

    def cancel(self, name):
        self.live.pop(name, None)


class RecordingAccounts:
    """Stands in for Cognito: records which invite emails would have been sent."""

    def __init__(self):
        self.users: dict[str, dict] = {}
        self.sent: list[tuple[str, str]] = []
        self.fail_next = False

    def invite(self, email, shop_name):
        if self.fail_next:
            self.fail_next = False
            raise RuntimeError("cognito unavailable")
        if email not in self.users:
            self.users[email] = {"sub": f"sub-{uuid.uuid4()}", "signed_in": False}
            self.sent.append(("invite", email))
        return self.users[email]["sub"]

    def resend_invite(self, email):
        user = self.users.get(email)
        if user is None or user["signed_in"]:
            return False
        self.sent.append(("resend", email))
        return True


class RecordingNotifier(list):
    def notify(self, subject, message):
        self.append((subject, message))


def moto_db():
    os.environ.update(AWS_DEFAULT_REGION="ap-south-1", AWS_ACCESS_KEY_ID="test", AWS_SECRET_ACCESS_KEY="test")
    from moto import mock_aws

    mock = mock_aws()
    mock.start()
    import boto3

    from zerotray.aws import DynamoDb

    client = boto3.client("dynamodb")
    names = {t: f"test-{t}" for t in ("vendors", "vendor_sessions", "print_sessions", "idempotency", "applications")}
    keys = {
        "vendors": "sub",
        "vendor_sessions": "shop_session_id",
        "print_sessions": "session_id",
        "idempotency": "idempotency_pk",
        "applications": "application_id",
    }
    for t, name in names.items():
        spec = {
            "TableName": name,
            "BillingMode": "PAY_PER_REQUEST",
            "KeySchema": [{"AttributeName": keys[t], "KeyType": "HASH"}],
            "AttributeDefinitions": [{"AttributeName": keys[t], "AttributeType": "S"}],
        }
        if t == "print_sessions":
            spec["AttributeDefinitions"] += [
                {"AttributeName": a, "AttributeType": "S"} for a in ("gsi1pk", "gsi1sk", "gsi2pk", "gsi2sk")
            ]
            spec["GlobalSecondaryIndexes"] = [
                {
                    "IndexName": g,
                    "KeySchema": [
                        {"AttributeName": f"{g}pk", "KeyType": "HASH"},
                        {"AttributeName": f"{g}sk", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                }
                for g in ("gsi1", "gsi2")
            ]
        client.create_table(**spec)
    return DynamoDb(names), mock


@pytest.fixture(params=["local", "dynamodb"])
def env(request, tmp_path):
    mock = None
    if request.param == "local":
        db = JsonDb(tmp_path / "state.json")
    else:
        db, mock = moto_db()
    blobs = DiskBlobs(tmp_path / "blobs")
    sched = RecordingScheduler()
    zerotray = ZeroTray(db, blobs, sched, RecordingNotifier(), RecordingAccounts())
    db.put(VENDORS, {"sub": "sub-a", "vendor_account_id": "sharma-xerox", "shop_name": "Sharma Xerox"})
    db.put(VENDORS, {"sub": "sub-b", "vendor_account_id": "other-shop", "shop_name": "Other"})
    yield zerotray, blobs, sched
    if mock:
        mock.stop()


def pub() -> str:
    return base64.urlsafe_b64encode(b"\x04" + os.urandom(64)).rstrip(b"=").decode()


def b64u(n: int) -> str:
    return base64.urlsafe_b64encode(os.urandom(n)).rstrip(b"=").decode()


META = {"pages": 2, "copies": 1, "duplex": False, "color_mode": "bw", "privacy_mode": "full_blind"}


def upload(zerotray, blobs, created, data=b"x" * 64):
    sha = base64.b64encode(hashlib.sha256(data).digest()).decode()
    body = {"ciphertext_sha256": sha, "size": len(data), **META}
    post = zerotray.upload_url(created["customer_token"], created["session_id"], body)["upload"]
    assert blobs.accept_upload(post["fields"], data) is None
    return sha


def handoff_body(sha):
    return {"customer_pub": pub(), "hkdf_salt": b64u(16), "wrap_iv": b64u(12), "wrapped_dek": b64u(48), "ciphertext_sha256": sha}


def idem() -> str:
    return str(uuid.uuid4())
