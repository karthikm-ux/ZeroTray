import base64
import json
import os
from datetime import UTC, datetime
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from boto3.dynamodb.types import TypeSerializer
from botocore.config import Config
from botocore.exceptions import ClientError

from zerotray.model import KEYS, ConditionFailed
from zerotray.service import ZeroTray

serializer = TypeSerializer()


def plain(item: dict | None) -> dict | None:
    if item is None:
        return None
    return {k: int(v) if isinstance(v, Decimal) else v for k, v in item.items()}


def av(value: object) -> dict:
    return serializer.serialize(value)


def update_item(table_name: str, table: str, op: dict) -> dict:
    names: dict[str, str] = {}
    values: dict[str, dict] = {}
    conds = ["attribute_exists(#k)"]
    names["#k"] = KEYS[table]
    for i, (attr, allowed) in enumerate(op["expect"].items()):
        names[f"#e{i}"] = attr
        placeholders = []
        for j, v in enumerate(allowed):
            values[f":e{i}_{j}"] = av(v)
            placeholders.append(f":e{i}_{j}")
        conds.append(f"#e{i} IN ({', '.join(placeholders)})")
    for i, (attr, bound) in enumerate(op["expect_gt"].items()):
        names[f"#g{i}"] = attr
        values[f":g{i}"] = av(bound)
        conds.append(f"#g{i} > :g{i}")
    sets = []
    for i, (attr, v) in enumerate(op["set"].items()):
        names[f"#s{i}"] = attr
        values[f":s{i}"] = av(v)
        sets.append(f"#s{i} = :s{i}")
    removes = []
    for i, attr in enumerate(op["remove"]):
        if attr in op["set"]:
            continue
        names[f"#r{i}"] = attr
        removes.append(f"#r{i}")
    expr = "SET " + ", ".join(sets)
    if removes:
        expr += " REMOVE " + ", ".join(removes)
    return {
        "Update": {
            "TableName": table_name,
            "Key": {KEYS[table]: av(op["key"])},
            "UpdateExpression": expr,
            "ConditionExpression": " AND ".join(conds),
            "ExpressionAttributeNames": names,
            "ExpressionAttributeValues": values,
        }
    }


class DynamoDb:
    def __init__(self, table_names: dict[str, str]):
        self.names = table_names
        ddb = boto3.resource("dynamodb")
        self.tables = {t: ddb.Table(n) for t, n in table_names.items()}
        self.client = boto3.client("dynamodb")

    def get(self, table: str, key: dict) -> dict | None:
        return plain(self.tables[table].get_item(Key=key, ConsistentRead=True).get("Item"))

    def put(self, table: str, item: dict) -> None:
        self.tables[table].put_item(Item=item)

    def transact(self, ops: list[dict]) -> None:
        items = []
        for op in ops:
            if op["op"] == "put_new":
                items.append(
                    {
                        "Put": {
                            "TableName": self.names[op["table"]],
                            "Item": {k: av(v) for k, v in op["item"].items()},
                            "ConditionExpression": "attribute_not_exists(#k)",
                            "ExpressionAttributeNames": {"#k": KEYS[op["table"]]},
                        }
                    }
                )
            else:
                items.append(update_item(self.names[op["table"]], op["table"], op))
        try:
            self.client.transact_write_items(TransactItems=items)
        except ClientError as e:
            if e.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            reasons = e.response.get("CancellationReasons", [])
            failed = next((i for i, r in enumerate(reasons) if r.get("Code") == "ConditionalCheckFailed"), None)
            if failed is None:
                raise
            raise ConditionFailed(failed) from None

    def query_queue(self, gsi1pk: str, limit: int, cursor: str | None) -> tuple[list[dict], str | None]:
        kwargs = {"IndexName": "gsi1", "KeyConditionExpression": Key("gsi1pk").eq(gsi1pk), "Limit": limit}
        if cursor:
            kwargs["ExclusiveStartKey"] = json.loads(base64.urlsafe_b64decode(cursor))
        resp = self.tables["print_sessions"].query(**kwargs)
        last = resp.get("LastEvaluatedKey")
        nxt = base64.urlsafe_b64encode(json.dumps(last).encode()).decode() if last else None
        return [plain(i) for i in resp.get("Items", [])], nxt

    def query_overdue(self, gsi2pk: str, before_epoch: int) -> list[dict]:
        cond = Key("gsi2pk").eq(gsi2pk) & Key("gsi2sk").lt(f"{before_epoch:010d}")
        items, kwargs = [], {"IndexName": "gsi2", "KeyConditionExpression": cond}
        while True:
            resp = self.tables["print_sessions"].query(**kwargs)
            items += [plain(i) for i in resp.get("Items", [])]
            if "LastEvaluatedKey" not in resp:
                return items
            kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


