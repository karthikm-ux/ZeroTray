import argparse
import json
import secrets

import boto3


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create a Cognito vendor user and its vendor_account_id mapping; prints a one-time password"
    )
    parser.add_argument("--user-pool-id", required=True)
    parser.add_argument("--vendors-table", required=True)
    parser.add_argument("vendor_account_id")
    parser.add_argument("shop_name")
    parser.add_argument("username")
    args = parser.parse_args()

    cognito = boto3.client("cognito-idp")
    password = secrets.token_urlsafe(12) + "aA1!"
    user = cognito.admin_create_user(UserPoolId=args.user_pool_id, Username=args.username, MessageAction="SUPPRESS")
    cognito.admin_set_user_password(UserPoolId=args.user_pool_id, Username=args.username, Password=password, Permanent=True)
    sub = next(a["Value"] for a in user["User"]["Attributes"] if a["Name"] == "sub")
    table = boto3.resource("dynamodb").Table(args.vendors_table)
    table.put_item(
        Item={"sub": sub, "vendor_account_id": args.vendor_account_id, "shop_name": args.shop_name},
        ConditionExpression="attribute_not_exists(#k)",
        ExpressionAttributeNames={"#k": "sub"},
    )
    print(json.dumps({"username": args.username, "password": password, "vendor_account_id": args.vendor_account_id}, indent=2))


if __name__ == "__main__":
    main()
