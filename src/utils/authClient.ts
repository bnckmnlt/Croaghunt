import type {
  AuthProviderMode,
  AuthSessionState,
  CreditAccountState,
} from '../types/domain';

/**
 * In-memory client session store for Croaghunt SaaS / Local Gateway auth.
 *
 * Security invariant:
 * - Access tokens are kept strictly in JavaScript module memory (`inMemoryAccessToken`)
 *   and are NEVER written to `localStorage` or `sessionStorage`.
 * - Raw Gemini API keys never cross the wire; this Bearer token authorizes `/api/*`
 *   calls against the server-side Gemini proxy or centralized SaaS gateway.
 */
let inMemoryAccessToken: string | null = null;

export function getInMemorySessionToken(): string | null {
  return inMemoryAccessToken;
}

export function clearInMemorySessionToken(): void {
  inMemoryAccessToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  if (!inMemoryAccessToken) return {};
  return {
    Authorization: `Bearer ${inMemoryAccessToken}`,
  };
}

export async function exchangeSaasSignIn(
  provider: AuthProviderMode,
  emailHint?: string
): Promise<{
  session: AuthSessionState;
  account: CreditAccountState;
}> {
  const res = await fetch('/api/auth/saas-exchange', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      provider,
      emailHint: emailHint?.trim() || undefined,
    }),
  });

  const data = (await res.json()) as {
    ok?: boolean;
    accessToken?: string;
    session?: AuthSessionState;
    account?: CreditAccountState;
    error?: string;
  };

  if (!res.ok || !data.accessToken || !data.session || !data.account) {
    throw new Error(data.error || 'Could not initialize desktop session.');
  }

  inMemoryAccessToken = data.accessToken;
  return {
    session: data.session,
    account: data.account,
  };
}

export async function signOutSaasSession(): Promise<{
  session: AuthSessionState;
  account: CreditAccountState | null;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getAuthHeaders(),
  };
  clearInMemorySessionToken();

  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });

  const data = (await res.json()) as {
    session: AuthSessionState;
    account?: CreditAccountState;
  };

  return {
    session: data.session,
    account: data.account ?? null,
  };
}
