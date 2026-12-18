import type { CardGame } from './domain';
import type { WindowChromePreference } from '../media/desktopWindowBridge';

export type PeelSensitivityPreset = 'standard' | 'sensitive' | 'strict';
export type DesktopThemePreference = 'dark' | 'light' | 'system';
export type ResolvedDesktopTheme = 'dark' | 'light';
export type { WindowChromePreference };

export interface CroaghuntPreferences {
  defaultGame: CardGame;
  defaultPrivacyBlurAndMute: boolean;
  showHoldingGuide: boolean;
  peelSensitivity: PeelSensitivityPreset;
  onboardingCompleted: boolean;
  showSplashOnLaunch: boolean;
  windowChromeStyle: WindowChromePreference;
  themeMode: DesktopThemePreference;
  defaultOutputFolderLabel: string;
  defaultOutputFolderPath?: string;
  showSessionWalkthrough: boolean;
}

export const DEFAULT_PREFERENCES: CroaghuntPreferences = {
  defaultGame: 'MTG',
  defaultPrivacyBlurAndMute: true,
  showHoldingGuide: true,
  peelSensitivity: 'standard',
  onboardingCompleted: false,
  showSplashOnLaunch: true,
  windowChromeStyle: 'auto',
  themeMode: 'dark',
  defaultOutputFolderLabel: 'Croaghunt Local Vault',
  defaultOutputFolderPath: undefined,
  showSessionWalkthrough: true,
};

const STORAGE_KEY = 'croaghunt_preferences_v1';

export function resolveDesktopTheme(
  themeMode: DesktopThemePreference,
  systemPrefersDark = true
): ResolvedDesktopTheme {
  if (themeMode === 'light') return 'light';
  if (themeMode === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function detectSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyDesktopThemeToDom(resolved: ResolvedDesktopTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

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
    themeMode:
      raw.themeMode === 'light' || raw.themeMode === 'dark' || raw.themeMode === 'system'
        ? raw.themeMode
        : DEFAULT_PREFERENCES.themeMode,
    defaultOutputFolderLabel:
      typeof raw.defaultOutputFolderLabel === 'string' &&
      raw.defaultOutputFolderLabel.trim().length > 0
        ? raw.defaultOutputFolderLabel.trim().slice(0, 180)
        : DEFAULT_PREFERENCES.defaultOutputFolderLabel,
    defaultOutputFolderPath:
      typeof raw.defaultOutputFolderPath === 'string' &&
      raw.defaultOutputFolderPath.trim().length > 0
        ? raw.defaultOutputFolderPath.trim().slice(0, 512)
        : undefined,
    showSessionWalkthrough:
      typeof raw.showSessionWalkthrough === 'boolean'
        ? raw.showSessionWalkthrough
        : DEFAULT_PREFERENCES.showSessionWalkthrough,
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
