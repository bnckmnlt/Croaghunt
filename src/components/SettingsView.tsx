import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Cpu,
  CreditCard,
  KeyRound,
  Laptop,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  AuthProviderMode,
  AuthSessionState,
  CreditAccountState,
} from '../types/domain';
import type {
  CroaghuntPreferences,
  DesktopThemePreference,
  PeelSensitivityPreset,
  WindowChromePreference,
} from '../types/preferences';
import {
  exchangeSaasSignIn,
  getAuthHeaders,
  signOutSaasSession,
} from '../utils/authClient';
import type { PolarProduct } from './PolarCheckoutModal';
import {
  ChSegmentedControl,
  ChSelect,
  ChSwitch,
  type ChSegmentOption,
  type ChSelectOption,
} from './ui/primitives';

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
  collector_monthly: 'Active singles collectors',
  pro_monthly: 'High-volume buyers & LGS desks',
  pack_15: 'Non-expiring mailday top-up',
  pack_50: 'Seasonal set-release vault pack',
};

const DEFAULT_GAME_OPTIONS: ReadonlyArray<ChSelectOption<CroaghuntPreferences['defaultGame']>> = [
  { value: 'MTG', label: 'Magic: The Gathering (EN)' },
  { value: 'POKEMON', label: 'Pokémon TCG (EN)' },
];

const PEEL_SENSITIVITY_OPTIONS: ReadonlyArray<ChSegmentOption<PeelSensitivityPreset>> = [
  { value: 'standard', label: 'Standard' },
  { value: 'sensitive', label: 'Sensitive' },
  { value: 'strict', label: 'Strict' },
];

