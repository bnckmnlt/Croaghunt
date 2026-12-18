import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Cloud, Cpu, Loader2, Moon, Sun } from 'lucide-react';
import type {
  AuthProviderMode,
  AuthSessionState,
  CreditAccountState,
} from '../types/domain';
import type { ResolvedDesktopTheme } from '../types/preferences';
import {
  closeNativeWindow,
  isTauriWindowRuntime,
  minimizeNativeWindow,
  resolveWindowChrome,
  startNativeWindowDrag,
  type WindowChromePreference,
} from '../media/desktopWindowBridge';
import { exchangeSaasSignIn } from '../utils/authClient';
import { CroaghuntLogo } from './CroaghuntLogo';

interface SplashScreenProps {
  open: boolean;
  isFirstRun: boolean;
  windowChromeStyle: WindowChromePreference;
  resolvedTheme: ResolvedDesktopTheme;
  onToggleTheme: () => void;
  activeSession: AuthSessionState | null;
  onAuthenticated: (result: {
    session: AuthSessionState;
    account: CreditAccountState;
  }) => void;
  onComplete: () => void;
}

/**
 * Antigravity-inspired whole-window desktop startup & unified sign-in gate.
 * Compatible with both Desktop Light Mode (Mineral Daylight Lab) and Desktop Dark Mode.
 */
