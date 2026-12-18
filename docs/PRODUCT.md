# Croaghunt Product Overview &amp; Workflow Guide

**Croaghunt** is a cross-platform desktop investigation studio (`Windows`, `macOS`, `Linux`, plus browser sandbox preview) built for trading card singles buyers, collectors, trade counterparties, and marketplace dispute reviewers.

It reconciles a physical **Card Stack** shown in an unbroken unboxing-and-counting video against a locked **Expected Manifest**, producing a compact, cryptographically signed **Evidence Bundle** without uploading raw video files or personal shipping details to the cloud.

---

## 1. Core Design Principles

1. **Local-First Privacy**: Raw unboxing footage, shipping labels, street addresses, microphone audio, exported Evidence Bundles, and the Session History Ledger remain strictly on the user&apos;s machine. Only redacted Order Source files and cropped Count Phase card images transit the stateless OCR proxy.
2. **Native Desktop Ergonomics**: Designed as a focused desktop application rather than a marketing website—featuring a whole-window optical launch screen, a custom cross-platform Investigator Window Title Bar (`Windows`, `macOS`, `Linux`), native Light &amp; Dark modes, centralized `@ui-sdk/react` controls, single-elevation hairline workspaces, and an anchored bottom **Focus Dock** (`Alt+1`, `Alt+2`, `Alt+3`, `Alt+4`).
3. **Zero Stock Card Artwork**: Every Evidence Bundle, preview overlay, and Discrepancy Summary displays only the buyer&apos;s actual physical camera crops paired with factual catalog identifiers (`Card Name`, `Set Code`, `Collector Number`, `Finish`).
4. **Transparent Provenance &amp; Attribution**: Every certificate and summary records whether footage was `Live-Captured` or `Imported-Video`, distinguishes `AI-Verified` identifications from manual `User-Annotated` edits, and indexes all bundle outputs in a tamper-evident `bundle-manifest.json`.

---

## 2. Startup &amp; Desktop Workspace

### Whole-Window Launch &amp; Unified Sign-In Gate
When freshly launched, Croaghunt runs a full-window optical reticle boot sequence and transitions into a centered sign-in gate where the operator chooses their quota path:
- **Sign in with Croaghunt Cloud** — Attaches account-managed Gemini quota (including 3 Starter Trial credits, Credit Packs, or Collector/Investigator subscriptions) via an in-memory session token.
- **Use Own Server Key (Unmetered)** — Uses the operator&apos;s own `GEMINI_API_KEY` configured externally in the server `.env` environment with zero Cloud credit deductions.

First-time operators then complete a concise 3-step workspace walkthrough (`Order & Redact`, `Unbox & Peel`, `Signed 1080p Proof`) before entering the main workbench.

### Anchored Focus Dock &amp; Window Chrome
- **Title Bar**: Adapts automatically (or via **Settings &rarr; General &rarr; Window Title Bar Layout**) to Windows caption controls, macOS Coral/Amber/Emerald traffic lights, or Linux circular headerbar buttons, alongside a quick Light/Dark toggle and Quota &amp; Credits trigger.
- **Focus Dock**:
  - `Alt+1` **Session** — Pre-Session Initialization, active 5-step Verification Session (`1 Order` &rarr; `5 Bundle`), and Post-Export Finalization.
  - `Alt+2` **History** — Local Session History &amp; Evidence Ledger for searching, resuming drafts, opening bundle folders, re-verifying checksums, relinking moved bundles, and exporting CSV audit logs.
  - `Alt+3` **Verify** — Standalone Zero-Upload Certificate Verifier (also directly preloaded from Finalization or History).
  - `Alt+4` **Settings** — General desktop preferences, default Evidence Bundle output location, Account &amp; API Gateway switcher, Subscription &amp; Credits, and Privacy &amp; Storage controls.

---

## 3. End-to-End Verification Session Lifecycle

