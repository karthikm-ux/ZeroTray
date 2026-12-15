# Kaagaz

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
* **Customer PWA (`/`):** `[Add AWS Amplify URL]`
* **Vendor Portal (`/print`):** `[Add AWS Amplify URL/print]`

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
**Kaagaz** is a general-purpose, zero-knowledge web printing platform usable by anyone, anywhere, year-round:
* **Zero Cloud Plaintext:** Documents and metadata are encrypted client-side (`AES-256-GCM`) before upload. AWS only ever handles ciphertext, ephemeral public keys, wrapped DEKs, and non-identifying operational metadata.
* **Single-Use Out-of-Band Pairing:** Authenticated vendors display a 2-minute dynamic screen QR (`ECDH P-256`) alongside an external visual `pairing_tag`.
* **Immediate Cloud Deletion:** Once the vendor's browser fetches the ciphertext into RAM, the S3 object is deleted within seconds (`confirm-fetch`), backed by EventBridge Scheduler, a 15-minute Reconciliation Lambda, and a 24-hour S3 Lifecycle floor.
* **Forensic Accountability:** Every printed page carries a diagonal purpose-bound watermark (`FOR TRAVEL ID ONLY • #42 • 17-DEC-2026 14:22`) to deter physical camera capture.

---

## 2. Tech Stack & Architectural Decisions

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
    subgraph Client_Customer ["Customer Device (Kaagaz PWA - /)"]
        C_UI["React PWA + QR Scanner"]
        C_CRYPTO["Web Crypto Engine<br/>(ZFPV-1, AES-256-GCM, ECDH P-256)"]
    end

    subgraph Client_Vendor ["Print-Shop PC (Kaagaz Vendor Portal - /print)"]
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
    actor Customer as Customer (Kaagaz PWA)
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
| **Untrusted PDF input:** Single-page memory budgeting (max 50 pages, 4096×4096 px, 10s timeout), isolated PDF.js Web Worker (`isEvalSupported: false`, `enableScripting: false`). | **Printer spooler & firmware:** OS print spoolers and hardware printer memory remain outside browser control. |

---

## 7. Repository Structure

```text
kaagaz/
├── frontend/                   # React + Vite + Tailwind PWA (AWS Amplify)
│   ├── public/
│   │   ├── manifest.json       # PWA manifest
│   │   └── sw.js               # Static-only Service Worker (NO API/S3 caching)
│   └── src/
│       ├── crypto/             # [Module A - Person 2] Web Crypto ZFPV-1, ECDH, HKDF, KATs
│       ├── customer/           # [Module C - Person 3] Route "/" (QR scan, encrypt, upload, status)
│       ├── vendor/             # [Module D - Person 4] Route "/print" (Cognito, QR, PDF.js, watermark)
│       ├── services/           # Shared API client & mock adapters
│       └── App.tsx
├── backend/                    # [Module B - Person 1] AWS SAM + Python 3.12 Lambdas
│   ├── template.yaml           # SAM IaC: S3, KMS, DynamoDB (GSI1/GSI2), Cognito, API GW, EventBridge
│   ├── shared/                 # Common DynamoDB, auth, and privacy-preserving logger utilities
│   └── functions/              # 7+ single-responsibility Lambda handlers
├── docs/                       # Frozen Architecture v2.3 & API Contract Specs
└── README.md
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

Everything runs on one laptop. No AWS account is needed.

### Prerequisites
* **Node.js** `>= 22.12` (or `20.19+`) & **npm**
* **Python** `>= 3.11` (the local backend uses only the standard library)
* Optional: **uv** for the backend tests, **cloudflared** to test on a real phone, **AWS SAM CLI** to deploy

### 1. Clone & Install
```bash
git clone https://github.com/karthikm-ux/Kaagaz.git
cd Kaagaz/frontend
npm install
```

### 2. Create a Shop Login (once)
```bash
cd backend/src
python3 local_server.py --data ../.localdata create-vendor gupta-prints "Gupta Prints" gupta
```
This prints the password **once**, so copy it. The arguments are shop ID, shop name and username. If the backend is already running, restart it after adding a shop.

### 3. Run
Use two terminals, both starting from the repo root.

```bash
# Terminal 1: backend on http://localhost:8787
cd backend/src
python3 local_server.py --data ../.localdata
```
```bash
# Terminal 2: frontend on http://localhost:5173
cd frontend
npm run dev
```

### 4. Try It on One Laptop
1. Open `http://localhost:5173/print` and sign in with the shop login.
2. In that page's DevTools console, get the link inside the QR:
   ```js
   document.querySelector('[data-qr-url]').dataset.qrUrl
   ```
