import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  HardDrive,
  Lock,
} from 'lucide-react';
import {
  resolveWindowChrome,
  startNativeWindowDrag,
} from '../media/desktopWindowBridge';
import { CroaghuntLogo } from './CroaghuntLogo';
import type {
  CroaghuntPreferences,
  DesktopThemePreference,
  WindowChromePreference,
} from '../types/preferences';
import {
  ChSegmentedControl,
  ChSwitch,
  type ChSegmentOption,
} from './ui/primitives';

const ONBOARDING_THEME_OPTIONS: ReadonlyArray<ChSegmentOption<DesktopThemePreference>> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

const ONBOARDING_GAME_OPTIONS: ReadonlyArray<ChSegmentOption<CroaghuntPreferences['defaultGame']>> =
  [
    { value: 'MTG', label: 'Magic: The Gathering' },
    { value: 'POKEMON', label: 'Pokémon TCG' },
  ];

const ONBOARDING_CHROME_OPTIONS: ReadonlyArray<ChSegmentOption<WindowChromePreference>> = [
  { value: 'auto', label: 'Auto OS' },
  { value: 'windows', label: 'Windows' },
  { value: 'macos', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

interface OnboardingModalProps {
  open: boolean;
  preferences: CroaghuntPreferences;
  onUpdatePreferences: (patch: Partial<CroaghuntPreferences>) => void;
  onComplete: () => void;
}

/**
 * Full-window native First-Run Setup experience.
 * Occupies the entire desktop window right after the startup splash screen
 * with zero backdrop modal sheets or nested card boxes.
 */
export function OnboardingModal({
  open,
  preferences,
  onUpdatePreferences,
  onComplete,
}: OnboardingModalProps) {
  const [slide, setSlide] = useState<0 | 1 | 2>(0);

  const resolvedOs = useMemo(
    () => resolveWindowChrome(preferences.windowChromeStyle),
    [preferences.windowChromeStyle]
  );

  if (!open) return null;

  function handleDragMouseDown(e: React.MouseEvent<HTMLElement>) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, label, select')) return;
    void startNativeWindowDrag();
  }

  return (
    <div
      data-testid="croaghunt-onboarding"
      data-window-chrome={resolvedOs}
      className="ch-workbench-bg flex h-screen w-screen flex-col justify-between overflow-hidden text-ch-ink"
    >
      {/* Top Native Window Bar */}
      <header
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        className="desktop-chrome flex h-10 shrink-0 items-center justify-between border-b border-ch-border bg-ch-chrome/92 px-5"
      >
        <div className="flex items-center gap-2.5">
          <CroaghuntLogo variant="mark" size={19} />
          <span className="font-display text-xs font-semibold text-ch-ink">Croaghunt</span>
          <span aria-hidden="true" className="text-xs text-ch-muted">
            /
          </span>
          <span className="text-xs text-ch-secondary">First-Time Desktop Setup</span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5" aria-label={`Setup step ${slide + 1} of 3`}>
            {[0, 1, 2].map((idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSlide(idx as 0 | 1 | 2)}
                aria-label={`Go to setup step ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  slide === idx
                    ? 'w-7 bg-ch-accent'
                    : 'w-2 bg-ch-border-strong hover:bg-ch-secondary'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onComplete}
            className="text-xs font-medium text-ch-secondary hover:text-ch-ink transition-colors whitespace-nowrap"
          >
            Skip Setup
          </button>
        </div>
      </header>

      {/* Open Full-Window Setup Canvas */}
      <main className="desktop-scroll flex flex-1 items-center justify-center overflow-y-auto px-6 py-8">
        <div className="w-full max-w-[760px]">
          {slide === 0 && (
            <div className="space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <CroaghuntLogo variant="mark" size={60} className="shrink-0" />
                <div>
                  <p className="font-mono text-xs text-ch-amber-text tabular-nums">
                    Step 01 of 03 / How Croaghunt Works
                  </p>
                  <h1
                    id="onboarding-title"
                    className="mt-1 text-2xl sm:text-3xl font-bold text-ch-ink"
                  >
                    Audit trading card maildays in minutes
                  </h1>
                  <p className="mt-1.5 max-w-[58ch] text-sm leading-relaxed text-ch-secondary">
                    Croaghunt tracks every physical card peel locally and builds signed dispute
                    proof when an order is shorted or contains the wrong printing.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-ch-border border-y border-ch-border py-6">
                <div className="pb-4 sm:pb-0 sm:pr-6">
                  <span className="font-mono text-xs font-semibold text-ch-accent-text tabular-nums">
                    01. Order Source
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-ch-ink">Mask &amp; lock list</p>
                  <p className="mt-1 text-xs leading-relaxed text-ch-secondary">
                    Brush over your home address on order screenshots and lock expected printings.
                  </p>
                </div>

                <div className="py-4 sm:py-0 sm:px-6">
                  <span className="font-mono text-xs font-semibold text-ch-amber-text tabular-nums">
                    02. Count Phase
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-ch-ink">Peel one by one</p>
                  <p className="mt-1 text-xs leading-relaxed text-ch-secondary">
                    Local Peel-Trajectory tracker ignores hand jiggles and counts duplicate playsets.
                  </p>
                </div>

                <div className="pt-4 sm:pt-0 sm:pl-6">
                  <span className="font-mono text-xs font-semibold text-ch-emerald-text tabular-nums">
                    03. Evidence Bundle
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-ch-ink">Export signed proof</p>
                  <p className="mt-1 text-xs leading-relaxed text-ch-secondary">
                    1080p 70/30 annotated video, 1-page Discrepancy Summary, and Ed25519 certificate.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ch-secondary">
                <span>Supports English Magic: The Gathering &amp; Pok&eacute;mon TCG</span>
                <span className="font-mono text-ch-emerald-text tabular-nums">
                  3 complimentary Verification Credits included
                </span>
              </div>
            </div>
          )}

          {slide === 1 && (
            <div className="space-y-6">
              <div>
                <p className="font-mono text-xs text-ch-amber-text tabular-nums">
                  Step 02 of 03 / Privacy Disclosure
                </p>
                <h1
                  id="onboarding-title"
                  className="mt-1 text-2xl sm:text-3xl font-bold text-ch-ink"
                >
                  Shipping labels and audio stay on this computer
                </h1>
                <p className="mt-1.5 max-w-[60ch] text-sm text-ch-secondary">
                  Personal package footage never uploads. Only redacted Order Sources and tightly
                  cropped Count Phase card faces are read under zero-training enterprise terms.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-ch-border border-y border-ch-border py-6">
                <div className="pb-4 sm:pb-0 sm:pr-8 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ch-emerald-text">
                    <HardDrive className="h-4 w-4" aria-hidden="true" />
                    <span>100% Local on Your Device</span>
                  </div>
                  <ul className="space-y-2 text-xs text-ch-body">
                    <li>Unboxing Phase video &amp; shipping labels</li>
                    <li>Microphone audio &amp; full raw video file</li>
                    <li>SHA-256 video hashing &amp; 1080p Evidence Bundle rendering</li>
                  </ul>
                </div>

                <div className="pt-4 sm:pt-0 sm:pl-8 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ch-accent-text">
                    <Cloud className="h-4 w-4" aria-hidden="true" />
                    <span>Stateless Cloud OCR Only</span>
                  </div>
                  <ul className="space-y-2 text-xs text-ch-body">
                    <li>Address-masked Order Source</li>
                    <li>Tightly cropped Count Phase card faces (&le; 450 KB/crop)</li>
                    <li>Ed25519 Verification Certificate signing (SHA-256 hashes only)</li>
                  </ul>
                </div>
              </div>

              <p className="flex items-center gap-2 text-xs text-ch-secondary">
                <Lock className="h-3.5 w-3.5 shrink-0 text-ch-amber-text" aria-hidden="true" />
                <span>
                  Sellers and mediators can verify your signed bundle locally in the Verify tab with
                  zero video uploads.
                </span>
              </p>
            </div>
          )}

          {slide === 2 && (
            <div className="space-y-6">
              <div>
                <p className="font-mono text-xs text-ch-amber-text tabular-nums">
                  Step 03 of 03 / Desktop Preferences
                </p>
                <h1
                  id="onboarding-title"
                  className="mt-1 text-2xl sm:text-3xl font-bold text-ch-ink"
                >
                  Configure your desktop defaults
                </h1>
                <p className="mt-1 text-sm text-ch-secondary">
                  You can adjust any preference later in Settings (Alt+3).
                </p>
              </div>

              <div className="divide-y divide-ch-border border-y border-ch-border">
                {/* Desktop Theme */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Desktop Theme</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Choose Dark optical darkroom, Light daylight lab, or follow your OS theme.
                    </p>
                  </div>
                  <ChSegmentedControl<DesktopThemePreference>
                    ariaLabel="Desktop Theme"
                    value={preferences.themeMode}
                    options={ONBOARDING_THEME_OPTIONS}
                    onChange={(themeMode) => onUpdatePreferences({ themeMode })}
                  />
                </div>

                {/* Default Card Game */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Default Card Game</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Pre-selects the factual card catalog for new sessions.
                    </p>
                  </div>
                  <ChSegmentedControl<CroaghuntPreferences['defaultGame']>
                    ariaLabel="Default Card Game"
                    value={preferences.defaultGame}
                    options={ONBOARDING_GAME_OPTIONS}
                    onChange={(defaultGame) => onUpdatePreferences({ defaultGame })}
                  />
                </div>

                {/* Window Title Bar Style */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-ch-ink">Window Title Bar Style</p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Matches Windows, macOS, or Linux desktop window controls.
                    </p>
                  </div>
                  <ChSegmentedControl<WindowChromePreference>
                    ariaLabel="Window Title Bar Style"
                    value={preferences.windowChromeStyle}
                    options={ONBOARDING_CHROME_OPTIONS}
                    onChange={(windowChromeStyle) =>
                      onUpdatePreferences({ windowChromeStyle })
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 py-3.5">
                  <label htmlFor="onboard-privacy-switch" className="cursor-pointer">
                    <p className="text-sm font-medium text-ch-ink">
                      Blur shipping label &amp; mute audio on export
                    </p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Protects your address after the Unboxing Phase when sharing videos.
                    </p>
                  </label>
                  <ChSwitch
                    id="onboard-privacy-switch"
                    ariaLabel="Blur shipping label and mute audio on export"
                    checked={preferences.defaultPrivacyBlurAndMute}
                    onChange={(defaultPrivacyBlurAndMute) =>
                      onUpdatePreferences({ defaultPrivacyBlurAndMute })
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 py-3.5">
                  <label htmlFor="onboard-holding-switch" className="cursor-pointer">
                    <p className="text-sm font-medium text-ch-ink">
                      Show Card Stack holding reminder
                    </p>
                    <p className="mt-0.5 text-xs text-ch-secondary">
                      Displays brief mid-side grip and sleeve guidance before counting.
                    </p>
                  </label>
                  <ChSwitch
                    id="onboard-holding-switch"
                    ariaLabel="Show Card Stack holding reminder"
                    checked={preferences.showHoldingGuide}
                    onChange={(showHoldingGuide) =>
                      onUpdatePreferences({ showHoldingGuide })
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Native Setup Action Bar */}
      <footer className="desktop-chrome flex h-14 shrink-0 items-center justify-between border-t border-ch-border bg-ch-chrome/92 px-6">
        <div>
          {slide > 0 ? (
            <button
              type="button"
              onClick={() => setSlide((slide - 1) as 0 | 1 | 2)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <span className="font-mono text-xs text-ch-muted tabular-nums">
              0{slide + 1} / 03
            </span>
          )}
        </div>

        {slide < 2 ? (
          <button
            type="button"
            onClick={() => setSlide((slide + 1) as 0 | 1 | 2)}
            className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-5 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap"
          >
            <span>Continue</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onComplete}
            className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-5 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Accept &amp; Enter Workspace</span>
          </button>
        )}
      </footer>
    </div>
  );
}
