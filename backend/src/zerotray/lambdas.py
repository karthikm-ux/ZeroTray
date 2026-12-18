import base64
import json
import os
import time
import traceback

from zerotray.aws import zerotray_from_env
from zerotray.router import dispatch

_zerotray = None


def zerotray():
    global _zerotray
    if _zerotray is None:
        _zerotray = zerotray_from_env()
    return _zerotray


def log(event: str, result: object, started: float, session_ref: str = "", **extra: object) -> None:
    print(
        json.dumps(
            {
                "event": event,
                "session_ref": session_ref,
                "result": result,
                "duration_ms": round((time.time() - started) * 1000),
                **extra,
            }
        )
    )


def api(event: dict, _context: object) -> dict:
    started = time.time()
    # API Gateway's id for this request. A failed request returns it, so a shop can quote it and the log line is found.
    request_id = event["requestContext"].get("requestId", "")
    http = event["requestContext"]["http"]
    claims = event["requestContext"].get("authorizer", {}).get("jwt", {}).get("claims", {})
    body = event.get("body")
    if body and event.get("isBase64Encoded"):
        body = base64.b64decode(body)
    path = event["rawPath"]
    parts = path.split("/")
    session_ref = parts[3][:8] if len(parts) > 3 else ""
    failure = {}
    try:
        if path == "/config":
            client_id = os.environ["USER_POOL_CLIENT_ID"]
            status, payload = 200, {"cognito": {"region": os.environ["AWS_REGION"], "client_id": client_id}}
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
    except Exception as e:  # noqa: BLE001 - any unexpected failure becomes a logged, quotable 500, never a bare crash
        status, payload = 500, {"error": "server_error", "request_id": request_id}
        failure = {"error": type(e).__name__, "trace": traceback.format_exc(limit=8)}
    log(event.get("routeKey", ""), "server_error" if failure else status, started, session_ref, request_id=request_id, **failure)
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json", "Cache-Control": "no-store", "X-Request-Id": request_id},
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
