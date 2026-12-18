import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREFERENCES,
  resolveDesktopTheme,
  sanitizePreferences,
} from './preferences';
import {
  detectHostOperatingSystem,
  resolveWindowChrome,
} from '../media/desktopWindowBridge';

test('sanitizePreferences preserves valid desktop settings and falls back safely on invalid values', () => {
  const valid = sanitizePreferences({
    defaultGame: 'POKEMON',
    showSplashOnLaunch: false,
    peelSensitivity: 'strict',
    onboardingCompleted: true,
    defaultPrivacyBlurAndMute: false,
    showHoldingGuide: false,
    windowChromeStyle: 'macos',
    themeMode: 'light',
  });
  assert.equal(valid.defaultGame, 'POKEMON');
  assert.equal(valid.showSplashOnLaunch, false);
  assert.equal(valid.peelSensitivity, 'strict');
  assert.equal(valid.onboardingCompleted, true);
  assert.equal(valid.defaultPrivacyBlurAndMute, false);
  assert.equal(valid.showHoldingGuide, false);
  assert.equal(valid.windowChromeStyle, 'macos');
  assert.equal(valid.themeMode, 'light');

  const systemValid = sanitizePreferences({ themeMode: 'system' });
  assert.equal(systemValid.themeMode, 'system');

  const fallback = sanitizePreferences({
    peelSensitivity: 'invalid' as never,
    defaultGame: 'OTHER' as never,
    windowChromeStyle: 'beos' as never,
    themeMode: 'neon' as never,
  });
  assert.equal(fallback.defaultGame, DEFAULT_PREFERENCES.defaultGame);
  assert.equal(fallback.peelSensitivity, DEFAULT_PREFERENCES.peelSensitivity);
  assert.equal(fallback.showSplashOnLaunch, true);
  assert.equal(fallback.windowChromeStyle, 'auto');
  assert.equal(fallback.themeMode, 'dark');
});

test('resolveDesktopTheme resolves explicit light, explicit dark, and system OS theme cleanly', () => {
  assert.equal(resolveDesktopTheme('light', true), 'light');
  assert.equal(resolveDesktopTheme('light', false), 'light');
  assert.equal(resolveDesktopTheme('dark', false), 'dark');
  assert.equal(resolveDesktopTheme('dark', true), 'dark');
  assert.equal(resolveDesktopTheme('system', true), 'dark');
  assert.equal(resolveDesktopTheme('system', false), 'light');
});

test('resolveWindowChrome maps user-agent strings across Windows, macOS, and Linux and honors explicit overrides', () => {
  assert.equal(detectHostOperatingSystem('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(detectHostOperatingSystem('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4)'), 'macos');
  assert.equal(detectHostOperatingSystem('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');

  assert.equal(resolveWindowChrome('auto', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'windows');
  assert.equal(resolveWindowChrome('macos', 'Mozilla/5.0 (X11; Linux x86_64)'), 'macos');
  assert.equal(resolveWindowChrome('linux', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4)'), 'linux');
});


