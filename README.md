<p align="center">
  <img src="./public/brand/croaghunt-horizontal.svg" alt="Croaghunt" width="300" />
</p>

<h3 align="center">Local-First Trading Card Order Investigation &amp; Dispute Proof Studio</h3>

<p align="center">
  Verify <strong>Magic: The Gathering</strong> and <strong>Pok&eacute;mon TCG</strong> singles orders against unbroken unboxing footage and export cryptographically signed 1080p Evidence Bundles across <strong>Windows</strong>, <strong>macOS</strong>, and <strong>Linux</strong>.
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> &bull;
  <a href="./docs/PRODUCT.md">Product Guide</a> &bull;
  <a href="#quota--billing-modes">Quota &amp; Billing</a> &bull;
  <a href="#environment-variables--secret-hygiene">Environment Security</a> &bull;
  <a href="./SECURITY.md">Security Policy</a> &bull;
  <a href="./CHANGELOG.md">Changelog</a>
</p>

---

## Why Croaghunt?

High-volume singles buyers and collectors regularly face missing printings, non-foil/foil swaps, or miscounted duplicates—while sellers and marketplace reviewers struggle to audit 12-minute raw phone videos.

**Croaghunt** turns an unbroken **Unboxing Phase &rarr; Count Phase** video into a clean, tamper-evident **Evidence Bundle** in minutes without ever uploading your raw video, microphone audio, or shipping label to the cloud:

| Capability | How Croaghunt Handles It |
| --- | --- |
| **Desktop-Native Shell** | Whole-window optical launch gate, custom frameless Investigator Window Title Bar (`Windows`, `macOS`, `Linux`), and an anchored **Focus Dock** (`Alt+1` Session, `Alt+2` Verify, `Alt+3` Settings). |
| **Privacy-First Order Intake** | Upload marketplace screenshots, PDF packing slips, or CSV/text lists. Brush over personal street addresses locally before parsing, deduplicate scroll overlaps, and lock your **Expected Manifest**. |
| **Local Peel-Trajectory Tracking** | Runs locally on CPU to track card borders, filter out hand shake/thumb jiggles, count consecutive identical duplicates (`4x Lightning Bolt`), and pick low-glare crops. |
| **Dual-Path Gemini OCR + Factual Catalog** | Identifies redacted Order Sources and Count Phase card crops via server-side Gemini OCR (`gemini-2.5-flash-lite` escalating to `gemini-2.5-flash`), validated against a text-only factual catalog with zero stock card art. |
| **Signed 1080p Evidence Bundle** | Renders a side-by-side 70/30 `annotated-evidence.webm/.mp4`, single-page `discrepancy-summary.png`, copy-paste `dispute-message.txt`, and an Ed25519-signed `verification-certificate.json`. |
| **Zero-Upload Certificate Verifier** | Sellers and dispute agents drop the certificate and raw video into **Verify Certificate** (`Alt+2`) to validate `SHA-256` hashes and `Ed25519` signatures 100% locally via Web Crypto. |

---

## How a Verification Session Works

1. **01 / Order Source** — Import order screenshots, a packing slip PDF, or CSV text; mask personal shipping addresses locally; review parsed printings; and lock the **Expected Manifest**.
2. **02 / Video Input** — Record a live webcam session (`Live-Captured`) or load an existing `.mp4`/`.mov` recording (`Imported-Video`) and mark the exact timestamp where sealed unboxing ends and card-by-card counting begins.
3. **03 / Card Verification** — Run local Peel-Trajectory extraction on Count Phase frames and reconcile physical card crops against the locked Expected Manifest (`Matched`, `Variant Mismatch`, `Missing`, `Extra`, `Unidentified`).
4. **04 / Post-Count Review** — Jump directly to discrepancy timestamps, scrub &plusmn;1.0s to retry a glare-free frame, or apply a manual correction (permanently badged `User-Annotated`).
5. **05 / Evidence Bundle** — Export the 1080p timestamped Evidence Video, Discrepancy Summary sheet, dispute message, and Ed25519-signed Verification Certificate.

For full product workflows, provenance tiers, and UX specifications, read **[`docs/PRODUCT.md`](./docs/PRODUCT.md)**.

