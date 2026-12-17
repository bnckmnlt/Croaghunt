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
import type { CroaghuntPreferences, WindowChromePreference } from '../types/preferences';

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
      className="ch-workbench-bg flex h-screen w-screen flex-col justify-between overflow-hidden text-[#F1F5FF]"
    >
      {/* Top Native Window Bar */}
      <header
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        className="desktop-chrome flex h-10 shrink-0 items-center justify-between border-b border-[#19233B] bg-[#070B14]/90 px-5"
      >
        <div className="flex items-center gap-2.5">
          <CroaghuntLogo variant="mark" size={19} />
          <span className="text-xs font-semibold text-white">Croaghunt</span>
          <span aria-hidden="true" className="text-xs text-[#2D3C5E]">
            /
          </span>
          <span className="text-xs text-[#8E9DC0]">First-Time Desktop Setup</span>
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
                  slide === idx ? 'w-7 bg-[#F5B82E]' : 'w-2 bg-[#253354] hover:bg-[#3A4D7A]'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onComplete}
            className="text-xs font-medium text-[#8E9DC0] hover:text-white transition-colors whitespace-nowrap"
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
                  <p className="font-mono text-xs text-[#F5B82E] tabular-nums">
                    Step 01 of 03 / How Croaghunt Works
                  </p>
                  <h1
                    id="onboarding-title"
                    className="mt-1 text-2xl sm:text-3xl font-bold text-white"
                  >
                    Audit trading card maildays in minutes
                  </h1>
                  <p className="mt-1.5 max-w-[58ch] text-sm leading-relaxed text-[#9BA8C7]">
                    Croaghunt tracks every physical card peel locally and builds signed dispute
                    proof when an order is shorted or contains the wrong printing.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#1C263E] border-y border-[#1C263E] py-6">
                <div className="pb-4 sm:pb-0 sm:pr-6">
                  <span className="font-mono text-xs font-semibold text-[#668EFF] tabular-nums">
                    01. Order Source
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-white">Mask &amp; lock list</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#8E9DC0]">
                    Brush over your home address on order screenshots and lock expected printings.
                  </p>
                </div>

                <div className="py-4 sm:py-0 sm:px-6">
                  <span className="font-mono text-xs font-semibold text-[#F5B82E] tabular-nums">
                    02. Count Phase
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-white">Peel one by one</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#8E9DC0]">
                    Local Peel-Trajectory tracker ignores hand jiggles and counts duplicate playsets.
                  </p>
                </div>

                <div className="pt-4 sm:pt-0 sm:pl-6">
                  <span className="font-mono text-xs font-semibold text-[#22C55E] tabular-nums">
                    03. Evidence Bundle
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-white">Export signed proof</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#8E9DC0]">
                    1080p 70/30 annotated video, 1-page Discrepancy Summary, and Ed25519 certificate.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#8E9DC0]">
                <span>Supports English Magic: The Gathering &amp; Pokémon TCG</span>
                <span className="font-mono text-[#22C55E] tabular-nums">
                  2 complimentary Verification Credits included
                </span>
              </div>
            </div>
          )}

          {slide === 1 && (
            <div className="space-y-6">
              <div>
                <p className="font-mono text-xs text-[#F5B82E] tabular-nums">
                  Step 02 of 03 / Privacy Disclosure
                </p>
                <h1
                  id="onboarding-title"
                  className="mt-1 text-2xl sm:text-3xl font-bold text-white"
                >
                  Shipping labels and audio stay on this computer
                </h1>
                <p className="mt-1.5 max-w-[60ch] text-sm text-[#9BA8C7]">
                  Personal package footage never uploads. Only redacted Order Sources and tightly
                  cropped Count Phase card faces are read under zero-training enterprise terms.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#1C263E] border-y border-[#1C263E] py-6">
                <div className="pb-4 sm:pb-0 sm:pr-8 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#22C55E]">
                    <HardDrive className="h-4 w-4" aria-hidden="true" />
                    <span>100% Local on Your Device</span>
                  </div>
                  <ul className="space-y-2 text-xs text-[#C6D1EA]">
                    <li>Unboxing Phase video &amp; shipping labels</li>
                    <li>Microphone audio &amp; full raw video file</li>
                    <li>SHA-256 video hashing &amp; 1080p Evidence Bundle rendering</li>
                  </ul>
                </div>

                <div className="pt-4 sm:pt-0 sm:pl-8 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#668EFF]">
                    <Cloud className="h-4 w-4" aria-hidden="true" />
                    <span>Stateless Cloud OCR Only</span>
                  </div>
                  <ul className="space-y-2 text-xs text-[#C6D1EA]">
                    <li>Address-masked Order Source</li>
                    <li>Tightly cropped Count Phase card faces (&le; 450 KB/crop)</li>
                    <li>Ed25519 Verification Certificate signing (SHA-256 hashes only)</li>
                  </ul>
                </div>
              </div>

              <p className="flex items-center gap-2 text-xs text-[#8E9DC0]">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#F5B82E]" aria-hidden="true" />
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
                <p className="font-mono text-xs text-[#F5B82E] tabular-nums">
                  Step 03 of 03 / Desktop Preferences
                </p>
                <h1
                  id="onboarding-title"
                  className="mt-1 text-2xl sm:text-3xl font-bold text-white"
                >
                  Configure your desktop defaults
                </h1>
                <p className="mt-1 text-sm text-[#9BA8C7]">
                  You can adjust any preference later in Settings (Alt+3).
                </p>
              </div>

              <div className="divide-y divide-[#1C263E] border-y border-[#1C263E]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-white">Default Card Game</p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Pre-selects the factual card catalog for new sessions.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[#1E2A45] bg-[#0B101E] p-1 shrink-0">
                    {(
                      [
                        ['MTG', 'Magic: The Gathering'],
                        ['POKEMON', 'Pokémon TCG'],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onUpdatePreferences({ defaultGame: code })}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          preferences.defaultGame === code
                            ? 'bg-[#4F7CFF] text-white'
                            : 'text-[#9BA8C7] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-white">Window Title Bar Style</p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Matches Windows, macOS, or Linux desktop window controls.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-[#1E2A45] bg-[#0B101E] p-1 shrink-0">
                    {(
                      [
                        ['auto', 'Auto OS'],
                        ['windows', 'Windows'],
                        ['macos', 'macOS'],
                        ['linux', 'Linux'],
                      ] as Array<[WindowChromePreference, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdatePreferences({ windowChromeStyle: id })}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          preferences.windowChromeStyle === id
                            ? 'bg-[#4F7CFF] text-white'
                            : 'text-[#9BA8C7] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Blur shipping label &amp; mute audio on export
                    </p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Protects your address after the Unboxing Phase when sharing videos.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.defaultPrivacyBlurAndMute}
                    onChange={(e) =>
                      onUpdatePreferences({ defaultPrivacyBlurAndMute: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-[#4F7CFF]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-white">
                      Show Card Stack holding reminder
                    </p>
                    <p className="mt-0.5 text-xs text-[#8E9DC0]">
                      Displays brief mid-side grip and sleeve guidance before counting.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.showHoldingGuide}
                    onChange={(e) =>
                      onUpdatePreferences({ showHoldingGuide: e.target.checked })
                    }
                    className="h-4 w-4 shrink-0 accent-[#4F7CFF]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Native Setup Action Bar */}
      <footer className="desktop-chrome flex h-14 shrink-0 items-center justify-between border-t border-[#19233B] bg-[#070B14]/90 px-6">
        <div>
          {slide > 0 ? (
            <button
              type="button"
              onClick={() => setSlide((slide - 1) as 0 | 1 | 2)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A45] px-3.5 py-1.5 text-xs font-medium text-[#C6D1EA] hover:border-[#4F7CFF] hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <span className="font-mono text-xs text-[#68789C] tabular-nums">
              0{slide + 1} / 03
            </span>
          )}
        </div>

        {slide < 2 ? (
          <button
            type="button"
            onClick={() => setSlide((slide + 1) as 0 | 1 | 2)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#4F7CFF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#668EFF] transition-colors whitespace-nowrap"
          >
            <span>Continue</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onComplete}
            className="inline-flex items-center gap-2 rounded-lg bg-[#F5B82E] px-5 py-2 text-xs font-bold text-[#0A0E19] hover:bg-[#FFC74D] transition-colors whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Accept &amp; Enter Workspace</span>
          </button>
        )}
      </footer>
    </div>
  );
}