### Pre-Session Initialization (Before Step 1)
Every new session opens in **Session Initialization** (with quick entry to resume an active draft or browse past sessions in **History**):
- **Case Metadata**: Session Name, Purpose (`Marketplace Dispute`, `High-Value Intake`, `Trade Verification`, `Routine Audit`), Order / Case Reference ID, Operator / Owner, and Case Notes.
- **Evidence &amp; Output Configuration**: Output folder selection (native OS folder picker via Tauri v2 / File System Access API, or local IndexedDB Vault fallback), Peel Detection Sensitivity (`Balanced`, `Strict`, `Sensitive`), Preferred Export Container (`WEBM` / `MP4`), and Provenance defaults.
- **Readiness Overview &amp; Skip-to-Step-1**: Displays the 5-step roadmap and required inputs (redacted order source + unbroken unboxing/count video), with a persistent option for returning operators to jump straight in when defaults are already configured.

### Step 1: Order Source &amp; Expected Manifest
- **Inputs**: Multi-screenshot marketplace orders (with automatic scroll-overlap deduplication), PDF packing slips, or pasted CSV/text lists (`Magic: The Gathering` and `Pokémon TCG`).
- **Local Privacy Brush**: Before running OCR, users brush high-opacity redaction masks over personal names, street addresses, or tracking barcodes directly on an HTML5 canvas.
- **Manifest Lock**: Users review parsed quantities, set codes, collector numbers, and finishes (rows where omitted quantities defaulted to `1` are highlighted in amber), then lock the **Expected Manifest** (`SHA-256` hashed).

### Step 2: Two-Phase Video Input
- **Live Webcam (`Live-Captured`)**: Records an unbroken stream with a 5-second package inspection guide (`Unboxing Phase`) followed by a one-click transition into card-by-card peeling (`Count Phase`).
- **Smartphone File (`Imported-Video`)**: Loads `.mp4`, `.mov`, or `.webm` recordings locally, computes the raw file&apos;s `SHA-256` digest in Web Crypto, and lets the user scrub to mark the exact `Count Phase` start timestamp.

### Step 3: Card Verification
- **Local Peel-Trajectory Engine**: Tracks each card moved off the stack on CPU, ignoring minor hand movement (`Balanced`, `Strict`, or `Sensitive` presets) so consecutive identical cards (`4x Lightning Bolt`) are counted accurately without double-counting thumb jiggles.
- **Glare-Aware Crop Selection**: Evaluates frame sharpness and specular foil glare, attaching a secondary angled crop automatically when foil reflections obscure collector text.
- **Stateless Factual Reconciliation**: Crops are identified via `gemini-2.5-flash-lite` (escalating uncertain reads to `gemini-2.5-flash`), cross-checked against the factual card catalog, and classified as:
  - `Matched` — Name, set, collector number, and finish match an expected line item.
  - `Variant Mismatch` — Card name matches, but set code, collector number, or foil finish differs.
  - `Missing` — Expected line item quantity was not observed in the physical stack.
  - `Extra` — Physical card observed beyond expected manifest quantities.
  - `Unidentified` — Low-confidence or obstructed crop queued for Step 4 review.

### Step 4: Post-Count Review
- Lists every physical reveal and missing item with one-click video timestamp seeking.
- **Alternate Frame Retry**: Scrub &plusmn;1.0s around glary or motion-blurred reveals to re-crop and re-verify a sharper frame.
- **Manual Annotation**: Override or fill in card details manually; any manually edited card is permanently badged `User-Annotated` in both the video overlay and signed certificate.

### Step 5: Signed 1080p Evidence Bundle &amp; Post-Export Finalization
Exports and locally indexes five synchronized artifacts ready for marketplace support tickets or trade resolution:
1. **`annotated-evidence.webm` / `.mp4`** — `1920x1080` 70/30 split layout pairing original video playback (left 70%) with a live running tally, provenance header, and physical crop ledger (right 30%).
2. **`discrepancy-summary.png`** — High-contrast single-page visual audit sheet highlighting variances and actual camera crops.
3. **`dispute-message.txt`** — Concise, factual plain-text summary formatted for seller or support threads.
4. **`verification-certificate.json`** — Canonical JSON binding `rawVideoSha256`, `orderSourceSha256`, locked manifest, timestamped reveals, and an `Ed25519` cryptographic signature.
5. **`bundle-manifest.json`** — Tamper-evident Table of Contents indexing every exported artifact&apos;s filename, byte size, MIME type, role, and `SHA-256` checksum alongside session metadata and provenance.