3. Open the link in a separate browser window to act as the customer. Each QR works once and expires after 2 minutes.
4. Choose `samples/fake-aadhaar.pdf`, check the blur boxes and print settings, and send it.
5. Back in the shop window, click **Accept**, then **Print** or **Done & Clear**.

### 5. Try It on a Real Phone
Phones allow Web Crypto only over HTTPS, so send the app through a tunnel. Vite forwards `/api` to the backend, so one tunnel is enough.

```bash
# Once, from the repo root: send API calls through the tunnel
echo 'VITE_API_BASE_URL=/api' > frontend/.env.local

# Terminal 1: backend
cd backend/src
python3 local_server.py --data ../.localdata --public-base /api
```
```bash
# Terminal 2: frontend
cd frontend
npm run dev
```
```bash
# Terminal 3: tunnel (its own config file stops ~/.cloudflared/config.yml from overriding --url)
echo 'no-autoupdate: true' > ~/.cloudflared/quick.yml
cloudflared tunnel --config ~/.cloudflared/quick.yml --url http://localhost:5173
```
Open `https://<tunnel-url>/print` on the laptop, sign in, and scan the QR with the phone. The tunnel URL is public and changes on every run, so use only fake documents. Delete `frontend/.env.local` before building for production.

### Environment Variables
Local runs need none. For a deployed build, set these in Amplify:

| Variable | Value |
| :--- | :--- |
| `VITE_API_BASE_URL` | API Gateway URL (default `http://localhost:8787`) |
| `VITE_COGNITO_REGION` | Cognito region |
| `VITE_COGNITO_CLIENT_ID` | Cognito app client ID |
| `VITE_BLOB_ORIGIN` | S3 bucket origin |