class S3Blobs:
    def __init__(self, bucket: str):
        self.bucket = bucket
        region = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION")
        self.s3 = boto3.client(
            "s3",
            region_name=region,
            endpoint_url=f"https://s3.{region}.amazonaws.com",
            config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
        )

    def presign_post(self, key: str, sha256_b64: str, size: int, expires_in: int) -> dict:
        fields = {
            "Content-Type": "application/octet-stream",
            "Cache-Control": "no-store",
            "x-amz-checksum-algorithm": "SHA256",
            "x-amz-checksum-sha256": sha256_b64,
        }
        conditions = [{k: v} for k, v in fields.items()] + [["content-length-range", size, size]]
        return self.s3.generate_presigned_post(self.bucket, key, Fields=fields, Conditions=conditions, ExpiresIn=expires_in)

    def presign_get(self, key: str, expires_in: int) -> str:
        return self.s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key, "ResponseCacheControl": "no-store"},
            ExpiresIn=expires_in,
        )

    def head_sha256(self, key: str) -> str | None:
        try:
            resp = self.s3.head_object(Bucket=self.bucket, Key=key, ChecksumMode="ENABLED")
        except ClientError as e:
            if e.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
                return None
            raise
        return resp.get("ChecksumSHA256")

    def delete(self, key: str) -> None:
        self.s3.delete_object(Bucket=self.bucket, Key=key)


class EventBridgeScheduler:
    def __init__(self, role_arn: str, target_arn: str, group: str, dlq_arn: str):
        self.role_arn = role_arn
        self.target_arn = target_arn
        self.group = group
        self.dlq_arn = dlq_arn
        self.client = boto3.client("scheduler")

    def schedule(self, name: str, at_epoch: int, session_id: str) -> None:
        at = datetime.fromtimestamp(at_epoch, UTC).strftime("%Y-%m-%dT%H:%M:%S")
        self.client.create_schedule(
            Name=name,
            GroupName=self.group,
            ScheduleExpression=f"at({at})",
            ScheduleExpressionTimezone="UTC",
            FlexibleTimeWindow={"Mode": "OFF"},
            ActionAfterCompletion="DELETE",
            Target={
                "Arn": self.target_arn,
                "RoleArn": self.role_arn,
                "Input": json.dumps({"session_id": session_id}),
                "RetryPolicy": {"MaximumRetryAttempts": 10, "MaximumEventAgeInSeconds": 3600},
                "DeadLetterConfig": {"Arn": self.dlq_arn},
            },
        )

    def cancel(self, name: str) -> None:
        try:
            self.client.delete_schedule(Name=name, GroupName=self.group)
        except ClientError as e:
            if e.response["Error"]["Code"] != "ResourceNotFoundException":
                raise


class CognitoAccounts:
    """Shop logins. The pool only allows admin-created users, so this is the only way an account comes to exist."""

    def __init__(self, pool_id: str):
        self.pool_id = pool_id
        self.client = boto3.client("cognito-idp")

    def invite(self, email: str, shop_name: str) -> str:
        try:
            user = self.client.admin_create_user(
                UserPoolId=self.pool_id,
                Username=email,
                UserAttributes=[
                    {"Name": "email", "Value": email},
                    {"Name": "email_verified", "Value": "true"},
                    {"Name": "name", "Value": shop_name},
                ],
                DesiredDeliveryMediums=["EMAIL"],
            )["User"]
            attributes = user["Attributes"]
        except self.client.exceptions.UsernameExistsException:
            attributes = self.client.admin_get_user(UserPoolId=self.pool_id, Username=email)["UserAttributes"]
        return next(a["Value"] for a in attributes if a["Name"] == "sub")

    def resend_invite(self, email: str) -> bool:
        try:
            user = self.client.admin_get_user(UserPoolId=self.pool_id, Username=email)
        except self.client.exceptions.UserNotFoundException:
            return False
        if user["UserStatus"] != "FORCE_CHANGE_PASSWORD":
            return False
        self.client.admin_create_user(
            UserPoolId=self.pool_id, Username=email, MessageAction="RESEND", DesiredDeliveryMediums=["EMAIL"]
        )
        return True


class SnsNotifier:
    def __init__(self, topic_arn: str):
        self.topic_arn = topic_arn
        self.client = boto3.client("sns")

    def notify(self, subject: str, message: str) -> None:
        self.client.publish(TopicArn=self.topic_arn, Subject=subject, Message=message)


def zerotray_from_env() -> ZeroTray:
    env = os.environ
    tables = {
        "vendors": env["VENDORS_TABLE"],
        "vendor_sessions": env["VENDOR_SESSIONS_TABLE"],
        "print_sessions": env["PRINT_SESSIONS_TABLE"],
        "idempotency": env["IDEMPOTENCY_TABLE"],
        "applications": env["APPLICATIONS_TABLE"],
    }
    scheduler = EventBridgeScheduler(
        env["SCHEDULER_ROLE_ARN"], env["SHRED_LAMBDA_ARN"], env["SCHEDULE_GROUP"], env["SCHEDULER_DLQ_ARN"]
    )
    return ZeroTray(
        DynamoDb(tables),
        S3Blobs(env["BLOB_BUCKET"]),
        scheduler,
        SnsNotifier(env["ADMIN_TOPIC_ARN"]),
        CognitoAccounts(env["USER_POOL_ID"]),
    )