Immediately upon export, Croaghunt seals the session as **Finalized** and transitions into the **Post-Export Finalization** screen showing:
- Outcome summary (`Matched`, `Variant Mismatch`, `Missing`, `Extra`, `Unidentified`) and exact saved local folder path (`Windows`, `macOS`, `Linux`, or Local IndexedDB Vault).
- Interactive Artifact Manifest table with copyable `SHA-256` digests and one-click artifact previews/downloads.
- Direct actions: **Verify Bundle Now**, **Open Output Folder**, **Copy Dispute Text**, **View in History**, **Open in Verify Tab**, and **Start New Session**.

---

## 4. Session History &amp; Local Evidence Ledger (`Alt+2`)

All draft checkpoints, finalized sessions, credit transaction references, and indexed local bundle paths are persisted locally (`Tauri v2 FS` / `File System Access API` + `IndexedDB` local vault—zero cloud video or bundle storage):
- **Search, Filter &amp; Sort**: Filter across session name, case/order ID, owner, lifecycle status (`Draft`, `Finalized`, `Archived`), integrity state (`Verified`, `Unverified`, `Tampered`, `Missing Files`), discrepancy presence, and resolution status.
- **Draft Resume**: Pick up unfinished sessions directly at their last saved step.
- **1-Click Integrity Re-Verification &amp; Batch Audit**: Re-hash indexed artifacts against `bundle-manifest.json` and re-check the `Ed25519` signature locally, recording each check in the session&apos;s Verification Audit Trail.
- **Relink Moved Folder &amp; Import Bundle**: If a bundle folder was moved on disk or copied from another machine, relink or import its `bundle-manifest.json` + files to restore indexed verification immediately.
- **Post-Export Case Notes &amp; CSV Ledger Export**: Update dispute resolution status (`Open`, `Submitted`, `Resolved`, `Closed`) and follow-up notes strictly outside the signed certificate, and export a spreadsheet-safe CSV audit log.

---

## 5. Zero-Upload Certificate Verifier (`Alt+3`)

Counterparties can audit any Croaghunt claim without creating an account or uploading video files:
1. Open the **Verify** tab (`Alt+3`)—or click **Open in Verify Tab** from Finalization or History to preload the certificate automatically.
2. Drop `verification-certificate.json` (and optionally the buyer&apos;s raw video file).
3. Croaghunt recomputes the canonical payload digest and verifies the `Ed25519` public-key signature and `SHA-256` raw video hash locally via Web Crypto—immediately flagging even a 1-byte tamper.

---

## 5. Quota, Subscriptions &amp; Credit Packs

| Mode | Quota Source | Credit Deduction | Evidence Watermark |
| --- | --- | --- | --- |
| **Croaghunt Cloud — Starter Trial** | Account-managed SaaS quota (`3` initial credits) | `1 Credit` / session | Trial badge applied |
| **Croaghunt Cloud — Collector Pass (`$9/mo`)** | `25 Credits/mo` (rolls over up to `50`, up to `2` devices) via Polar.sh | `1 Credit` / session (auto-refunded on 5xx errors) | **Unwatermarked** |
| **Croaghunt Cloud — Investigator Pro (`$19/mo`)** | `80 Credits/mo` (rolls over up to `160`, up to `220` cards/session, `3` devices) via Polar.sh | `1 Credit` / session (auto-refunded on 5xx errors) | **Unwatermarked** |
| **Croaghunt Cloud — Top-Up Packs (`$7.99` / `$19.99`)** | Non-expiring `15-Credit Mailday` or `50-Credit Vault` pack via Polar.sh | `1 Credit` / session (auto-refunded on 5xx errors) | **Unwatermarked** |
| **Own Server Key (Unmetered)** | Operator&apos;s own `GEMINI_API_KEY` in server `.env` | **`0 Credits` (Unmetered)** | **Unwatermarked** |
