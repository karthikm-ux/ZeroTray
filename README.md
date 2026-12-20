<p align="center">
  <img src="frontend/public/logo.png" alt="ZeroTray logo" width="120" height="120">
</p>

# ZeroTray

[![AWS Serverless](https://img.shields.io/badge/AWS-Serverless-FF9900?style=flat-square&logo=amazon-aws&logoColor=white)](https://aws.amazon.com/)
[![Security: Zero-Knowledge](https://img.shields.io/badge/Security-Zero--Knowledge-0F172A?style=flat-square&logo=lock&logoColor=white)](#4-cryptographic-protocol-zfpv-1)
[![Crypto: ECDH P-256 | AES-256-GCM](https://img.shields.io/badge/Crypto-ECDH%20P--256%20%7C%20AES--256--GCM-10B981?style=flat-square)](#4-cryptographic-protocol-zfpv-1)
[![AWS Winter Hacks 2026](https://img.shields.io/badge/Hackathon-AWS%20Winter%20Hacks%202026-2563EB?style=flat-square)](https://www.wemakedevs.org/aws/winter)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

> **Zero-knowledge, browser-based cloud printing infrastructure on AWS.**  
> Print sensitive documents at any public print shop, cybercafé, or hotel desk without leaving permanent digital copies behind—100% web-based, zero app installs, zero plaintext exposure to the cloud.

---

## 🔗 Live Links & Demo
* **Demo Video (< 3 mins):** `[Add YouTube Public/Unlisted Link]`
* **Website:** https://app.d2xachgmt7czvx.amplifyapp.com
* **Shop app (Windows):** [Download ZeroTray-Setup.exe](https://downloads.d2xachgmt7czvx.amplifyapp.com/ZeroTray-Setup.exe). Installed apps update themselves

---

## 📑 Table of Contents
1. [Executive Summary & Problem Statement](#1-executive-summary--problem-statement)
2. [Tech Stack & Architectural Decisions](#2-tech-stack--architectural-decisions)
3. [System Architecture & Diagrams](#3-system-architecture--diagrams)
4. [Cryptographic Protocol (`ZFPV-1`)](#4-cryptographic-protocol-zfpv-1)
5. [API Contract & Least-Privilege IAM Matrix](#5-api-contract--least-privilege-iam-matrix)
6. [Honest Threat Model & Security Boundaries](#6-honest-threat-model--security-boundaries)
7. [Repository Structure](#7-repository-structure)
8. [Team Ownership & Execution Phases (Dec 17–20)](#8-team-ownership--execution-phases-dec-1720)
9. [Local Development & Environment Setup](#9-local-development--environment-setup)
10. [Git Workflow, Code Standards & Testing Gate](#10-git-workflow-code-standards--testing-gate)
11. [Hackathon Compliance (AI Disclosure, Credits & Licences)](#11-hackathon-compliance-ai-disclosure-credits--licences)

---

## 1. Executive Summary & Problem Statement

### The Problem
Across public print shops, cybercafés, and hotel front desks, printing a sensitive document (ID proofs, passports, bank statements, travel tickets, exam hall tickets) requires sending the raw PDF via WhatsApp Web, email, or USB. Once printed, the file persists indefinitely in the shop PC's `Downloads` folder and WhatsApp Web history.

### The Engineering Solution
**ZeroTray** is a general-purpose, zero-knowledge web printing platform usable by anyone, anywhere, year-round:
* **Zero Cloud Plaintext:** Documents and metadata are encrypted client-side (`AES-256-GCM`) before upload. AWS only ever handles ciphertext, ephemeral public keys, wrapped DEKs, and non-identifying operational metadata.
* **Single-Use Out-of-Band Pairing:** Authenticated vendors display a 2-minute dynamic screen QR (`ECDH P-256`) alongside an external visual `pairing_tag`.
* **Immediate Cloud Deletion:** Once the vendor's browser fetches the ciphertext into RAM, the S3 object is deleted within seconds (`confirm-fetch`), backed by EventBridge Scheduler, a 15-minute Reconciliation Lambda, and a 24-hour S3 Lifecycle floor.
* **Forensic Accountability:** Every printed page carries a diagonal purpose-bound watermark (`FOR TRAVEL ID ONLY • #42 • 17-DEC-2026 14:22`) to deter physical camera capture.

---

## 2. Tech Stack & Architectural Decisions

> Sections 2 to 5 describe the planned AWS version. The current build runs without AWS and replaces the `/print` web page with a desktop app: see [section 9](#9-local-development--environment-setup) and [section 12](#12-implementation-notes).

| Layer | Technology | Version / Config | Architectural Rationale |
| :--- | :--- | :--- | :--- |
| **Frontend SPA / PWA** | React + Vite + Tailwind CSS | Node 20+, React 18 | Single codebase serving Customer (`/`) and Vendor (`/print`). Static-only Service Worker (never caches `/sessions/*` or S3 URLs). |
| **Client Cryptography** | Native Web Crypto API | `ECDH P-256`, `HKDF-SHA256`, `AES-256-GCM` | Zero third-party crypto dependencies; hardware-accelerated; non-extractable private keys. |
| **PDF Rendering** | Mozilla `PDF.js` (Locally Bundled) | Dedicated Web Worker | No CDN supply-chain risk; `isEvalSupported: false`, `enableScripting: false`; single-page memory budgeting. |
| **Hosting & Edge** | AWS Amplify | HTTPS / HSTS + Strict CSP | Explicit `connect-src` origins (API GW, Cognito, S3); `object-src 'none'; frame-ancestors 'none'`. |
| **Authentication** | Amazon Cognito | JWT Authorizer (HTTP API) | Maps `Cognito sub → vendor_account_id → authorized shop` server-side on every vendor call. |
| **API & Compute** | API Gateway (HTTP API) + AWS Lambda | Python 3.12 (Boto3), AWS SAM | Single-responsibility, idempotent Lambdas with per-function least-privilege IAM roles. |
| **Encrypted Storage** | Amazon S3 + AWS KMS | Pre-signed POST (1B–10MB), SSE-KMS | Versioning **OFF**, Public Access **BLOCKED**, TLS-only policy, native `x-amz-checksum-sha256` validation. |
| **State & Concurrency** | Amazon DynamoDB | On-Demand + `TransactWriteItems` | Atomic single-use QR consumption + atomic idempotency; Dual-GSI design (Queue + Expiry) with zero table scans. |
| **Async Cleanup** | EventBridge Scheduler + Cron Lambda | 3-min Claim Timer + 15-min Sweep | Fast-path server-side expiry + reconciliation safety net querying `GSI2` (`expires_at < now`). |

---

## 3. System Architecture & Diagrams

### 3.1 High-Level AWS Architecture
```mermaid
flowchart TB
    subgraph Client_Customer ["Customer Device (ZeroTray PWA - /)"]
        C_UI["React PWA + QR Scanner"]
        C_CRYPTO["Web Crypto Engine<br/>(ZFPV-1, AES-256-GCM, ECDH P-256)"]
    end

    subgraph Client_Vendor ["Print-Shop PC (ZeroTray Vendor Portal - /print)"]
        V_UI["React Vendor Portal<br/>(Dynamic QR + External Pairing Tag)"]
        V_CRYPTO["Web Crypto Engine<br/>(Ephemeral RAM Keys, SHA-256 Check)"]
        V_PDF["Isolated PDF.js Web Worker<br/>(Single-Page Budget + Forensic Watermark)"]
    end

    subgraph AWS_Edge ["AWS Hosting & Edge"]
        AMPLIFY["AWS Amplify (HTTPS/HSTS + Strict CSP)"]
        COGNITO["Amazon Cognito (Vendor JWT Auth)"]
        APIGW["API Gateway HTTP API (JWT Auth + Throttling)"]
    end

    subgraph AWS_Compute ["AWS Serverless Compute (Python 3.12)"]
        L_VSESS["vendor-sessions"]
        L_JOBS["vendor-jobs"]
        L_CSESS["create-session"]
        L_HANDOFF["handoff"]
        L_CLAIM["claim / reject"]
        L_SHRED["confirm-fetch / shred"]
        L_RECON["reconcile-overdue (15m Cron)"]
        EB["EventBridge Scheduler (3m Timeout + DLQ)"]
    end

    subgraph AWS_Data ["AWS Storage & State"]
        S3[("Amazon S3 (SSE-KMS, Versioning OFF,<br/>Pre-signed POST/GET, 24h Lifecycle)")]
        KMS["AWS KMS (CMK)"]
        DDB[("Amazon DynamoDB<br/>VendorSessions | PrintSessions<br/>GSI1: Queue | GSI2: Expiry<br/>IdempotencyRecords")]
    end

    AMPLIFY -.->|"Serves SPA"| C_UI & V_UI
    V_UI -->|"Login"| COGNITO
    V_UI & C_UI -->|"REST / JSON"| APIGW
    C_CRYPTO -->|"Direct Pre-signed POST<br/>(1B-10MB + SHA-256)"| S3
    S3 -->|"Direct Pre-signed GET (30s)"| V_CRYPTO
    APIGW --> L_VSESS & L_JOBS & L_CSESS & L_HANDOFF & L_CLAIM & L_SHRED
    L_VSESS & L_JOBS & L_CSESS & L_HANDOFF & L_CLAIM & L_SHRED --> DDB
    L_CSESS & L_HANDOFF & L_CLAIM & L_SHRED --> S3
    S3 --- KMS
    L_CLAIM -->|"Schedule 3m"| EB -->|"Invoke"| L_SHRED
    L_RECON -->|"Query GSI2"| DDB
    L_RECON -->|"Delete Overdue"| S3
```

### 3.2 End-to-End Sequence Diagram
```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer (ZeroTray PWA)
    participant S3 as Amazon S3 (SSE-KMS)
    participant API as API Gateway + Lambdas
    participant DDB as DynamoDB
    actor Vendor as Vendor (/print)

    Vendor->>Vendor: Generate ephemeral ECDH P-256 keypair (RAM)
    Vendor->>API: POST /vendor/sessions (Cognito JWT, vendor_pub_raw)
    API->>DDB: Cancel prior ACTIVE QRs & unclaimed HANDED_OFF jobs
    API->>DDB: Put VendorSession (ACTIVE, 2m TTL)
    API-->>Vendor: 200 OK (shop_session_id, pairing_tag)

    Customer->>Vendor: Scan QR & visually verify external pairing_tag
    Customer->>API: POST /sessions (shop_session_id)
    API->>DDB: Validate ACTIVE VendorSession -> Put PrintSession (CREATED)
    API-->>Customer: 200 OK (session_id, customer_token, 60s S3 Pre-signed POST)

    Customer->>Customer: Pack ZFPV-1 [Meta + PDF] -> AES-256-GCM (AAD) -> SHA-256
    Customer->>S3: Pre-signed POST (x-amz-checksum-sha256, file field LAST)
    S3-->>Customer: 204 No Content

    Customer->>Customer: ECDH + HKDF-SHA256 -> wrap DEK -> discard privKey
    Customer->>API: POST /sessions/{id}/handoff (X-Customer-Token, X-Idempotency-Key)
    API->>S3: HeadObject(ChecksumMode="ENABLED") -> verify SHA-256
    API->>DDB: TransactWriteItems (VendorSession->CONSUMED, PrintSession->HANDED_OFF, Put IdempotencyRecord)
    API-->>Customer: 200 OK

    Vendor->>API: POST /sessions/{id}/claim (Cognito JWT)
    API->>S3: Re-verify ChecksumSHA256
    API->>DDB: Conditional Update (HANDED_OFF -> CLAIMED) + Schedule 3m EventBridge
    API-->>Vendor: 200 OK (30s Pre-signed GET, wrapped_dek, expected_sha256)

    Vendor->>S3: GET blob into RAM ArrayBuffer
    Vendor->>Vendor: Verify SHA-256(blob) == expected_sha256
    Vendor->>API: POST /sessions/{id}/confirm-fetch
    API->>S3: DeleteObject (Immediate Cloud Shred)
    API->>DDB: Update PrintSession -> FETCHED

    Vendor->>Vendor: Unwrap DEK -> Decrypt -> Validate ZFPV-1 & %PDF- -> Single-Page Print
    Customer->>API: POST /sessions/{id}/shred (or Vendor Done / 3m Timer)
    API->>DDB: Mark SHREDDED (remove GSI2 attributes)
    Vendor->>Vendor: buffer.fill(0), terminate Worker, canvas=0x0, rotate QR
```

### 3.3 Domain & Crypto Class Diagram
```mermaid
classDiagram
    class CryptoEngine {
        +generateEphemeralECDH() Promise~CryptoKeyPair~
        +exportRawPublicKey(pubKey: CryptoKey) Promise~Uint8Array~
        +importRawPublicKey(raw65: Uint8Array) Promise~CryptoKey~
        +packEnvelope(meta: WhitelistedMeta, pdf: Uint8Array) Uint8Array
        +unpackEnvelope(plaintext: Uint8Array) ParsedEnvelope
        +encryptDocument(envelope: Uint8Array, sessionId: string) Promise~EncryptedPayload~
        +deriveKEK(privKey: CryptoKey, peerPub: CryptoKey, salt: Uint8Array, ctx: KdfContext) Promise~CryptoKey~
        +wrapDEK(dek: CryptoKey, kek: CryptoKey, aad: Uint8Array) Promise~WrappedKey~
        +unwrapDEK(wrapped: WrappedKey, kek: CryptoKey, aad: Uint8Array) Promise~CryptoKey~
        +sha256Base64(data: Uint8Array) Promise~string~
        +zeroBuffer(buf: Uint8Array) void
    }

    class PrintSession {
        +string session_id
        +string shop_session_id
        +string target_vendor_id
        +string customer_token_hash
        +string ciphertext_sha256
        +string wrapped_dek_b64
        +PrintSessionStatus status
        +number expires_at
    }

    class PDFRenderController {
        -Worker pdfWorker
        -number maxPages = 50
        -number maxCanvasDim = 4096
        -number pageTimeoutMs = 10000
        +loadDocument(pdfBytes: Uint8Array) Promise~void~
        +renderSinglePage(pageNum: number, watermark: string) Promise~HTMLCanvasElement~
        +triggerPrint() void
        +destroyAndClear() void
    }

    CryptoEngine ..> PrintSession : produces ciphertext & wrapped DEK
    PDFRenderController ..> CryptoEngine : consumes decrypted ZFPV-1 PDF
```

### 3.4 Session State Machine
```mermaid
stateDiagram-v2
    [*] --> CREATED : POST /sessions
    CREATED --> HANDED_OFF : TransactWriteItems (handoff)
    CREATED --> EXPIRED : Timeout / Reconciliation
    CREATED --> CANCELLED : Customer Cancel

    HANDED_OFF --> CLAIMED : POST /claim (Conditional)
    HANDED_OFF --> REJECTED : POST /reject (S3 Delete)
    HANDED_OFF --> CANCELLED : Vendor Refresh / Customer Cancel
    HANDED_OFF --> EXPIRED : Timeout / Reconciliation

    CLAIMED --> FETCHED : POST /confirm-fetch (S3 Delete)
    CLAIMED --> FAILED_KEY_LOST : Vendor Tab Crash / Refresh
    CLAIMED --> SHREDDED : Shred Now / 3m EventBridge Timer

    FETCHED --> SHREDDED : Done & Clear / Shred Now / 3m Timer
    FETCHED --> FAILED_KEY_LOST : Vendor Tab Crash Pre-Print

    REJECTED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
    FAILED_KEY_LOST --> [*]
    SHREDDED --> [*]
```

---

## 4. Cryptographic Protocol (`ZFPV-1`)

* **Binary Envelope (`ZFPV-1`):**
  ```text
  [4B: MAGIC "ZFPV"] [1B: VERSION 0x01] [4B: uint32 BE METADATA_LENGTH <= 4096] [NB: UTF-8 JSON] [MB: RAW PDF ("%PDF-")]
  ```
* **Canonical Binary Encoding:** Fixed 6-byte `"ZFPV-1"`, 16-byte raw UUIDs, 65-byte uncompressed raw P-256 public keys, and 2-byte big-endian length prefixes for variable-length IDs (`vendor_account_id`).
* **Document Cipher:** `AES-256-GCM`, random 256-bit `DEK`, single-use 12-byte `doc_iv`, `AAD = canonical("ZFPV-1", session_id_16b)`.
* **Key Agreement & Wrap:** Ephemeral `ECDH P-256` (`extractable: false` on private keys) → `HKDF-SHA256` (32-byte `KEK`, 16-byte random salt, full canonical context `info`) → `AES-256-GCM` DEK wrap with fresh 12-byte `wrap_iv`.
* **Two-Layer Integrity:** S3 `ChecksumSHA256` + vendor download-side `SHA-256` close the 60s Pre-signed POST overwrite window; the 128-bit AES-GCM tag authenticates plaintext.

---

## 5. API Contract & Least-Privilege IAM Matrix

### API Endpoints
| Endpoint | Auth | Core Behavior |
| :--- | :--- | :--- |
| `POST /vendor/sessions` | Cognito JWT | Cancels prior `ACTIVE` QRs & unclaimed `HANDED_OFF` jobs (`ConditionExpression="status = :handed_off"`); creates 2m `VendorSession`. |
| `GET /vendor/jobs` | Cognito JWT | Paginated query on `GSI1` (`PK = <vendor_account_id>#HANDED_OFF`). |
| `POST /sessions` | Public (Throttled) | Binds `shop_session_id` server-side; returns `customer_token` + 60s S3 Pre-signed POST (1B–10MB + SHA-256). |
| `POST /sessions/{id}/handoff` | `X-Customer-Token` + `X-Idempotency-Key` | Verifies S3 `ChecksumSHA256`; executes atomic `TransactWriteItems` (`VendorSession`, `PrintSession`, `IdempotencyRecord`). |
| `GET /sessions/{id}/status` | `X-Customer-Token` | Exponential-backoff polling for customer UI (`Waiting` → `Printing` → `Shredded` / `Retry`). |
| `POST /sessions/{id}/claim` | Cognito JWT | Ownership check + `ChecksumSHA256` re-check + 3m EventBridge timer + 30s Pre-signed GET + wrapped DEK. |
| `POST /sessions/{id}/reject` | Cognito JWT | Marks `REJECTED` + immediate S3 delete. |
| `POST /sessions/{id}/confirm-fetch` | Cognito JWT | Immediate S3 delete + marks `FETCHED`. |
| `POST /sessions/{id}/shred` | Token OR JWT | Idempotent S3 delete + marks `SHREDDED` (removes `GSI2` expiry attributes). |

### Per-Lambda S3 & KMS Permissions
*(All S3 permissions scoped strictly to `arn:aws:s3:::<bucket>/sessions/*`.)*

| Lambda Role | S3 Permissions | KMS Permissions |
| :--- | :--- | :--- |
| `create-session` | `s3:PutObject` | `kms:GenerateDataKey` |
| `handoff` | `s3:GetObject` (for `HeadObject`) | `kms:GenerateDataKey`, `kms:Decrypt` |
| `claim` | `s3:GetObject` (for `HeadObject` + GET) | `kms:GenerateDataKey`, `kms:Decrypt` |
| `confirm-fetch` / `shred` / `reject` / `reconcile` | `s3:DeleteObject` | None |

---

## 6. Honest Threat Model & Security Boundaries

| In-Scope (Protected) | Out-of-Scope (Honest Limits) |
| :--- | :--- |
| **Honest-but-curious cloud:** AWS never sees plaintext PDFs, metadata, or unwrapped DEKs. | **Compromised shop OS:** Keyloggers, OS malware, malicious browser extensions, OS virtual memory swap. |
| **Accidental local persistence:** No `Downloads` copies, `Cache-Control: no-store`, static-only Service Worker. | **Physical capture:** Photographing the monitor or printout with a phone (deterred via **forensic watermarking**). |
| **Untrusted PDF input:** Single-page memory budgeting (max 50 pages, 4096×4096 px, 10s timeout), isolated PDF.js Web Worker (`isEvalSupported: false`, `enableScripting: false`). | **Printer spooler & firmware:** Printers must have Windows' "Print directly to the printer" on, which tells Windows not to write the job to disk first. While a job is in the queue the app checks it about 10 times a second and cancels it if anything changes (see the row below). Someone with admin rights who acts within that fraction of a second, a printer driver, or the printer's own memory can still keep data the app can't see or erase. This needs checking on real printers: some drivers may still write a file. |
| **A held print job:** The app refuses a printer Windows reports as paused, offline or in error. If the printer or job is paused, goes offline or errors, is set to keep copies, has direct printing turned off, is changed to save to a file or is removed, or the job hasn't started printing within a minute, the app cancels it at once, shreds the session and the customer's page says why. Closing the app cancels waiting jobs; leftovers from a crash or power cut are removed at the next start. | **Before the next check:** In the moment between two checks, an admin with a script ready could still copy a job. |
| **Saving as PDF:** The shop app has no system print dialog, hides PDF, OneNote, XPS and fax printers by name, driver and port, and checks again before printing. | **A shop owner set on cheating:** Someone who controls the PC can install a fake printer driver or modify the app. Photocopying the paper is always possible. |
| **Relay swapping the shop's key:** The QR carries the key. With a typed shop code, the customer compares a 16-character key check on both screens. | **Skipping the key check:** With a typed code, a dishonest relay could read the document if the customer doesn't compare it. |

---

## 7. Repository Structure

```text
ZeroTray/
├── frontend/           # Landing page, customer web app and shop signup (React + Vite)
│   └── src/            # crypto/ (ZFPV-1), detect/ (PII), i18n/ (11 languages), legal/, lib/, pdf/, routes/, theme/
├── desktop/            # Shop app (Electron)
│   ├── main/           # Window lockdown, printer checks, spooler cleanup, updates
│   ├── renderer/       # QR, queue, black job card, print window
│   └── e2e/            # Full test: real Electron, Chrome and relay
├── backend/            # Relay (Python): runs locally or on AWS Lambda
├── infra/              # AWS SAM template and deploy script
└── .github/workflows/  # Tests on every pull request (backend, infra, frontend, desktop)
```

---

## 8. Team Ownership & Execution Phases (Dec 17–20)

### Module Ownership
| Teammate | Module | Primary Responsibilities |
| :--- | :--- | :--- |
| **Person 1 (Cloud & Backend)** | `backend/` (Module B) | SAM IaC (`template.yaml`), S3 + KMS + CORS, DynamoDB (`VendorSessions`, `PrintSessions` + GSI1/GSI2, `IdempotencyRecords`), Cognito, EventBridge + 15m Reconciliation Lambda, all API Lambdas. |
| **Person 2 (Security & Crypto)** | `frontend/src/crypto/` (Module A) | `ZFPV-1` binary framing, canonical AAD/HKDF encoding, AES-256-GCM, ECDH P-256 raw keys, SHA-256 upload/download checks, **independent KATs + 8 negative tests**, and E2E integration. |
| **Person 3 (Customer PWA)** | `frontend/src/customer/` (Module C) | Mobile-first `/` UI: camera QR scanner + `pairing_tag` check, PDF picker, S3 `FormData` upload (`file` field LAST), exponential-backoff status polling, **Shred Now**, and 1-tap retry flow. |
| **Person 4 (Vendor Portal & Demo)** | `frontend/src/vendor/` (Module D) | `/print` UI: Cognito login, 2m Dynamic QR + external `pairing_tag`, paginated job queue + Reject, single-page PDF.js rendering with diagonal watermark, `@media print`, `FAILED_KEY_LOST` handling, and **<3m Demo Video**. |

### Execution Roadmap (6 Vertical Slices — Mocked APIs from Hour 1)

| Phase | Timeline | Milestone & Definition of Done (DoD) |
| :--- | :--- | :--- |
| **Phase 0: Contracts & Infra Bootstrap** | Day 1 (Hours 0–4) | Freeze `Module A` TypeScript signatures & `Module B` JSON schemas. Deploy base SAM stack (S3, KMS, DynamoDB, Cognito) to `dev`. Frontend teams start against local API mocks. |
| **Phase 1: Crypto Gate & Auth Slice** | Day 1 (Hours 4–12) | **Gate:** Person 2's `npm run test:crypto` passes all KATs & 8 negative tests. **Slice 1:** Vendor logs in via Cognito and renders live Dynamic QR + external `pairing_tag`. |
| **Phase 2: Upload & Atomic Handoff** | Day 2 (Hours 12–24) | **Slice 2 & 3:** Customer scans QR → `POST /sessions` → encrypts `ZFPV-1` → uploads to S3 with `x-amz-checksum-sha256`. **Slice 4:** Atomic `handoff` (`TransactWriteItems`) populates vendor's `GSI1` queue. |
| **Phase 3: Claim, Decrypt & Print** | Day 2–3 (Hours 24–36) | **Slice 5:** Vendor claims job → downloads blob → verifies SHA-256 → calls `confirm-fetch` (S3 deleted) → decrypts → prints single-page watermarked PDF. |
| **Phase 4: Shredding & Negative Testing** | Day 3 (Hours 36–48) | **Slice 6:** Verify **Shred Now**, 3-min EventBridge timer, 15-min Reconciliation Lambda, and negative cases (wrong `session_id`, checksum mismatch, vendor refresh race, expired QR, `FAILED_KEY_LOST`). |
| **Phase 5: Production Deploy & Demo** | Day 4 (Hours 48–72) | Deploy to AWS Amplify with strict CSP. Record **<3-minute YouTube demo** using synthetic documents. Finalize README links and submit. |

---

## 9. Local Development & Environment Setup

ZeroTray has a web app, a shop app and a small relay. Running it locally needs no AWS account.

| Part | Folder | For |
| :--- | :--- | :--- |
| Web app | `frontend/` | Landing page (`/`), printing (`/s`, `/c/:sid`, `/early`, `/pickup/:id`), shop signup (`/vendor/register`) and legal pages (`/privacy`, `/terms`). English plus 10 Indian languages |
| Shop app | `desktop/` | Electron app: QR, queue, black job card, silent printing, cleanup |
| Relay | `backend/` | Passes encrypted jobs to the shop app. It never has a key |

### Prerequisites
* **Node.js** `>= 22.12` & **npm**
* **Python** `>= 3.11` (the relay uses only the standard library)
* Optional: **uv** for the backend tests, **cloudflared** to test on a real phone

### 1. Clone & Install
```bash
git clone https://github.com/karthikm-ux/ZeroTray.git
cd ZeroTray
(cd frontend && npm install)
(cd desktop && npm install)
```

### 2. Create a Shop Login (once)
```bash
cd backend/src
python3 local_server.py --data ../.localdata create-vendor gupta-prints "Gupta Prints" gupta
```
This prints the password **once**, so copy it. The arguments are shop ID, shop name and username. If the relay is already running, restart it after adding a shop.

### 3. Run
Use one terminal for each, starting from the repo root.

```bash
# Terminal 1: relay on http://localhost:8787
cd backend/src && python3 local_server.py --data ../.localdata
```
```bash
# Terminal 2: customer web app on http://localhost:5173
cd frontend && npm run dev
```
```bash
# Terminal 3: shop app
cd desktop && npm start
```

### 4. Try It on One Laptop
1. Sign in to the shop app with the shop login. It shows a QR and a 6-character shop code.
2. Open `http://localhost:5173`, choose **Print a document**, then **Scan or enter shop code**, and type the code.
3. Check that the key check matches on both screens, choose `samples/fake-aadhaar.pdf`, and send it.
4. In the shop app, click **Accept**, then **Print**. Only real printers are listed, so on a PC with no printer the list is empty.

To try Early Upload, choose **Pack a document** first, then connect with a shop code and tap **Print packed document**.

### 5. Try It on a Real Phone
Phones allow Web Crypto only over HTTPS, so send the web app through a tunnel. Vite forwards `/api` to the relay, so one tunnel is enough.

```bash
echo 'VITE_API_BASE_URL=/api' > frontend/.env.local
echo 'no-autoupdate: true' > ~/.cloudflared/quick.yml
cloudflared tunnel --config ~/.cloudflared/quick.yml --url http://localhost:5173
```
Restart the web app after creating `.env.local`. On the shop app's sign-in screen, open **Connection** and set **Customer website** to the tunnel address, so the QR points to it. For a shop app on another PC, also set **Relay address** to `<tunnel address>/api`. The tunnel is public and its address changes on every run, so use only fake documents.

### 6. Release the Shop App
```bash
cd desktop && npm run dist:win     # local test build only, in release/; nothing is published
```
Releases go **only** through `./infra/deploy.sh shop` (see [Deploy to AWS](#deploy-to-aws)). Raise the version first with `npm version <next> --no-git-tag-version` in `desktop/`. The script also publishes the map files of the last 10 versions, so installed apps download only the changed parts (about 1 MB instead of 117 MB). Don't publish the app any other way, or every shop downloads the full installer again.

Installed apps check for an update every 5 minutes and when someone clicks back into the window. They install it only when nobody is signed in and no job is open or waiting. The installer isn't code-signed, so Windows SmartScreen shows a warning.

### Settings
| Where | Setting | Use |
| :--- | :--- | :--- |
| Build of `frontend/` | `VITE_INSTALLER_URL` | Windows installer link on the landing page (`deploy.sh web` sets it) |
| Build of `frontend/` | `VITE_API_BASE_URL` | Relay address (default `http://localhost:8787`) |
| Shop app sign-in | Connection | Relay address and customer website. Must be HTTPS, except on localhost |

---

## 10. Git Workflow, Code Standards & Testing Gate

* **Branching Strategy:** Never commit directly to `main`. Use feature branches per module:
  * `feat/crypto-zfpv1` (Person 2)
  * `feat/backend-sam-lambdas` (Person 1)
  * `feat/customer-pwa` (Person 3)
  * `feat/vendor-portal` (Person 4)
* **Pull Requests:** Every PR requires at least **1 peer review** and must pass the **Tests** workflow (`.github/workflows/tests.yml`), which runs the backend, infra, frontend and desktop checks. Shop app releases go only through `./infra/deploy.sh shop`.
* **Zero-Secret Logging Rule:** Never `console.log` or CloudWatch-log `customer_token`, pre-signed URLs, wrapped DEKs, raw keys, or decrypted metadata. Use structured operational logs only (`event`, `session_ref`, `result`, `duration_ms`).

---

## 11. Hackathon Compliance (AI Disclosure, Credits & Licences)

### AI Tools Used (Disclosure)
In accordance with **AWS Winter Hacks 2026** rules, we disclose all AI tools used:
* **Gemini / ChatGPT:** Architecture design, threat-model stress testing, documentation drafting, and code scaffolding.
* `[Add any IDE coding assistants used during Dec 17–20, e.g., GitHub Copilot / Cursor / Amazon Q Developer]`

### Credits & Open-Source Licences
* **Project Source Code:** [MIT License](LICENSE)
* **React & Vite:** MIT License
* **Mozilla PDF.js:** Apache-2.0 License (locally bundled)
* **AWS SDK for Python (Boto3):** Apache-2.0 License
* **Mermaid.js:** MIT License

---

## 12. Implementation Notes

### How a job moves
1. The shop app signs in and shows a QR. Each QR has its own ECDH P-256 key pair, and the private key stays in the app's memory.
2. The customer scans the QR or types the code, then checks it against the shop's screen. This uses up the QR.
3. The customer's browser joins photos and PDFs into one PDF, packs it with the print settings (`ZFPV-1`), and encrypts it with AES-256-GCM. The key is wrapped for that shop's key only.
4. The relay stores the encrypted file. The shop app downloads it, checks its SHA-256, and tells the relay to delete its copy before decrypting.
5. With Full Blind (the default) the app never draws the document on screen: it shows a solid black card with only the job number, page count, paper size, colour and copies. With Safe Preview it shows the pages with every box the customer marked painted solid black, plus a faint watermark with the shop and job number. The print window locks copies and pages to what the customer chose. Printer, colour, paper and double-sided can be changed.
6. Only the chosen pages are drawn and sent silently to the printer. The app then clears the document and shreds the session.
7. Until the job has printed and left the Windows queue, the app keeps checking it and cancels it at the first sign of trouble (paused, offline, keeping copies, saving to a file). The customer's page keeps watching for two minutes after printing and shows a warning if that happened.

**Printer setup, once per printer:** in Windows Settings, open Printers & scanners, choose the printer, then Printer properties, Advanced, and select "Print directly to the printer". The app won't print to a printer without it, and the print dialog says how.

### Early Upload
The packed document is encrypted and kept in the browser's IndexedDB for up to 30 days. Nothing is uploaded. At the shop it is decrypted and encrypted again for that shop and session, all on the phone, then deleted.

The pickup link holds only the key. Recovering a document on another phone, or after closing a private tab, needs both the link and the saved `.zerotray` file. Browsers don't reliably reveal private mode, so the app shows the save options every time and a stronger warning when it suspects a private tab.

### Fixes in this version
| Problem | Fix |
| :--- | :--- |
| A slow customer's job failed after the QR changed | The shop app dropped a key soon after its QR expired if it hadn't yet seen the scan, and didn't check at all while a job was open. It now keeps each key for the full time a customer may send (about 17 minutes) and always keeps checking. The relay accepts a QR for 90 seconds after it expires. |
| Silent printing ignored the page range | Only the chosen pages are drawn, so the printer driver has nothing to ignore. |
| Pages scaled or cropped | Every page is fitted onto a full sheet of the chosen paper, with no margins. Landscape pages are turned. |
| Spool files locked | The app waits for the Windows job to finish, then erases only its own leftover files, with retries. A job still stuck after 10 minutes is cancelled. |

### Tests
```bash
cd backend && uv run --group dev pytest && uv run --group dev ruff check .
cd frontend && npm test
cd desktop && npm test
cd desktop && npm run e2e     # real Electron + Chrome + relay (set CHROME to your Chrome path if not on macOS)
```
The end-to-end test replaces only the printer. Silent printing and spooler cleanup still need a check on a Windows PC with a real printer.

### Deploy to AWS
The same backend code runs on Lambda, with DynamoDB, S3 and Cognito in place of the local files. You need the AWS CLI, the SAM CLI and `aws login`. Run these from the repo root, in this order:

```bash
./infra/deploy.sh backend   # API, database, storage, shop sign-in. Lists the changes and asks first
./infra/deploy.sh web       # builds and publishes the customer web app
./infra/deploy.sh shop      # builds ZeroTray-Setup.exe with the live addresses, publishes it for download and updates
```

To be emailed when a file deletion fails or a shop applies, set your address the first time, then click the link in the email AWS sends. Later deploys keep it:
```bash
ALERT_EMAIL=you@example.com ./infra/deploy.sh backend
```

Shops sign up at `/vendor/register` with no admin step. Public sign-up stays off in Cognito, so the only way an account is made is the relay's `POST /vendor/apply`. It creates the login, and Cognito emails the temporary password and installer link to that address, so only someone who can read that inbox can sign in. The shop app then makes them choose their own password. At most 20 shops a day can sign up in total (which keeps Cognito's free 50 emails a day in reserve), at most 5 from one network, and a shop that never signed in gets a new temporary password at most once a day. You get an email for each new shop. To see signups, or block a shop at once (sign-in refused, open app cut off):
```bash
cd backend
uv run --extra aws python src/onboard_vendor_aws.py list
uv run --extra aws python src/onboard_vendor_aws.py disable <shop id>
uv run --extra aws python src/onboard_vendor_aws.py enable <shop id>
```
To create a login yourself, without the signup page or an email:
```bash
uv run --extra aws python src/onboard_vendor_aws.py create sharma-xerox "Sharma Xerox" sharma
```

The shop app asks the relay's `GET /config` how to sign in, so one build works with both AWS and a local relay. A job nobody accepts is deleted by its own timer when its 15-minute wait ends; a sweep every 6 hours catches any timer that failed. To update installed shop apps, raise `version` in `desktop/package.json` and run `./infra/deploy.sh shop` again.
