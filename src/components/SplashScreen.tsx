import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Cloud, Cpu, Loader2 } from 'lucide-react';
import type {
  AuthProviderMode,
  AuthSessionState,
  CreditAccountState,
} from '../types/domain';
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
  activeSession: AuthSessionState | null;
  onAuthenticated: (result: {
    session: AuthSessionState;
    account: CreditAccountState;
  }) => void;
  onComplete: () => void;
}

/**
 * Antigravity-inspired whole-window desktop startup & unified sign-in gate.
 *
 * Beat 1 (~600ms): Minimalist deep-space optical boot stage with floating Croaghunt mark
 *                  and razor-thin progress line.
 * Beat 2 (In-place): Smoothly reveals "Welcome to Croaghunt" with dual-mode authentication:
 *   1. "Continue with Croaghunt Cloud" (Centralized SaaS OAuth PKCE -> Local Emulator / Upstream Gateway)
 *   2. "Use Built-in Gemini Key"       (Direct server-side GEMINI_API_KEY proxy, no cloud account needed)
 */
export function SplashScreen({
  open,
  isFirstRun,
  windowChromeStyle,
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
  const [sandboxEmail, setSandboxEmail] = useState(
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
      // Brief tactile OAuth handoff beat for Croaghunt Cloud so desktop feedback feels intentional
      if (provider === 'croaghunt_cloud') {
        await new Promise((r) => window.setTimeout(r, 220));
      }
      const exchanged = await exchangeSaasSignIn(
        provider,
        provider === 'croaghunt_cloud' ? sandboxEmail : undefined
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

  return (
    <div
      data-testid="croaghunt-splash"
      data-window-chrome={resolvedOs}
      className={`relative flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#050811] text-[#F1F5FF] transition-opacity duration-150 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Weightless Antigravity-style optical ambient field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(620px_380px_at_50%_40%,rgba(79,124,255,0.115),rgba(245,184,46,0.025)_48%,transparent_74%)]"
      />

      {/* Frameless Cross-Platform Startup Window Chrome */}
      <header
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        className="desktop-chrome relative z-10 flex h-9 shrink-0 items-center justify-between px-4 border-b border-[#121A2E]/80 bg-[#050811]/80"
      >
        {resolvedOs === 'macos' ? (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleWindowCloseOrSkip()}
                aria-label={isNativeTauri ? 'Close Window' : 'Use Built-in Key and Enter'}
                className="h-3 w-3 rounded-full bg-[#E85D4A] ring-1 ring-black/25"
              />
              <button
                type="button"
                onClick={() => void minimizeNativeWindow()}
                aria-label="Minimize Window"
                className="h-3 w-3 rounded-full bg-[#F5B82E] ring-1 ring-black/25"
              />
              <span className="h-3 w-3 rounded-full bg-[#22C55E]/35 ring-1 ring-black/25" />
            </div>
            <span className="font-mono text-[11px] text-[#7888AD]">Croaghunt</span>
            <span className="w-12" aria-hidden="true" />
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <CroaghuntLogo variant="mark" size={16} />
              <span className="text-xs font-semibold text-[#C6D1EA]">Croaghunt</span>
            </div>
            <button
              type="button"
              onClick={() => void handleWindowCloseOrSkip()}
              aria-label={isNativeTauri ? 'Close Window' : 'Skip Sign-In with Built-in Key'}
              className="rounded px-2 py-0.5 font-mono text-[11px] text-[#7E8FB4] hover:bg-[#131C33] hover:text-white transition-colors whitespace-nowrap"
            >
              Local Mode
            </button>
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
            /* Beat 1: Ultra-minimal Antigravity optical boot pulse */
            <div
              data-testid="splash-boot-stage"
              className="mt-7 flex w-full flex-col items-center space-y-3.5"
            >
              <p className="text-lg font-bold tracking-tight text-white">
                Croag<span className="text-[#F5B82E]">hunt</span>
              </p>
              <div className="h-[2px] w-44 overflow-hidden rounded-full bg-[#131D33]">
                <div
                  className="h-full rounded-full bg-[#4F7CFF] transition-transform duration-300 origin-left"
                  style={{ transform: `scaleX(${bootPct / 100})` }}
                />
              </div>
              <p className="font-mono text-[11px] text-[#6F7FA3]">
                Initializing unified credentials &amp; local peel engine...
              </p>
            </div>
          ) : (
            /* Beat 2: Antigravity-style "Welcome to Croaghunt" Sign-In Gate */
            <div
              data-testid="splash-welcome-gate"
              className="animate-splash-rise mt-6 flex w-full flex-col items-center"
            >
              <h1
                id="splash-title"
                className="text-2xl sm:text-[28px] font-bold tracking-tight text-white"
              >
                Welcome to Croag<span className="text-[#F5B82E]">hunt</span>
              </h1>
              <p className="mt-2 max-w-[42ch] text-sm leading-relaxed text-[#8E9DC0]">
                Sign in with Croaghunt Cloud for subscription &amp; credit-pack quota, or run
                unmetered with your own configured server key.
              </p>

              {/* Dual-Mode Auth Stack */}
              <div className="mt-7 flex w-full max-w-[352px] flex-col gap-2.5">
                <button
                  type="button"
                  disabled={authBusyMode !== null}
                  onClick={() => void handleChooseMode('croaghunt_cloud')}
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#4F7CFF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#668EFF] disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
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
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1D2842] bg-[#0B101F]/90 px-4 py-2.5 text-xs font-medium text-[#D6E0F5] hover:border-[#394F7E] hover:bg-[#10182E] hover:text-white disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
                >
                  {authBusyMode === 'local_builtin' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Connecting Built-in Proxy...</span>
                    </>
                  ) : (
                    <>
                      <Cpu className="h-3.5 w-3.5 text-[#F5B82E]" aria-hidden="true" />
                      <span>
                        {isFirstRun
                          ? 'Use Own Server Key (Unmetered) & Setup'
                          : 'Use Own Server Key (Unmetered)'}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Quiet Emulated SaaS Identity Selector (Progressive Disclosure) */}
              <div className="mt-4 flex flex-col items-center">
                {!editingEmail ? (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#68789C]">
                    <span>Cloud sandbox identity:</span>
                    <span className="font-mono text-[#9BA8C7]">{sandboxEmail}</span>
                    <button
                      type="button"
                      onClick={() => setEditingEmail(true)}
                      className="text-[#8FB0FF] hover:text-white underline underline-offset-4 whitespace-nowrap"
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
                    <label htmlFor="cloud-sandbox-email" className="sr-only">
                      Croaghunt Cloud sandbox email
                    </label>
                    <input
                      id="cloud-sandbox-email"
                      type="email"
                      value={sandboxEmail}
                      onChange={(e) => setSandboxEmail(e.target.value)}
                      placeholder="collector@croaghunt.cloud"
                      className="w-52 rounded-md border border-[#243252] bg-[#0B101E] px-2.5 py-1 font-mono text-xs text-white focus:border-[#4F7CFF] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-md border border-[#243252] bg-[#131D35] px-2.5 py-1 text-xs font-medium text-white hover:border-[#4F7CFF] whitespace-nowrap"
                    >
                      Done
                    </button>
                  </form>
                )}
              </div>

              {authError && (
                <p className="mt-3 rounded-lg border border-[#E85D4A]/40 bg-[#E85D4A]/10 px-3 py-2 text-xs text-[#F5A89E]">
                  {authError}
                </p>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Quiet Bottom Native Footer */}
      <footer className="desktop-chrome relative z-10 flex h-9 shrink-0 items-center justify-between border-t border-[#121A2E]/80 px-6 text-[11px] text-[#5F6F94]">
        <span>API keys stay on server / Unboxing &amp; audio stay local</span>
        <span className="font-mono">SaaS Gateway: Local Emulator Ready</span>
      </footer>
    </div>
  );
}
