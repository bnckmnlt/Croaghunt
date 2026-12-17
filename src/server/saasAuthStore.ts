import crypto from 'crypto';
import type {
  AuthProviderMode,
  AuthSessionState,
  SaasGatewayRuntimeMode,
} from '../types/domain';

interface StoredAuthSession {
  tokenHashHex: string;
  state: AuthSessionState;
  expiresAtEpochMs: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_ACTIVE_SESSIONS = 1000;
const SAFE_EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,120}$/;
const BEARER_TOKEN_PATTERN = /^ch_saas_[a-f0-9]{64}$/;

function hashTokenSha256(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function parseBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const candidate = trimmed.slice(7).trim();
  return BEARER_TOKEN_PATTERN.test(candidate) ? candidate : null;
}

/**
 * Centralized SaaS Auth & Gemini Entitlement Gateway Seam (with Local Emulator).
 *
 * Architectural design:
 * - Raw GEMINI_API_KEY is NEVER sent to or embedded inside the desktop client.
 * - Signing in exchanges an OAuth/PKCE handoff for an opaque 256-bit Bearer token
 *   held strictly in client JS memory (`Authorization: Bearer ch_saas_...`).
 * - When `CROAGHUNT_SAAS_UPSTREAM_URL` is unset (before the hosted SaaS backend exists),
 *   this in-process emulator serves the exact `/api/auth/*` session contract while
 *   routing real OCR & card verification through the server's built-in `GEMINI_API_KEY`.
 */
export class SaasAuthStore {
  private readonly sessionsByHash = new Map<string, StoredAuthSession>();
  private readonly upstreamUrl: string;

  constructor(upstreamUrl = process.env.CROAGHUNT_SAAS_UPSTREAM_URL ?? '') {
    this.upstreamUrl = upstreamUrl.trim();
  }

  public hasRemoteUpstream(): boolean {
    return this.upstreamUrl.length > 0;
  }

  public issueSession(params: {
    provider: AuthProviderMode;
    emailHint?: string;
  }): { accessToken: string; session: AuthSessionState } {
    this.pruneExpired();

    const rawToken = `ch_saas_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHashHex = hashTokenSha256(rawToken);
    const expiresAtEpochMs = Date.now() + SESSION_TTL_MS;
    const expiresAtUtc = new Date(expiresAtEpochMs).toISOString();

    let gatewayMode: SaasGatewayRuntimeMode;
    let geminiRoutingLabel: string;
    let accountEmail: string;
    let displayName: string;

    if (params.provider === 'croaghunt_cloud') {
      const cleanedHint = (params.emailHint ?? '').trim();
      accountEmail = SAFE_EMAIL_PATTERN.test(cleanedHint)
        ? cleanedHint
        : 'collector@croaghunt.cloud';
      displayName = accountEmail.split('@')[0] || 'Investigator';
      if (this.hasRemoteUpstream()) {
        gatewayMode = 'remote_saas_gateway';
        geminiRoutingLabel = 'Croaghunt Cloud (Account-Managed Gemini Quota)';
      } else {
        gatewayMode = 'local_saas_emulator';
        geminiRoutingLabel = 'Croaghunt Cloud (Account-Managed Quota — Emulated SaaS)';
      }
    } else {
      gatewayMode = 'local_builtin_proxy';
      geminiRoutingLabel = 'Own Server Key (Unmetered Environment Key)';
      accountEmail = 'local-operator@croaghunt.local';
      displayName = 'Local Workstation';
    }

    const session: AuthSessionState = {
      authenticated: true,
      provider: params.provider,
      gatewayMode,
      geminiRoutingLabel,
      accountEmail,
      displayName,
      expiresAtUtc,
    };

    if (this.sessionsByHash.size >= MAX_ACTIVE_SESSIONS) {
      const oldestKey = this.sessionsByHash.keys().next().value;
      if (oldestKey) {
        this.sessionsByHash.delete(oldestKey);
      }
    }

    this.sessionsByHash.set(tokenHashHex, {
      tokenHashHex,
      state: session,
      expiresAtEpochMs,
    });

    return { accessToken: rawToken, session };
  }

  public verifyAuthorizationHeader(
    authorizationHeader: string | undefined
  ): AuthSessionState | null {
    const token = parseBearerToken(authorizationHeader);
    if (!token) return null;
    const tokenHashHex = hashTokenSha256(token);
    const entry = this.sessionsByHash.get(tokenHashHex);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAtEpochMs) {
      this.sessionsByHash.delete(tokenHashHex);
      return null;
    }
    return entry.state;
  }

  public revokeAuthorizationHeader(authorizationHeader: string | undefined): boolean {
    const token = parseBearerToken(authorizationHeader);
    if (!token) return false;
    const tokenHashHex = hashTokenSha256(token);
    return this.sessionsByHash.delete(tokenHashHex);
  }

  public getUnauthenticatedFallbackState(): AuthSessionState {
    return {
      authenticated: false,
      provider: 'local_builtin',
      gatewayMode: 'local_builtin_proxy',
      geminiRoutingLabel: 'Built-in Server Gemini Key (Direct Local Proxy)',
      accountEmail: 'collector@croaghunt.local',
      displayName: 'Local Workstation',
      expiresAtUtc: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    };
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.sessionsByHash.entries()) {
      if (now >= entry.expiresAtEpochMs) {
        this.sessionsByHash.delete(key);
      }
    }
  }
}
