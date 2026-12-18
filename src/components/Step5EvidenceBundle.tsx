import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  EyeOff,
  FileJson,
  FileText,
  Film,
  Image as ImageIcon,
  Pause,
  Play,
  ShieldCheck,
} from 'lucide-react';
import type {
  EvidenceBundleFiles,
  ExpectedManifest,
  ProvenanceTier,
  TallyResult,
  VerificationCertificate,
} from '../types/domain';
import {
  draw1080pTelemetryFrame,
  formatElapsedClock,
  formatTimestampMMSS,
  loadImage,
} from '../media/evidenceCompositor';
import { getMediaPipeline } from '../media/mediaPipeline';
import { getAuthHeaders } from '../utils/authClient';
import { ChSwitch } from './ui/primitives';

interface Step5EvidenceBundleProps {
  defaultPrivacyBlurAndMute: boolean;
  sessionId: string;
  videoBlob: Blob | null;
  provenance: ProvenanceTier;
  hasUnboxingPhase: boolean;
  isTrialVerification: boolean;
  countPhaseStartMs: number;
  durationMs: number;
  fps: number;
  rawVideoSha256: string;
  orderSourceSha256: string;
  orderSourcePreviewUrl?: string;
  unboxingLabelSnapshotUrl?: string;
  manifest: ExpectedManifest;
  tally: TallyResult;
  certificate: VerificationCertificate | null;
  onCertificateSigned: (cert: VerificationCertificate) => void;
  onJumpToVerifyTab: () => void;
  onBundleExported?: (files: EvidenceBundleFiles) => Promise<void> | void;
  isFinalized?: boolean;
  onViewFinalizationSummary?: () => void;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Step5EvidenceBundle({
  defaultPrivacyBlurAndMute,
  sessionId,
  videoBlob,
  provenance,
  hasUnboxingPhase,
  isTrialVerification,
  countPhaseStartMs,
  durationMs,
  fps,
  rawVideoSha256,
  orderSourceSha256,
  orderSourcePreviewUrl,
  unboxingLabelSnapshotUrl,
  manifest,
  tally,
  certificate,
  onCertificateSigned,
  onJumpToVerifyTab,
  onBundleExported,
  isFinalized = false,
  onViewFinalizationSummary,
}: Step5EvidenceBundleProps) {
  const [privacyBlurAndMute, setPrivacyBlurAndMute] = useState(defaultPrivacyBlurAndMute);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [bundleFiles, setBundleFiles] = useState<EvidenceBundleFiles | null>(null);
  const [copiedDispute, setCopiedDispute] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const orderImgRef = useRef<HTMLImageElement | null>(null);
  const cropCacheRef = useRef<Map<number, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastUiSyncPerfRef = useRef<number>(0);

  // Revoke any object URL generated for Discrepancy Summary previews when replaced or unmounted
  useEffect(() => {
    const url = bundleFiles?.discrepancySummaryDataUrl;
    return () => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [bundleFiles?.discrepancySummaryDataUrl]);

  useEffect(() => {
    if (certificate || signing || !rawVideoSha256) return;
    void handleSignCertificate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawVideoSha256]);

  useEffect(() => {
    if (!videoBlob) return;
    const url = URL.createObjectURL(videoBlob);
    const vid = hiddenVideoRef.current;
    if (vid) {
      vid.src = url;
      vid.muted = true;
      vid.load();
    }
    return () => URL.revokeObjectURL(url);
  }, [videoBlob]);

  const initialPreviewMs = tally.reveals[0]?.timestampMs ?? Math.min(200, durationMs);

  useEffect(() => {
    setCurrentTimeMs(initialPreviewMs);
    const vid = hiddenVideoRef.current;
    if (vid && vid.readyState >= 1) {
      vid.currentTime = initialPreviewMs / 1000;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoBlob]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (orderSourcePreviewUrl) {
        try {
          const img = await loadImage(orderSourcePreviewUrl);
          if (active) orderImgRef.current = img;
        } catch {
          orderImgRef.current = null;
        }
      }
      const nextCache = new Map<number, HTMLImageElement>();
      for (const r of tally.reveals) {
        try {
          const img = await loadImage(r.primaryCropJpegBase64);
          nextCache.set(r.revealIndex, img);
        } catch {
          // skip
        }
      }
      if (active) {
        cropCacheRef.current = nextCache;
        renderSingleCanvasFrame(currentTimeMs);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderSourcePreviewUrl, tally]);

  function renderSingleCanvasFrame(timeMs: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const vid = hiddenVideoRef.current;

    draw1080pTelemetryFrame(ctx, {
      sourceMedia: vid && vid.readyState >= 2 ? vid : null,
      sourceWidth: vid?.videoWidth || 1280,
      sourceHeight: vid?.videoHeight || 720,
      currentTimeMs: timeMs,
      durationMs: Math.max(durationMs, 1000),
      fps,
      countPhaseStartMs,
      provenance,
      hasUnboxingPhase,
      isTrialVerification: certificate?.payload.isTrialVerification ?? isTrialVerification,
      privacyPostUnboxingBlurAndMute: privacyBlurAndMute,
      manifest,
      fullTally: tally,
      orderSourceImage: orderImgRef.current,
      cropImageCache: cropCacheRef.current,
    });
  }

  useEffect(() => {
    renderSingleCanvasFrame(currentTimeMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTimeMs, privacyBlurAndMute, certificate]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }
    const vid = hiddenVideoRef.current;
    if (vid) {
      vid.muted = privacyBlurAndMute;
      vid.play().catch(() => {});
    }

    const tick = (nowPerf: number) => {
      const v = hiddenVideoRef.current;
      if (v) {
        const ms = Math.round(v.currentTime * 1000);
        // Composite 1080p canvas smoothly at 60fps while throttling React slider state updates to ~10Hz
        renderSingleCanvasFrame(ms);
        if (nowPerf - lastUiSyncPerfRef.current >= 90 || v.ended) {
          lastUiSyncPerfRef.current = nowPerf;
          setCurrentTimeMs(ms);
        }
        if (v.ended) {
          setIsPlaying(false);
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, privacyBlurAndMute]);

  function handleSeekTo(ms: number) {
    const clamped = Math.max(0, Math.min(ms, durationMs));
    setCurrentTimeMs(clamped);
    const vid = hiddenVideoRef.current;
    if (vid) {
      vid.currentTime = clamped / 1000;
    }
    window.setTimeout(() => renderSingleCanvasFrame(clamped), 60);
  }

  function handleTogglePlay() {
    const vid = hiddenVideoRef.current;
    if (isPlaying) {
      vid?.pause();
      setIsPlaying(false);
    } else {
      if (vid && vid.ended) {
        vid.currentTime = 0;
      }
      setIsPlaying(true);
    }
  }

  async function handleSignCertificate() {
    setSigning(true);
    setSignError(null);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/sign-certificate`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            rawVideoSha256,
            orderSourceSha256,
            provenance,
            hasUnboxingPhase,
            videoDurationMs: durationMs,
            videoFps: fps,
            countPhaseStartMs,
            lockedManifest: manifest,
            finalTally: {
              counts: tally.counts,
              missingItems: tally.missingItems,
              reveals: tally.reveals.map((r) => ({
                revealIndex: r.revealIndex,
                timestampMs: r.timestampMs,
                frameNumber: r.frameNumber,
                detectedName: r.detectedName,
                detectedSetCode: r.detectedSetCode,
                detectedCollectorNumber: r.detectedCollectorNumber,
                detectedFinish: r.detectedFinish,
                confidence: r.confidence,
                outcome: r.outcome,
                attribution: r.attribution,
                discrepancyDetail: r.discrepancyDetail,
              })),
            },
          }),
        }
      );

      const data = (await res.json()) as {
        certificate?: VerificationCertificate;
        error?: string;
      };
      if (!res.ok || !data.certificate) {
        throw new Error(data.error || 'Failed to sign Verification Certificate.');
      }
      onCertificateSigned(data.certificate);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : 'Signing failed.');
    } finally {
      setSigning(false);
    }
  }

  async function handleRenderEvidenceBundle() {
    if (!videoBlob || !certificate) return;
    setExporting(true);
    setExportPct(5);
    try {
      const files = await getMediaPipeline().renderEvidenceBundle(
        {
          sessionId,
          videoSource: videoBlob,
          provenance,
          hasUnboxingPhase,
          isTrialVerification: certificate.payload.isTrialVerification,
          countPhaseStartMs,
          durationMs,
          fps,
          orderSourcePreviewUrl,
          unboxingLabelSnapshotUrl,
          manifest,
          tally,
          certificate,
          privacyPostUnboxingBlurAndMute: privacyBlurAndMute,
        },
        (pct) => setExportPct(pct)
      );
      setBundleFiles(files);
      if (onBundleExported) {
        setExportPct(96);
        await onBundleExported(files);
      }
      setExportPct(100);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : 'Evidence Bundle render failed.');
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyDisputeMessage() {
    if (!bundleFiles) return;
    await navigator.clipboard.writeText(bundleFiles.disputeMessageText);
    setCopiedDispute(true);
    window.setTimeout(() => setCopiedDispute(false), 2000);
  }

  const discrepancies = tally.reveals.filter((r) => r.outcome !== 'Matched');

  return (
    <div className="space-y-4">
      {/* Compact Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-ch-border pb-3.5">
        <div>
          <p className="font-mono text-xs text-ch-amber-text tabular-nums">05 / Evidence Bundle</p>
          <h1 className="mt-0.5 text-xl font-bold text-ch-ink">
            1080p Evidence Player &amp; Signed Dispute Proof
          </h1>
          <p className="mt-0.5 max-w-[66ch] text-xs text-ch-secondary">
            Preview your unobscured 70/30 annotated video and export all four local dispute files
            with an Ed25519 Verification Certificate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isFinalized && onViewFinalizationSummary && (
            <button
              type="button"
              onClick={onViewFinalizationSummary}
              className="inline-flex items-center gap-2 rounded-lg border border-ch-emerald/45 bg-ch-emerald/12 px-3.5 py-2 text-xs font-semibold text-ch-emerald-text hover:bg-ch-emerald/20 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>View Finalization Summary</span>
            </button>
          )}
          <button
            type="button"
            disabled={exporting || !certificate || !videoBlob}
            onClick={handleRenderEvidenceBundle}
            className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>
              {exporting
                ? `Finalizing Evidence Bundle (${exportPct}%)...`
                : isFinalized
                  ? 'Re-Export & Seal Local Bundle'
                  : 'Generate & Finalize Local Bundle'}
            </span>
          </button>
        </div>
      </div>

      {/* Off-screen video element driving the 1920x1080 canvas compositor */}
      <video
        ref={hiddenVideoRef}
        playsInline
        muted
        preload="auto"
        onLoadedMetadata={(e) => {
          const targetSec = initialPreviewMs / 1000;
          if (Math.abs(e.currentTarget.currentTime - targetSec) > 0.05) {
            e.currentTarget.currentTime = targetSec;
          } else {
            renderSingleCanvasFrame(initialPreviewMs);
          }
        }}
        onLoadedData={() => renderSingleCanvasFrame(currentTimeMs)}
        onSeeked={() => renderSingleCanvasFrame(currentTimeMs)}
        className="fixed -left-[9999px] top-0 h-[180px] w-[320px] opacity-0 pointer-events-none"
      />

      {/* Edge-to-Edge Cinema 1920x1080 Stage (Zero Outer Padded Card Wrapper) */}
      <section className="space-y-3.5">
        <div className="overflow-hidden rounded-xl border border-ch-border bg-black shadow-[0_18px_48px_rgba(12,24,33,0.22)] dark:shadow-[0_20px_54px_rgba(0,0,0,0.58)]">
          <canvas
            ref={canvasRef}
            width={1920}
            height={1080}
            data-testid="evidence-1080p-canvas"
            className="block w-full aspect-video"
          />
        </div>

        {/* Flush Transport & Privacy Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-ch-border pb-3.5">
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause annotated video' : 'Play annotated video'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ch-border bg-ch-surface text-ch-ink hover:border-ch-accent hover:bg-ch-hover transition-colors"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <input
              type="range"
              aria-label="Seek annotated evidence video"
              min={0}
              max={Math.max(1000, durationMs)}
              step={50}
              value={currentTimeMs}
              onChange={(e) => handleSeekTo(Number(e.target.value))}
              className="flex-1 accent-ch-accent"
            />
            <span className="font-mono text-xs text-ch-body tabular-nums shrink-0">
              {formatElapsedClock(currentTimeMs)} / {formatElapsedClock(durationMs)}
            </span>
          </div>

          <div className="inline-flex items-center gap-2.5 text-xs text-ch-body shrink-0">
            <ChSwitch
              id="step5-privacy-switch"
              checked={privacyBlurAndMute}
              onChange={setPrivacyBlurAndMute}
              ariaLabel="Mute Audio and Blur Label Post-Unboxing"
            />
            <label
              htmlFor="step5-privacy-switch"
              className="inline-flex cursor-pointer items-center gap-1.5"
            >
              <EyeOff className="h-3.5 w-3.5 text-ch-secondary" aria-hidden="true" />
              <span>Mute Audio &amp; Blur Label Post-Unboxing</span>
            </label>
          </div>
        </div>

        {/* Timestamp Jump Markers */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 font-mono text-ch-muted">Jump to reveal:</span>
          {tally.reveals.map((r) => (
            <button
              key={r.revealIndex}
              type="button"
              onClick={() => handleSeekTo(r.timestampMs)}
              className={`rounded-md border px-2.5 py-1 font-mono tabular-nums transition-colors whitespace-nowrap ${
                r.outcome === 'Matched'
                  ? 'border-ch-border bg-ch-surface text-ch-emerald-text hover:border-ch-emerald/60'
                  : r.outcome === 'Extra'
                    ? 'border-ch-accent/35 bg-ch-accent/10 text-ch-accent-text hover:border-ch-accent'
                    : 'border-ch-amber/40 bg-ch-amber/12 text-ch-amber-text hover:border-ch-amber'
              }`}
            >
              [{formatTimestampMMSS(r.timestampMs)}] #{r.revealIndex} {r.outcome}
            </button>
          ))}
        </div>
      </section>

      {signError && (
        <p className="rounded-lg border border-ch-sac/40 bg-ch-sac/10 px-4 py-3 text-xs text-ch-sac-text">
          {signError}
        </p>
      )}

      {/* Open Two-Pane Split Below: Local Bundle Files + Cryptographic Certificate Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 items-start border-t border-ch-border pt-6">
        {/* LEFT: Exported Bundle Files */}
        <section className="xl:col-span-6 xl:pr-8 xl:border-r xl:border-ch-border space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold text-ch-ink">Local Evidence Bundle Files</h2>
            <span className="font-mono text-xs text-ch-secondary tabular-nums">
              {discrepancies.length + tally.counts.missingRemaining} discrepancies logged
            </span>
          </div>

          {!bundleFiles ? (
            <div className="border-y border-ch-border py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-ch-body">
                Ready to render your 4 local dispute files
              </p>
              <p className="text-xs text-ch-muted">
                Click &ldquo;Generate Local Evidence Bundle (4 Files)&rdquo; in the header above.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Flush 4-Row Native Download List */}
              <div className="divide-y divide-ch-border-subtle border-y border-ch-border">
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      bundleFiles.annotatedVideoBlob,
                      bundleFiles.annotatedVideoFilename
                    )
                  }
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-ch-hover/70 px-2 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Film className="h-4 w-4 text-ch-accent-text shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ch-ink truncate">
                        {bundleFiles.annotatedVideoFilename}
                      </p>
                      <p className="font-mono text-[11px] text-ch-muted">1080p Annotated Video</p>
                    </div>
                  </div>
                  <Download className="h-4 w-4 text-ch-secondary shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      bundleFiles.discrepancySummaryPngBlob,
                      'discrepancy-summary.png'
                    )
                  }
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-ch-hover/70 px-2 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ImageIcon className="h-4 w-4 text-ch-emerald-text shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ch-ink truncate">
                        discrepancy-summary.png
                      </p>
                      <p className="font-mono text-[11px] text-ch-muted">
                        1-Page Dispute Summary Image
                      </p>
                    </div>
                  </div>
                  <Download className="h-4 w-4 text-ch-secondary shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      new Blob([bundleFiles.disputeMessageText], { type: 'text/plain' }),
                      'dispute-message.txt'
                    )
                  }
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-ch-hover/70 px-2 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="h-4 w-4 text-ch-amber-text shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ch-ink truncate">
                        dispute-message.txt
                      </p>
                      <p className="font-mono text-[11px] text-ch-muted">Seller Dispute Text</p>
                    </div>
                  </div>
                  <Download className="h-4 w-4 text-ch-secondary shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      new Blob([bundleFiles.certificateJsonString], {
                        type: 'application/json',
                      }),
                      'verification-certificate.json'
                    )
                  }
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-ch-hover/70 px-2 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileJson className="h-4 w-4 text-ch-accent-text shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ch-ink truncate">
                        verification-certificate.json
                      </p>
                      <p className="font-mono text-[11px] text-ch-muted">Ed25519 Signed JSON</p>
                    </div>
                  </div>
                  <Download className="h-4 w-4 text-ch-secondary shrink-0" />
                </button>
              </div>

              {/* Dispute Message Copy Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-ch-secondary">
                    Seller Dispute Message
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDisputeMessage}
                    className="inline-flex items-center gap-1.5 rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-xs text-ch-ink hover:border-ch-accent transition-colors whitespace-nowrap"
                  >
                    {copiedDispute ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-ch-emerald-text" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy Message</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-36 overflow-y-auto rounded-lg border border-ch-border bg-ch-well p-3 whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-ch-body">
                  {bundleFiles.disputeMessageText}
                </pre>
              </div>

              {/* Discrepancy Summary Image Preview */}
              <div className="space-y-2">
                <p className="font-mono text-xs text-ch-secondary">Discrepancy Summary Preview</p>
                <img
                  src={bundleFiles.discrepancySummaryDataUrl}
                  alt="Generated 1-page Discrepancy Summary report"
                  className="w-full max-h-72 object-contain rounded-xl border border-ch-border bg-black"
                />
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Cryptographic Verification Certificate Ledger */}
        <section className="mt-8 xl:mt-0 xl:col-span-6 xl:pl-8 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-ch-emerald-text" aria-hidden="true" />
              <h2 className="text-base font-semibold text-ch-ink">
                Verification Certificate (Ed25519)
              </h2>
            </div>
            {certificate && (
              <button
                type="button"
                onClick={onJumpToVerifyTab}
                className="text-xs font-medium text-ch-accent-text hover:text-ch-ink underline underline-offset-4 whitespace-nowrap"
              >
                Open in Verify Tab
              </button>
            )}
          </div>

          {!certificate ? (
            <div className="border-y border-ch-border py-12 text-center space-y-3">
              <p className="text-xs text-ch-secondary">
                {signing
                  ? 'Signing Verification Certificate...'
                  : 'Verification Certificate not yet signed.'}
              </p>
              {!signing && (
                <button
                  type="button"
                  onClick={handleSignCertificate}
                  className="rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors"
                >
                  Sign Verification Certificate
                </button>
              )}
            </div>
          ) : (
            <dl className="divide-y divide-ch-border-subtle border-y border-ch-border text-xs font-mono">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Certified UTC</dt>
                <dd className="text-ch-ink tabular-nums">{certificate.payload.certifiedAtUtc}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Provenance</dt>
                <dd className="flex items-center gap-2 text-ch-accent-text">
                  <span>{certificate.payload.provenance}</span>
                  <span aria-hidden="true" className="text-ch-border-strong">/</span>
                  <span className="text-ch-body">
                    {certificate.payload.hasUnboxingPhase ? 'With Unboxing Phase' : 'Count-Only'}
                  </span>
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Public Key Fingerprint</dt>
                <dd className="text-ch-emerald-text">{certificate.publicKeyFingerprint}</dd>
              </div>
              <div className="py-2.5">
                <dt className="text-ch-muted">Raw Video SHA-256</dt>
                <dd className="mt-1 break-all text-ch-body tabular-nums">
                  {certificate.payload.rawVideoSha256}
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-ch-muted">Ed25519 Signature</dt>
                <dd className="mt-1 break-all text-ch-secondary">{certificate.signatureBase64}</dd>
              </div>
            </dl>
          )}
        </section>
      </div>
    </div>
  );
}