See [section 12](#12-implementation-notes-phase-1--2) for the test and deploy commands.

---

## 10. Git Workflow, Code Standards & Testing Gate

* **Branching Strategy:** Never commit directly to `main`. Use feature branches per module:
  * `feat/crypto-zfpv1` (Person 2)
  * `feat/backend-sam-lambdas` (Person 1)
  * `feat/customer-pwa` (Person 3)
  * `feat/vendor-portal` (Person 4)
* **Pull Requests:** Every PR requires at least **1 peer review** and must pass `npm run test:crypto` (frontend) or `pytest` (backend).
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

## 12. Implementation Notes (Phase 1 + 2)

A zero-knowledge print-shop vault implementing Architecture v2.3 (`ZFPV-1`). The customer's phone encrypts the PDF. AWS stores only ciphertext and a wrapped key. The shop's browser unwraps the key using a per-QR ECDH key that exists only in RAM, shows a blurred page, prints a watermarked copy, and everything is shredded afterwards.

```
backend/src/vault/   model.py (limits, ports, helpers) · service.py (state machine) · router.py
                     aws.py (DynamoDB TransactWriteItems, S3 checksums, Scheduler+DLQ) · local.py (same semantics on disk)
                     devauth.py (local stand-in for Cognito) · lambdas.py (api / shred / reconcile handlers)
backend/src/         local_server.py · onboard_vendor_aws.py
frontend/src/crypto  canonical.js (binary AAD / HKDF info) · envelope.js (ZFPV-1) · zfpv.js (ECDH, HKDF, AES-GCM, SHA-256) · kat/
frontend/src/        routes/ (Home, CustomerScan, CustomerStatus, VendorPortal, VendorSession) · pdf/ · detect/ · lib/
infra/template.yaml  SAM: Cognito + JWT authorizer, 4 DynamoDB tables (GSI1 queue, GSI2 expiry), S3+KMS, Scheduler+DLQ, 4 Lambdas
```

### Flow

1. The vendor signs in at `/print`. Each QR gets a fresh ECDH P-256 key pair whose private key is non-extractable and kept in RAM only. `POST /vendor/sessions` returns a single-use QR (2-minute expiry) plus a pairing tag. On sign-in the vendor sends `reset`: unclaimed jobs become `CANCELLED` and claimed ones become `FAILED_KEY_LOST`, because their keys died with the previous tab.
2. The customer scans the QR with the phone camera. The URL fragment carries `{shop_session_id, vendor_account_id, vendor_pub, expiry, pairing_tag}`, and fragments are never sent to a server. The customer compares the tag with the shop's screen. `POST /sessions` then consumes the QR atomically (`TransactWriteItems`). The phone aborts if the server's `vendor_pub` differs from the one in the QR.
3. The phone detects Aadhaar, PAN, phone, email, IFSC and account numbers and proposes boxes, which the customer reviews. It packs the `ZFPV-1` envelope, encrypts it with AES-256-GCM (AAD = `ZFPV-1‖session_id`), and computes SHA-256 of `iv‖ct`.
4. `POST /sessions/{id}/upload-url` returns a 60-second presigned POST bound to that exact SHA-256 and byte size. The `file` field goes last.
5. The phone generates an ephemeral ECDH key pair, derives the KEK with HKDF-SHA256 (16-byte salt, canonical info), wraps the DEK with AES-GCM, and drops its private key. `POST /handoff` (with `X-Customer-Token` and `X-Idempotency-Key`) makes the server `HeadObject(ChecksumMode=ENABLED)`, compare the checksum, and write the session update and idempotency record in one transaction.
6. The vendor clicks Accept, and `claim` re-checks the checksum. The shop's browser downloads the blob through a 30-second GET, verifies SHA-256 **before** decrypting, then calls `confirm-fetch`, which deletes the S3 object immediately. It then unwraps the key, decrypts, validates the envelope (magic, version, metadata ≤ 4 KB and whitelisted, `%PDF-`), and checks the encrypted metadata against the queue metadata.
7. The screen shows one page at a time, blurred at the pixel level: Full Blind blurs the whole page, Safe Preview blurs only the reviewed boxes. Print renders batches of up to 10 pages with the forensic watermark `PURPOSE • #NN • vendor • timestamp` (on by default; the customer can turn it off in print settings), mounted only for the `window.print()` call.
8. Shredding is triggered by the customer's Shred Now, the vendor's Done & Clear, the 3-minute timer (`+2:00` once), `pagehide`, a reject, or the 15-minute reconcile sweep. Each path deletes the S3 object, strips the wrapped key fields from DynamoDB, cancels the schedule, zeroes buffers and terminates the PDF.js worker.

### Run locally (no AWS needed)

See [section 9](#9-local-development--environment-setup). `python3 samples/make_sample_pdf.py fake.pdf` generates another fake-data test document.

### Tests

```bash
cd backend && uv run --group dev pytest && uv run --group dev ruff check .   # 7 scenarios × (local DB, moto DynamoDB) + S3 presign policy
cd frontend && npm run test:crypto                                           # 4 KATs (vectors from Python `cryptography`) + 8 negative tests + download checksum
uv run --no-project --with cryptography python src/crypto/kat/generate_vectors.py src/crypto/kat/vectors.json   # regenerate KATs
npm run build && npx vite preview --port 4173 &
node e2e/ui.mjs http://localhost:4173 <username> <password> <shots-dir> ../samples/fake-aadhaar.pdf <data-dir>
```

`e2e/ui.mjs` drives headless Chrome against a local server started with `--data <data-dir>`. It covers sign-in, the QR and pairing tag, encrypt and handoff, ciphertext-only storage, single-use QR, QR rotation, `confirm-fetch` deletion, the watermarked print, Shred Now, and a simulated vendor tab crash leading to `FAILED_KEY_LOST`.

### Deploy

```bash
sam build -t infra/template.yaml
sam deploy --guided --capabilities CAPABILITY_IAM --parameter-overrides AppOrigin=https://main.<id>.amplifyapp.com
python3 backend/src/onboard_vendor_aws.py --user-pool-id <UserPoolId> --vendors-table <VendorsTable> sharma-xerox "Sharma Xerox" sharma
```

Amplify uses `amplify.yml` (it runs `test:crypto` before building). Set `VITE_API_BASE_URL=<ApiUrl>`, `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID=<UserPoolClientId>` and `VITE_BLOB_ORIGIN=<BlobOrigin>`, and add an SPA rewrite to `/index.html`. Add `frame-ancestors 'none'` as an Amplify response header, because browsers ignore it in a `<meta>` CSP.

The AWS path is covered by moto (DynamoDB transactions and GSIs) and by tests of the boto3 presign output, but it has not been deployed. Things to verify on first deploy:
- S3 accepts the `x-amz-checksum-sha256` POST field.
- `HeadObject` returns `ChecksumSHA256` under SSE-KMS.
- The Scheduler DLQ delivers.

### Changes from v2.3 and why

- **The QR is consumed at `POST /sessions` (scan time), not at handoff.** The customer then has 15 minutes to pick a file and upload, rather than racing the 2-minute QR.
- **Each QR has its own vendor key pair**, and all live pairs stay in RAM. Rotating the QR therefore never strands a job, and each session gets its own key agreement.
- **The upload policy binds the exact SHA-256 and byte size** (`upload-url` runs after encryption). This closes the 60-second overwrite window at S3 as well as on download.
- **Kept from the earlier build:** Full Blind / Safe Preview pixel blur (v2.3 had no screen protection), the two-digit counter number, PII auto-boxes, `+2:00`, and a blackout overlay on blur or tab switch.
- **`GET /vendor/sessions/{id}`** lets a customer's Shred Now wipe the shop screen.
- **Two Lambdas serve the API (customer, vendor) with separate IAM roles**, plus shred and reconcile Lambdas, instead of one Lambda per route.
