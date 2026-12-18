import json
import re
from pathlib import Path

from zerotray import lambdas
from zerotray.router import ROUTES, needs_sign_in

TEMPLATE = (Path(__file__).parents[2] / "infra/template.yaml").read_text()
SAMPLE = {"{id}": "0b1c2d3e-0000-4000-8000-000000000000", "{code}": "ABC-123"}


def deployed_routes() -> list[tuple[str, str, bool]]:
    found = re.findall(r'Type: HttpApi, Properties: \{.*?Method: (\w+), Path: "?([^\s",]+)"?(.*)', TEMPLATE)
    return [(method, path, "CognitoJwt" in rest) for method, path, rest in found]


def request(method: str, path: str) -> dict:
    return {"rawPath": path, "routeKey": f"{method} {path}", "requestContext": {"http": {"method": method}}}


def test_every_backend_route_is_deployed_and_only_shop_routes_need_sign_in():
    deployed = deployed_routes()
    concrete = [(m, re.sub(r"\{\w+\}", lambda p: SAMPLE[p[0]], path)) for m, path, _ in deployed]
    missing = [(m, p.pattern) for m, p, _ in ROUTES if not any(m == dm and p.match(path) for dm, path in concrete)]
    assert missing == []
    assert len(deployed) == len(ROUTES) + 1
    assert [path for _, path, auth in deployed if auth != needs_sign_in(path)] == []


def test_config_tells_the_shop_app_where_to_sign_in(monkeypatch):
    monkeypatch.setenv("AWS_REGION", "ap-southeast-2")
    monkeypatch.setenv("USER_POOL_CLIENT_ID", "client123")
    response = lambdas.api(request("GET", "/config"), None)
    assert response["statusCode"] == 200
    assert json.loads(response["body"]) == {"cognito": {"region": "ap-southeast-2", "client_id": "client123"}}


def test_shop_code_lookup_works_through_lambda(env, monkeypatch):
    from conftest import pub

    zerotray, _, _ = env
    monkeypatch.setattr(lambdas, "_zerotray", zerotray)
    qr = zerotray.open_qr("sub-a", {"vendor_pub": pub()})
    found = lambdas.api(request("GET", f"/codes/{qr['pairing_tag']}"), None)
    assert found["statusCode"] == 200
    assert json.loads(found["body"])["shop_session_id"] == qr["shop_session_id"]
    assert lambdas.api(request("GET", "/codes/ZZZ-ZZZ"), None)["statusCode"] == 404


SHOP = {
    "shop_name": "Anna Prints",
    "owner_name": "Anna",
    "email": "Anna@Example.com",
    "phone": "+91 98765 43210",
    "address": "Pune",
}


def apply(body: dict) -> tuple[int, dict]:
    response = lambdas.api({**request("POST", "/vendor/apply"), "body": json.dumps(body)}, None)
    return response["statusCode"], json.loads(response["body"])


def test_a_shop_signs_up_without_signing_in_and_gets_one_invite(env, monkeypatch):
    zerotray, _, _ = env
    monkeypatch.setattr(lambdas, "_zerotray", zerotray)
    status, received = apply(SHOP)
    assert (status, received["status"]) == (201, "RECEIVED")
    saved = zerotray.db.get("applications", {"application_id": received["application_id"]})
    assert (saved["email"], saved["status"]) == ("anna@example.com", "ACTIVE")
    sub = zerotray.accounts.users["anna@example.com"]["sub"]
    assert zerotray.db.get("vendors", {"sub": sub})["vendor_account_id"] == saved["vendor_account_id"]
    assert apply({**SHOP, "shop_name": "Someone else"}) == (201, received)
    assert zerotray.db.get("applications", {"application_id": received["application_id"]}) == saved
    assert zerotray.accounts.sent == [("invite", "anna@example.com")]
    assert len(zerotray.notifier) == 1
    assert SHOP["phone"] not in zerotray.notifier[0][1] and SHOP["email"] not in zerotray.notifier[0][1]


def test_bad_applications_are_refused(env, monkeypatch):
    zerotray, _, _ = env
    monkeypatch.setattr(lambdas, "_zerotray", zerotray)
    bad = {"shop_name": "", "owner_name": 5, "email": "not-an-email", "phone": "call me", "address": "Pune\nSubject: spam"}
    for field, value in bad.items():
        assert apply({**SHOP, field: value}) == (400, {"error": f"invalid_{field}"})
    assert zerotray.notifier == []
    assert zerotray.accounts.sent == []


def test_an_unexpected_failure_is_logged_and_returns_a_quotable_reference(env, monkeypatch, capsys):
    zerotray, _, _ = env

    def broken(*_args):
        raise RuntimeError("DynamoDB is down")

    monkeypatch.setattr(zerotray, "lookup_code", broken)
    monkeypatch.setattr(lambdas, "_zerotray", zerotray)
    event = request("GET", "/codes/ABC-123")
    event["requestContext"]["requestId"] = "Abc123xyz="
    response = lambdas.api(event, None)
    assert response["statusCode"] == 500
    assert json.loads(response["body"]) == {"error": "server_error", "request_id": "Abc123xyz="}
    assert response["headers"]["X-Request-Id"] == "Abc123xyz="
    line = json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert line["result"] == "server_error" and line["request_id"] == "Abc123xyz=" and line["error"] == "RuntimeError"
    assert "DynamoDB is down" in line["trace"]
