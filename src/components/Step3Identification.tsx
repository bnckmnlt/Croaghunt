import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Cpu,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AuthSessionState,
  CreditAccountState,
  ExpectedManifest,
  ExtractedCardReveal,
  RawCardIdentification,
} from '../types/domain';
import { buildSampleDemoIdentifications } from '../media/demoFixtureGenerator';
import { getAuthHeaders } from '../utils/authClient';

interface Step3IdentificationProps {
  sessionId: string;
  deviceId: string;
  isSyntheticDemoVideo: boolean;
  manifest: ExpectedManifest;
  extractedReveals: ExtractedCardReveal[];
  identifications: RawCardIdentification[];
  account: CreditAccountState | null;
  authSession: AuthSessionState | null;
  onAccountUpdated: (account: CreditAccountState) => void;
  onOpenCreditsModal: () => void;
  onIdentificationComplete: (identifications: RawCardIdentification[]) => void;
}

export function Step3Identification({
  sessionId,
  deviceId,
  isSyntheticDemoVideo,
  manifest,
  extractedReveals,
  identifications,
  account,
  authSession,
  onAccountUpdated,
  onOpenCreditsModal,
  onIdentificationComplete,
}: Step3IdentificationProps) {
  const [running, setRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);

  const isUnmeteredOwnKey = authSession?.provider === 'local_builtin';

  async function reserveCreditOnServer(): Promise<boolean> {
    setStatusMessage(
      isUnmeteredOwnKey
        ? 'Authorizing unmetered Own Server Key session...'
        : 'Reserving 1 Verification Credit...'
    );
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/reserve-credit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-id': deviceId,
        ...getAuthHeaders(),
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      account?: CreditAccountState;
    };
    if (data.account) {
      onAccountUpdated(data.account);
    }
    if (res.status === 402) {
      setErrorMsg(data.error || 'Zero Verification Credits remaining.');
      onOpenCreditsModal();
      return false;
    }
    if (!res.ok) {
      throw new Error(data.error || 'Credit reservation failed.');
    }
    return true;
  }

  async function handleRunLiveGeminiVerification() {
    setRunning(true);
    setErrorMsg(null);
    setRefundNotice(null);

    try {
      const reserved = await reserveCreditOnServer();
      if (!reserved) return;

      setStatusMessage(
        `Inspecting ${extractedReveals.length} Count Phase card crops against your locked Expected Manifest...`
      );

      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/identify-cards`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          manifest,
          crops: extractedReveals.map((r) => ({
            revealIndex: r.revealIndex,
            phase: 'COUNTING',
            primaryCropJpegBase64: r.primaryCropJpegBase64,
            secondaryGlareCropJpegBase64: r.secondaryGlareCropJpegBase64,
            glareScore: r.glareScore,
          })),
        }),
      });

      const data = (await res.json()) as {
        identifications?: RawCardIdentification[];
        account?: CreditAccountState;
        creditRefunded?: boolean;
        error?: string;
      };

      if (data.account) {
        onAccountUpdated(data.account);
      }

      if (!res.ok || !data.identifications) {
        if (data.creditRefunded) {
          setRefundNotice(
            'A server error occurred — your reserved Verification Credit was automatically refunded.'
          );
        }
        throw new Error(data.error || 'Card identification failed.');
      }

      setStatusMessage('Identification and catalog check complete.');
      onIdentificationComplete(data.identifications);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setRunning(false);
    }
  }

  async function handleRunDemoStackAudit() {
    setRunning(true);
    setErrorMsg(null);
    setRefundNotice(null);
    try {
      const reserved = await reserveCreditOnServer();
      if (!reserved) return;

      setStatusMessage('Auditing Demo Card Stack crops against your locked Expected Manifest...');
      await new Promise((r) => window.setTimeout(r, 420));
      const demoIds = buildSampleDemoIdentifications(extractedReveals.length);
      onIdentificationComplete(demoIds);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo audit failed.');
    } finally {
      setRunning(false);
    }
  }

  const expectedCount = manifest.items.reduce((s, i) => s + i.expectedQty, 0);

  return (
    <div className="space-y-5">
      {/* Compact Workspace Header */}
      <div className="border-b border-ch-border pb-3.5">
        <p className="font-mono text-xs text-ch-amber-text tabular-nums">03 / Card Verification</p>
        <h1 className="mt-0.5 text-xl font-bold text-ch-ink">
          Identify Revealed Cards &amp; Reconcile Order
        </h1>
        <p className="mt-0.5 max-w-[66ch] text-xs text-ch-secondary">
          Only tightly cropped Count Phase card faces are read against the factual text catalog.
          Uses 1 Verification Credit with automatic refund on upstream errors.
        </p>
      </div>

      {/* Unboxed Pre-Flight Summary Ledger Separated Only by Hairlines */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-ch-border border-y border-ch-border py-4">
        <div className="pb-3 sm:pb-0 sm:pr-6">
          <p className="font-mono text-xs text-ch-secondary">Count Phase Crops</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ch-ink tabular-nums">
            {extractedReveals.length}{' '}
            <span className="text-sm font-normal text-ch-muted">/ 220</span>
          </p>
          <p className="mt-1 text-xs text-ch-muted">Unboxing footage &amp; audio stay local</p>
        </div>

        <div className="py-3 sm:py-0 sm:px-6">
          <p className="font-mono text-xs text-ch-secondary">Locked Expected Manifest</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ch-ink tabular-nums">
            {expectedCount}{' '}
            <span className="text-sm font-normal text-ch-accent-text">cards ({manifest.game})</span>
          </p>
          <p className="mt-1 text-xs text-ch-muted">Factual English card catalog active</p>
        </div>

        <div className="pt-3 sm:pt-0 sm:pl-6">
          <p className="font-mono text-xs text-ch-secondary">Verification Cost</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ch-amber-text tabular-nums">
            {isUnmeteredOwnKey ? 'Unmetered' : '1 Credit'}
          </p>
          <p className="mt-1 text-xs text-ch-muted tabular-nums">
            {isUnmeteredOwnKey
              ? 'Own Server Key active (0 Cloud Credits deducted)'
              : `Available balance: ${account?.creditsRemaining ?? 0} (${account?.planName ?? 'Trial'})`}
          </p>
        </div>
      </div>

      {/* Open Action Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ch-ink">Ready to Verify Card Stack</h2>
          <p className="text-xs text-ch-secondary">
            Automatic deep-pass escalation runs when foil glare or close set editions are detected.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isSyntheticDemoVideo && (
            <button
              type="button"
              disabled={running}
              onClick={handleRunDemoStackAudit}
              className="inline-flex items-center gap-2 rounded-lg border border-ch-amber/45 bg-ch-amber/12 px-4 py-2.5 text-sm font-semibold text-ch-amber-text hover:bg-ch-amber/20 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>
                {running
                  ? 'Running Demo Audit...'
                  : isUnmeteredOwnKey
                    ? 'Run Demo Stack Audit (Server Key)'
                    : 'Run Demo Stack Audit (1 Credit)'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={running}
            onClick={handleRunLiveGeminiVerification}
            className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-ch-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Cpu className="h-4 w-4" aria-hidden="true" />
            <span>
              {running
                ? 'Verifying Cards...'
                : isUnmeteredOwnKey
                  ? 'Verify Cards Now (Server Key)'
                  : 'Verify Cards Now (1 Credit)'}
            </span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2.5 border-y border-ch-border py-3 text-xs font-mono text-ch-accent-text">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {refundNotice && (
        <div className="flex items-center gap-2.5 rounded-lg border border-ch-emerald/40 bg-ch-emerald/10 px-4 py-3 text-xs text-ch-emerald-text">
          <Coins className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{refundNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-lg border border-ch-sac/50 bg-ch-sac/10 px-4 py-3 text-xs text-ch-sac-text">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Verification Error</p>
            <p className="mt-0.5">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Flush Readings Table */}
      {identifications.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ch-ink">
              Reconciled Readings ({identifications.length})
            </h3>
            <span className="flex items-center gap-1.5 text-xs text-ch-emerald-text">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Catalog checked</span>
            </span>
          </div>

          <div className="divide-y divide-ch-border-subtle border-y border-ch-border">
            {identifications.map((id) => (
              <div
                key={id.revealIndex}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-ch-muted tabular-nums w-7">
                    #{id.revealIndex}
                  </span>
                  <span className="font-semibold text-ch-ink">
                    {id.detectedName || 'Unidentified'}
                  </span>
                  <span className="font-mono text-ch-secondary">
                    {id.detectedSetCode || '—'} #{id.detectedCollectorNumber || '—'}
                  </span>
                  <span className="font-mono text-ch-muted">{id.detectedFinish}</span>
                </div>
                <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums">
                  <span className="text-ch-body">{Math.round(id.confidence * 100)}%</span>
                  <span className={id.catalogValidated ? 'text-ch-emerald-text' : 'text-ch-muted'}>
                    {id.catalogValidated ? 'Catalog Verified' : 'Unindexed'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
