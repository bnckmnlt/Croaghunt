import type {
  CardPolygon,
  DetectRevealsOptions,
  EvidenceBundleFiles,
  ExtractedCardReveal,
  MediaPipelinePort,
  RenderBundleRequest,
} from '../types/domain';
import {
  PeelTrajectoryTracker,
  resolvePeelSensitivityConfig,
  type FrameObservation,
} from '../engine/peelTrajectoryTracker';
import { computeSha256Hex } from '../engine/certificateVerifier';
import {
  buildDisputeMessageText,
  draw1080pTelemetryFrame,
  loadImage,
  renderDiscrepancySummaryPng,
} from './evidenceCompositor';

const CROP_WIDTH = 768;
const CROP_HEIGHT = 1024;

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const clamped = Math.max(0, Math.min(timeSec, Math.max(0, video.duration - 0.02)));
    if (Math.abs(video.currentTime - clamped) < 0.005) {
      resolve();
      return;
    }
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to seek video frame.'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 1200);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = clamped;
  });
}

async function loadVideoElement(blob: Blob): Promise<{
  video: HTMLVideoElement;
  objectUrl: string;
}> {
  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Could not decode video file in browser.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onError);
    video.load();
  });

  // Handle MediaRecorder WebM files where duration initially reports Infinity
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    video.currentTime = 1e6;
    await new Promise<void>((resolve) => {
      const done = () => {
        video.removeEventListener('timeupdate', done);
        video.removeEventListener('seeked', done);
        resolve();
      };
      video.addEventListener('timeupdate', done, { once: true });
      video.addEventListener('seeked', done, { once: true });
      window.setTimeout(done, 500);
    });
    video.currentTime = 0;
  }

  return { video, objectUrl };
}

/**
 * Analyzes a downscaled frame to estimate card quad bounds, Laplacian sharpness,
 * and specular-highlight glare ratio on CPU.
 */
