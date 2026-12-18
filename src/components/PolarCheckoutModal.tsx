import { useState } from 'react';
import { Check, Cpu, CreditCard, ExternalLink } from 'lucide-react';
import type { AuthSessionState, CreditAccountState } from '../types/domain';
import { exchangeSaasSignIn, getAuthHeaders } from '../utils/authClient';
import { ChDialog } from './ui/primitives';

export interface PolarProduct {
  productId: 'collector_monthly' | 'pro_monthly' | 'pack_15' | 'pack_50';
  name: string;
  credits: number;
  priceUsd: string;
  billingCadence: string;
  planName: 'Pay-As-You-Go' | 'Collector Monthly' | 'Investigator Pro';
  maxCardsPerSession?: number;
  highlightNote?: string;
}

interface PolarCheckoutModalProps {
  open: boolean;
  onClose: () => void;
  account: CreditAccountState | null;
  authSession: AuthSessionState | null;
  products: PolarProduct[];
  onCreditsUpdated: (account: CreditAccountState) => void;
  onAuthSessionUpdated: (
    session: AuthSessionState,
    account?: CreditAccountState | null
  ) => void;
}

const PLAN_AUDIENCE: Record<PolarProduct['productId'], string> = {
  collector_monthly: 'For active singles collectors',
  pro_monthly: 'For weekly high-volume buyers & LGS desks',
  pack_15: 'Non-expiring top-up for occasional maildays',
  pack_50: 'Non-expiring reserve for set releases',
};

