import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronUp,
  Coins,
  FileSearch,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { AuthSessionState, CreditAccountState } from '../types/domain';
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

export type ActiveWorkspaceTab = 'session' | 'verify' | 'settings';

interface DesktopShellProps {
  activeTab: ActiveWorkspaceTab;
  onSelectTab: (tab: ActiveWorkspaceTab) => void;
  currentStep: SessionStep;
  maxUnlockedStep: SessionStep;
  onSelectStep: (step: SessionStep) => void;
  account: CreditAccountState | null;
  authSession: AuthSessionState | null;
  onOpenCreditsModal: () => void;
  windowChromeStyle: WindowChromePreference;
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
  { id: 'verify', label: 'Verify Certificate', shortLabel: 'Verify', shortcut: 'Alt+2', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', shortcut: 'Alt+3', icon: Settings },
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
          className="flex h-3 w-3 items-center justify-center rounded-full bg-[#E85D4A] text-[#3B0D07] ring-1 ring-black/25 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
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
          className="flex h-3 w-3 items-center justify-center rounded-full bg-[#F5B82E] text-[#3F2B00] ring-1 ring-black/25 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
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
          className="flex h-3 w-3 items-center justify-center rounded-full bg-[#22C55E] text-[#052E14] ring-1 ring-black/25 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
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
          className="flex w-11 items-center justify-center text-[#9BA8C7] hover:bg-[#162038] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4F7CFF]"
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
          className="flex w-11 items-center justify-center text-[#9BA8C7] hover:bg-[#162038] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4F7CFF]"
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
          className="flex w-11 items-center justify-center text-[#9BA8C7] hover:bg-[#E85D4A] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4F7CFF]"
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

  // Linux (GNOME / KDE Breeze-Dark Investigator circular headerbar buttons)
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
        className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1E2A45] bg-[#10172B] text-[#9BA8C7] hover:border-[#344875] hover:bg-[#17223D] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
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
        className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1E2A45] bg-[#10172B] text-[#9BA8C7] hover:border-[#344875] hover:bg-[#17223D] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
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
        className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1E2A45] bg-[#10172B] text-[#9BA8C7] hover:border-[#E85D4A] hover:bg-[#E85D4A] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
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
 * with working Web/Preview fallbacks.
 */
export function DesktopShell({
  activeTab,
  onSelectTab,
  currentStep,
  maxUnlockedStep,
  onSelectStep,
  account,
  authSession,
  onOpenCreditsModal,
  windowChromeStyle,
  onCloseWindowFallback,
  children,
}: DesktopShellProps) {
  const creditCount = account?.creditsRemaining ?? 2;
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
      ? `Verification Session / ${activeStepMeta.label}`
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

  // Quick desktop keyboard navigation: Alt+1 (Session), Alt+2 (Verify), Alt+3 (Settings)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === '1') {
        e.preventDefault();
        onSelectTab('session');
      } else if (e.key === '2') {
        e.preventDefault();
        onSelectTab('verify');
      } else if (e.key === '3') {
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

    // Browser / preview fallback: attempt native Fullscreen API, else toggle expanded full-bleed workspace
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
        className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
      >
        <CroaghuntLogo variant="mark" size={20} />
        <span className="text-xs font-semibold text-white whitespace-nowrap shrink-0">
          Croaghunt
        </span>
      </button>
      <span aria-hidden="true" className="text-xs text-[#2D3C5E]">
        /
      </span>
      <span
        data-tauri-drag-region
        className="truncate text-xs text-[#8E9DC0]"
      >
        {activeBreadcrumb}
      </span>
    </div>
  );

  const isUnmeteredOwnKey = authSession?.provider === 'local_builtin';
  const gatewaySummary = isUnmeteredOwnKey
    ? 'Own Server Key (Unmetered)'
    : `Croaghunt Cloud (${authSession?.accountEmail ?? account?.accountEmail ?? 'Managed Quota'})`;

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
      className="inline-flex items-center gap-2 rounded-md border border-[#1E2A45] bg-[#0D1425]/90 px-2.5 py-1 text-xs font-medium text-white hover:border-[#4F7CFF] hover:bg-[#141E36] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
    >
      <Coins className="h-3.5 w-3.5 text-[#F5B82E]" aria-hidden="true" />
      {isUnmeteredOwnKey ? (
        <span className="text-[#BAC7E3]">Server Key (Unmetered)</span>
      ) : (
        <>
          <span className="font-mono font-semibold text-[#F5B82E] tabular-nums">{creditCount}</span>
          <span className="text-[#BAC7E3]">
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
      className="ch-workbench-bg relative flex h-screen w-screen flex-col overflow-hidden text-[#F1F5FF]"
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
        className="desktop-chrome relative flex h-10 shrink-0 items-center justify-between gap-6 border-b border-[#19233B] bg-[#070B14]/92 px-4 shadow-[inset_0_1px_0_rgba(124,158,255,0.09)] backdrop-blur-md"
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

            {/* Zone 3 (macOS): Right Verification Credit Action */}
            <div className="flex items-center shrink-0">{creditAction}</div>
          </>
        ) : (
          <>
            {/* Zone 1 (Windows & Linux): Left Croaghunt Emblem + Active Window Trail */}
            {brandAndTrail}

            {/* Zone 2 (Windows & Linux): Flexible Drag Handle Spacer */}
            <div data-tauri-drag-region className="flex-1 h-full min-w-[24px]" />

            {/* Zone 3 (Windows & Linux): Verification Credit Action + Native OS Window Controls */}
            <div className="flex items-center gap-3 shrink-0">
              {creditAction}
              <span aria-hidden="true" className="h-4 w-px bg-[#1B2640]" />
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#243252]/90 bg-[#0B101E]/92 px-3 py-1 text-xs font-medium text-[#BAC7E3] shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF]"
          >
            <ChevronUp className="h-3.5 w-3.5 text-[#F5B82E]" aria-hidden="true" />
            <span>Restore Focus Dock</span>
          </button>
        </div>
      ) : (
        <nav
          aria-label="Primary"
          className="desktop-chrome fixed bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-[#243252]/90 bg-[#0B101E]/92 px-1.5 py-1 shadow-[0_16px_40px_rgba(0,0,0,0.62)] backdrop-blur-md"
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
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF] ${
                  active
                    ? 'bg-[#4F7CFF] text-white'
                    : 'text-[#9BA8C7] hover:bg-[#151E34] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{shortLabel}</span>
              </button>
            );
          })}

          {activeTab === 'session' && (
            <>
              <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#202C47]" />
              <div className="flex items-center gap-0.5" aria-label="Verification Session Steps">
                {SESSION_STEPS.map(({ step, shortLabel, label }) => {
                  const isCurrent = currentStep === step;
                  const isComplete = step < currentStep;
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
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F7CFF] ${
                        isCurrent
                          ? 'bg-[#17223D] text-white'
                          : isReachable
                            ? 'text-[#9BA8C7] hover:bg-[#141D33] hover:text-white'
                            : 'text-[#4C5A7A] cursor-not-allowed'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center justify-center font-mono text-[11px] font-semibold tabular-nums ${
                          isCurrent
                            ? 'text-[#F5B82E]'
                            : isComplete
                              ? 'text-[#22C55E]'
                              : 'text-[#68789C]'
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
