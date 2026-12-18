# Contributing to Croaghunt

Thank you for helping improve **Croaghunt**.

## Local Development Setup

1. **Install dependencies** (Node.js 20+ required; Node.js 22 LTS recommended):
   ```bash
   npm install
   ```
2. **Create your local untracked `.env`** from the template:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` in `.env` when testing live Gemini OCR routes. Deterministic sample orders and synthetic card-peel videos run out of the box even without external keys.
3. **Start the development server** on `http://localhost:3000`:
   ```bash
   npm run dev
   ```

---

## Secret &amp; Repository Hygiene Rules

- **Never commit `.env`, `.env.*`, `*.pem`, `*.key`, or credential JSON files.** Keep only `.env.example` tracked, with all secret values left blank (`GEMINI_API_KEY=`, `POLAR_WEBHOOK_SECRET=`, `ED25519_PRIVATE_KEY_PEM=`).
- **Never prefix server credentials with `VITE_`, `PUBLIC_`, `NEXT_PUBLIC_`, or `REACT_APP_`.** `assertSafeClientEnv` aborts both Vite builds and server startup if a private key uses a client-bundled prefix.
- **Never add client-side API key input fields or persist auth tokens in Web Storage.** Session tokens in `src/utils/authClient.ts` remain strictly in JS memory, and Gemini calls execute exclusively on `/api/sessions/*`.
- **Keep internal scratch/planning notes out of Git.** Only public repository documentation (`README.md`, `docs/PRODUCT.md`, `docs/BRAND_GUIDELINES.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE`) belongs in commits.

---

## Engineering &amp; Desktop UX Standards

- **Canonical Domain Vocabulary**: Preserve exact domain types across TypeScript interfaces (`src/types/domain.ts`), API payloads, and UI copy:
  `Verification Session`, `Unboxing Phase`, `Count Phase`, `Post-Count Review`, `Order Source`, `Expected Manifest`, `Card Stack`, `Matched`, `Variant Mismatch`, `Missing`, `Extra`, `Unidentified`, `AI-Verified`, `User-Annotated`, `Live-Captured`, `Imported-Video`, `Evidence Bundle`, `Discrepancy Summary`, `Verification Certificate`, `Verification Credit`.
- **Whole-Window Desktop Flow &amp; Open Hairline Layout**:
  - Startup splash (`SplashScreen`) and first-run setup (`OnboardingModal`) render across the full window prior to mounting `DesktopShell`.
  - Separate workspace panes with whitespace and `1px` semantic hairlines (`border-ch-border`) rather than nested cards-within-cards, use centralized `@ui-sdk/react` controls from `src/components/ui/primitives.tsx`, and format all numeric telemetry/hashes with `tabular-nums`.
- **Main-Thread &amp; Canvas Performance**:
  - Draw incremental `O(1)` segments on high-frequency `pointermove` redaction strokes rather than replaying stroke arrays per event.
  - Render `<canvas>` video playback at 60fps while throttling React `setState` clock/scrubber updates to ~10Hz (`>= 90ms`), yield periodically during CPU frame stepping, and revoke every temporary `URL.createObjectURL`.
- **Zero Stock Card Artwork**: Never fetch, bundle, or display copyrighted card scans or stock art; display only the buyer&apos;s own physical camera crops alongside factual catalog text.
- **Dual-Runtime Tauri v2 / Web Compatibility**: Keep native capabilities behind `src/media/mediaPipeline.ts`, `src/media/desktopWindowBridge.ts`, and `src/media/localLedger.ts` using runtime `__TAURI_INTERNALS__` detection—never add static top-level `@tauri-apps/api` imports in `src/`.

---

## Pre-PR Verification Checklist

Run the full verification suite locally before committing or opening a pull request:

```bash
npm run check
npm run build
```

`npm run check` runs `scripts/verify-guardrails.mjs` (secret boundary, `.env.example` hygiene, zero basis/scratch artifacts, domain &amp; runtime checks), `tsc --noEmit`, and all 19 unit, bundle-manifest, cryptographic, auth, and API contract tests.
