# Zero-Footprint Print-Shop Vault

[![AWS Serverless](https://img.shields.io/badge/AWS-Serverless-FF9900?style=flat-square&logo=amazon-aws&logoColor=white)](https://aws.amazon.com/)
[![Zero-Knowledge](https://img.shields.io/badge/Architecture-Zero--Knowledge-0F172A?style=flat-square&logo=lock&logoColor=white)](#4-cryptographic-protocol-zfpv-1)
[![Web Crypto API](https://img.shields.io/badge/Crypto-ECDH%20P--256%20%7C%20AES--256--GCM-10B981?style=flat-square)](#4-cryptographic-protocol-zfpv-1)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

> **Zero-knowledge, browser-based cloud printing on AWS.**  
> Print sensitive documents at any public print shop, cybercafé, or hotel desk without leaving permanent digital copies in `Downloads` folders, WhatsApp Web histories, or cloud storage.

---

## Table of Contents
1. [The Problem & Solution](#1-the-problem--solution)
2. [System Architecture](#2-system-architecture)
3. [End-to-End Sequence Diagram](#3-end-to-end-sequence-diagram)
4. [Cryptographic Protocol (`ZFPV-1`)](#4-cryptographic-protocol-zfpv-1)
5. [Domain & Crypto Class Diagram](#5-domain--crypto-class-diagram)
6. [State Machines & Concurrency Control](#6-state-machines--concurrency-control)
7. [AWS Serverless Infrastructure & IAM Matrix](#7-aws-serverless-infrastructure--iam-matrix)
8. [API Contract Reference](#8-api-contract-reference)
9. [Threat Model & Honest Security Boundaries](#9-threat-model--honest-security-boundaries)
10. [Repository Structure & Local Setup](#10-repository-structure--local-setup)

---

## 1. The Problem & Solution

Every day, millions of people walk into neighborhood print shops, travel desks, and cybercafés to print sensitive documents—government IDs, bank statements, medical records, travel itineraries, and exam paperwork. The standard workflow forces users to send files over **WhatsApp Web, email, or USB**, leaving unencrypted copies sitting on shared shop computers indefinitely.

**Zero-Footprint Print-Shop Vault** eliminates both **cloud exposure** and **application-managed local persistence** using a 100% web-based architecture (zero app installs for customers, zero desktop software for shopkeepers):

* **Client-Side Encryption:** Documents and metadata are encrypted in the customer's browser (`AES-256-GCM`) before a single byte leaves the device. AWS never sees plaintext or unwrapped keys.
* **Out-of-Band Dynamic QR Pairing:** Vendors authenticate via **Amazon Cognito** and display a single-use, 2-minute dynamic QR containing an ephemeral **ECDH P-256** public key + an external visual `pairing_tag`.
* **Immediate Cloud Shredding:** As soon as the vendor's browser fetches the encrypted blob into RAM and verifies its `SHA-256` checksum, the S3 object is deleted within seconds—backed by **EventBridge Scheduler**, a **Reconciliation Lambda**, and **S3 Lifecycle rules**.
* **Forensic Accountability:** Rendered pages are stamped with a diagonal, purpose-bound forensic watermark (e.g., `FOR TRAVEL ID ONLY • #42 • 17-DEC-2026 14:22`) to deter physical/analog capture.

---

## 2. System Architecture

```mermaid
flowchart TB
    subgraph Client_Customer ["Customer Device (Mobile PWA - /)"]
        C_UI["React PWA + QR Scanner"]
        C_CRYPTO["Web Crypto Engine<br/>(ZFPV-1, AES-256-GCM, ECDH P-256)"]
    end

    subgraph Client_Vendor ["Print-Shop PC (Vendor Portal - /print)"]
        V_UI["React Vendor Portal<br/>(Dynamic QR + External Pairing Tag)"]
        V_CRYPTO["Web Crypto Engine<br/>(Ephemeral RAM Keys, SHA-256 Check)"]
        V_PDF["Isolated PDF.js Web Worker<br/>(Single-Page Budget + Forensic Watermark)"]
    end

    subgraph AWS_Edge ["AWS Hosting & Edge"]
        AMPLIFY["AWS Amplify<br/>(HTTPS/HSTS, Strict CSP, Static-Only SW)"]
        COGNITO["Amazon Cognito<br/>(Vendor JWT Auth)"]
        APIGW["Amazon API Gateway<br/>(HTTP API + JWT Authorizer + Throttling)"]
    end

    subgraph AWS_Compute ["AWS Compute & Orchestration"]
        L_VSESS["Lambda: vendor-sessions"]
        L_JOBS["Lambda: vendor-jobs"]
        L_CSESS["Lambda: create-session"]
        L_HANDOFF["Lambda: handoff"]
        L_CLAIM["Lambda: claim & reject"]
        L_SHRED["Lambda: confirm-fetch & shred"]
        L_RECON["Lambda: reconcile-overdue<br/>(15-min Cron)"]
        EB["Amazon EventBridge Scheduler<br/>(3-min Claim Timeout + DLQ)"]
    end

    subgraph AWS_Data ["AWS Storage & State"]
        S3[("Amazon S3<br/>(SSE-KMS, Versioning OFF,<br/>Pre-signed POST/GET, 24h Lifecycle)")]
        KMS["AWS KMS<br/>(CMK for S3 Encryption)"]
        DDB[("Amazon DynamoDB<br/>VendorSessions | PrintSessions<br/>GSI1: Queue | GSI2: Expiry<br/>IdempotencyRecords")]
    end

    AMPLIFY -.->|"Serves SPA"| C_UI
    AMPLIFY -.->|"Serves SPA"| V_UI

    V_UI -->|"1. Login"| COGNITO
    V_UI -->|"2. Register QR / Poll / Claim"| APIGW
    C_UI -->|"3. Create Session / Handoff / Status"| APIGW

    C_CRYPTO -->|"Direct Pre-signed POST<br/>(1B-10MB + x-amz-checksum-sha256)"| S3
    S3 -->|"Direct Pre-signed GET<br/>(30s, Cache-Control: no-store)"| V_CRYPTO

    APIGW --> L_VSESS & L_JOBS & L_CSESS & L_HANDOFF & L_CLAIM & L_SHRED

    L_VSESS & L_JOBS & L_CSESS & L_HANDOFF & L_CLAIM & L_SHRED --> DDB
    L_CSESS & L_HANDOFF & L_CLAIM & L_SHRED --> S3
    S3 --- KMS

    L_CLAIM -->|"Schedule 3m Timeout"| EB
    EB -->|"Invoke"| L_SHRED
    L_RECON -->|"Query GSI2 (expires_at < now)"| DDB
    L_RECON -->|"Delete Overdue Blobs"| S3
```

---

## 3. End-to-End Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer (PWA)
    participant S3 as Amazon S3 (SSE-KMS)
    participant API as API Gateway + Lambdas
    participant DDB as DynamoDB (Tables + GSI)
    actor Vendor as Vendor (Portal /print)

    %% Phase 1: Vendor Session
    Vendor->>Vendor: Generate ephemeral ECDH P-256 keypair (RAM, non-extractable)
    Vendor->>API: POST /vendor/sessions (Cognito JWT, vendor_pub_raw)
    API->>DDB: Cancel prior ACTIVE QRs & unclaimed HANDED_OFF jobs
    API->>DDB: Put VendorSession (ACTIVE, 2m TTL)
    API-->>Vendor: 200 OK (shop_session_id, pairing_tag)
    Vendor->>Vendor: Display Dynamic QR + External Large Pairing Tag

    %% Phase 2: Pairing & Session Creation
    Customer->>Vendor: Scan QR & visually verify pairing_tag
    Customer->>API: POST /sessions (shop_session_id)
    API->>DDB: Verify VendorSession is ACTIVE & unexpired
    API->>DDB: Put PrintSession (CREATED, sha256(customer_token))
    API-->>Customer: 200 OK (session_id, customer_token, 60s S3 Pre-signed POST)

    %% Phase 3: Local Encryption & Upload
    Customer->>Customer: Pack ZFPV-1 [Meta + PDF] & encrypt via AES-256-GCM (AAD)
    Customer->>Customer: Compute Base64 SHA-256(doc_iv || ciphertext)
    Customer->>S3: Pre-signed POST (checksum-sha256, file field LAST)
    S3-->>Customer: 204 No Content

    %% Phase 4: Atomic Handoff
    Customer->>Customer: Derive KEK (ECDH + HKDF-SHA256), wrap DEK, discard privKey
    Customer->>API: POST /sessions/{id}/handoff (X-Customer-Token, X-Idempotency-Key, wrapped_dek, sha256)
    API->>S3: HeadObject(ChecksumMode="ENABLED") -> verify SHA-256
    API->>DDB: TransactWriteItems (VendorSession->CONSUMED, PrintSession->HANDED_OFF, Put IdempotencyRecord)
    API-->>Customer: 200 OK (HANDED_OFF)

    %% Phase 5: Claim, Verify & Immediate Cloud Delete
    Vendor->>API: GET /vendor/jobs (Query GSI1: vendor_id#HANDED_OFF)
    API-->>Vendor: Pending job list
    Vendor->>API: POST /sessions/{id}/claim (Cognito JWT)
    API->>S3: Re-verify HeadObject ChecksumSHA256
    API->>DDB: Conditional Update (HANDED_OFF -> CLAIMED) + Schedule 3m EventBridge
    API-->>Vendor: 200 OK (30s Pre-signed GET, wrapped_dek, expected_sha256)

    Vendor->>S3: GET encrypted blob into ArrayBuffer (RAM)
    Vendor->>Vendor: Compute SHA-256(blob) == expected_sha256 (Closes POST overwrite race)
    Vendor->>API: POST /sessions/{id}/confirm-fetch
    API->>S3: DeleteObject (Immediate Cloud Shred)
    API->>DDB: Update PrintSession -> FETCHED

    %% Phase 6: Decrypt, Print & Local Cleanup
    Vendor->>Vendor: Derive KEK -> Unwrap DEK -> Decrypt -> Validate ZFPV-1 & %PDF-
    Vendor->>Vendor: Render 1 page at a time (PDF.js Worker + Forensic Watermark) -> Print
    Customer->>API: POST /sessions/{id}/shred (or Vendor Done / 3m Timer)
    API->>DDB: Mark SHREDDED (remove GSI2 expiry attributes)
    Vendor->>Vendor: buffer.fill(0), terminate Worker, canvas=0x0, rotate QR
```

---

## 4. Cryptographic Protocol (`ZFPV-1`)

All cryptographic operations execute **100% client-side** using the native **Web Crypto API**.

### 4.1 Deterministic Binary Envelope (`ZFPV-1`)
Metadata (filename, watermark text, optional redaction boxes) and raw PDF bytes are packed into a strict binary frame prior to encryption so AWS never sees document intent or metadata:

```text
+-------------------+------------------+---------------------------+------------------------+--------------------+
| MAGIC (4 bytes)   | VERSION (1 byte) | METADATA_LENGTH (4 bytes) | METADATA_JSON (N bytes)| PDF_BYTES (M bytes)|
| "ZFPV" (ASCII)    | 0x01 ("ZFPV-1")  | uint32 big-endian (<=4KB) | UTF-8 (whitelisted)    | Must start "%PDF-" |
+-------------------+------------------+---------------------------+------------------------+--------------------+
```

### 4.2 Unambiguous Canonical Binary Context (AAD & HKDF `info`)
To prevent boundary ambiguity, all cryptographic contexts use fixed/length-prefixed binary encoding:
* `protocol_version`: Fixed 6-byte ASCII (`"ZFPV-1"`)
* `session_id`, `shop_session_id`: Fixed 16-byte raw UUID bytes
* `customer_pub_raw`, `vendor_pub_raw`: Fixed 65-byte uncompressed P-256 EC points
* `vendor_account_id`: 2-byte big-endian `uint16` length prefix + UTF-8 bytes

### 4.3 Encryption & Key Agreement Parameters
| Primitive | Specification |
| :--- | :--- |
| **Document Encryption** | `AES-256-GCM`, random 256-bit `DEK`, fresh single-use 12-byte `doc_iv`, `AAD = canonical("ZFPV-1", session_id)` |
| **Key Agreement** | Ephemeral `ECDH P-256` (~128-bit classical security); private keys generated with `extractable: false`; peer keys validated via `crypto.subtle.importKey("raw", ...)` |
| **Key Derivation** | `HKDF-SHA256`, 32-byte `KEK` output, fresh 16-byte random `hkdf_salt`, `info = canonical("ZFPV-1", session_id, shop_session_id, vendor_account_id, customer_pub, vendor_pub)` |
| **DEK Wrapping** | `AES-256-GCM`, fresh 12-byte `wrap_iv`, `AAD = canonical("ZFPV-1", session_id, shop_session_id)` |
| **Integrity Layers** | S3 `ChecksumSHA256` + vendor download-side `SHA-256` protect *object transport integrity*; AES-GCM 128-bit tag protects *plaintext authenticity* |

---

## 5. Domain & Crypto Class Diagram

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

    class VendorSession {
        +string shop_session_id
        +string vendor_account_id
        +string vendor_pub_ecdh_b64u
        +string pairing_tag
        +VendorSessionStatus status
        +number expires_at
    }

    class PrintSession {
        +string session_id
        +string shop_session_id
        +string target_vendor_id
        +string customer_token_hash
        +string s3_object_key
        +string ciphertext_sha256
        +string wrapped_dek_b64
        +string customer_ephemeral_pub_b64u
        +string hkdf_salt_b64
        +string wrap_iv_b64
        +PrintSessionStatus status
        +number created_at
        +number expires_at
    }

    class IdempotencyRecord {
        +string idempotency_pk
        +string request_hash
        +string response_json
        +number ttl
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

    VendorSession "1" -- "0..1" PrintSession : consumes atomically
    PrintSession "1" -- "0..1" IdempotencyRecord : guarded by
    CryptoEngine ..> PrintSession : produces ciphertext & wrapped DEK
    PDFRenderController ..> CryptoEngine : consumes decrypted ZFPV-1 PDF
```

---

## 6. State Machines & Concurrency Control

### `PrintSessions` Lifecycle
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

### Key Concurrency Rules
* **Atomic Handoff (`TransactWriteItems`):** Atomically verifies `VendorSession.status == ACTIVE` + `PrintSession.status == CREATED` + `expires_at > now`, transitions both states, and inserts an `IdempotencyRecord` (`attribute_not_exists`) in a single DynamoDB transaction.
* **Claim vs. Refresh Race:** Vendor refresh cancellation uses `ConditionExpression="status = :handed_off"`. If `claim` won first (`CLAIMED`), refresh cannot cancel it; if refresh won first (`CANCELLED`), `claim` returns `409 Conflict`.
* **Post-Claim Crash (`FAILED_KEY_LOST`):** Private keys stay strictly in RAM. If the vendor's tab crashes after `CLAIMED`/`FETCHED`, the key is permanently lost and the customer is prompted to scan a fresh QR and re-upload (trading recoverability for strict privacy).

---

## 7. AWS Serverless Infrastructure & IAM Matrix

### DynamoDB Access Patterns
* **`VendorSessions`:** `PK: shop_session_id`
* **`PrintSessions`:** `PK: session_id`
  * **GSI1 (Vendor Queue):** `PK: target_vendor_id#status`, `SK: created_at#session_id` (supports `LastEvaluatedKey` pagination; zero table scans).
  * **GSI2 (Expiry Reconciliation):** `PK: expiry_shard#status`, `SK: expires_at#session_id` (attributes removed on terminal state so only active sessions are indexed).
* **`IdempotencyRecords`:** `PK: session_id#idempotency_key` (short TTL).

### Least-Privilege Per-Lambda IAM & KMS Matrix
All S3 permissions are scoped strictly to `arn:aws:s3:::<bucket>/sessions/*` and the bucket's KMS CMK. *(Note: S3 `HeadObject` requires `s3:GetObject`, and `HeadObject(ChecksumMode="ENABLED")` on SSE-KMS objects requires both `kms:GenerateDataKey` and `kms:Decrypt`.)*

| Lambda Function | S3 Permissions | KMS Permissions |
| :--- | :--- | :--- |
| **`create-session`** | `s3:PutObject` (POST signing) | `kms:GenerateDataKey` |
| **`handoff`** | `s3:GetObject` (`HeadObject`) | `kms:GenerateDataKey`, `kms:Decrypt` |
| **`claim`** | `s3:GetObject` (`HeadObject` + GET signing) | `kms:GenerateDataKey`, `kms:Decrypt` |
| **`confirm-fetch` / `shred` / `reject` / `reconcile`** | `s3:DeleteObject` | None required |

### Explicit Timer Separation
| Mechanism | Duration | Responsibility |
| :--- | :--- | :--- |
| **Browser Timer + `visibilitychange` / `pagehide`** | 3 min / on exit | Best-effort local RAM zeroing, worker termination, canvas cleanup |
| **Vendor QR TTL** | 2 min | Pairing window expiry (`VendorSessions`) |
| **S3 Pre-signed POST / GET** | 60 sec / 30 sec | Upload / download capability expiry |
| **Immediate S3 Delete (`confirm-fetch`)** | Seconds | Removes cloud ciphertext immediately after vendor RAM fetch |
| **EventBridge Scheduler** | 3 min | Server-side session expiry & fallback S3 deletion |
| **Reconciliation Lambda (GSI2)** | Every 15 min | Sweeps overdue non-terminal sessions (`expires_at < now`) |
| **S3 Lifecycle / DynamoDB TTL** | 24h / ~48h | Eventual storage & metadata garbage collection |

---

## 8. API Contract Reference

| Method & Route | Auth | Purpose |
| :--- | :--- | :--- |
| `POST /vendor/sessions` | Cognito JWT | Registers 2-min `VendorSession`; cancels prior `ACTIVE` QRs & unclaimed `HANDED_OFF` jobs |
| `GET /vendor/jobs` | Cognito JWT | Paginated query on `GSI1` (`<vendor_account_id>#HANDED_OFF`) |
| `POST /sessions` | Public (Throttled) | Binds `shop_session_id` server-side; returns `customer_token` + 60s S3 Pre-signed POST |
| `POST /sessions/{id}/handoff` | `X-Customer-Token` + `X-Idempotency-Key` | Verifies S3 `ChecksumSHA256`, executes atomic `TransactWriteItems` |
| `GET /sessions/{id}/status` | `X-Customer-Token` | Exponential-backoff status polling + retry UX |
| `POST /sessions/{id}/claim` | Cognito JWT | Ownership check + `ChecksumSHA256` re-check + 30s Pre-signed GET + wrapped DEK |
| `POST /sessions/{id}/reject` | Cognito JWT | Marks `REJECTED` + immediate S3 delete |
| `POST /sessions/{id}/confirm-fetch` | Cognito JWT | Immediate S3 delete + marks `FETCHED` |
| `POST /sessions/{id}/shred` | Customer Token OR Cognito JWT | Idempotent S3 delete + marks `SHREDDED` |

---

## 9. Threat Model & Honest Security Boundaries

| Protected (In-Scope) | Out-of-Scope (Honest Limits) |
| :--- | :--- |
| **Honest-but-curious cloud provider:** AWS only sees ciphertext, ephemeral public keys, wrapped DEKs, and non-identifying metadata. | **Compromised shop OS:** Keyloggers, OS malware, malicious browser extensions, and virtual memory swap files. |
| **Accidental local persistence:** No `Downloads` folder copies, `Cache-Control: no-store`, static-only PWA Service Worker. | **Physical / analog capture:** Photographing the monitor or printout with a second phone (deterred via **forensic watermarking**). |
| **Untrusted PDF rendering:** Single-page memory budgeting (max 50 pages, 4096×4096 px, 10s timeout), isolated PDF.js Web Worker (`isEvalSupported: false`, `enableScripting: false`). | **Printer spooler & firmware:** OS print spoolers and hardware printer memory remain outside browser control. |

*Assumption: The deployed frontend bundle and CI/CD pipeline are trusted (enforced via dependency pinning, local PDF.js bundling, strict CSP with explicit AWS origins, zero third-party analytics, and privacy-preserving structured logs).*

---

## 10. Repository Structure & Local Setup

```text
.
├── frontend/                   # Single React PWA (AWS Amplify)
│   ├── src/
│   │   ├── crypto/             # Module A: ZFPV-1, AES-GCM, ECDH, HKDF + KATs
│   │   ├── pages/customer/     # Module C: QR Scanner, Upload, Live Status, Shred
│   │   ├── pages/vendor/       # Module D: Cognito Login, Dynamic QR, Queue, PDF.js Print
│   │   └── sw.ts               # Static-only Service Worker (never caches sessions/S3)
│   └── package.json
├── backend/                    # Module B: AWS Serverless (Python 3.12 / Boto3)
│   ├── lambdas/                # 7+ single-responsibility functions
│   └── template.yaml           # AWS SAM / CloudFormation (S3, KMS, DDB, Cognito, EB)
└── docs/
    └── zero_footprint_vault_v2_3_final.md
```

### Quick Start
```bash
# 1. Run Cryptographic Known-Answer Tests (KATs) & Negative Suite
cd frontend && npm install && npm run test:crypto

# 2. Deploy Serverless Backend (AWS SAM)
cd ../backend && sam build && sam deploy --guided

# 3. Start Frontend Locally
cd ../frontend && npm run dev
```

---

## License
Distributed under the MIT License. See `LICENSE` for more information.