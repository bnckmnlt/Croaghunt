import type { CardGame } from './domain';
import type { WindowChromePreference } from '../media/desktopWindowBridge';

export type PeelSensitivityPreset = 'standard' | 'sensitive' | 'strict';
export type { WindowChromePreference };

export interface CroaghuntPreferences {
  defaultGame: CardGame;
  defaultPrivacyBlurAndMute: boolean;
  showHoldingGuide: boolean;
  peelSensitivity: PeelSensitivityPreset;
  onboardingCompleted: boolean;
  showSplashOnLaunch: boolean;
  windowChromeStyle: WindowChromePreference;
}

export const DEFAULT_PREFERENCES: CroaghuntPreferences = {
  defaultGame: 'MTG',
  defaultPrivacyBlurAndMute: true,
  showHoldingGuide: true,
  peelSensitivity: 'standard',
  onboardingCompleted: false,
  showSplashOnLaunch: true,
  windowChromeStyle: 'auto',
};

const STORAGE_KEY = 'croaghunt_preferences_v1';

export function sanitizePreferences(
  raw: Partial<CroaghuntPreferences> | null | undefined
): CroaghuntPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFERENCES };
  return {
    defaultGame: raw.defaultGame === 'POKEMON' ? 'POKEMON' : 'MTG',
    defaultPrivacyBlurAndMute:
      typeof raw.defaultPrivacyBlurAndMute === 'boolean'
        ? raw.defaultPrivacyBlurAndMute
        : DEFAULT_PREFERENCES.defaultPrivacyBlurAndMute,
    showHoldingGuide:
      typeof raw.showHoldingGuide === 'boolean'
        ? raw.showHoldingGuide
        : DEFAULT_PREFERENCES.showHoldingGuide,
    peelSensitivity:
      raw.peelSensitivity === 'sensitive' || raw.peelSensitivity === 'strict'
        ? raw.peelSensitivity
        : 'standard',
    onboardingCompleted: Boolean(raw.onboardingCompleted),
    showSplashOnLaunch:
      typeof raw.showSplashOnLaunch === 'boolean'
        ? raw.showSplashOnLaunch
        : DEFAULT_PREFERENCES.showSplashOnLaunch,
    windowChromeStyle:
      raw.windowChromeStyle === 'windows' ||
      raw.windowChromeStyle === 'macos' ||
      raw.windowChromeStyle === 'linux'
        ? raw.windowChromeStyle
        : 'auto',
  };
}

export function loadPreferences(): CroaghuntPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<CroaghuntPreferences>;
    return sanitizePreferences(parsed);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: CroaghuntPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota/private-mode storage errors
  }
}
