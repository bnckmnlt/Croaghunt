# Changelog

All notable changes to **Croaghunt** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-17

### Added
- **Desktop Investigation Studio &amp; Focus Dock**: Cross-platform desktop shell (`Windows`, `macOS`, `Linux`, and Web Sandbox) featuring a custom frameless Investigator Window Title Bar (`data-tauri-drag-region` + Tauri v2 window IPC) and keyboard-accessible **Focus Dock** (`Alt+1` Session, `Alt+2` Verify, `Alt+3` Settings).
- **Whole-Window Optical Launch &amp; Unified Sign-In Gate**: Full-window startup sequence with dual quota modes—**Croaghunt Cloud** (account-managed Gemini quota with 2 Starter Trial credits, Credit Packs, and Monthly Pro via Polar.sh) and **Own Server Key (Unmetered)** (server-side `GEMINI_API_KEY` with zero Cloud credit deductions).
- **Order Source Ingestion &amp; Privacy Redaction**: Multi-screenshot order upload with scroll-overlap deduplication, PDF packing slip and CSV/text parsing, `O(1)` incremental canvas redaction brush for masking personal shipping addresses, and `SHA-256` locked **Expected Manifests**.
- **Two-Phase Video Input &amp; Local Peel-Trajectory Engine**: Support for live webcam capture (`Live-Captured`) and smartphone `.mp4`/`.mov`/`.webm` imports (`Imported-Video`), CPU-based 3-state card peel tracking, hand-jiggle suppression, duplicate counting, and low-glare crop selection.
- **Stateless Gemini OCR &amp; Factual Catalog Reconciliation**: Server-proxied card identification (`gemini-2.5-flash-lite` with automatic escalation to `gemini-2.5-flash`) cross-checked against a zero-stock-art factual catalog for English *Magic: The Gathering* and *Pok&eacute;mon TCG*.
- **Post-Count Review &amp; Signed 1080p Evidence Bundles**: Timestamp-synced discrepancy review, &plusmn;1.0s alternate-frame retry, `User-Annotated` manual overrides, side-by-side 70/30 `1920x1080` Evidence Video compositor, single-page `discrepancy-summary.png`, `dispute-message.txt`, and `Ed25519`-signed `verification-certificate.json`.
- **Zero-Upload Certificate Verifier**: Local Web Crypto (`SHA-256` + `Ed25519`) certificate and raw-video integrity verifier.
- **Defense-in-Depth Security &amp; CI Release Gate**: Startup/build `assertSafeClientEnv` leak guard, strictly in-memory Bearer token client (`src/utils/authClient.ts`), outbound error token redaction, raw-body `HMAC-SHA256` Polar webhook verification, automated repository guardrails (`npm run check`), and GitHub Actions CI.
