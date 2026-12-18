# Security policy

ZeroTray handles identity documents, so we take reports seriously and thank anyone who reports a problem responsibly.

## Reporting a vulnerability

**Please don't open a public issue.** Use GitHub's private reporting instead: open the repository's **Security** tab
and click **Report a vulnerability**. Only the maintainers can see the report.

Please include what you found, how to reproduce it, and what an attacker could do with it. We aim to reply within
3 working days and to tell you when a fix is live. Please give us a reasonable time to fix it before you publish.

## What's in scope

- The relay API (`backend/`, deployed with `infra/template.yaml`)
- The customer website (`frontend/`)
- The ZeroTray shop app for Windows (`desktop/`), including its update process
- The ZFPV-1 encryption protocol (`frontend/src/crypto/`)

Especially valuable: anything that lets someone other than the chosen shop read a document, lets a shop print more
than the customer allowed, keeps a document after it should be deleted, or takes over a shop account.

## What's out of scope

- A shopkeeper photographing or copying printed pages. Paper can't be protected by software, and the threat model in
  the README says so.
- Attacks that need control of the customer's phone or the shop's PC.
- Denial-of-service testing against the live service. Please don't load-test it.
- Missing hardening headers or best practices with no demonstrated impact.

## How ZeroTray protects documents

Documents are encrypted on the customer's phone with a fresh key for each job, and only the shop app's one-time key
can open them. The relay stores only the encrypted file, and only for minutes. See sections 4 and 6 of the README
for the protocol and the honest threat model, and `docs/OPERATIONS.md` for how alarms, blocking and data restores work.

## Supported versions

Only the latest release of the shop app gets fixes. Installed apps update themselves within minutes of a release.
