import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  FileSearch,
  History,
  Moon,
  PanelBottomOpen,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { AuthSessionState, CreditAccountState } from '../types/domain';
import type { ResolvedDesktopTheme } from '../types/preferences';
import {
  closeNativeWindow,
  isTauriWindowRuntime,
  minimizeNativeWindow,
  resolveWindowChrome,
  startNativeWindowDrag,
  toggleMaximizeNativeWindow,
  type ResolvedWindowChrome,
  type WindowChromePreference,
} from '../media/desktopWindowBridge';
import { SESSION_STEPS, type SessionStep } from './StepStepper';
import { CroaghuntLogo } from './CroaghuntLogo';

export type ActiveWorkspaceTab = 'session' | 'history' | 'verify' | 'settings';
export type SessionFlowStage = 'hub' | 'onboarding' | 'steps' | 'finalized';

interface DesktopShellProps {
  activeTab: ActiveWorkspaceTab;
  onSelectTab: (tab: ActiveWorkspaceTab) => void;
  sessionStage: SessionFlowStage;
  currentStep: SessionStep;
  maxUnlockedStep: SessionStep;
  onSelectStep: (step: SessionStep) => void;
  historyCount: number;
  account: CreditAccountState | null;
  authSession: AuthSessionState | null;
  onOpenCreditsModal: () => void;
  windowChromeStyle: WindowChromePreference;
  resolvedTheme: ResolvedDesktopTheme;
  onToggleTheme: () => void;
  onCloseWindowFallback: () => void;
  children: React.ReactNode;
}

