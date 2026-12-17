import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Cpu,
  CreditCard,
  KeyRound,
  Laptop,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AuthProviderMode,
  AuthSessionState,
  CreditAccountState,
} from '../types/domain';
import type {
  CroaghuntPreferences,
  PeelSensitivityPreset,
  WindowChromePreference,
} from '../types/preferences';
import {
  exchangeSaasSignIn,
  getAuthHeaders,
  signOutSaasSession,
} from '../utils/authClient';
import type { PolarProduct } from './PolarCheckoutModal';

type SettingsSection = 'general' | 'gateway' | 'billing' | 'privacy';

interface DeviceRecord {
  deviceId: string;
  label: string;
  platform: string;
  lastActiveUtc: string;
}

interface SettingsViewProps {
  preferences: CroaghuntPreferences;
  onUpdatePreferences: (patch: Partial<CroaghuntPreferences>) => void;
  onResetPreferences: () => void;
  onReplayOnboarding: () => void;
  onReplaySplash: () => void;
  account: CreditAccountState | null;
  authSession: AuthSessionState | null;
  products: PolarProduct[];
  onCreditsUpdated: (account: CreditAccountState) => void;
  onAuthSessionUpdated: (
    session: AuthSessionState,
    account?: CreditAccountState | null
  ) => void;
  onSignOutToWelcome: () => void;
}

const PLAN_AUDIENCE: Record<PolarProduct['productId'], string> = {
  pack_5: 'Occasional maildays',
  pack_15: 'Active collectors',
  pro_monthly: 'Weekly high-volume buyers',
};

