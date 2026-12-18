# Running ZeroTray: operations guide

What to do when something goes wrong in the live service, and how to do the routine jobs safely.
Commands run from the repo root unless they say otherwise. AWS Region: **ap-southeast-2**. Stack name: **zerotray**.

## Alarms

Alarm emails go to the address set with `ALERT_EMAIL=... ./infra/deploy.sh backend`. Every log line is JSON in the
CloudWatch log group `/zerotray` and carries `event`, `result`, `duration_ms` and, for API calls, `request_id`.
No log line contains a document, a key, a customer token or a pre-signed link.

| Alarm | Means | What to do |
| :--- | :--- | :--- |
| `zerotray-api-server-errors` | The API answered with server errors (5xx) 5+ times in 5 minutes | In Logs Insights on `/zerotray`, run `filter result = "server_error" \| sort @timestamp desc`. Each line has the error name and a short trace. If a shop quoted a reference, search for it: it is the `request_id`. |
| `zerotray-api-function-errors` | An API function crashed or timed out 3+ times in 5 minutes | Search `/zerotray` for `Task timed out` or `server_error`. Timeouts usually mean DynamoDB, S3 or Cognito was slow; check the AWS Health Dashboard. |
| `zerotray-deletion-not-started` | A job's deletion timer couldn't run | The 6-hourly sweep retries it, and S3 deletes any leftover file after 1 day. The message in the deletion dead-letter queue (SQS) says which job. |
| `zerotray-deletion-failed` / `zerotray-cleanup-failed` | The deletion or sweep function failed | Check its log lines in `/zerotray`. The S3 1-day expiry is the last backstop, so no file is kept for long. |

An alarm also emails you when it returns to normal.

## Shops

```bash
cd backend
uv run --extra aws python src/onboard_vendor_aws.py list                 # every signup
uv run --extra aws python src/onboard_vendor_aws.py disable <shop id>    # block a shop
uv run --extra aws python src/onboard_vendor_aws.py enable <shop id>     # unblock it
```

**Blocking takes effect at once.** The relay refuses the shop's very next request, and its open app is signed out.
Its sign-in can't be renewed, and each sign-in lasts only 1 hour, so even a copied login token stops working within the hour.

**A shop forgot its password:** it clicks **Forgot password?** in the app and gets a code by email. Nothing for you to do.
**A shop's temporary password expired:** it registers again with the same email and gets a new one (at most once a day).

## Restoring data

The shops table and the signups table can be restored to any second of the last 35 days (point-in-time recovery),
and they can't be deleted while deletion protection is on. The job tables are deliberately not backed up, because a
backup would keep job records that ZeroTray promises to delete. The shop login pool (Cognito) is also protected
from deletion.

To undo a bad change to the shops table:
1. In the DynamoDB console, open the shops table → **Backups** → **Restore to point in time**. Pick a time just before
   the mistake and restore to a **new** table name. Restoring never overwrites the live table.
2. Compare the two tables and copy back only the rows you need, for example with `aws dynamodb get-item` / `put-item`.
3. Delete the restored copy when you're done. It's billed while it exists.

## Releases

| What | Command | Notes |
| :--- | :--- | :--- |
| Backend | `./infra/deploy.sh backend` | Shows the change set and asks before applying |
| Website | `./infra/deploy.sh web` | Retries the Amplify upload once if it fails |
| Shop app | `cd desktop && npm version <next> --no-git-tag-version`, then `./infra/deploy.sh shop` | The only way to release it: it publishes the map files that keep updates to about 1 MB |

**When a release changes how the app and the backend talk to each other, release the shop app first.** Wait until
shops have updated, then deploy the backend. For example, apps from before 0.3.0 can't renew a sign-in, so with
1-hour sign-ins they are signed out every hour until they update.

**Rolling back the shop app:** don't republish an old version number. Fix forward with the next version number
instead: installed apps only move to a higher version. With CloudFront switched on, the previous installer also stays in the
download bucket, if you need to give it to a shop by hand.

**Rolling back the backend:** check out the last good commit and run `./infra/deploy.sh backend`. The tables and the
login pool are kept across deploys.

## Test environment

A separate copy of the whole backend and website, for trying a release before shops see it. It shares nothing with
the live service: its own database, storage, shop logins and website address.

```bash
STACK=zerotray-test ./infra/deploy.sh backend   # first run creates it; later runs update it
STACK=zerotray-test ./infra/deploy.sh web
```

- **Shop app:** `deploy.sh shop` refuses on a test stack, because a test build would install over the real ZeroTray.
  Run the app from source instead (`cd desktop && npm start`): development builds let you set the relay and website
  addresses under **Connection** on the sign-in screen. The refusal message prints both addresses.
- **Shop logins:** sign up on the test website, or create one with
  `uv run --extra aws python src/onboard_vendor_aws.py --stack zerotray-test create test-shop "Test Shop" tester`.
- **Cost:** close to nothing while idle (pay-per-request tables and functions), plus about US$1 a month for its
  encryption key.
- **Removing it:** its shops table, signups table and login pool are protected like the live ones. Turn off deletion
  protection on those three in the console, delete the stack, then delete the three retained resources by hand.

## Every pull request

GitHub Actions (`.github/workflows/tests.yml`) runs the backend, website and shop app tests, the backend style
checks, and the AWS template checker. It publishes nothing and uses no secrets.
