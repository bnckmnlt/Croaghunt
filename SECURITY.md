# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.0.x` | Yes |

## Reporting a Vulnerability

Please **do not** open public GitHub issues for suspected security vulnerabilities. Report security findings privately via GitHub&apos;s **Report a vulnerability** advisory tab (or contact the repository maintainers directly) with:

1. Affected boundary (React/WebView UI, Express `/api/*` proxy, SaaS Auth gateway seam, `CertificateVerifier` cryptography, or Tauri v2 IPC).
2. Minimal steps to reproduce or proof-of-concept payload.
3. Expected vs. actual security impact.

---

## Security &amp; Privacy Architecture

Croaghunt enforces defense-in-depth across repository hygiene, local client execution, and stateless backend boundaries:

### 1. Environment &amp; Secret Isolation
- **Server-Only Credentials**: `GEMINI_API_KEY`, `POLAR_WEBHOOK_SECRET`, `ED25519_PRIVATE_KEY_PEM`, and `CROAGHUNT_SAAS_UPSTREAM_URL` live exclusively in unprefixed Node.js `process.env`. No API key input form or secret value is ever rendered in or sent to the client UI.
- **Build &amp; Startup Leak Guard (`assertSafeClientEnv`)**: Vite restricts `envPrefix` to `['VITE_']`, and both `vite.config.ts` and `server.ts` run `assertSafeClientEnv(process.env)` at boot—aborting immediately (without printing secret values) if any private key name or credential pattern uses a `VITE_`, `PUBLIC_`, `NEXT_PUBLIC_`, or `REACT_APP_` prefix.
- **Outbound Error Redaction (`redactSensitiveTokens`)**: Upstream errors are scrubbed of API keys, Bearer tokens, PEM blocks, and internal filesystem paths before returning JSON responses.
- **Repository &amp; CI Secret Gates**: `.gitignore`, `scripts/verify-guardrails.mjs` (`npm run check`), and `.github/workflows/ci.yml` block tracked `.env` files, private keys (`*.pem`, `*.key`, `*.p12`, `*.pfx`), populated `.env.example` secrets, and internal basis specs on every push, pull request, and release tag.

### 2. In-Memory Session Auth &amp; Dual-Mode Quota Boundary
- **Zero Web Storage Token Persistence**: `src/utils/authClient.ts` holds `Authorization: Bearer` session tokens strictly in JavaScript module memory—never in `localStorage` or `sessionStorage`—eliminating persistent token theft vectors.
- **Server-Enforced Entitlements**: `/api/auth/saas-exchange`, `/api/auth/session`, and `/api/auth/logout` mint, verify, and revoke 256-bit random opaque tokens server-side, routing either metered **Croaghunt Cloud** quota or unmetered **Own Server Key** sessions without ever exposing raw Gemini credentials to the client.

### 3. Webhook, Checkout &amp; API Endpoint Hardening
- **Raw-Body HMAC Verification**: `POST /api/webhooks/polar` verifies `x-polar-signature` using `crypto.timingSafeEqual` over the exact unparsed request buffer (`req.rawBody`).
- **Production Webhook &amp; Checkout Enforcement**: When `NODE_ENV=production`, `POST /api/webhooks/polar` fails closed (`503`) if `POLAR_WEBHOOK_SECRET` is unset, and `POST /api/billing/checkout` fails closed (`503`) unless a valid `https://` `CROAGHUNT_SAAS_BILLING_URL` (or `POLAR_CHECKOUT_URL`) is configured (preventing open-redirect or spoofed preview fulfillment).
- **Strict Payload Validation &amp; Resource Caps**:
  - `POST` endpoints enforce `application/json` (`415` on non-JSON) and validate `x-croaghunt-device-id` headers (`^[a-zA-Z0-9._:-]{3,80}$`).
  - Session IDs must match `^[a-zA-Z0-9_-]{3,80}$`.
  - Order Source uploads enforce an image/PDF MIME allowlist (`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `application/pdf`), max 15 files, and 8 MB per file.
  - Card crop OCR requires a locked Expected Manifest, max 220 crops per session, and max 450 KB per JPEG crop, with automatic credit refunds on upstream `5xx` errors.
  - Sliding-window rate limiting protects `/api/*` routes with `Retry-After` headers.

### 4. Local-First Media, Ledger &amp; Export Safety
- Backend routes explicitly reject payloads tagged `phase: "UNBOXING"` or containing `audioBase64`.
- Raw unboxing/counting videos, exported Evidence Bundles, and Session History Ledger records remain strictly on the user&apos;s machine (`Tauri v2 FS` / `File System Access API` + `IndexedDB`) and are never uploaded to or stored on Croaghunt servers.
- **Cross-Platform Path &amp; Filename Sanitization**: `src/engine/bundleManifest.ts` strips path traversal (`..`, `/`, `\`), control characters, illegal NTFS characters, and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`) before generating bundle folder names.
- **Spreadsheet Formula Neutralization**: CSV exports from Session History neutralize leading `=`, `+`, `-`, `@`, tab, and carriage-return characters to prevent spreadsheet formula injection.

### 5. Tamper-Evident Cryptography &amp; Desktop Least Privilege
- Verification Certificates sign canonicalized JSON payloads (binding `rawVideoSha256`, `orderSourceSha256`, provenance, locked Expected Manifest, and timestamped card tally) with `Ed25519`, verified locally via Web Crypto (`crypto.subtle`), while `bundle-manifest.json` records per-artifact `SHA-256` checksums for rapid local re-verification.
- Express applies `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Permitted-Cross-Domain-Policies: none`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, HSTS in production, and `Cache-Control: no-store` on API responses.
- Tauri v2 desktop capabilities (`src-tauri/capabilities/default.json`) grant only frameless window actions (`minimize`, `toggle-maximize`, `is-maximized`, `close`, `start-dragging`) with zero shell execution.