export function SplashScreen({
  open,
  isFirstRun,
  windowChromeStyle,
  resolvedTheme,
  onToggleTheme,
  activeSession,
  onAuthenticated,
  onComplete,
}: SplashScreenProps) {
  const [bootPct, setBootPct] = useState(18);
  const [bootComplete, setBootComplete] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [authBusyMode, setAuthBusyMode] = useState<AuthProviderMode | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [editingEmail, setEditingEmail] = useState(false);
  const [cloudAccountEmail, setCloudAccountEmail] = useState(
    activeSession?.provider === 'croaghunt_cloud'
      ? activeSession.accountEmail
      : 'collector@croaghunt.cloud'
  );

  const resolvedOs = useMemo(
    () => resolveWindowChrome(windowChromeStyle),
    [windowChromeStyle]
  );
  const isNativeTauri = useMemo(() => isTauriWindowRuntime(), []);

  useEffect(() => {
    if (!open) {
      setExiting(false);
      setAuthBusyMode(null);
      setAuthError(null);
      return;
    }

    setBootPct(22);
    setBootComplete(false);

    const t1 = window.setTimeout(() => setBootPct(68), 180);
    const t2 = window.setTimeout(() => setBootPct(100), 420);
    const t3 = window.setTimeout(() => setBootComplete(true), 580);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [open]);

  function finishTransition() {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 150);
  }

  async function handleChooseMode(provider: AuthProviderMode) {
    if (authBusyMode || exiting) return;
    setAuthBusyMode(provider);
    setAuthError(null);

    try {
      if (provider === 'croaghunt_cloud') {
        await new Promise((r) => window.setTimeout(r, 220));
      }
      const exchanged = await exchangeSaasSignIn(
        provider,
        provider === 'croaghunt_cloud' ? cloudAccountEmail : undefined
      );
      onAuthenticated(exchanged);
      finishTransition();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to establish desktop session.'
      );
      setAuthBusyMode(null);
    }
  }

  useEffect(() => {
    if (!open || !bootComplete) return;
    function onKeyDown(e: KeyboardEvent) {
      if (editingEmail) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        void handleChooseMode('local_builtin');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bootComplete, editingEmail, authBusyMode, exiting]);

  function handleDragMouseDown(e: React.MouseEvent<HTMLElement>) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input')) return;
    void startNativeWindowDrag();
  }

  async function handleWindowCloseOrSkip() {
    const closed = await closeNativeWindow();
    if (!closed) {
      await handleChooseMode('local_builtin');
    }
  }

  if (!open) return null;

  const nextThemeLabel =
    resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  return (
    <div
      data-testid="croaghunt-splash"
      data-window-chrome={resolvedOs}
      className={`relative flex h-screen w-screen flex-col justify-between overflow-hidden bg-ch-canvas text-ch-ink transition-opacity duration-150 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Weightless optical ambient field (Light & Dark aware) */}
      <div
        aria-hidden="true"
        className="ch-splash-ambient pointer-events-none absolute inset-0"
      />

      {/* Frameless Cross-Platform Startup Window Chrome */}
      <header
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        className="desktop-chrome relative z-10 flex h-9 shrink-0 items-center justify-between px-4 border-b border-ch-border bg-ch-chrome/85 backdrop-blur-sm"
      >
        {resolvedOs === 'macos' ? (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleWindowCloseOrSkip()}
                aria-label={isNativeTauri ? 'Close Window' : 'Use Built-in Key and Enter'}
                className="h-3 w-3 rounded-full bg-[#E5563A] ring-1 ring-black/20"
              />
              <button
                type="button"
                onClick={() => void minimizeNativeWindow()}
                aria-label="Minimize Window"
                className="h-3 w-3 rounded-full bg-[#F0B429] ring-1 ring-black/20"
              />
              <span className="h-3 w-3 rounded-full bg-[#22C55E]/40 ring-1 ring-black/20" />
            </div>
            <span className="font-mono text-[11px] text-ch-secondary">Croaghunt</span>
            <button
              type="button"
              onClick={onToggleTheme}
              title={nextThemeLabel}
              aria-label={nextThemeLabel}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-ch-secondary hover:bg-ch-hover hover:text-ch-ink transition-colors"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-ch-accent-text" aria-hidden="true" />
              )}
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <CroaghuntLogo variant="mark" size={16} />
              <span className="font-display text-xs font-semibold text-ch-ink">Croaghunt</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                title={nextThemeLabel}
                aria-label={nextThemeLabel}
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-ch-border bg-ch-surface/85 text-ch-secondary hover:border-ch-accent hover:text-ch-ink transition-colors"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-ch-accent-text" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleWindowCloseOrSkip()}
                aria-label={isNativeTauri ? 'Close Window' : 'Skip Sign-In with Built-in Key'}
                className="rounded px-2 py-0.5 font-mono text-[11px] text-ch-secondary hover:bg-ch-hover hover:text-ch-ink transition-colors whitespace-nowrap"
              >
                Local Mode
              </button>
            </div>
          </>
        )}
      </header>

      {/* Center Weightless Brand & Welcome Stage (Zero Card Enclosures) */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6">
        <div className="flex w-full max-w-[440px] flex-col items-center text-center">
          {/* Floating Croaghunt Investigator Emblem */}
          <div className="animate-splash-rise flex flex-col items-center">
            <CroaghuntLogo variant="mark" size={76} label="Croaghunt Investigator Emblem" />
          </div>

          {!bootComplete ? (
            /* Beat 1: Ultra-minimal optical boot pulse */
            <div
              data-testid="splash-boot-stage"
              className="mt-7 flex w-full flex-col items-center space-y-3.5"
            >
              <p className="font-display text-lg font-bold tracking-tight text-ch-ink">
                Croag<span className="text-ch-amber-text">hunt</span>
              </p>
              <div className="h-[2px] w-44 overflow-hidden rounded-full bg-ch-border">
                <div
                  className="h-full rounded-full bg-ch-accent transition-transform duration-300 origin-left"
                  style={{ transform: `scaleX(${bootPct / 100})` }}
                />
              </div>
              <p className="font-mono text-[11px] text-ch-muted">
                Initializing unified credentials &amp; local peel engine...
              </p>
            </div>
          ) : (
            /* Beat 2: "Welcome to Croaghunt" Sign-In Gate */
            <div
              data-testid="splash-welcome-gate"
              className="animate-splash-rise mt-6 flex w-full flex-col items-center"
            >
              <h1
                id="splash-title"
                className="text-2xl sm:text-[28px] font-bold tracking-tight text-ch-ink"
              >
                Welcome to Croag<span className="text-ch-amber-text">hunt</span>
              </h1>
              <p className="mt-2 max-w-[42ch] text-sm leading-relaxed text-ch-secondary">
                Sign in with Croaghunt Cloud for subscription &amp; credit-pack quota, or run
                unmetered with your own configured server key.
              </p>

              {/* Dual-Mode Auth Stack */}
              <div className="mt-7 flex w-full max-w-[352px] flex-col gap-2.5">
                <button
                  type="button"
                  disabled={authBusyMode !== null}
                  onClick={() => void handleChooseMode('croaghunt_cloud')}
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-ch-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-ch-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-amber"
                >
                  {authBusyMode === 'croaghunt_cloud' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Signing in to Croaghunt Cloud...</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Continue with Croaghunt Cloud</span>
                      <ArrowRight className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={authBusyMode !== null}
                  onClick={() => void handleChooseMode('local_builtin')}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-4 py-2.5 text-xs font-medium text-ch-ink hover:border-ch-accent hover:bg-ch-hover disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
                >
                  {authBusyMode === 'local_builtin' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Connecting Built-in Proxy...</span>
                    </>
                  ) : (
                    <>
                      <Cpu className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
                      <span>
                        {isFirstRun
                          ? 'Use Own Server Key (Unmetered) & Setup'
                          : 'Use Own Server Key (Unmetered)'}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Croaghunt Cloud Account Selector */}
              <div className="mt-4 flex flex-col items-center">
                {!editingEmail ? (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-ch-muted">
                    <span>Croaghunt Cloud account:</span>
                    <span className="font-mono text-ch-secondary">{cloudAccountEmail}</span>
                    <button
                      type="button"
                      onClick={() => setEditingEmail(true)}
                      className="text-ch-accent-text hover:text-ch-ink underline underline-offset-4 whitespace-nowrap"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setEditingEmail(false);
                    }}
                    className="flex items-center gap-2"
                  >
                    <label htmlFor="cloud-account-email" className="sr-only">
                      Croaghunt Cloud account email
                    </label>
                    <input
                      id="cloud-account-email"
                      type="email"
                      value={cloudAccountEmail}
                      onChange={(e) => setCloudAccountEmail(e.target.value)}
                      placeholder="collector@croaghunt.cloud"
                      className="w-52 rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 font-mono text-xs text-ch-ink focus:border-ch-accent focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-md border border-ch-border bg-ch-well px-2.5 py-1 text-xs font-medium text-ch-ink hover:border-ch-accent whitespace-nowrap"
                    >
                      Done
                    </button>
                  </form>
                )}
              </div>

              {authError && (
                <p className="mt-3 rounded-lg border border-ch-sac/40 bg-ch-sac/10 px-3 py-2 text-xs text-ch-sac-text">
                  {authError}
                </p>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Quiet Bottom Native Footer */}
      <footer className="desktop-chrome relative z-10 flex h-9 shrink-0 items-center justify-between border-t border-ch-border px-6 text-[11px] text-ch-muted">
        <span>API keys stay on server / Unboxing &amp; audio stay local</span>
        <span className="font-mono">Ed25519 Signed Proof / Web Crypto SHA-256</span>
      </footer>
    </div>
  );
}