const WINDOW_CHROME_OPTIONS: ReadonlyArray<ChSegmentOption<WindowChromePreference>> = [
  { value: 'auto', label: 'Auto OS' },
  { value: 'windows', label: 'Windows' },
  { value: 'macos', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

export function SettingsView({
  preferences,
  onUpdatePreferences,
  onResetPreferences,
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
  const [selectedProduct, setSelectedProduct] =
    useState<PolarProduct['productId']>('collector_monthly');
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
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ productId }),
      });
      const data = (await res.json()) as {
        mode?: 'redirect' | 'local_preview';
        checkoutUrl?: string;
        credited?: number;
        account?: CreditAccountState;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Checkout request failed.');
      }
      if (data.mode === 'redirect' && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      if (!data.account) {
        throw new Error('Checkout response missing account state.');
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

  const themeOptions: ReadonlyArray<ChSegmentOption<DesktopThemePreference>> = [
    { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" aria-hidden="true" /> },
    { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" aria-hidden="true" /> },
    {
      value: 'system',
      label: 'System',
      icon: <Monitor className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-ch-border pb-3.5">
        <div>
          <p className="font-mono text-xs text-ch-amber-text">Desktop Preferences</p>
          <h1 className="mt-0.5 text-xl font-bold text-ch-ink">
            Settings &amp; Account
          </h1>
          <p className="mt-0.5 text-xs text-ch-secondary">
            Manage desktop appearance, capture defaults, Verification Credits, linked devices, and
            signing security.
          </p>
        </div>

        {savedBanner && (
          <div className="inline-flex items-center gap-2 text-xs font-medium text-ch-emerald-text">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{savedBanner}</span>
          </div>
        )}
      </div>

      {/* Native Open System-Preferences Two-Pane Layout (Zero Outer Card Boxes) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-start">
        {/* Left Navigation Rail */}
        <aside className="lg:col-span-3 lg:pr-6 lg:border-r lg:border-ch-border">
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
                      ? 'bg-ch-elevated text-ch-ink'
                      : 'text-ch-secondary hover:bg-ch-hover hover:text-ch-ink'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-ch-accent-text' : 'text-ch-muted'
                    }`}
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
                <h2 className="text-base font-semibold text-ch-ink">General &amp; Capture</h2>
                <p className="mt-0.5 text-xs text-ch-secondary">
                  Preferences are saved automatically on this computer.
                </p>
              </div>

              <div className="divide-y divide-ch-border border-y border-ch-border">
                {/* Desktop Light / Dark / System Theme */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Desktop Theme</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Switch between Dark optical darkroom, Light daylight lab, or OS System sync.
                    </p>
                  </div>
                  <ChSegmentedControl<DesktopThemePreference>
                    ariaLabel="Desktop Theme"
                    value={preferences.themeMode}
                    options={themeOptions}
                    onChange={(next) => {
                      onUpdatePreferences({ themeMode: next });
                      const found = themeOptions.find((t) => t.value === next);
                      flashSaved(`Desktop theme set to ${found?.label ?? next}.`);
                    }}
                  />
                </div>

                {/* Default Game */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Default Card Game</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Pre-selected catalog when starting a new Verification Session.
                    </p>
                  </div>
                  <ChSelect<CroaghuntPreferences['defaultGame']>
                    ariaLabel="Default Card Game"
                    value={preferences.defaultGame}
                    options={DEFAULT_GAME_OPTIONS}
                    onChange={(defaultGame) => {
                      onUpdatePreferences({ defaultGame });
                      flashSaved('Default game updated.');
                    }}
                    className="min-w-[13.5rem]"
                  />
                </div>

                {/* Peel Sensitivity */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Peel-Trajectory Sensitivity</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Tune how strictly hand motion is filtered when detecting card peels.
                    </p>
                  </div>
                  <ChSegmentedControl<PeelSensitivityPreset>
                    ariaLabel="Peel-Trajectory Sensitivity"
                    value={preferences.peelSensitivity}
                    options={PEEL_SENSITIVITY_OPTIONS}
                    onChange={(preset) => {
                      onUpdatePreferences({ peelSensitivity: preset });
                      flashSaved(`Peel sensitivity set to ${preset}.`);
                    }}
                  />
                </div>

                {/* Cross-Platform Window Title Bar Chrome */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Window Title Bar Chrome</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Adapts frameless window controls for Windows, macOS, and Linux desktops.
                    </p>
                  </div>
                  <ChSegmentedControl<WindowChromePreference>
                    ariaLabel="Window Title Bar Chrome"
                    value={preferences.windowChromeStyle}
                    options={WINDOW_CHROME_OPTIONS}
                    onChange={(id) => {
                      onUpdatePreferences({ windowChromeStyle: id });
                      const found = WINDOW_CHROME_OPTIONS.find((o) => o.value === id);
                      flashSaved(`Window chrome set to ${found?.label ?? id}.`);
                    }}
                  />
                </div>

                {/* Holding Guide Toggle */}
                <div className="flex items-center justify-between gap-4 py-3">
                  <label htmlFor="pref-holding-guide" className="cursor-pointer">
                    <p className="text-sm font-medium text-ch-ink">
                      Show 5-second Card Stack holding guide
                    </p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Displays mid-side grip and sleeve reminders on the video capture screen.
                    </p>
                  </label>
                  <ChSwitch
                    id="pref-holding-guide"
                    ariaLabel="Show 5-second Card Stack holding guide"
                    checked={preferences.showHoldingGuide}
                    onChange={(showHoldingGuide) => {
                      onUpdatePreferences({ showHoldingGuide });
                      flashSaved('Capture guide preference saved.');
                    }}
                  />
                </div>

                {/* Default Privacy Export Toggle */}
                <div className="flex items-center justify-between gap-4 py-3">
                  <label htmlFor="pref-privacy-export" className="cursor-pointer">
                    <p className="text-sm font-medium text-ch-ink">
                      Mute audio &amp; blur shipping label on export by default
                    </p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Automatically protects your address after the Unboxing Phase in exported video.
                    </p>
                  </label>
                  <ChSwitch
                    id="pref-privacy-export"
                    ariaLabel="Mute audio and blur shipping label on export by default"
                    checked={preferences.defaultPrivacyBlurAndMute}
                    onChange={(defaultPrivacyBlurAndMute) => {
                      onUpdatePreferences({ defaultPrivacyBlurAndMute });
                      flashSaved('Export privacy default saved.');
                    }}
                  />
                </div>

                {/* Launch Splash Toggle */}
                <div className="flex items-center justify-between gap-4 py-3">
                  <label htmlFor="pref-launch-splash" className="cursor-pointer">
                    <p className="text-sm font-medium text-ch-ink">
                      Show brand splash screen when opening the app
                    </p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Displays full-window startup readiness checks before entering your workspace.
                    </p>
                  </label>
                  <ChSwitch
                    id="pref-launch-splash"
                    ariaLabel="Show brand splash screen when opening the app"
                    checked={preferences.showSplashOnLaunch}
                    onChange={(showSplashOnLaunch) => {
                      onUpdatePreferences({ showSplashOnLaunch });
                      flashSaved('Launch splash preference saved.');
                    }}
                  />
                </div>
              </div>

              {/* Reset Preferences */}
              <div className="flex items-center justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetPreferences();
                    flashSaved('Preferences reset to defaults.');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-2 text-xs font-medium text-ch-secondary hover:border-ch-sac/60 hover:text-ch-sac-text transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            </div>
          )}

          {section === 'gateway' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ch-border pb-4">
                <div>
                  <h2 className="text-base font-semibold text-ch-ink">
                    Account &amp; Gemini API Gateway
                  </h2>
                  <p className="mt-0.5 max-w-[62ch] text-xs text-ch-secondary">
                    Switch between centralized Croaghunt Cloud sign-in (account-entitled Gemini
                    quota via emulated SaaS gateway) and the built-in server Gemini key.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={gatewayBusy}
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-sac/60 hover:text-ch-sac-text disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out to Welcome Screen</span>
                </button>
              </div>

              {/* Active Session & Gateway Ledger (Flush Hairlines, Zero Nested Cards) */}
              <dl className="divide-y divide-ch-border-subtle border-y border-ch-border text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-ch-secondary">Active Gemini Routing Mode</dt>
                  <dd className="font-mono font-semibold text-ch-emerald-text">
                    {authSession?.geminiRoutingLabel ??
                      'Built-in Server Gemini Key (Direct Local Proxy)'}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-ch-secondary">Signed-In Identity</dt>
                  <dd className="font-mono text-ch-ink">
                    {authSession?.accountEmail ?? account?.accountEmail ?? 'collector@croaghunt.local'}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-ch-secondary">Desktop Session Credential</dt>
                  <dd className="font-mono text-ch-accent-text">
                    {authSession?.authenticated
                      ? '256-bit Bearer Token (In-Memory Only)'
                      : 'Local Proxy Fallback'}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                  <dt className="text-ch-secondary">API Key Security Boundary</dt>
                  <dd className="text-ch-body">
                    Server-only (
                    <span className="font-mono text-ch-amber-text">GEMINI_API_KEY</span> is never
                    sent to or stored in the client)
                  </dd>
                </div>
              </dl>

              {/* Mode Switcher Controls */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="w-full sm:max-w-xs">
                    <label
                      htmlFor="settings-cloud-email"
                      className="mb-1 block font-mono text-[11px] text-ch-secondary"
                    >
                      Croaghunt Cloud Account Email
                    </label>
                    <input
                      id="settings-cloud-email"
                      type="email"
                      value={cloudEmailInput}
                      onChange={(e) => setCloudEmailInput(e.target.value)}
                      placeholder="collector@croaghunt.cloud"
                      className="w-full rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 font-mono text-xs text-ch-ink focus:border-ch-accent focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={gatewayBusy}
                      onClick={() => void handleSwitchGatewayMode('croaghunt_cloud')}
                      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        authSession?.provider === 'croaghunt_cloud'
                          ? 'bg-ch-accent text-white'
                          : 'border border-ch-border bg-ch-surface text-ch-ink hover:border-ch-accent'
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
                          ? 'bg-ch-accent text-white'
                          : 'border border-ch-border bg-ch-surface text-ch-ink hover:border-ch-accent'
                      }`}
                    >
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Own Server Key (Unmetered)</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-ch-secondary">
                  In <span className="font-medium text-ch-ink">Croaghunt Cloud</span> mode,
                  subscribing to Collector Pass / Investigator Pro or buying Credit Packs links
                  managed Gemini capacity directly to your account. In{' '}
                  <span className="font-medium text-ch-ink">Own Server Key</span> mode, sessions use
                  the external <span className="font-mono text-ch-ink">GEMINI_API_KEY</span>{' '}
                  configured on your server without deducting Cloud credits.
                </p>

                {gatewayError && (
                  <p className="rounded-lg border border-ch-sac/40 bg-ch-sac/10 px-3.5 py-2 text-xs text-ch-sac-text">
                    {gatewayError}
                  </p>
                )}
              </div>
            </div>
          )}

          {section === 'billing' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ch-border pb-4">
                <div>
                  <h2 className="text-base font-semibold text-ch-ink">
                    Subscription &amp; Verification Credits
                  </h2>
                  <p className="mt-0.5 text-xs text-ch-secondary">
                    Managed by Polar.sh Merchant of Record with automatic global tax handling.
                  </p>
                </div>
                {account && (
                  <div className="text-right font-mono tabular-nums">
                    <p className="text-xs text-ch-secondary">{account.planName}</p>
                    <p className="text-xl font-bold text-ch-amber-text">
                      {account.creditsRemaining} Credits
                    </p>
                  </div>
                )}
              </div>

              {/* Single-Elevation Plan Tiles */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {products.map((prod) => {
                  const selected = selectedProduct === prod.productId;
                  return (
                    <button
                      key={prod.productId}
                      type="button"
                      onClick={() => setSelectedProduct(prod.productId)}
                      className={`rounded-xl border p-4 text-left transition-colors ${
                        selected
                          ? 'border-ch-accent bg-ch-accent/12'
                          : 'border-ch-border bg-ch-surface hover:border-ch-border-strong'
                      }`}
                    >
                      <p className="text-xs text-ch-secondary">{PLAN_AUDIENCE[prod.productId]}</p>
                      <h3 className="mt-1 text-sm font-semibold text-ch-ink">{prod.name}</h3>
                      <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="font-mono text-2xl font-bold text-ch-ink tabular-nums">
                          {prod.priceUsd}
                        </span>
                        <span className="text-xs text-ch-secondary">{prod.billingCadence}</span>
                      </div>
                      <p className="mt-3 border-t border-ch-border pt-3 font-mono text-xs font-semibold text-ch-amber-text tabular-nums">
                        {prod.credits} Verification Credits
                      </p>
                      <p className="mt-1 text-xs text-ch-secondary">
                        Up to {prod.maxCardsPerSession ?? 200} cards / session —{' '}
                        {prod.highlightNote ?? 'Unwatermarked 1080p Evidence Bundles'}
                      </p>
                    </button>
                  );
                })}
              </div>

              {billingNotice && (
                <p className="rounded-lg border border-ch-emerald/40 bg-ch-emerald/10 px-4 py-2.5 text-xs text-ch-emerald-text">
                  {billingNotice}
                </p>
              )}
              {billingError && (
                <p className="rounded-lg border border-ch-sac/45 bg-ch-sac/10 px-4 py-2.5 text-xs text-ch-sac-text">
                  {billingError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-ch-secondary">
                  Account: <span className="font-mono text-ch-ink">{account?.accountEmail}</span>
                </p>
                <button
                  type="button"
                  disabled={billingBusy}
                  onClick={() => void handleCheckout(selectedProduct)}
                  className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-ch-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {billingBusy ? 'Starting Polar Checkout...' : 'Continue to Polar Checkout'}
                  </span>
                </button>
              </div>

              {/* Flush Activated Devices List */}
              <div className="border-t border-ch-border pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ch-ink">
                    Activated Devices ({account?.activeDevices ?? 1} / {account?.maxDevices ?? 3})
                  </h3>
                  <span className="font-mono text-xs text-ch-secondary">3-device license cap</span>
                </div>
                <div className="divide-y divide-ch-border-subtle border-y border-ch-border">
                  {devices.length === 0 ? (
                    <div className="flex items-center justify-between py-3 text-xs">
                      <div className="flex items-center gap-3">
                        <Laptop className="h-4 w-4 text-ch-accent-text" aria-hidden="true" />
                        <div>
                          <p className="font-medium text-ch-ink">This Desktop Browser</p>
                          <p className="font-mono text-[11px] text-ch-secondary">Active session</p>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-ch-emerald-text">Current</span>
                    </div>
                  ) : (
                    devices.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className="flex items-center justify-between py-3 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <Laptop className="h-4 w-4 text-ch-accent-text" aria-hidden="true" />
                          <div>
                            <p className="font-medium text-ch-ink">{dev.label}</p>
                            <p className="font-mono text-[11px] text-ch-secondary">{dev.platform}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeDevice(dev.deviceId)}
                          className="inline-flex items-center gap-1 rounded border border-ch-border bg-ch-surface px-2.5 py-1 text-[11px] text-ch-secondary hover:border-ch-sac/60 hover:text-ch-sac-text whitespace-nowrap"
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
                  <h3 className="text-sm font-semibold text-ch-ink">Recent Credit Activity</h3>
                  <div className="divide-y divide-ch-border-subtle border-y border-ch-border">
                    {account.recentTransactions.slice(0, 6).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between py-2.5 text-xs"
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
            </div>
          )}

          {section === 'privacy' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-semibold text-ch-ink">
                  Privacy &amp; Cryptographic Trust
                </h2>
                <p className="mt-0.5 text-xs text-ch-secondary">
                  How Croaghunt protects your home address, videos, and certificate signatures.
                </p>
              </div>

              {/* Open Two-Column Hairline Split */}
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-ch-border border-y border-ch-border py-5">
                <div className="pb-4 sm:pb-0 sm:pr-6 space-y-1.5">
                  <p className="text-xs font-semibold text-ch-emerald-text">Local-Only Media</p>
                  <p className="text-xs leading-relaxed text-ch-secondary">
                    Unboxing Phase frames, shipping labels, microphone audio, and full video files
                    never leave your machine. Video hashing and 1080p rendering run locally.
                  </p>
                </div>
                <div className="pt-4 sm:pt-0 sm:pl-6 space-y-1.5">
                  <p className="text-xs font-semibold text-ch-accent-text">Stateless Cloud OCR</p>
                  <p className="text-xs leading-relaxed text-ch-secondary">
                    Only address-masked Order Sources and tightly cropped Count Phase card images
                    are inspected for card names, set codes, collector numbers, and finish.
                  </p>
                </div>
              </div>

              {/* Open Active Signing Key Ledger */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-ch-ink">
                  <KeyRound className="h-4 w-4 text-ch-amber-text" aria-hidden="true" />
                  <span>Active Certificate Signing Key</span>
                </div>
                <dl className="divide-y divide-ch-border-subtle border-y border-ch-border font-mono text-xs">
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ch-secondary">Algorithm</dt>
                    <dd className="text-ch-ink">{publicKeyInfo?.algorithm ?? 'Ed25519'}</dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ch-secondary">Public Key Fingerprint</dt>
                    <dd className="text-ch-emerald-text break-all">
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
