import { useState } from 'react';
import { Check, Cpu, CreditCard, ExternalLink, X } from 'lucide-react';
import type { AuthSessionState, CreditAccountState } from '../types/domain';
import { exchangeSaasSignIn } from '../utils/authClient';

export interface PolarProduct {
  productId: 'pack_5' | 'pack_15' | 'pro_monthly';
  name: string;
  credits: number;
  priceUsd: string;
  billingCadence: string;
  planName: 'Pay-As-You-Go' | 'Monthly Pro';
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
  pack_5: 'For occasional singles orders',
  pack_15: 'For active collectors & trades',
  pro_monthly: 'For weekly high-volume buyers',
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
  const [selectedProduct, setSelectedProduct] = useState<PolarProduct['productId']>('pack_5');
  const [processing, setProcessing] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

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

  const handleCompletePolarCheckout = async (productId: PolarProduct['productId']) => {
    setProcessing(true);
    setErrorMsg(null);
    setReceiptMsg(null);
    try {
      const orderId = `pol_sim_${Date.now()}`;
      const res = await fetch('/api/webhooks/polar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType: productId === 'pro_monthly' ? 'subscription.active' : 'order.paid',
          productId,
          orderId,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        credited?: number;
        account?: CreditAccountState;
        error?: string;
      };
      if (!res.ok || !data.account) {
        throw new Error(data.error || 'Checkout fulfillment failed.');
      }
      onCreditsUpdated(data.account);
      setReceiptMsg(
        `+${data.credited} Verification Credits added to your account. Trial watermark removed.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="polar-checkout-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050812]/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-[#222D47] bg-[#111728] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-[#222D47] pb-4">
          <div>
            <p className="text-xs font-medium text-[#F5B82E]">Polar.sh Billing</p>
            <h2 id="polar-checkout-title" className="mt-1 text-xl font-bold tracking-tight text-white">
              Verification Credits &amp; Plans
            </h2>
            {account && (
              <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-[#9BA8C7]">
                <dd className="text-white">{account.accountEmail}</dd>
                <div className="flex items-center gap-1.5">
                  <dt className="text-[#6F7FA3]">Plan</dt>
                  <dd className="text-[#C6D1EA]">{account.planName}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt className="text-[#6F7FA3]">Devices</dt>
                  <dd className="text-[#C6D1EA]">
                    {account.activeDevices}/{account.maxDevices}
                  </dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt className="text-[#6F7FA3]">Balance</dt>
                  <dd className="font-semibold text-[#F5B82E]">
                    {account.creditsRemaining} Credits
                  </dd>
                </div>
              </dl>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close billing modal"
            className="rounded-lg p-1.5 text-[#9BA8C7] hover:bg-[#161F35] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {products.map((prod) => {
            const isSelected = selectedProduct === prod.productId;
            return (
              <button
                key={prod.productId}
                type="button"
                onClick={() => setSelectedProduct(prod.productId)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  isSelected
                    ? 'border-[#4F7CFF] bg-[#4F7CFF]/12'
                    : 'border-[#222D47] bg-[#0A0E19] hover:border-[#34466E]'
                }`}
              >
                <p className="text-xs text-[#9BA8C7]">{PLAN_AUDIENCE[prod.productId]}</p>
                <h3 className="mt-1 text-sm font-semibold text-white">{prod.name}</h3>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">
                    {prod.priceUsd}
                  </span>
                  <span className="text-xs text-[#9BA8C7]">{prod.billingCadence}</span>
                </div>
                <div className="mt-3 space-y-1.5 border-t border-[#222D47] pt-3 text-xs text-[#C6D1EA]">
                  <p className="font-mono tabular-nums text-[#F5B82E]">
                    {prod.credits} Verification Credits
                  </p>
                  <p>Up to 200 cards per session</p>
                  <p>Unwatermarked 1080p Evidence Bundles</p>
                </div>
              </button>
            );
          })}
        </div>

        {receiptMsg && (
          <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-3 text-xs text-[#22C55E]">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{receiptMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-[#E85D4A]/50 bg-[#E85D4A]/10 px-4 py-3 text-xs text-[#E85D4A]">
            {errorMsg}
          </div>
        )}

        <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-[#222D47] pt-5">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs leading-relaxed text-[#9BA8C7]">
              Subscribing or buying packs links managed Gemini capacity directly to your Croaghunt
              Cloud account.
            </p>
            <button
              type="button"
              disabled={switchingMode || processing}
              onClick={() =>
                void handleSwitchMode(isOwnServerKey ? 'croaghunt_cloud' : 'local_builtin')
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8FB0FF] hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              <Cpu className="h-3.5 w-3.5 shrink-0 text-[#F5B82E]" aria-hidden="true" />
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
                  handleCompletePolarCheckout(selectedProduct)
                );
              } else {
                void handleCompletePolarCheckout(selectedProduct);
              }
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#4F7CFF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#668EFF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            <span>
              {processing ? 'Completing Checkout...' : 'Complete Checkout (Sandbox)'}
            </span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {account && account.recentTransactions.length > 0 && (
          <div className="mt-6 border-t border-[#222D47] pt-4">
            <h3 className="mb-2.5 font-mono text-xs font-semibold text-[#9BA8C7]">
              Recent Credit Activity
            </h3>
            <div className="divide-y divide-[#222D47] rounded-lg border border-[#222D47] bg-[#0A0E19]">
              {account.recentTransactions.slice(0, 5).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between px-3.5 py-2 text-xs"
                >
                  <span className="text-[#C6D1EA]">{tx.label}</span>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span
                      className={
                        tx.delta > 0 ? 'font-semibold text-[#22C55E]' : 'font-semibold text-[#F5B82E]'
                      }
                    >
                      {tx.delta > 0 ? `+${tx.delta}` : tx.delta}
                    </span>
                    <span className="text-[#6F7FA3]">
                      {new Date(tx.timestampUtc).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
