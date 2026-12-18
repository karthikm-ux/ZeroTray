import base64
import json
import os
import time

from zerotray.aws import zerotray_from_env
from zerotray.router import dispatch

_zerotray = None


def zerotray():
    global _zerotray
    if _zerotray is None:
        _zerotray = zerotray_from_env()
    return _zerotray


def log(event: str, result: object, started: float, session_ref: str = "") -> None:
    print(
        json.dumps(
            {"event": event, "session_ref": session_ref, "result": result, "duration_ms": round((time.time() - started) * 1000)}
        )
    )


def api(event: dict, _context: object) -> dict:
    started = time.time()
    http = event["requestContext"]["http"]
    claims = event["requestContext"].get("authorizer", {}).get("jwt", {}).get("claims", {})
    body = event.get("body")
    if body and event.get("isBase64Encoded"):
        body = base64.b64decode(body)
    path = event["rawPath"]
    if path == "/config":
        status, payload = 200, {"cognito": {"region": os.environ["AWS_REGION"], "client_id": os.environ["USER_POOL_CLIENT_ID"]}}
    else:
        status, payload = dispatch(
            zerotray(),
            http["method"],
            path,
            event.get("headers") or {},
            body,
            event.get("queryStringParameters") or {},
            claims.get("sub"),
            http.get("sourceIp"),
        )
    parts = path.split("/")
    log(event.get("routeKey", ""), status, started, parts[3][:8] if len(parts) > 3 else "")
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
        "body": json.dumps(payload),
    }


def shred(event: dict, _context: object) -> dict:
    started = time.time()
    result = zerotray().expire(event["session_id"])
    log("scheduled_expire", result["status"], started, event["session_id"][:8])
    return result


def reconcile(_event: dict, _context: object) -> dict:
    started = time.time()
    done = zerotray().reconcile()
    log("reconcile", done, started)
    return {"reconciled": done}
