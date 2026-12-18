import argparse
import json
import secrets

import boto3
from boto3.dynamodb.conditions import Attr

cognito = boto3.client("cognito-idp")
dynamodb = boto3.resource("dynamodb")


def stack_outputs(stack: str) -> dict[str, str]:
    found = boto3.client("cloudformation").describe_stacks(StackName=stack)["Stacks"][0]["Outputs"]
    return {o["OutputKey"]: o["OutputValue"] for o in found}


def sub_of(attributes: list[dict]) -> str:
    return next(a["Value"] for a in attributes if a["Name"] == "sub")


def add_vendor(table: str, sub: str, vendor_account_id: str, shop_name: str) -> None:
    dynamodb.Table(table).put_item(Item={"sub": sub, "vendor_account_id": vendor_account_id, "shop_name": shop_name})


def create(out: dict, args: argparse.Namespace) -> None:
    pool, password = out["UserPoolId"], secrets.token_urlsafe(12) + "aA1!"
    user = cognito.admin_create_user(UserPoolId=pool, Username=args.username, MessageAction="SUPPRESS")["User"]
    cognito.admin_set_user_password(UserPoolId=pool, Username=args.username, Password=password, Permanent=True)
    add_vendor(out["VendorsTable"], sub_of(user["Attributes"]), args.vendor_account_id, args.shop_name)
    print(json.dumps({"username": args.username, "password": password, "vendor_account_id": args.vendor_account_id}, indent=2))


def signups(out: dict, _args: argparse.Namespace) -> None:
    table = dynamodb.Table(out["ApplicationsTable"])
    rows = [a for a in table.scan()["Items"] if "status" in a]
    for a in sorted(rows, key=lambda a: a["created_at"]):
        print(f"{a['created_at']}  {a['status']:<7} {a.get('vendor_account_id', '-')}")
        print(f"  {a['shop_name']}, {a['address']}\n  {a['owner_name']}, {a['email']}, {a['phone']}")


def find_vendor(out: dict, vendor_account_id: str) -> dict:
    table = dynamodb.Table(out["VendorsTable"])
    found = table.scan(FilterExpression=Attr("vendor_account_id").eq(vendor_account_id))["Items"]
    if not found:
        raise SystemExit(f"No shop has the ID {vendor_account_id}")
    return found[0]


def login_of(pool: str, sub: str) -> str:
    users = cognito.list_users(UserPoolId=pool, Filter=f'sub = "{sub}"')["Users"]
    if not users:
        raise SystemExit("That shop has no login")
    return users[0]["Username"]


def disable(out: dict, args: argparse.Namespace) -> None:
    vendor = find_vendor(out, args.vendor_account_id)
    dynamodb.Table(out["VendorsTable"]).update_item(
        Key={"sub": vendor["sub"]}, UpdateExpression="SET disabled = :t", ExpressionAttributeValues={":t": True}
    )
    username = login_of(out["UserPoolId"], vendor["sub"])
    cognito.admin_disable_user(UserPoolId=out["UserPoolId"], Username=username)
    cognito.admin_user_global_sign_out(UserPoolId=out["UserPoolId"], Username=username)
    print(f"Blocked {vendor['shop_name']}: it can no longer sign in, and its open app was cut off.")


def enable(out: dict, args: argparse.Namespace) -> None:
    vendor = find_vendor(out, args.vendor_account_id)
    dynamodb.Table(out["VendorsTable"]).update_item(Key={"sub": vendor["sub"]}, UpdateExpression="REMOVE disabled")
    cognito.admin_enable_user(UserPoolId=out["UserPoolId"], Username=login_of(out["UserPoolId"], vendor["sub"]))
    print(f"Unblocked {vendor['shop_name']}.")


def main() -> None:
    parser = argparse.ArgumentParser(description="See shop signups, block or unblock a shop, or create a shop login yourself")
    parser.add_argument("--stack", default="zerotray")
    commands = parser.add_subparsers(required=True)
    commands.add_parser("list", help="list shop signups").set_defaults(run=signups)
    for name, run, text in (("disable", disable, "block a shop at once"), ("enable", enable, "unblock a shop")):
        command = commands.add_parser(name, help=text)
        command.add_argument("vendor_account_id")
        command.set_defaults(run=run)
    creating = commands.add_parser("create", help="create a shop without an application and print its password")
    creating.add_argument("vendor_account_id")
    creating.add_argument("shop_name")
    creating.add_argument("username")
    creating.set_defaults(run=create)
    args = parser.parse_args()
    args.run(stack_outputs(args.stack), args)


if __name__ == "__main__":
    main()
