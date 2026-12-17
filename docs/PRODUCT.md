# Croaghunt Product Overview &amp; Workflow Guide

**Croaghunt** is a cross-platform desktop investigation studio (`Windows`, `macOS`, `Linux`, plus browser sandbox preview) built for trading card singles buyers, collectors, trade counterparties, and marketplace dispute reviewers.

It reconciles a physical **Card Stack** shown in an unbroken unboxing-and-counting video against a locked **Expected Manifest**, producing a compact, cryptographically signed **Evidence Bundle** without uploading raw video files or personal shipping details to the cloud.

---

## 1. Core Design Principles

1. **Local-First Privacy**: Raw unboxing footage, shipping labels, street addresses, and microphone audio remain strictly on the user&apos;s machine. Only redacted Order Source files and cropped Count Phase card images transit the stateless OCR proxy.
2. **Native Desktop Ergonomics**: Designed as a focused desktop application rather than a marketing website—featuring a whole-window optical launch screen, a custom cross-platform Investigator Window Title Bar (`Windows`, `macOS`, `Linux`), single-elevation hairline workspaces, and an anchored bottom **Focus Dock** (`Alt+1`, `Alt+2`, `Alt+3`).
3. **Zero Stock Card Artwork**: Every Evidence Bundle, preview overlay, and Discrepancy Summary displays only the buyer&apos;s actual physical camera crops paired with factual catalog identifiers (`Card Name`, `Set Code`, `Collector Number`, `Finish`).
4. **Transparent Provenance &amp; Attribution**: Every certificate and summary records whether footage was `Live-Captured` or `Imported-Video`, and distinguishes `AI-Verified` identifications from manual `User-Annotated` edits.

---

## 2. Startup &amp; Desktop Workspace

### Whole-Window Launch &amp; Unified Sign-In Gate
When freshly launched, Croaghunt runs a full-window optical reticle boot sequence and transitions into a centered sign-in gate where the operator chooses their quota path:
- **Sign in with Croaghunt Cloud** — Attaches account-managed Gemini quota (including Starter Trial credits, Credit Packs, or Monthly Pro subscriptions) via an in-memory session token.
- **Use Own Server Key (Unmetered)** — Uses the operator&apos;s own `GEMINI_API_KEY` configured externally in the server `.env` environment with zero Cloud credit deductions.

First-time operators then complete a concise 3-step workspace walkthrough (`Order & Redact`, `Unbox & Peel`, `Signed 1080p Proof`) before entering the main workbench.

### Anchored Focus Dock &amp; Window Chrome
- **Title Bar**: Adapts automatically (or via **Settings &rarr; General &rarr; Window Title Bar Layout**) to Windows caption controls, macOS Coral/Amber/Emerald traffic lights, or Linux circular headerbar buttons, alongside a quick-access Quota &amp; Credits trigger.
- **Focus Dock**:
  - `Alt+1` **Session** — Active 5-step Verification Session with inline step switcher (`1 Order` &rarr; `5 Bundle`).
  - `Alt+2` **Verify** — Standalone Zero-Upload Certificate Verifier.
  - `Alt+3` **Settings** — General desktop preferences, Account &amp; API Gateway switcher, Subscription &amp; Credits, and Privacy &amp; Storage controls.

---

## 3. The 5-Step Verification Session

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

### Step 5: Signed 1080p Evidence Bundle
Exports four synchronized artifacts ready for marketplace support tickets or trade resolution:
1. **`annotated-evidence.webm` / `.mp4`** — `1920x1080` 70/30 split layout pairing original video playback (left 70%) with a live running tally, provenance header, and physical crop ledger (right 30%).
2. **`discrepancy-summary.png`** — High-contrast single-page visual audit sheet highlighting variances and actual camera crops.
3. **`dispute-message.txt`** — Concise, factual plain-text summary formatted for seller or support threads.
4. **`verification-certificate.json`** — Canonical JSON binding `rawVideoSha256`, `orderSourceSha256`, locked manifest, timestamped reveals, and an `Ed25519` cryptographic signature.

---

## 4. Zero-Upload Certificate Verifier (`Alt+2`)

Counterparties can audit any Croaghunt claim without creating an account or uploading video files:
1. Open the **Verify** tab (`Alt+2`).
2. Drop `verification-certificate.json` (and optionally the buyer&apos;s raw video file).
3. Croaghunt recomputes the canonical payload digest and verifies the `Ed25519` public-key signature and `SHA-256` raw video hash locally via Web Crypto—immediately flagging even a 1-byte tamper.

---

## 5. Quota, Subscriptions &amp; Credit Packs

| Mode | Quota Source | Credit Deduction | Evidence Watermark |
| --- | --- | --- | --- |
| **Croaghunt Cloud — Starter Trial** | Account-managed SaaS quota (`2` initial credits) | `1 Credit` / session (up to 200 cards) | Trial badge applied |
| **Croaghunt Cloud — Paid Packs &amp; Monthly Pro** | `5-Credit Pack`, `15-Credit Pack`, or `Monthly Pro (60/mo)` via Polar.sh | `1 Credit` / session (auto-refunded on 5xx errors) | **Unwatermarked** |
| **Own Server Key (Unmetered)** | Operator&apos;s own `GEMINI_API_KEY` in server `.env` | **`0 Credits` (Unmetered)** | **Unwatermarked** |