function analyzeFrameForCardQuad(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): {
  polygon: CardPolygon | null;
  sharpness: number;
  glareScore: number;
  meanLuma: number;
} {
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const gray = new Float32Array(w * h);

  let sumLuma = 0;
  let borderLumaSum = 0;
  let borderCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      gray[y * w + x] = luma;
      sumLuma += luma;
      if (x < 10 || x >= w - 10 || y < 10 || y >= h - 10) {
        borderLumaSum += luma;
        borderCount++;
      }
    }
  }

  const bgLuma = borderCount > 0 ? borderLumaSum / borderCount : 30;
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let fgPixels = 0;

  // Detect foreground card bounding box via contrast against desk mat background
  for (let y = 8; y < h - 8; y += 2) {
    for (let x = 8; x < w - 8; x += 2) {
      const diff = Math.abs(gray[y * w + x] - bgLuma);
      if (diff > 28) {
        fgPixels++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const sampledTotal = ((w - 16) / 2) * ((h - 16) / 2);
  const fgRatio = fgPixels / Math.max(1, sampledTotal);

  // If almost nothing or full frame occlusion, return null polygon
  if (fgRatio < 0.04 || maxX - minX < w * 0.12 || maxY - minY < h * 0.18) {
    return { polygon: null, sharpness: 0, glareScore: 0, meanLuma: sumLuma / (w * h) };
  }

  // Clamp to card-like bounding quad inside frame
  const x0 = Math.max(0.02, minX / w);
  const y0 = Math.max(0.02, minY / h);
  const x1 = Math.min(0.98, maxX / w);
  const y1 = Math.min(0.98, maxY / h);

  // Compute Laplacian variance sharpness & specular glare (>242 luma) inside detected card quad
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  let glarePixels = 0;
  let cardPixels = 0;

  const px0 = Math.max(1, Math.floor(x0 * w));
  const py0 = Math.max(1, Math.floor(y0 * h));
  const px1 = Math.min(w - 2, Math.ceil(x1 * w));
  const py1 = Math.min(h - 2, Math.ceil(y1 * h));

  for (let y = py0; y <= py1; y += 2) {
    for (let x = px0; x <= px1; x += 2) {
      const center = gray[y * w + x];
      cardPixels++;
      if (center >= 240) glarePixels++;
      const lap =
        gray[(y - 1) * w + x] +
        gray[(y + 1) * w + x] +
        gray[y * w + (x - 1)] +
        gray[y * w + (x + 1)] -
        4 * center;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }

  const meanLap = lapCount > 0 ? lapSum / lapCount : 0;
  const variance = lapCount > 0 ? lapSqSum / lapCount - meanLap * meanLap : 0;
  const sharpness = Math.sqrt(Math.max(0, variance));
  const glareScore = cardPixels > 0 ? glarePixels / cardPixels : 0;

  return {
    polygon: {
      corners: [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
    },
    sharpness,
    glareScore,
    meanLuma: sumLuma / (w * h),
  };
}

function cropCardTo768x1024Jpeg(
  video: HTMLVideoElement,
  polygon: CardPolygon,
  cropCanvas: HTMLCanvasElement,
  cropCtx: CanvasRenderingContext2D
): string {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const xs = polygon.corners.map((c) => c.x);
  const ys = polygon.corners.map((c) => c.y);
  const minX = Math.max(0, Math.min(...xs) * vw);
  const maxX = Math.min(vw, Math.max(...xs) * vw);
  const minY = Math.max(0, Math.min(...ys) * vh);
  const maxY = Math.min(vh, Math.max(...ys) * vh);

  const sw = Math.max(32, maxX - minX);
  const sh = Math.max(32, maxY - minY);

  cropCtx.fillStyle = '#090d16';
  cropCtx.fillRect(0, 0, CROP_WIDTH, CROP_HEIGHT);
  cropCtx.drawImage(video, minX, minY, sw, sh, 0, 0, CROP_WIDTH, CROP_HEIGHT);

  // Encode under 450 KB per crop
  let quality = 0.84;
  let dataUrl = cropCanvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length * 0.75 > 420 * 1024 && quality > 0.4) {
    quality -= 0.1;
    dataUrl = cropCanvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

/**
 * BrowserCanvasMediaAdapter (active automatically when `!('__TAURI_INTERNALS__' in window)`).
 * Runs local frame stepping, Peel-Trajectory tracking, Web Crypto SHA-256 hashing,
 * 768x1024 JPEG card cropping, 1920x1080 70/30 Canvas compositing + MediaRecorder export,
 * and 1-page Discrepancy Summary PNG rendering right inside the browser.
 */
export class BrowserCanvasMediaAdapter implements MediaPipelinePort {
  public readonly runtime = 'browser-preview' as const;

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
    onProgress(4);
    const rawVideoSha256 = await computeSha256Hex(videoSource);
    onProgress(10);

    const { video, objectUrl } = await loadVideoElement(videoSource);
    const fps = 30;
    const durationMs = Math.max(1000, Math.round((video.duration || 5) * 1000));

    const analysisCanvas = document.createElement('canvas');
    analysisCanvas.width = 240;
    analysisCanvas.height = 135;
    const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true })!;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = CROP_WIDTH;
    cropCanvas.height = CROP_HEIGHT;
    const cropCtx = cropCanvas.getContext('2d')!;

    let unboxingLabelSnapshotUrl: string | undefined;

    try {
      // Capture Unboxing Phase package/label snapshot locally if Unboxing Phase precedes Count Phase
      // (strictly kept local for Discrepancy Summary PNG — NEVER uploaded to Gemini!)
      if (countPhaseStartMs >= 300) {
        const snapTimeSec = Math.min(countPhaseStartMs / 1000 * 0.5, video.duration * 0.4);
        await seekVideo(video, snapTimeSec);
        const snapCanvas = document.createElement('canvas');
        snapCanvas.width = 640;
        snapCanvas.height = 360;
        const sctx = snapCanvas.getContext('2d')!;
        sctx.drawImage(video, 0, 0, 640, 360);
        unboxingLabelSnapshotUrl = snapCanvas.toDataURL('image/jpeg', 0.8);
      }

      // If user explicitly supplied manual reveal timestamps, extract crops directly at those timestamps
      if (manualRevealTimestampsMs && manualRevealTimestampsMs.length > 0) {
        const sortedTs = [...manualRevealTimestampsMs]
          .filter((t) => t >= countPhaseStartMs && t <= durationMs)
          .sort((a, b) => a - b);

        const manualReveals: ExtractedCardReveal[] = [];
        for (let i = 0; i < sortedTs.length; i++) {
          const ts = sortedTs[i];
          await seekVideo(video, ts / 1000);
          analysisCtx.drawImage(video, 0, 0, analysisCanvas.width, analysisCanvas.height);
          const analyzed = analyzeFrameForCardQuad(
            analysisCtx,
            analysisCanvas.width,
            analysisCanvas.height
          );
          const poly: CardPolygon = analyzed.polygon ?? {
            corners: [
              { x: 0.32, y: 0.12 },
              { x: 0.68, y: 0.12 },
              { x: 0.68, y: 0.88 },
              { x: 0.32, y: 0.88 },
            ],
          };
          const primaryCropJpegBase64 = cropCardTo768x1024Jpeg(
            video,
            poly,
            cropCanvas,
            cropCtx
          );
          manualReveals.push({
            revealIndex: i + 1,
            timestampMs: ts,
            frameNumber: Math.max(1, Math.round((ts / 1000) * fps)),
            polygon: poly,
            primaryCropJpegBase64,
            glareScore: analyzed.glareScore,
            sharpnessScore: analyzed.sharpness,
          });
          onProgress(15 + Math.round(((i + 1) / sortedTs.length) * 85), poly);
        }

        return {
          rawVideoSha256,
          durationMs,
          fps,
          unboxingLabelSnapshotUrl,
          reveals: manualReveals,
        };
      }

      // Automated Count Phase stepping through PeelTrajectoryTracker (strictly starting at countPhaseStartMs)
      const countDurationMs = Math.max(200, durationMs - countPhaseStartMs);
      // Sample ~80–120 evenly spaced Count Phase frames (~10–15 Hz effective, mapped cleanly to settle threshold)
      const sampleStepMs = Math.max(65, Math.min(110, Math.floor(countDurationMs / 95)));
      const sensitivityCfg = resolvePeelSensitivityConfig(options?.peelSensitivity ?? 'standard');
      const tracker = new PeelTrajectoryTracker({
        ...sensitivityCfg,
        minSharpness: 12,
        glareThreshold: 0.25,
      });

      const totalSteps = Math.max(1, Math.floor(countDurationMs / sampleStepMs));
      let stepIdx = 0;

      for (let tMs = countPhaseStartMs; tMs <= durationMs - 40; tMs += sampleStepMs) {
        await seekVideo(video, tMs / 1000);
        analysisCtx.drawImage(video, 0, 0, analysisCanvas.width, analysisCanvas.height);
        const analyzed = analyzeFrameForCardQuad(
          analysisCtx,
          analysisCanvas.width,
          analysisCanvas.height
        );

        let cropBase64 = '';
        if (analyzed.polygon && analyzed.sharpness >= 12) {
          cropBase64 = cropCardTo768x1024Jpeg(video, analyzed.polygon, cropCanvas, cropCtx);
        }

        const obs: FrameObservation = {
          frameNumber: Math.max(1, Math.round((tMs / 1000) * fps)),
          timestampMs: Math.round(tMs),
          polygon: analyzed.polygon,
          sharpness: analyzed.sharpness,
          glareScore: analyzed.glareScore,
          cropJpegBase64: cropBase64,
        };

        tracker.step(obs);
        stepIdx++;
        onProgress(
          Math.min(96, 12 + Math.round((stepIdx / totalSteps) * 84)),
          analyzed.polygon ?? undefined
        );

        // Yield every 8 sampled frames so window controls and progress paints stay responsive on single-CPU laptops
        if (stepIdx % 8 === 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }

      const reveals = tracker.getReveals();
      onProgress(100);
      return {
        rawVideoSha256,
        durationMs,
        fps,
        unboxingLabelSnapshotUrl,
        reveals,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  public async extractAlternateFrameCrop(
    videoSource: File | Blob,
    timestampMs: number
  ): Promise<string> {
    const { video, objectUrl } = await loadVideoElement(videoSource);
    try {
      await seekVideo(video, timestampMs / 1000);
      const analysisCanvas = document.createElement('canvas');
      analysisCanvas.width = 240;
      analysisCanvas.height = 135;
      const actx = analysisCanvas.getContext('2d', { willReadFrequently: true })!;
      actx.drawImage(video, 0, 0, 240, 135);
      const analyzed = analyzeFrameForCardQuad(actx, 240, 135);
      const poly: CardPolygon = analyzed.polygon ?? {
        corners: [
          { x: 0.3, y: 0.1 },
          { x: 0.7, y: 0.1 },
          { x: 0.7, y: 0.9 },
          { x: 0.3, y: 0.9 },
        ],
      };
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = CROP_WIDTH;
      cropCanvas.height = CROP_HEIGHT;
      const cctx = cropCanvas.getContext('2d')!;
      return cropCardTo768x1024Jpeg(video, poly, cropCanvas, cctx);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  public async renderEvidenceBundle(
    input: RenderBundleRequest,
    onProgress: (pct: number) => void
  ): Promise<EvidenceBundleFiles> {
    onProgress(5);

    // 1. Pre-load Order Source image & buyer crop images for crisp 1080p compositing
    let orderSourceImage: HTMLImageElement | null = null;
    if (input.orderSourcePreviewUrl) {
      try {
        orderSourceImage = await loadImage(input.orderSourcePreviewUrl);
      } catch {
        orderSourceImage = null;
      }
    }

    const cropImageCache = new Map<number, HTMLImageElement>();
    for (const r of input.tally.reveals) {
      try {
        const img = await loadImage(r.primaryCropJpegBase64);
        cropImageCache.set(r.revealIndex, img);
      } catch {
        // Ignore broken individual crop
      }
    }

    onProgress(18);

    // 2. Generate 1-page Discrepancy Summary PNG
    const { blob: discrepancySummaryPngBlob, dataUrl: discrepancySummaryDataUrl } =
      await renderDiscrepancySummaryPng({
        manifest: input.manifest,
        tally: input.tally,
        certificate: input.certificate,
        unboxingLabelSnapshotUrl: input.unboxingLabelSnapshotUrl,
      });

    onProgress(35);

    // 3. Generate Dispute Message & Verification Certificate JSON
    const disputeMessageText = buildDisputeMessageText({
      manifest: input.manifest,
      tally: input.tally,
      certificate: input.certificate,
    });
    const certificateJsonString = JSON.stringify(input.certificate, null, 2);

    // 4. Composite 1920x1080 70/30 annotated video via Canvas + MediaRecorder
    const { video, objectUrl } = await loadVideoElement(input.videoSource);
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d')!;

    let annotatedVideoBlob: Blob;
    let annotatedVideoFilename = 'annotated-evidence.webm';

    try {
      const preferredMime =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')
          ? 'video/mp4'
          : typeof MediaRecorder !== 'undefined' &&
              MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? 'video/webm;codecs=vp9'
            : typeof MediaRecorder !== 'undefined' &&
                MediaRecorder.isTypeSupported('video/webm')
              ? 'video/webm'
              : '';

      if (preferredMime && typeof canvas.captureStream === 'function') {
        annotatedVideoFilename = preferredMime.includes('mp4')
          ? 'annotated-evidence.mp4'
          : 'annotated-evidence.webm';

        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, {
          mimeType: preferredMime,
          videoBitsPerSecond: 4_500_000,
        });
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        const stoppedPromise = new Promise<Blob>((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: preferredMime }));
        });

        recorder.start(100);
        const totalMs = Math.min(Math.max(1500, input.durationMs), 20000);
        const stepMs = 80;

        for (let t = 0; t <= totalMs; t += stepMs) {
          await seekVideo(video, t / 1000);
          draw1080pTelemetryFrame(ctx, {
            sourceMedia: video,
            sourceWidth: video.videoWidth || 1280,
            sourceHeight: video.videoHeight || 720,
            currentTimeMs: t,
            durationMs: input.durationMs,
            fps: input.fps,
            countPhaseStartMs: input.countPhaseStartMs,
            provenance: input.provenance,
            hasUnboxingPhase: input.hasUnboxingPhase,
            isTrialVerification: input.isTrialVerification,
            privacyPostUnboxingBlurAndMute: input.privacyPostUnboxingBlurAndMute,
            manifest: input.manifest,
            fullTally: input.tally,
            orderSourceImage,
            cropImageCache,
          });
          onProgress(35 + Math.round((t / totalMs) * 62));
          await new Promise((r) => window.setTimeout(r, 12));
        }

        recorder.stop();
        annotatedVideoBlob = await stoppedPromise;
      } else {
        // Fallback when MediaRecorder is unsupported in browser sandbox
        annotatedVideoBlob = input.videoSource;
        annotatedVideoFilename = 'annotated-evidence.webm';
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    onProgress(100);

    return {
      annotatedVideoBlob,
      annotatedVideoFilename,
      discrepancySummaryPngBlob,
      discrepancySummaryDataUrl,
      disputeMessageText,
      certificateJsonString,
    };
  }
}