---

## Quota &amp; Billing Modes

Croaghunt supports two server-protected Gemini quota paths—selectable from the Welcome launch gate, **Settings &rarr; Account &amp; API Gateway**, or the **Credits &amp; Plans** dialog:

1. **Croaghunt Cloud (Account-Managed Quota + Subscriptions / Credit Packs)**
   - Signing in links server-managed Gemini OCR capacity directly to your Croaghunt Cloud account using an in-memory session token (no raw API key ever touches the client device).
   - Accounts include **2 Starter Trial** Verification Credits (`1 Credit` per Verification Session, up to 200 cards).
   - Top up anytime via **5-Credit Pack**, **15-Credit Pack**, or **Monthly Pro (60 Credits/mo)** to increase quota and unlock unwatermarked 1080p Evidence Bundles.
2. **Own Server Key (Unmetered)**
   - Operators running locally or self-hosting with their own `GEMINI_API_KEY` configured in `.env` can switch to **Own Server Key (Unmetered)**.
   - Sessions run **unmetered** (`0` Cloud Verification Credits deducted, never blocked at `0` Cloud credits, unwatermarked exports) while keeping the API key strictly inside the backend process.

---

## Architecture

```text
React 19 + TypeScript Desktop UI (Vite + Tailwind CSS v4)
  ├── Whole-Window Launch Gate (SplashScreen) + First-Run Setup (OnboardingModal)
  ├── Focus Dock Shell + Cross-Platform Frameless Window Title Bar (Windows / macOS / Linux)
  │     └── DesktopWindowBridge       (Runtime Tauri v2 window IPC + Web Fullscreen/Dock fallbacks)
  ├── Local MediaPipelinePort
  │     ├── BrowserCanvasMediaAdapter (HTML5 Canvas, Web Crypto SHA-256, MediaRecorder)
  │     └── TauriNativeMediaAdapter   (Tauri v2 IPC -> Rust ONNX + locked LGPL FFmpeg sidecar)
  ├── Local Verification Engine (Pure CPU)
  │     ├── PeelTrajectoryTracker     (3-state peel state machine + glare/sharpness scoring)
  │     ├── TallyReconciler           (Matched / Variant Mismatch / Missing / Extra / Unidentified)
  │     └── CertificateVerifier       (Client-side Web Crypto SHA-256 + Ed25519 verification)
  └── Stateless Backend Proxy & SaaS Entitlement Seam (Express on Node.js)
        ├── Startup & Build Env Guard (Blocks VITE_ / PUBLIC_ exposure of private server secrets)
        ├── /api/auth/saas-exchange, /session, /logout (In-memory Bearer auth + Local SaaS Emulator)
        ├── /api/sessions/parse-order
        ├── /api/sessions/:id/reserve-credit (Metered Cloud credit OR unmetered Own Server Key)
        ├── /api/sessions/:id/identify-cards (220-crop & 450 KB caps + 5xx auto-refund)
        ├── /api/sessions/:id/sign-certificate (Server Ed25519 signing, zero video storage)
        ├── /api/devices & /api/devices/revoke (3-device license cap management)
        └── /api/webhooks/polar (Raw-body HMAC-SHA256 verified Polar.sh fulfillment)
```

---

## Quick Start

### Prerequisites

- **Node.js 20+** (Node.js 22 LTS recommended)
- *(Optional for live Gemini OCR)* A server-side Gemini API key configured in `.env` (deterministic sample order &amp; synthetic card stack demos work out of the box without external keys)

### Install &amp; Run Locally

```bash
git clone https://github.com/<your-org>/croaghunt.git
cd croaghunt
npm install
cp .env.example .env
# Add GEMINI_API_KEY in .env if running live OCR (never commit .env to Git)
npm run dev
```

Open **`http://localhost:3000`**.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express API proxy + Vite development server on port `3000` |
| `npm run check` | Run repository/secret guardrails, TypeScript check, and all 14 contract tests |
| `npm run build` | Build production frontend bundle into `dist/` (enforces `assertSafeClientEnv`) |
| `npm run lint` | Run static TypeScript typecheck (`tsc --noEmit`) |
| `npm test` | Run Preferences, Verification Engine, Backend API, Auth &amp; Security tests |
| `npm start` | Run production server (`NODE_ENV=production node server.ts`) |