export function SettingsView({
  preferences,
  onUpdatePreferences,
  onResetPreferences,
  onReplayOnboarding,
  onReplaySplash,
  account,
  authSession,
  products,
  onCreditsUpdated,
  onAuthSessionUpdated,
  onSignOutToWelcome,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>('general');
  const [publicKeyInfo, setPublicKeyInfo] = useState<{
    fingerprint: string;
    algorithm: string;
  } | null>(null);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<PolarProduct['productId']>('pack_5');
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingNotice, setBillingNotice] = useState<string | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [cloudEmailInput, setCloudEmailInput] = useState(
    authSession?.provider === 'croaghunt_cloud'
      ? authSession.accountEmail
      : 'collector@croaghunt.cloud'
  );
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public-key')
      .then((r) => r.json())
      .then((data: { fingerprint?: string; algorithm?: string }) => {
        if (data.fingerprint) {
          setPublicKeyInfo({
            fingerprint: data.fingerprint,
            algorithm: data.algorithm ?? 'Ed25519',
          });
        }
      })
      .catch(() => {});

    fetch('/api/devices', {
      headers: { ...getAuthHeaders() },
    })
      .then((r) => r.json())
      .then((data: { devices?: DeviceRecord[] }) => {
        if (Array.isArray(data.devices)) setDevices(data.devices);
      })
      .catch(() => {});
  }, [account?.activeDevices]);

  function flashSaved(msg: string) {
    setSavedBanner(msg);
    window.setTimeout(() => setSavedBanner(null), 2200);
  }

  async function handleCheckout(productId: PolarProduct['productId']) {
    setBillingBusy(true);
    setBillingNotice(null);
    setBillingError(null);
    try {
      const orderId = `pol_settings_${Date.now()}`;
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
        credited?: number;
        account?: CreditAccountState;
        error?: string;
      };
      if (!res.ok || !data.account) {
        throw new Error(data.error || 'Checkout failed.');
      }
      onCreditsUpdated(data.account);
      setBillingNotice(`Added +${data.credited} Verification Credits to your account.`);
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : 'Checkout error.');
    } finally {
      setBillingBusy(false);
    }
  }

  async function handleRevokeDevice(deviceId: string) {
    try {
      const res = await fetch('/api/devices/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ deviceId }),
      });
      const data = (await res.json()) as {
        devices?: DeviceRecord[];
        account?: CreditAccountState;
      };
      if (res.ok) {
        if (data.devices) setDevices(data.devices);
        if (data.account) onCreditsUpdated(data.account);
        flashSaved('Device deactivated.');
      }
    } catch {
      // ignore transient error
    }
  }

  async function handleSwitchGatewayMode(provider: AuthProviderMode) {
    setGatewayBusy(true);
    setGatewayError(null);
    try {
      const exchanged = await exchangeSaasSignIn(
        provider,
        provider === 'croaghunt_cloud' ? cloudEmailInput : undefined
      );
      onAuthSessionUpdated(exchanged.session, exchanged.account);
      flashSaved(
        provider === 'croaghunt_cloud'
          ? 'Switched to Croaghunt Cloud gateway.'
          : 'Switched to Built-in Gemini Key proxy.'
      );
    } catch (err) {
      setGatewayError(err instanceof Error ? err.message : 'Gateway switch failed.');
    } finally {
      setGatewayBusy(false);
    }
  }

  async function handleSignOut() {
    setGatewayBusy(true);
    setGatewayError(null);
    try {
      const signedOut = await signOutSaasSession();
      onAuthSessionUpdated(signedOut.session, signedOut.account);
      onSignOutToWelcome();
    } catch (err) {
      setGatewayError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setGatewayBusy(false);
    }
  }

  const navItems: Array<{ id: SettingsSection; label: string; icon: typeof Sliders }> = [
    { id: 'general', label: 'General & Capture', icon: Sliders },
    { id: 'gateway', label: 'Account & API Gateway', icon: Cloud },
    { id: 'billing', label: 'Subscription & Credits', icon: CreditCard },
    { id: 'privacy', label: 'Privacy & Security', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#1C263E] pb-3.5">
        <div>
          <p className="font-mono text-xs text-[#F5B82E]">Desktop Preferences</p>
          <h1 className="mt-0.5 text-xl font-bold text-white">
            Settings &amp; Account
          </h1>
          <p className="mt-0.5 text-xs text-[#8E9DC0]">
            Manage capture defaults, Verification Credits, linked devices, and signing security.
          </p>
        </div>

        {savedBanner && (
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#22C55E]">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{savedBanner}</span>
          </div>
        )}
      </div>

      {/* Native Open System-Preferences Two-Pane Layout (Zero Outer Card Boxes) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-start">
        {/* Left Navigation Rail */}
        <aside className="lg:col-span-3 lg:pr-6 lg:border-r lg:border-[#1C263E]">
          <nav aria-label="Settings sections" className="space-y-1">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#15203B] text-white'
                      : 'text-[#8E9DC0] hover:bg-[#10182C]/70 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#F5B82E]' : 'text-[#68789C]'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Open Preference Rows */}
        <section className="mt-6 lg:mt-0 lg:col-span-9 lg:pl-8">
          {section === 'general' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">General &amp; Capture</h2>
                <p className="mt-0.5 text-xs text-[#8E9DC0]">
                  Preferences are saved automatically on this computer.
                </p>
              </div>

              <div className="divide-y divide-[#1C263E] border-y border-[#1C263E]">
                {/* Default Game */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">Default Card Game</p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Pre-selected catalog when starting a new Verification Session.
                    </p>
                  </div>
                  <select
                    aria-label="Default Card Game"
                    value={preferences.defaultGame}
                    onChange={(e) => {
                      onUpdatePreferences({
                        defaultGame: e.target.value as CroaghuntPreferences['defaultGame'],
                      });
                      flashSaved('Default game updated.');
                    }}
                    className="rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs font-mono text-white focus:border-[#4F7CFF] focus:outline-none"
                  >
                    <option value="MTG">Magic: The Gathering (EN)</option>
                    <option value="POKEMON">Pokémon TCG (EN)</option>
                  </select>
                </div>

                {/* Peel Sensitivity */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">Peel-Trajectory Sensitivity</p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Tune how strictly hand motion is filtered when detecting card peels.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 p-1 shrink-0">
                    {(['standard', 'sensitive', 'strict'] as PeelSensitivityPreset[]).map(
                      (preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            onUpdatePreferences({ peelSensitivity: preset });
                            flashSaved(`Peel sensitivity set to ${preset}.`);
                          }}
                          className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                            preferences.peelSensitivity === preset
                              ? 'bg-[#4F7CFF] text-white'
                              : 'text-[#8E9DC0] hover:text-white'
                          }`}
                        >
                          {preset}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Cross-Platform Window Title Bar Chrome */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">Window Title Bar Chrome</p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Adapts frameless window controls for Windows, macOS, and Linux desktops.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Window Title Bar Chrome"
                    className="flex items-center gap-1 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 p-1 shrink-0"
                  >
                    {(
                      [
                        { id: 'auto', label: 'Auto OS' },
                        { id: 'windows', label: 'Windows' },
                        { id: 'macos', label: 'macOS' },
                        { id: 'linux', label: 'Linux' },
                      ] as Array<{ id: WindowChromePreference; label: string }>
                    ).map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          onUpdatePreferences({ windowChromeStyle: id });
                          flashSaved(`Window chrome set to ${label}.`);
                        }}
                        className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          preferences.windowChromeStyle === id
                            ? 'bg-[#4F7CFF] text-white'
                            : 'text-[#8E9DC0] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Holding Guide Toggle */}
                <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Show 5-second Card Stack holding guide
                    </p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Displays mid-side grip and sleeve reminders on the video capture screen.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.showHoldingGuide}
                    onChange={(e) => {
                      onUpdatePreferences({ showHoldingGuide: e.target.checked });
                      flashSaved('Capture guide preference saved.');
                    }}
                    className="h-4 w-4 shrink-0 accent-[#4F7CFF]"
                  />
                </label>

                {/* Default Privacy Export Toggle */}
                <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Mute audio &amp; blur shipping label on export by default
                    </p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Automatically protects your address after the Unboxing Phase in exported video.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.defaultPrivacyBlurAndMute}
                    onChange={(e) => {
                      onUpdatePreferences({ defaultPrivacyBlurAndMute: e.target.checked });
                      flashSaved('Export privacy default saved.');
                    }}
                    className="h-4 w-4 shrink-0 accent-[#4F7CFF]"
                  />
                </label>

                {/* Launch Splash Toggle */}
                <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Show brand splash screen when opening the app
                    </p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Displays full-window startup readiness checks before entering your workspace.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.showSplashOnLaunch}
                    onChange={(e) => {
                      onUpdatePreferences({ showSplashOnLaunch: e.target.checked });
                      flashSaved('Launch splash preference saved.');
                    }}
                    className="h-4 w-4 shrink-0 accent-[#4F7CFF]"
                  />
                </label>
              </div>

              {/* Replay Splash, Onboarding & Reset */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onReplaySplash}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 px-3.5 py-2 text-xs font-semibold text-white hover:border-[#4F7CFF] transition-colors whitespace-nowrap"
                  >
                    <span>Replay Splash Screen</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReplayOnboarding}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 px-3.5 py-2 text-xs font-semibold text-white hover:border-[#4F7CFF] transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#F5B82E]" aria-hidden="true" />
                    <span>Replay Welcome Setup Guide</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onResetPreferences();
                    flashSaved('Preferences reset to defaults.');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A45] px-3.5 py-2 text-xs font-medium text-[#8E9DC0] hover:border-[#E85D4A]/60 hover:text-[#E85D4A] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>
          )}

          {section === 'gateway' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1C263E] pb-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Account &amp; Gemini API Gateway
                  </h2>
                  <p className="mt-0.5 max-w-[62ch] text-xs text-[#8E9DC0]">
                    Switch between centralized Croaghunt Cloud sign-in (account-entitled Gemini
                    quota via emulated SaaS gateway) and the built-in server Gemini key.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={gatewayBusy}
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs font-medium text-[#C6D1EA] hover:border-[#E85D4A]/60 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out to Welcome Screen</span>
                </button>
              </div>

              {/* Active Session & Gateway Ledger (Flush Hairlines, Zero Nested Cards) */}
              <dl className="divide-y divide-[#162036] border-y border-[#1C263E] text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-[#8E9DC0]">Active Gemini Routing Mode</dt>
                  <dd className="font-mono font-semibold text-[#22C55E]">
                    {authSession?.geminiRoutingLabel ??
                      'Built-in Server Gemini Key (Direct Local Proxy)'}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-[#8E9DC0]">Signed-In Identity</dt>
                  <dd className="font-mono text-white">
                    {authSession?.accountEmail ?? account?.accountEmail ?? 'collector@croaghunt.local'}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-[#8E9DC0]">Desktop Session Credential</dt>
                  <dd className="font-mono text-[#8FB0FF]">
                    {authSession?.authenticated
                      ? '256-bit Bearer Token (In-Memory Only)'
                      : 'Local Proxy Fallback'}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-[#8E9DC0]">API Key Security Boundary</dt>
                  <dd className="text-[#C6D1EA]">
                    Server-only (<span className="font-mono text-[#F5B82E]">GEMINI_API_KEY</span>{' '}
                    is never sent to or stored in the client)
                  </dd>
                </div>
              </dl>

              {/* Mode Switcher Controls */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="w-full sm:max-w-xs">
                    <label
                      htmlFor="settings-cloud-email"
                      className="mb-1 block font-mono text-[11px] text-[#8E9DC0]"
                    >
                      Croaghunt Cloud Sandbox Account Email
                    </label>
                    <input
                      id="settings-cloud-email"
                      type="email"
                      value={cloudEmailInput}
                      onChange={(e) => setCloudEmailInput(e.target.value)}
                      placeholder="collector@croaghunt.cloud"
                      className="w-full rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 font-mono text-xs text-white focus:border-[#4F7CFF] focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={gatewayBusy}
                      onClick={() => void handleSwitchGatewayMode('croaghunt_cloud')}
                      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        authSession?.provider === 'croaghunt_cloud'
                          ? 'bg-[#4F7CFF] text-white'
                          : 'border border-[#1E2A45] bg-[#0B101E]/85 text-white hover:border-[#4F7CFF]'
                      }`}
                    >
                      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Croaghunt Cloud (Managed Quota)</span>
                    </button>

                    <button
                      type="button"
                      disabled={gatewayBusy}
                      onClick={() => void handleSwitchGatewayMode('local_builtin')}
                      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        authSession?.provider !== 'croaghunt_cloud'
                          ? 'bg-[#4F7CFF] text-white'
                          : 'border border-[#1E2A45] bg-[#0B101E]/85 text-white hover:border-[#4F7CFF]'
                      }`}
                    >
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Own Server Key (Unmetered)</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[#7E8FB4]">
                  In <span className="text-[#C6D1EA]">Croaghunt Cloud</span> mode, subscribing to
                  Monthly Pro or buying Credit Packs automatically entitles your account to managed
                  Gemini capacity (locally emulated until{' '}
                  <span className="font-mono text-[#C6D1EA]">CROAGHUNT_SAAS_UPSTREAM_URL</span> is
                  set). In <span className="text-[#C6D1EA]">Own Server Key</span> mode, sessions use
                  the external <span className="font-mono text-[#C6D1EA]">GEMINI_API_KEY</span>{' '}
                  configured on your server without deducting Cloud credits.
                </p>

                {gatewayError && (
                  <p className="rounded-lg border border-[#E85D4A]/40 bg-[#E85D4A]/10 px-3.5 py-2 text-xs text-[#F5A89E]">
                    {gatewayError}
                  </p>
                )}
              </div>
            </div>
          )}

          {section === 'billing' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1C263E] pb-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Subscription &amp; Verification Credits
                  </h2>
                  <p className="mt-0.5 text-xs text-[#8E9DC0]">
                    Managed by Polar.sh Merchant of Record with automatic global tax handling.
                  </p>
                </div>
                {account && (
                  <div className="text-right font-mono tabular-nums">
                    <p className="text-xs text-[#8E9DC0]">{account.planName}</p>
                    <p className="text-xl font-bold text-[#F5B82E]">
                      {account.creditsRemaining} Credits
                    </p>
                  </div>
                )}
              </div>

              {/* Single-Elevation Plan Tiles */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {products.map((prod) => {
                  const selected = selectedProduct === prod.productId;
                  return (
                    <button
                      key={prod.productId}
                      type="button"
                      onClick={() => setSelectedProduct(prod.productId)}
                      className={`rounded-xl border p-4 text-left transition-colors ${
                        selected
                          ? 'border-[#4F7CFF] bg-[#4F7CFF]/12'
                          : 'border-[#1E2A45] bg-[#0B101E]/75 hover:border-[#34466E]'
                      }`}
                    >
                      <p className="text-xs text-[#8E9DC0]">{PLAN_AUDIENCE[prod.productId]}</p>
                      <h3 className="mt-1 text-sm font-semibold text-white">{prod.name}</h3>
                      <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="font-mono text-2xl font-bold text-white tabular-nums">
                          {prod.priceUsd}
                        </span>
                        <span className="text-xs text-[#8E9DC0]">{prod.billingCadence}</span>
                      </div>
                      <p className="mt-3 border-t border-[#1C263E] pt-3 font-mono text-xs text-[#F5B82E] tabular-nums">
                        {prod.credits} Verification Credits
                      </p>
                      <p className="mt-1 text-xs text-[#8E9DC0]">
                        Up to 200 cards per session, no trial watermark
                      </p>
                    </button>
                  );
                })}
              </div>

              {billingNotice && (
                <p className="rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-2.5 text-xs text-[#22C55E]">
                  {billingNotice}
                </p>
              )}
              {billingError && (
                <p className="rounded-lg border border-[#E85D4A]/50 bg-[#E85D4A]/10 px-4 py-2.5 text-xs text-[#E85D4A]">
                  {billingError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#8E9DC0]">
                  Account: <span className="font-mono text-white">{account?.accountEmail}</span>
                </p>
                <button
                  type="button"
                  disabled={billingBusy}
                  onClick={() => handleCheckout(selectedProduct)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#4F7CFF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#668EFF] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {billingBusy ? 'Fulfilling Credits...' : 'Purchase Selected Plan (Sandbox)'}
                  </span>
                </button>
              </div>

              {/* Flush Activated Devices List */}
              <div className="border-t border-[#1C263E] pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">
                    Activated Devices ({account?.activeDevices ?? 1} / {account?.maxDevices ?? 3})
                  </h3>
                  <span className="font-mono text-xs text-[#8E9DC0]">3-device license cap</span>
                </div>
                <div className="divide-y divide-[#162036] border-y border-[#1C263E]">
                  {devices.length === 0 ? (
                    <div className="flex items-center justify-between py-3 text-xs">
                      <div className="flex items-center gap-3">
                        <Laptop className="h-4 w-4 text-[#4F7CFF]" aria-hidden="true" />
                        <div>
                          <p className="font-medium text-white">This Desktop Browser</p>
                          <p className="font-mono text-[11px] text-[#8E9DC0]">Active session</p>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-[#22C55E]">Current</span>
                    </div>
                  ) : (
                    devices.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className="flex items-center justify-between py-3 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <Laptop className="h-4 w-4 text-[#4F7CFF]" aria-hidden="true" />
                          <div>
                            <p className="font-medium text-white">{dev.label}</p>
                            <p className="font-mono text-[11px] text-[#8E9DC0]">{dev.platform}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeDevice(dev.deviceId)}
                          className="inline-flex items-center gap-1 rounded border border-[#1E2A45] px-2.5 py-1 text-[11px] text-[#8E9DC0] hover:border-[#E85D4A]/60 hover:text-[#E85D4A] whitespace-nowrap"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Deactivate</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Flush Credit Ledger */}
              {account && account.recentTransactions.length > 0 && (
                <div className="space-y-3 pt-2">
                  <h3 className="text-sm font-semibold text-white">Recent Credit Activity</h3>
                  <div className="divide-y divide-[#162036] border-y border-[#1C263E]">
                    {account.recentTransactions.slice(0, 6).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between py-2.5 text-xs"
                      >
                        <span className="text-[#C6D1EA]">{tx.label}</span>
                        <div className="flex items-center gap-4 font-mono tabular-nums">
                          <span
                            className={
                              tx.delta > 0
                                ? 'font-semibold text-[#22C55E]'
                                : 'font-semibold text-[#F5B82E]'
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
          )}

          {section === 'privacy' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Privacy &amp; Cryptographic Trust
                </h2>
                <p className="mt-0.5 text-xs text-[#8E9DC0]">
                  How Croaghunt protects your home address, videos, and certificate signatures.
                </p>
              </div>

              {/* Open Two-Column Hairline Split */}
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#1C263E] border-y border-[#1C263E] py-5">
                <div className="pb-4 sm:pb-0 sm:pr-6 space-y-1.5">
                  <p className="text-xs font-semibold text-[#22C55E]">Local-Only Media</p>
                  <p className="text-xs leading-relaxed text-[#8E9DC0]">
                    Unboxing Phase frames, shipping labels, microphone audio, and full video files
                    never leave your machine. Video hashing and 1080p rendering run locally.
                  </p>
                </div>
                <div className="pt-4 sm:pt-0 sm:pl-6 space-y-1.5">
                  <p className="text-xs font-semibold text-[#4F7CFF]">Stateless Cloud OCR</p>
                  <p className="text-xs leading-relaxed text-[#8E9DC0]">
                    Only address-masked Order Sources and tightly cropped Count Phase card images
                    are inspected for card names, set codes, collector numbers, and finish.
                  </p>
                </div>
              </div>

              {/* Open Active Signing Key Ledger */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <KeyRound className="h-4 w-4 text-[#F5B82E]" aria-hidden="true" />
                  <span>Active Certificate Signing Key</span>
                </div>
                <dl className="divide-y divide-[#162036] border-y border-[#1C263E] font-mono text-xs">
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#7E8FB4]">Algorithm</dt>
                    <dd className="text-white">{publicKeyInfo?.algorithm ?? 'Ed25519'}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-[#7E8FB4]">Public Key Fingerprint</dt>
                    <dd className="text-[#22C55E] break-all">
                      {publicKeyInfo?.fingerprint ?? 'Loading...'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
