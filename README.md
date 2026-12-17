# ZeroTray

[![Platform](https://img.shields.io/badge/vendor_app-Windows_Electron-0078D6?logo=electron&logoColor=white)](#vendor-desktop-app)
[![Frontend](https://img.shields.io/badge/web-React_%2B_Vite-61DAFB?logo=react&logoColor=black)](#three-surface-architecture)
[![Crypto](https://img.shields.io/badge/crypto-Web_Crypto_API_(AES--256--GCM)-2E7D32)](#security--cryptographic-design)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](#license)

**Zero-knowledge, burn-after-print document handoff for public print shops, hotels, and cyber cafes.**

ZeroTray eliminates the persistent digital trail left behind when printing sensitive documents on untrusted machines. Documents are normalized and encrypted client-side in the browser, delivered to a hardened Electron desktop terminal that blocks screen capture and virtual PDF printers, printed silently to physical hardware, and purged from RAM and the Windows print spooler immediately upon completion.

---

## Table of Contents

- [Problem & Threat Model](#problem--threat-model)
- [System Architecture](#system-architecture)
- [Repository Structure](#repository-structure)
- [Security & Cryptographic Design](#security--cryptographic-design)
- [Engineering Mitigations & Edge Cases](#engineering-mitigations--edge-cases)
- [Getting Started](#getting-started)
- [Release & Auto-Update Pipeline](#release--auto-update-pipeline)
- [Roadmap / Future Scope](#roadmap--future-scope)
- [License](#license)

---

## Problem & Threat Model

Printing an ID proof, boarding pass, or exam admit card at a public terminal typically exposes the document across four retention surfaces:
1. **Transport:** Unencrypted WhatsApp/email threads or USB drives.
2. **Browser / OS Cache:** `Downloads/` folders, Chromium HTTP/GPU disk caches, and print preview temp files.
3. **Host Exfiltration:** Screenshots, screen recording, or routing jobs to virtual printers (`Microsoft Print to PDF`, `XPS`, `OneNote`).
4. **Spooler Artifacts:** Unshredded `.spl` and `.shd` files lingering in `C:\Windows\System32\spool\PRINTERS`.

ZeroTray assumes the **vendor machine is semi-trusted for physical printing only** and enforces strict client-side encryption, OS-level capture prevention, locked print parameters, and post-print memory/spooler sanitization.

---

## System Architecture

ZeroTray is decoupled into three independent surfaces rather than a monolithic web application:

```text
┌────────────────────────┐      ┌────────────────────────────────────────┐
│  Product Landing Page  │─────▶│        Customer Web App (PWA)          │
│     (Public Web)       │      │  • Zero-login, browser-only            │
│  • Overview & docs     │      │  • Local PDF merge/prep (pdf-lib)      │
│  • .exe download link  │      │  • Client-side encrypt (ZFPV-1)        │
└────────────────────────┘      │  • At-Shop QR & Early Upload modes     │
                                └───────────────────┬────────────────────┘
                                                    │ Encrypted Payload + Wrapped DEK
                                                    ▼
                                ┌────────────────────────────────────────┐
                                │   Vendor Desktop App (Electron / Win)  │
                                │  • Rolling ephemeral ECDH key buffer   │
                                │  • setContentProtection(true)          │
                                │  • Physical-only printer filter        │
                                │  • Custom Silent Print Modal           │
                                │  • RAM zeroing + Spooler Watchdog      │
                                │  • GitHub Releases Auto-Updater        │
                                └───────────────────┬────────────────────┘
                                                    │ webContents.print({ silent: true })
                                                    ▼
                                         [ Physical Printer ]
```

| Surface | Runtime | Responsibilities |
| :--- | :--- | :--- |
| **Product Landing Page** | Static Web | Product overview, routing to the Customer Web App, and direct Windows installer (`.exe`) distribution. |
| **Customer Web App** | Browser (Zero-Login) | Local image-to-PDF normalization (`pdf-lib`), client-side encryption, **At-Shop** instant dispatch, and **Early Upload** local staging (`IndexedDB`). |
| **Vendor Desktop App** | Electron (Windows) | Replaces browser-based vendor portals with native hardware filtering, anti-capture enforcement, silent printing, forensic watermarking, and spooler shredding. |

---

## Repository Structure

```text
zerotray/
├── apps/
│   ├── landing/               # Public product landing page & installer download portal
│   ├── customer-web/          # Zero-login Customer POV React/Vite web app
│   └── vendor-electron/       # Hardened Electron Vendor Desktop App
│       ├── src/main/          # Main process: IPC, printer filter, silent print, spooler watchdog
│       ├── src/preload/       # Context-isolated IPC bridge
│       └── src/renderer/      # React UI: QR display, queue, custom Print Modal, PDF.js canvas
├── packages/
│   └── crypto/                # Shared ZFPV-1 envelope spec (Web Crypto AES-256-GCM + ECDH P-256)
└── package.json               # Workspace scripts & shared tooling
```

---

## Security & Cryptographic Design

### 1. Client-Side Envelope (`ZFPV-1`)
- **Normalization:** Images and multi-file uploads are merged into a single PDF in browser memory (`pdf-lib`) prior to encryption.
- **Encryption:** Each job generates a fresh symmetric Data Encryption Key (`DEK`) using `AES-256-GCM` via the native Web Crypto API.
- **Key Exchange:** The `DEK` is wrapped against the vendor terminal's ephemeral `ECDH P-256` public key embedded in the active QR code.
- **Early Upload Staging:** Pre-encrypted bundles and keys are staged locally in browser `IndexedDB` (or portable URL fragment `/pickup/<id>#<DEK>`) so users can prepare documents ahead of arrival without server-side plaintext storage.

### 2. Vendor Terminal Hardening (Electron)
- **Anti-Capture:** Enforces `win.setContentProtection(true)` to black out screenshots and screen-recording tools.
- **Zero Disk Cache:** Launches Chromium with HTTP and GPU disk caches disabled.
- **Virtual Printer Blocking:** Queries `webContents.getPrintersAsync()` and strips all non-physical drivers (`Microsoft Print to PDF`, `Save as PDF`, `OneNote`, `XPS`, `Fax`).
- **Locked Print Parameters:** Replaces `window.print()` and native OS dialogs with a custom React Print Modal:
  - **Locked:** `Copies` and `Page Range` (bound to customer metadata).
  - **Editable:** `Physical Printer`, `Color/Grayscale`, and `Paper Size/Duplex`.
- **Forensic Watermarking:** Renders a low-opacity overlay (`vendor_id • #counter_tag • timestamp`) on the print canvas.
- **Post-Print Sanitization:**
  - Zero-overwrites decrypted `ArrayBuffer`s in memory (`buffer.fill(0)`).
  - Runs a Windows Print Spooler Watchdog that overwrites and unlinks `.spl` and `.shd` files in `C:\Windows\System32\spool\PRINTERS`.

---

## Engineering Mitigations & Edge Cases

| Edge Case | Root Cause | Mitigation |
| :--- | :--- | :--- |
| **QR Rotation Mid-Transfer** | Short-lived QR rotation invalidates the active key if a user takes time selecting files. | Initiating a handshake triggers a session grace window while Vendor RAM retains a rolling buffer of recent ephemeral ECDH private keys until transfer completion or hard expiry. |
| **Driver `pageRanges` Ignored** | `webContents.print({ silent: true, pageRanges })` behaves inconsistently across Windows printer drivers. | Only the customer-approved page range is pre-sliced and rendered onto the hidden print canvas before calling `webContents.print()`. |
| **Silent Print Auto-Scaling** | Bypassing native OS dialogs can trigger default driver margins or unwanted scaling. | Explicitly enforces `pageSize: 'A4'` and `margins: { marginType: 'none' }` in the Electron print payload. |
| **Incognito `IndexedDB` Loss** | Private browsing clears `IndexedDB` on tab close, losing staged Early Upload jobs. | Detects non-persistent storage on mount and surfaces a banner prompting users to keep the tab open or copy their `/pickup/<id>#<DEK>` link. |
| **Spooler File-Lock Contention** | Shredding `.spl`/`.shd` files while Windows is still spooling large jobs throws `EBUSY`. | Watchdog polls print job completion status before executing zero-overwrite and unlink routines. |

---

## Getting Started

### Prerequisites
- **Node.js** `>= 18.x`
- **npm** `>= 9.x` (or `pnpm`)
- **Windows 10/11** (required for testing physical printer filtering, `setContentProtection`, and Windows spooler shredding in the Vendor App)

### Installation

```bash
git clone https://github.com/<your-org>/zerotray.git
cd zerotray
npm install
```

### Running Locally

Start each surface independently from the workspace root:

```bash
# 1. Product Landing Page
npm run dev --workspace=apps/landing

# 2. Customer Web App (Browser)
npm run dev --workspace=apps/customer-web

# 3. Vendor Desktop App (Electron)
npm run dev --workspace=apps/vendor-electron
```

### Building the Vendor Installer

```bash
npm run build --workspace=apps/vendor-electron
```

Outputs the Windows installer (`.exe`) and update manifest (`latest.yml`) to `apps/vendor-electron/dist/`.

---

## Release & Auto-Update Pipeline

The Vendor Desktop App integrates `electron-updater` backed by **GitHub Releases**:
1. Tag a release (e.g., `v1.0.1`) and publish the built `.exe` and `latest.yml` to GitHub Releases.
2. Running vendor terminals poll for updates in the background, download verified artifacts, and apply patches automatically on restart—eliminating manual reinstalls at print shops.

---

## Roadmap / Future Scope

The following items are intentionally out of scope for the current release and planned for future iterations:
- **AWS Cloud Relay Infrastructure:** Ephemeral S3 ciphertext storage with lifecycle rules, DynamoDB session/TTL tables, Cognito vendor authentication, API Gateway + Lambda blind relay, and EventBridge scheduled shredders.
- **Cross-Platform Vendor Support:** Extending spooler sanitization and capture protection to macOS (CUPS) and Linux terminals.
- *(Note: Embedded WebView wrappers are explicitly excluded in favor of the dedicated native Electron architecture.)*

---

## License

Distributed under the MIT License. See `LICENSE` for more information.