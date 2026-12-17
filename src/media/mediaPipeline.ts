import type { MediaPipelinePort } from '../types/domain';
import { BrowserCanvasMediaAdapter } from './browserCanvasAdapter';
import { TauriNativeMediaAdapter } from './tauriNativeAdapter';

let cachedAdapter: MediaPipelinePort | null = null;

/**
 * Dual-Runtime Adapter Seam (SPEC.md Section 1).
 * Automatically selects `TauriNativeMediaAdapter` when running inside Tauri v2 desktop,
 * and `BrowserCanvasMediaAdapter` in Web / Google AI Studio preview.
 */
export function getMediaPipeline(): MediaPipelinePort {
  if (cachedAdapter) return cachedAdapter;
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    cachedAdapter = new TauriNativeMediaAdapter();
  } else {
    cachedAdapter = new BrowserCanvasMediaAdapter();
  }
  return cachedAdapter;
}
