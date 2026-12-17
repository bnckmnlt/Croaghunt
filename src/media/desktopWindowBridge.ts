export type WindowChromePreference = 'auto' | 'windows' | 'macos' | 'linux';
export type ResolvedWindowChrome = 'windows' | 'macos' | 'linux';

interface TauriInternalsBridge {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
}

function getTauriInternals(): TauriInternalsBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { __TAURI_INTERNALS__?: TauriInternalsBridge };
  if (win.__TAURI_INTERNALS__ && typeof win.__TAURI_INTERNALS__.invoke === 'function') {
    return win.__TAURI_INTERNALS__;
  }
  return null;
}

export function isTauriWindowRuntime(): boolean {
  return getTauriInternals() !== null;
}

/**
 * Detects host operating system for native window chrome conventions
 * (left traffic-lights on macOS, flush caption buttons on Windows, circular headerbar controls on Linux).
 */
export function detectHostOperatingSystem(userAgent?: string): ResolvedWindowChrome {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined'
      ? `${navigator.userAgent || ''} ${navigator.platform || ''}`
      : '');

  if (/Mac|iPhone|iPad|Darwin/i.test(ua)) {
    return 'macos';
  }
  if (/Win/i.test(ua)) {
    return 'windows';
  }
  return 'linux';
}

export function resolveWindowChrome(
  preference: WindowChromePreference,
  userAgent?: string
): ResolvedWindowChrome {
  if (preference === 'windows' || preference === 'macos' || preference === 'linux') {
    return preference;
  }
  return detectHostOperatingSystem(userAgent);
}

export async function minimizeNativeWindow(): Promise<boolean> {
  const tauri = getTauriInternals();
  if (!tauri) return false;
  try {
    await tauri.invoke('plugin:window|minimize', { label: 'main' });
    return true;
  } catch {
    return false;
  }
}

export async function toggleMaximizeNativeWindow(): Promise<{
  handledByTauri: boolean;
  maximized?: boolean;
}> {
  const tauri = getTauriInternals();
  if (!tauri) return { handledByTauri: false };
  try {
    await tauri.invoke('plugin:window|toggle_maximize', { label: 'main' });
    const maximized = await tauri.invoke<boolean>('plugin:window|is_maximized', {
      label: 'main',
    });
    return { handledByTauri: true, maximized };
  } catch {
    return { handledByTauri: false };
  }
}

export async function closeNativeWindow(): Promise<boolean> {
  const tauri = getTauriInternals();
  if (!tauri) return false;
  try {
    await tauri.invoke('plugin:window|close', { label: 'main' });
    return true;
  } catch {
    return false;
  }
}

export async function startNativeWindowDrag(): Promise<boolean> {
  const tauri = getTauriInternals();
  if (!tauri) return false;
  try {
    await tauri.invoke('plugin:window|start_dragging', { label: 'main' });
    return true;
  } catch {
    return false;
  }
}