export function PolarCheckoutModal({
  open,
  onClose,
  account,
  authSession,
  products,
  onCreditsUpdated,
  onAuthSessionUpdated,
}: PolarCheckoutModalProps) {
  const [selectedProduct, setSelectedProduct] =
    useState<PolarProduct['productId']>('collector_monthly');
  const [processing, setProcessing] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isOwnServerKey = authSession?.provider === 'local_builtin';

  const handleSwitchMode = async (mode: 'croaghunt_cloud' | 'local_builtin') => {
    setSwitchingMode(true);
    setErrorMsg(null);
    setReceiptMsg(null);
    try {
      const exchanged = await exchangeSaasSignIn(mode);
      onAuthSessionUpdated(exchanged.session, exchanged.account);
      setReceiptMsg(
        mode === 'local_builtin'
          ? 'Switched to Own Server Key mode (unmetered — 0 Cloud Credits deducted).'
          : 'Switched to Croaghunt Cloud account-managed quota.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mode switch failed.');
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleStartPolarCheckout = async (productId: PolarProduct['productId']) => {
    setProcessing(true);
    setErrorMsg(null);
    setReceiptMsg(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ productId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'redirect' | 'local_preview';
        checkoutUrl?: string;
        credited?: number;
        account?: CreditAccountState;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Checkout fulfillment failed.');
      }
      if (data.mode === 'redirect' && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      if (!data.account) {
        throw new Error('Checkout response missing account state.');
      }
      onCreditsUpdated(data.account);
      setReceiptMsg(
        `+${data.credited} Verification Credits added to your account. Unwatermarked 1080p exports unlocked.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setProcessing(false);
    }
  };

  const headerStats = account ? (
    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-ch-secondary">
      <dd className="text-ch-ink">{account.accountEmail}</dd>
      <div className="flex items-center gap-1.5">
        <dt className="text-ch-muted">Plan</dt>
        <dd className="text-ch-body">{account.planName}</dd>
      </div>
      <div className="flex items-center gap-1.5">
        <dt className="text-ch-muted">Devices</dt>
        <dd className="text-ch-body">
          {account.activeDevices}/{account.maxDevices}
        </dd>
      </div>
      <div className="flex items-center gap-1.5">
        <dt className="text-ch-muted">Balance</dt>
        <dd className="font-semibold text-ch-amber-text">
          {account.creditsRemaining} Credits
        </dd>
      </div>
    </dl>
  ) : undefined;

  return (
    <ChDialog
      open={open}
      onClose={onClose}
      kicker="Polar.sh Billing"
      title="Verification Credits & Plans"
      description={headerStats}
      maxWidthClassName="max-w-3xl"
    >
      <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {products.map((prod) => {
          const isSelected = selectedProduct === prod.productId;
          return (
            <button
              key={prod.productId}
              type="button"
              onClick={() => setSelectedProduct(prod.productId)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-ch-accent bg-ch-accent/12'
                  : 'border-ch-border bg-ch-well hover:border-ch-border-strong'
              }`}
            >
              <p className="text-xs text-ch-secondary">{PLAN_AUDIENCE[prod.productId]}</p>
              <h3 className="mt-1 text-sm font-semibold text-ch-ink">{prod.name}</h3>
              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold text-ch-ink tabular-nums">
                  {prod.priceUsd}
                </span>
                <span className="text-xs text-ch-secondary">{prod.billingCadence}</span>
              </div>
              <div className="mt-3 space-y-1 border-t border-ch-border pt-2.5 text-xs text-ch-body">
                <p className="font-mono font-semibold tabular-nums text-ch-amber-text">
                  {prod.credits} Verification Credits
                </p>
                <p>Up to {prod.maxCardsPerSession ?? 200} cards per session</p>
                <p className="text-ch-secondary">
                  {prod.highlightNote ?? 'Unwatermarked 1080p Evidence Bundles'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {receiptMsg && (
        <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-ch-emerald/40 bg-ch-emerald/10 px-4 py-3 text-xs text-ch-emerald-text">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{receiptMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-ch-sac/45 bg-ch-sac/10 px-4 py-3 text-xs text-ch-sac-text">
          {errorMsg}
        </div>
      )}

      <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-ch-border pt-5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs leading-relaxed text-ch-secondary">
            Subscribing or buying packs links managed Gemini capacity directly to your Croaghunt
            Cloud account.
          </p>
          <button
            type="button"
            disabled={switchingMode || processing}
            onClick={() =>
              void handleSwitchMode(isOwnServerKey ? 'croaghunt_cloud' : 'local_builtin')
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ch-accent-text hover:text-ch-ink underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            <Cpu className="h-3.5 w-3.5 shrink-0 text-ch-amber-text" aria-hidden="true" />
            <span>
              {isOwnServerKey
                ? 'Active: Own Server Key (Unmetered) — Switch to Cloud'
                : 'Switch to Own Server Key (Unmetered)'}
            </span>
          </button>
        </div>
        <button
          type="button"
          disabled={processing || switchingMode}
          onClick={() => {
            if (isOwnServerKey) {
              void handleSwitchMode('croaghunt_cloud').then(() =>
                handleStartPolarCheckout(selectedProduct)
              );
            } else {
              void handleStartPolarCheckout(selectedProduct);
            }
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-ch-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <CreditCard className="h-4 w-4" aria-hidden="true" />
          <span>{processing ? 'Starting Checkout...' : 'Continue to Polar Checkout'}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {account && account.recentTransactions.length > 0 && (
        <div className="mt-6 border-t border-ch-border pt-4">
          <h3 className="mb-2.5 font-mono text-xs font-semibold text-ch-secondary">
            Recent Credit Activity
          </h3>
          <div className="divide-y divide-ch-border rounded-lg border border-ch-border bg-ch-well">
            {account.recentTransactions.slice(0, 5).map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between px-3.5 py-2 text-xs"
              >
                <span className="text-ch-body">{tx.label}</span>
                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <span
                    className={
                      tx.delta > 0
                        ? 'font-semibold text-ch-emerald-text'
                        : 'font-semibold text-ch-amber-text'
                    }
                  >
                    {tx.delta > 0 ? `+${tx.delta}` : tx.delta}
                  </span>
                  <span className="text-ch-muted">
                    {new Date(tx.timestampUtc).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </ChDialog>
  );
}
