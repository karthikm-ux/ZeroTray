# ZeroTray

The customer's phone encrypts the document with AES-256-GCM. The server only ever stores ciphertext. The shop's browser tab unwraps the key with a non-extractable RSA-OAEP private key, shows a blurred page, and prints a crisp copy with a watermark. After that, the ciphertext, the key and the app buffers are destroyed. The full design is in `Zero-Footprint_Print-Shop_Vault_SPEC.md` (kept outside this repo).

```
backend/src/vault/   service.py (state machine + rules), router.py, aws.py (DynamoDB/S3/Scheduler), local.py (disk stand-ins), lambdas.py
backend/src/         local_server.py (runs the same router locally), create_shop_aws.py (onboard a shop in AWS)
frontend/src/        crypto/ (aad.js is the single AAD source), pdf/, detect/, routes/, lib/
infra/template.yaml  SAM: KMS, S3 (+lifecycle, CORS), DynamoDB (+TTL, stream), Scheduler, HTTP API throttles, 2 Lambdas
samples/             fake-data PDF generator for demos
```

## Run locally (no AWS needed)

```bash
cd backend/src
python3 local_server.py --data ../.localdata create-shop SHOP_101 "Sharma Xerox"   # prints vendorSecret once
python3 local_server.py --data ../.localdata                                      # API on :8787

cd frontend && npm install && npm run dev                                         # app on :5173
```

- Shop PC: open `` and paste the vendor secret.
- Counter standee (QR code + shop code `PRINT-101`): `/standee?shop=SHOP_101`.
- Phone: open `/`, pick a PDF (`python3 samples/make_sample_pdf.py fake.pdf` makes one), then open `/u/SHOP_101`.

Testing from a real phone on the LAN: Web Crypto only works in a secure context, so plain `http://<lan-ip>` will not work. Use an HTTPS tunnel, or deploy.

## Tests

```bash
cd backend && uv run --group dev pytest && uv run --group dev ruff check .
cd frontend && npm test                                    # AAD, crypto round-trip/tamper, PII regex
VAULT_API=http://localhost:8787 VAULT_SECRET=<secret> npm test   # + HTTP e2e against a running server
npm run build && npx vite preview --port 4173 &
node e2e/ui.mjs http://localhost:4173 <secret> <shots-dir> ../samples/fake-aadhaar.pdf <data-dir>   # headless Chrome, full flow
```

`e2e/ui.mjs` needs a freshly onboarded shop, the local server running with `--data <data-dir>`, and Google Chrome installed.

## Deploy to AWS

```bash
sam build -t infra/template.yaml
sam deploy --guided --capabilities CAPABILITY_IAM --parameter-overrides AppOrigin=https://main.<id>.amplifyapp.com
cd backend/src && pip install boto3 && python3 create_shop_aws.py --shops-table <ShopsTable> --jobs-table <JobsTable> SHOP_101 "Sharma Xerox"
```

Amplify: connect the repo (it uses `amplify.yml`), set `VITE_API_BASE` to the stack's `ApiUrl`, and add a rewrite `</^[^.]+$|\.(?!(css|js|mjs|svg|png|webmanifest|json)$)([^.]+$)/>` → `/index.html` (200).

## Where this differs from the spec

- `POST /jobs/{id}/uploaded`: the customer confirms the upload, and the server checks the object exists before moving `created → uploaded`. The spec had no step for this transition.
- `POST /jobs/{id}/printed` (vendor): moves the job to `printing` and decrements `printsRemaining`, so the customer's status page can show both.
- `GET /jobs/{id}/status?shop=` and `POST /jobs/{id}/shred {shopId}`: the customer sends `shopId` (already stored on the phone). This avoids needing a GSI on `jobId`.
- `claim` on a job that is already `claimed`/`printing` resumes it with the same deadline, so the "kill the vendor tab" demo works. Only the authenticated shop can do this.
- There is one API Lambda (with a router) and one shred Lambda, instead of one Lambda per route.
- Encrypted plaintext is `u32 header length ‖ {"regions":…} ‖ PDF`. The blob is still `IV ‖ ciphertext ‖ tag`. Region boxes travel inside the ciphertext so Safe Preview can blur them.
- Blur works by downscaling then upscaling the canvas pixels instead of `ctx.filter`, so it works the same in every browser. Either way the canvas holds only blurred pixels.
- The print canvas is mounted right before `window.print()` from the Print button (or Ctrl/⌘+P) and destroyed on `afterprint`. If the browser's menu print is used instead, the page prints only a notice.
- Not built (cut in spec §15): Tesseract OCR, DigiLocker, Hindi strings.