---

## Environment Variables &amp; Secret Hygiene

Copy [`.env.example`](./.env.example) to an untracked `.env` file for local development.

- **Never commit `.env`, `.env.*`, or `*.pem` files.** Both [`.gitignore`](./.gitignore), [`scripts/verify-guardrails.mjs`](./scripts/verify-guardrails.mjs), and [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) block secret files and populated `.env.example` credentials automatically.
- **Never prefix private secrets with `VITE_`, `PUBLIC_`, `NEXT_PUBLIC_`, or `REACT_APP_`.** Both `vite.config.ts` and `server.ts` execute `assertSafeClientEnv` at startup and abort immediately if a server credential uses a client-bundled prefix.

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Server only | Live OCR | Server-side Gemini API key powering **Own Server Key (Unmetered)** mode and local SaaS emulation. Never sent to the browser/WebView. |
| `PORT` | Server only | Optional | HTTP port for the Express + frontend host (defaults to `3000`). |
| `APP_URL` | Server only | Optional | Public origin URL (defaults to `http://localhost:3000`). |
| `GEMINI_FLASH_MODEL` | Server only | Optional | Escalation &amp; order manifest OCR model (`gemini-2.5-flash`). |
| `GEMINI_FLASH_LITE_MODEL` | Server only | Optional | High-speed default card crop OCR model (`gemini-2.5-flash-lite`). |
| `POLAR_WEBHOOK_SECRET` | Server only | **Production** | Raw-body HMAC-SHA256 secret for `POST /api/webhooks/polar`. Optional in local sandbox; required when `NODE_ENV=production`. |
| `ED25519_PRIVATE_KEY_PEM` | Server only | **Production** | Persistent PKCS#8 Ed25519 private key (PEM) for Verification Certificate signing (ephemeral keypair generated in dev if omitted). |
| `CROAGHUNT_SAAS_UPSTREAM_URL` | Server only | Optional | Hosted Croaghunt Cloud SaaS gateway URL. Leave empty locally to run the built-in Local SaaS Auth &amp; Entitlement Emulator. |

---

## Desktop Packaging (Tauri v2 — Windows, macOS &amp; Linux)

Croaghunt includes cross-platform Tauri v2 configuration under [`src-tauri/`](./src-tauri/):

- **[`src-tauri/tauri.conf.json`](./src-tauri/tauri.conf.json)**: Configures `"decorations": false` for the custom Windows/macOS/Linux Investigator Window Title Bar, enforces a strict desktop `Content-Security-Policy`, and declares the locked `binaries/ffmpeg` sidecar.
- **[`src-tauri/capabilities/default.json`](./src-tauri/capabilities/default.json)**: Grants least-privilege window permissions (`minimize`, `toggle-maximize`, `is-maximized`, `close`, `start-dragging`) with zero shell execution.
- **Dual-Runtime Detection**: [`src/media/mediaPipeline.ts`](./src/media/mediaPipeline.ts) and [`src/media/desktopWindowBridge.ts`](./src/media/desktopWindowBridge.ts) detect `'__TAURI_INTERNALS__' in window` at runtime so Web Preview and native Tauri builds share one codebase cleanly.

---

## Documentation &amp; Release Governance

- **[Product Overview &amp; Workflow Guide](./docs/PRODUCT.md)** — End-to-end feature breakdown, session lifecycle, quota modes, and evidence guarantees.
- **[Brand Guidelines](./docs/BRAND_GUIDELINES.md)** — Official transparent vector lockups (`public/brand/`), 60-30-10 Investigation color tokens, and cross-platform title bar design.
- **[Security Policy](./SECURITY.md)** — Threat boundaries, environment isolation, in-memory session tokens, webhook HMAC verification, and vulnerability reporting.
- **[Contributing Guide](./CONTRIBUTING.md)** — Local setup, architectural &amp; performance rules, and pre-PR checks (`npm run check`).
- **[Changelog](./CHANGELOG.md)** — Release history (`v1.0.0`).
- **[License](./LICENSE)** — Released under the MIT License.