const WORKSPACE_TABS: Array<{
  id: ActiveWorkspaceTab;
  label: string;
  shortLabel: string;
  shortcut: string;
  icon: typeof FileSearch;
}> = [
  { id: 'session', label: 'Verification Session', shortLabel: 'Session', shortcut: 'Alt+1', icon: FileSearch },
  { id: 'history', label: 'Session History', shortLabel: 'History', shortcut: 'Alt+2', icon: History },
  { id: 'verify', label: 'Verify Certificate', shortLabel: 'Verify', shortcut: 'Alt+3', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', shortcut: 'Alt+4', icon: Settings },
];

function WindowControls({
  os,
  isMaximized,
  isDockMinimized,
  isNativeTauri,
  onMinimize,
  onToggleMaximize,
  onClose,
}: {
  os: ResolvedWindowChrome;
  isMaximized: boolean;
  isDockMinimized: boolean;
  isNativeTauri: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}) {
  const minimizeLabel = isNativeTauri
    ? 'Minimize Window'
    : isDockMinimized
      ? 'Restore Focus Dock'
      : 'Minimize Focus Dock';
  const maximizeLabel = isMaximized ? 'Restore Window Size' : 'Maximize Window';
  const closeLabel = isNativeTauri ? 'Close Window' : 'Return to Launch Screen';

  if (os === 'macos') {
    return (
      <div
        className="group flex items-center gap-2 shrink-0"
        role="group"
        aria-label="macOS Window Controls"
      >
        <button
          type="button"
          onClick={onClose}
          title={closeLabel}
          aria-label={closeLabel}
          className="flex h-3 w-3 items-center justify-center rounded-full bg-[#E5563A] text-[#3B0D07] ring-1 ring-black/20 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
        >
          <svg
            viewBox="0 0 10 10"
            className="h-2 w-2 opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          >
            <path
              d="M2.5 2.5L7.5 7.5M7.5 2.5L2.5 7.5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <button
          type="button"
          onClick={onMinimize}
          title={minimizeLabel}
          aria-label={minimizeLabel}
          className="flex h-3 w-3 items-center justify-center rounded-full bg-[#F0B429] text-[#3F2B00] ring-1 ring-black/20 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
        >
          <svg
            viewBox="0 0 10 10"
            className="h-2 w-2 opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          >
            <path
              d="M2.2 5H7.8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <button
          type="button"
          onClick={onToggleMaximize}
          title={maximizeLabel}
          aria-label={maximizeLabel}
          className="flex h-3 w-3 items-center justify-center rounded-full bg-[#22C55E] text-[#052E14] ring-1 ring-black/20 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
        >
          <svg
            viewBox="0 0 10 10"
            className="h-2 w-2 opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          >
            <path
              d="M2.5 6.8V3.2H6.1M7.5 3.2V6.8H3.9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    );
  }

  if (os === 'windows') {
    return (
      <div
        className="flex h-10 items-stretch -mr-4 shrink-0"
        role="group"
        aria-label="Windows Window Controls"
      >
        <button
          type="button"
          onClick={onMinimize}
          title={minimizeLabel}
          aria-label={minimizeLabel}
          className="flex w-11 items-center justify-center text-ch-secondary hover:bg-ch-elevated hover:text-ch-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ch-accent"
        >
          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
            <path d="M1 5.2H9" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onToggleMaximize}
          title={maximizeLabel}
          aria-label={maximizeLabel}
          className="flex w-11 items-center justify-center text-ch-secondary hover:bg-ch-elevated hover:text-ch-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ch-accent"
        >
          {isMaximized ? (
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
              <path
                d="M3 1.5H8.5V7H7M1.5 3H7V8.5H1.5Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.05"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
              <rect
                x="1.5"
                y="1.5"
                width="7"
                height="7"
                rx="0.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.1"
              />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={onClose}
          title={closeLabel}
          aria-label={closeLabel}
          className="flex w-11 items-center justify-center text-ch-secondary hover:bg-ch-sac hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ch-accent"
        >
          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
            <path
              d="M1.8 1.8L8.2 8.2M8.2 1.8L1.8 8.2"
              stroke="currentColor"
              strokeWidth="1.15"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    );
  }

  // Linux (GNOME / KDE circular headerbar buttons)
  return (
    <div
      className="flex items-center gap-1.5 shrink-0"
      role="group"
      aria-label="Linux Window Controls"
    >
      <button
        type="button"
        onClick={onMinimize}
        title={minimizeLabel}
        aria-label={minimizeLabel}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-ch-border bg-ch-surface text-ch-secondary hover:border-ch-border-strong hover:bg-ch-elevated hover:text-ch-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
      >
        <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
          <path d="M2.2 5.5H7.8" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        onClick={onToggleMaximize}
        title={maximizeLabel}
        aria-label={maximizeLabel}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-ch-border bg-ch-surface text-ch-secondary hover:border-ch-border-strong hover:bg-ch-elevated hover:text-ch-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
      >
        <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
          <rect
            x="2.2"
            y="2.2"
            width="5.6"
            height="5.6"
            rx="1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </svg>
      </button>
      <button
        type="button"
        onClick={onClose}
        title={closeLabel}
        aria-label={closeLabel}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-ch-border bg-ch-surface text-ch-secondary hover:border-ch-sac hover:bg-ch-sac hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
      >
        <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
          <path
            d="M2.6 2.6L7.4 7.4M7.4 2.6L2.6 7.4"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}

/**
 * Focus Dock native desktop shell with a custom cross-platform Investigator Window Title Bar
 * (Windows, macOS, and Linux) wired to Tauri v2 frameless window IPC (`data-tauri-drag-region`)
 * with working Web/Preview fallbacks and 1-click Desktop Light / Dark mode toggle.
 */
export function DesktopShell({
  activeTab,
  onSelectTab,
  sessionStage,
  currentStep,
  maxUnlockedStep,
  onSelectStep,
  historyCount,
  account,
  authSession,
  onOpenCreditsModal,
  windowChromeStyle,
  resolvedTheme,
  onToggleTheme,
  onCloseWindowFallback,
  children,
}: DesktopShellProps) {
  const creditCount = account?.creditsRemaining ?? 3;
  const activeStepMeta = SESSION_STEPS.find((s) => s.step === currentStep) ?? SESSION_STEPS[0];

  const resolvedOs = useMemo(
    () => resolveWindowChrome(windowChromeStyle),
    [windowChromeStyle]
  );
  const isNativeTauri = useMemo(() => isTauriWindowRuntime(), []);

  const [isMaximized, setIsMaximized] = useState(false);
  const [isExpandedCanvas, setIsExpandedCanvas] = useState(false);
  const [dockMinimized, setDockMinimized] = useState(false);

  const activeBreadcrumb =
    activeTab === 'session'
      ? sessionStage === 'hub'
        ? 'Session Hub / Recent Audits'
        : sessionStage === 'onboarding'
          ? 'Verification Session / Setup'
          : sessionStage === 'finalized'
            ? 'Verification Session / Finalized'
            : `Verification Session / ${activeStepMeta.label}`
      : activeTab === 'history'
        ? 'Session History'
        : activeTab === 'verify'
          ? 'Verify Certificate'
          : 'Settings';

  useEffect(() => {
    function handleFullscreenChange() {
      setIsMaximized(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Quick desktop keyboard navigation: Alt+1 (Session), Alt+2 (History), Alt+3 (Verify), Alt+4 (Settings)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === '1') {
        e.preventDefault();
        onSelectTab('session');
      } else if (e.key === '2') {
        e.preventDefault();
        onSelectTab('history');
      } else if (e.key === '3') {
        e.preventDefault();
        onSelectTab('verify');
      } else if (e.key === '4') {
        e.preventDefault();
        onSelectTab('settings');
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSelectTab]);

  async function handleMinimizeWindow() {
    const handled = await minimizeNativeWindow();
    if (!handled) {
      setDockMinimized((prev) => !prev);
    }
  }

  async function handleToggleMaximizeWindow() {
    const nativeRes = await toggleMaximizeNativeWindow();
    if (nativeRes.handledByTauri) {
      if (typeof nativeRes.maximized === 'boolean') {
        setIsMaximized(nativeRes.maximized);
      } else {
        setIsMaximized((prev) => !prev);
      }
      return;
    }

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsMaximized(false);
        return;
      }
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsMaximized(true);
        return;
      }
    } catch {
      // Restricted iframe without fullscreen permission -> toggle expanded full-bleed canvas
    }
    setIsExpandedCanvas((prev) => {
      const next = !prev;
      setIsMaximized(next);
      return next;
    });
  }

  async function handleCloseWindow() {
    const handled = await closeNativeWindow();
    if (!handled) {
      onCloseWindowFallback();
    }
  }

  function handleTitleBarMouseDown(e: React.MouseEvent<HTMLElement>) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select')) return;
    void startNativeWindowDrag();
  }

  const brandAndTrail = (
    <div
      data-tauri-drag-region
      className="flex items-center gap-2.5 min-w-0"
    >
      <button
        type="button"
        onClick={() => onSelectTab('session')}
        aria-label="Croaghunt Home"
        className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
      >
        <CroaghuntLogo variant="mark" size={20} />
        <span className="font-display text-xs font-semibold tracking-tight text-ch-ink whitespace-nowrap shrink-0">
          Croaghunt
        </span>
      </button>
      <span aria-hidden="true" className="text-xs text-ch-muted">
        /
      </span>
      <span
        data-tauri-drag-region
        className="truncate text-xs text-ch-secondary"
      >
        {activeBreadcrumb}
      </span>
    </div>
  );

  const isUnmeteredOwnKey = authSession?.provider === 'local_builtin';
  const gatewaySummary = isUnmeteredOwnKey
    ? 'Own Server Key (Unmetered)'
    : `Croaghunt Cloud (${authSession?.accountEmail ?? account?.accountEmail ?? 'Managed Quota'})`;

  const nextThemeLabel =
    resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  const themeToggleAction = (
    <button
      type="button"
      onClick={onToggleTheme}
      title={nextThemeLabel}
      aria-label={nextThemeLabel}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-ch-border bg-ch-surface/90 text-ch-secondary hover:border-ch-accent hover:text-ch-ink transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
    >
      {resolvedTheme === 'dark' ? (
        <Sun className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
      ) : (
        <Moon className="h-3.5 w-3.5 text-ch-accent-text" aria-hidden="true" />
      )}
    </button>
  );

  const creditAction = (
    <button
      type="button"
      onClick={onOpenCreditsModal}
      title={`${gatewaySummary} — Manage Credits & Quota Mode`}
      aria-label={
        isUnmeteredOwnKey
          ? 'Own Server Key (Unmetered)'
          : `${creditCount} ${creditCount === 1 ? 'Verification Credit' : 'Verification Credits'}`
      }
      className="inline-flex items-center gap-2 rounded-md border border-ch-border bg-ch-surface/90 px-2.5 py-1 text-xs font-medium text-ch-ink hover:border-ch-accent hover:bg-ch-hover transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
    >
      <Coins className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
      {isUnmeteredOwnKey ? (
        <span className="text-ch-body">Server Key (Unmetered)</span>
      ) : (
        <>
          <span className="font-mono font-semibold text-ch-amber-text tabular-nums">
            {creditCount}
          </span>
          <span className="text-ch-body">
            {creditCount === 1 ? 'Verification Credit' : 'Verification Credits'}
          </span>
        </>
      )}
    </button>
  );

  return (
    <div
      data-layout="focus-dock"
      data-window-chrome={resolvedOs}
      className="ch-workbench-bg relative flex h-screen w-screen flex-col overflow-hidden text-ch-ink"
    >
      {/* Cross-Platform Frameless Investigator Window Title Bar (Windows / macOS / Linux) */}
      <header
        data-tauri-drag-region
        onMouseDown={handleTitleBarMouseDown}
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, a, input, select')) return;
          void handleToggleMaximizeWindow();
        }}
        className="desktop-chrome relative flex h-10 shrink-0 items-center justify-between gap-6 border-b border-ch-border bg-ch-chrome/92 px-4 backdrop-blur-md"
      >
        {resolvedOs === 'macos' ? (
          <>
            {/* Zone 1 (macOS): Left Investigator Traffic Lights */}
            <WindowControls
              os="macos"
              isMaximized={isMaximized}
              isDockMinimized={dockMinimized}
              isNativeTauri={isNativeTauri}
              onMinimize={() => void handleMinimizeWindow()}
              onToggleMaximize={() => void handleToggleMaximizeWindow()}
              onClose={() => void handleCloseWindow()}
            />

            {/* Zone 2 (macOS): Centered Croaghunt Emblem + Active Window Trail */}
            <div
              data-tauri-drag-region
              className="flex flex-1 items-center justify-center min-w-0"
            >
              {brandAndTrail}
            </div>

            {/* Zone 3 (macOS): Right Theme Toggle + Verification Credit Action */}
            <div className="flex items-center gap-2 shrink-0">
              {themeToggleAction}
              {creditAction}
            </div>
          </>
        ) : (
          <>
            {/* Zone 1 (Windows & Linux): Left Croaghunt Emblem + Active Window Trail */}
            {brandAndTrail}

            {/* Zone 2 (Windows & Linux): Flexible Drag Handle Spacer */}
            <div data-tauri-drag-region className="flex-1 h-full min-w-[24px]" />

            {/* Zone 3 (Windows & Linux): Theme Toggle + Credit Action + Native OS Window Controls */}
            <div className="flex items-center gap-2.5 shrink-0">
              {themeToggleAction}
              {creditAction}
              <span aria-hidden="true" className="h-4 w-px bg-ch-border" />
              <WindowControls
                os={resolvedOs}
                isMaximized={isMaximized}
                isDockMinimized={dockMinimized}
                isNativeTauri={isNativeTauri}
                onMinimize={() => void handleMinimizeWindow()}
                onToggleMaximize={() => void handleToggleMaximizeWindow()}
                onClose={() => void handleCloseWindow()}
              />
            </div>
          </>
        )}
      </header>

      {/* Compact Open Desktop Canvas */}
      <main
        className={`desktop-scroll flex-1 overflow-y-auto px-5 sm:px-8 pt-4 ${
          dockMinimized ? 'pb-12' : 'pb-20'
        }`}
      >
        <div
          className={`mx-auto w-full transition-[max-width] duration-200 ${
            isExpandedCanvas ? 'max-w-[1640px]' : 'max-w-[1320px]'
          }`}
        >
          {children}
        </div>
      </main>

      {/* Anchored Bottom Focus Dock (or compact restore handle when minimized) */}
      {dockMinimized ? (
        <div className="desktop-chrome fixed bottom-2.5 left-1/2 z-30 -translate-x-1/2">
          <button
            type="button"
            onClick={() => setDockMinimized(false)}
            aria-label="Restore Focus Dock"
            className="inline-flex items-center gap-1.5 rounded-xl border border-ch-border bg-ch-surface/94 px-3 py-1 text-xs font-medium text-ch-body shadow-[0_12px_28px_rgba(11,25,32,0.14)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.58)] backdrop-blur-md hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent"
          >
            <PanelBottomOpen className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
            <span>Restore Focus Dock</span>
          </button>
        </div>
      ) : (
        <nav
          aria-label="Primary"
          className="desktop-chrome fixed bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-ch-border bg-ch-surface/94 px-1.5 py-1 shadow-[0_14px_34px_rgba(11,25,32,0.16)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.65)] backdrop-blur-md"
        >
          {WORKSPACE_TABS.map(({ id, shortLabel, label, shortcut, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                title={`${label} (${shortcut})`}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent ${
                  active
                    ? 'bg-ch-accent text-white'
                    : 'text-ch-secondary hover:bg-ch-hover hover:text-ch-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{shortLabel}</span>
                {id === 'history' && historyCount > 0 && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-white/85' : 'text-ch-muted'
                    }`}
                  >
                    {historyCount}
                  </span>
                )}
              </button>
            );
          })}

          {activeTab === 'session' && (sessionStage === 'steps' || sessionStage === 'finalized') && (
            <>
              <span aria-hidden="true" className="mx-1 h-4 w-px bg-ch-border" />
              <div className="flex items-center gap-0.5" aria-label="Verification Session Steps">
                {SESSION_STEPS.map(({ step, shortLabel, label }) => {
                  const isCurrent = sessionStage === 'steps' && currentStep === step;
                  const isComplete = sessionStage === 'finalized' || step < currentStep;
                  const isReachable = step <= maxUnlockedStep;
                  return (
                    <button
                      key={step}
                      type="button"
                      disabled={!isReachable}
                      title={`Step ${step}: ${label}`}
                      aria-label={`Step ${step}: ${label}`}
                      aria-current={isCurrent ? 'step' : undefined}
                      onClick={() => isReachable && onSelectStep(step)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-accent ${
                        isCurrent
                          ? 'bg-ch-elevated text-ch-ink'
                          : isReachable
                            ? 'text-ch-secondary hover:bg-ch-hover hover:text-ch-ink'
                            : 'text-ch-muted/60 cursor-not-allowed'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center justify-center font-mono text-[11px] font-semibold tabular-nums ${
                          isCurrent
                            ? 'text-ch-amber-text'
                            : isComplete
                              ? 'text-ch-emerald-text'
                              : 'text-ch-muted'
                        }`}
                      >
                        {isComplete ? <Check className="h-3 w-3" aria-hidden="true" /> : step}
                      </span>
                      {isCurrent && <span>{shortLabel}</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </nav>
      )}
    </div>
  );
}
