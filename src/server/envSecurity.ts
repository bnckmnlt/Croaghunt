/**
 * Environment-variable boundary & secret-redaction utilities.
 * Prevents accidental exposure of server-only credentials into Vite client bundles
 * or outbound error responses.
 */

const CLIENT_ENV_PREFIX = /^(VITE|PUBLIC|NEXT_PUBLIC|REACT_APP)_/i;

const FORBIDDEN_CLIENT_SECRET_NAME =
  /^(VITE|PUBLIC|NEXT_PUBLIC|REACT_APP)_(GEMINI|GOOGLE_GENAI|GENAI|POLAR|ED25519|SIGNING|WEBHOOK|PRIVATE|ADMIN|DATABASE|DB|JWT|SESSION|OPENAI|ANTHROPIC|STRIPE)/i;

const SECRET_VALUE_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bsk-[0-9A-Za-z_-]{16,}\b/,
  /\bgh[pousr]_[0-9A-Za-z_]{20,}\b/,
  /\bpolar_(?:whs|oat|pat)_[0-9A-Za-z_]{12,}\b/i,
];

/**
 * Fails fast if any server-only secret is configured with a client-exposed prefix
 * (`VITE_*`, `PUBLIC_*`, `NEXT_PUBLIC_*`, or `REACT_APP_*`).
 * Never includes the secret value itself in the thrown error message.
 */
export function assertSafeClientEnv(
  env: Record<string, string | undefined> = process.env
): void {
  const offendingKeys: string[] = [];

  for (const [key, rawValue] of Object.entries(env)) {
    if (!CLIENT_ENV_PREFIX.test(key)) continue;

    if (FORBIDDEN_CLIENT_SECRET_NAME.test(key)) {
      offendingKeys.push(key);
      continue;
    }

    if (typeof rawValue === 'string' && rawValue.trim().length > 0) {
      if (SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(rawValue))) {
        offendingKeys.push(key);
      }
    }
  }

  if (offendingKeys.length > 0) {
    throw new Error(
      `Security configuration error: private server credential(s) [${offendingKeys.join(
        ', '
      )}] use a client-bundled prefix. Remove the VITE_/PUBLIC_ prefix so secrets stay strictly on the server.`
    );
  }
}

/**
 * Scrubs accidental credential tokens, PEM blocks, and internal filesystem paths
 * from error strings before returning or logging them.
 */
export function redactSensitiveTokens(input: string): string {
  return input
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
      '[REDACTED_KEY]'
    )
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bsk-[0-9A-Za-z_-]{16,}\b/g, '[REDACTED_SECRET]')
    .replace(/\bgh[pousr]_[0-9A-Za-z_]{20,}\b/g, '[REDACTED_TOKEN]')
    .replace(/\bpolar_(?:whs|oat|pat)_[0-9A-Za-z_]{12,}\b/gi, '[REDACTED_POLAR_SECRET]')
    .replace(/\bch_saas_[a-f0-9]{16,}\b/gi, '[REDACTED_SAAS_TOKEN]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\/[^\s:]+\.[jt]sx?\b/g, '[internal]');
}
