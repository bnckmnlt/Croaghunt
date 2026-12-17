import type {
  CardPolygon,
  DetectRevealsOptions,
  EvidenceBundleFiles,
  ExtractedCardReveal,
  MediaPipelinePort,
  RenderBundleRequest,
} from '../types/domain';

interface TauriInternalsBridge {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
}

function getTauriBridge(): TauriInternalsBridge {
  const win = window as unknown as { __TAURI_INTERNALS__?: TauriInternalsBridge };
  if (!win.__TAURI_INTERNALS__ || typeof win.__TAURI_INTERNALS__.invoke !== 'function') {
    throw new Error('Tauri native runtime is not available in this environment.');
  }
  return win.__TAURI_INTERNALS__;
}

/**
 * Phase B Desktop Production Adapter (Tauri v2).
 * Auto-selected strictly when `'__TAURI_INTERNALS__' in window`.
 * Never imports `@tauri-apps/api` at module load time to preserve full Google AI Studio Web preview compatibility.
 */
export class TauriNativeMediaAdapter implements MediaPipelinePort {
  public readonly runtime = 'tauri-native' as const;

  public async detectAndExtractReveals(
    videoSource: File | Blob,
    countPhaseStartMs: number,
    onProgress: (pct: number, framePolygon?: CardPolygon) => void,
    manualRevealTimestampsMs?: number[],
    options?: DetectRevealsOptions
  ): Promise<{
    rawVideoSha256: string;
    durationMs: number;
    fps: number;
    unboxingLabelSnapshotUrl?: string;
    reveals: ExtractedCardReveal[];
  }> {
    const tauri = getTauriBridge();
    onProgress(5);
    const filePath = (videoSource as File & { path?: string }).path ?? '';
    const result = await tauri.invoke<{
      rawVideoSha256: string;
      durationMs: number;
      fps: number;
      unboxingLabelSnapshotUrl?: string;
      reveals: ExtractedCardReveal[];
    }>('extract_card_reveals_onnx', {
      videoPath: filePath,
      countPhaseStartMs,
      manualRevealTimestampsMs: manualRevealTimestampsMs ?? null,
      peelSensitivity: options?.peelSensitivity ?? 'standard',
    });
    onProgress(100);
    return result;
  }

  public async extractAlternateFrameCrop(
    videoSource: File | Blob,
    timestampMs: number
  ): Promise<string> {
    const tauri = getTauriBridge();
    const filePath = (videoSource as File & { path?: string }).path ?? '';
    return tauri.invoke<string>('extract_alternate_frame_crop', {
      videoPath: filePath,
      timestampMs,
    });
  }

  public async renderEvidenceBundle(
    input: RenderBundleRequest,
    onProgress: (pct: number) => void
  ): Promise<EvidenceBundleFiles> {
    const tauri = getTauriBridge();
    onProgress(10);
    const result = await tauri.invoke<{
      annotatedVideoBytes: number[];
      annotatedVideoFilename: string;
      discrepancySummaryPngBytes: number[];
      disputeMessageText: string;
      certificateJsonString: string;
    }>('render_evidence_bundle_ffmpeg', {
      request: {
        sessionId: input.sessionId,
        provenance: input.provenance,
        hasUnboxingPhase: input.hasUnboxingPhase,
        isTrialVerification: input.isTrialVerification,
        countPhaseStartMs: input.countPhaseStartMs,
        privacyPostUnboxingBlurAndMute: input.privacyPostUnboxingBlurAndMute,
        manifest: input.manifest,
        tally: input.tally,
        certificate: input.certificate,
      },
    });
    onProgress(100);
    const annotatedVideoBlob = new Blob([new Uint8Array(result.annotatedVideoBytes)], {
      type: 'video/mp4',
    });
    const discrepancySummaryPngBlob = new Blob(
      [new Uint8Array(result.discrepancySummaryPngBytes)],
      { type: 'image/png' }
    );
    const discrepancySummaryDataUrl = URL.createObjectURL(discrepancySummaryPngBlob);
    return {
      annotatedVideoBlob,
      annotatedVideoFilename: result.annotatedVideoFilename || 'annotated-evidence.mp4',
      discrepancySummaryPngBlob,
      discrepancySummaryDataUrl,
      disputeMessageText: result.disputeMessageText,
      certificateJsonString: result.certificateJsonString,
    };
  }
}
