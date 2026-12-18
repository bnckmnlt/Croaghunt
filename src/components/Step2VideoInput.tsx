import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Film,
  Flag,
  Hand,
  PlusCircle,
  Square,
  Upload,
  Video,
} from 'lucide-react';
import type {
  CardPolygon,
  ExtractedCardReveal,
  ProvenanceTier,
} from '../types/domain';
import { getMediaPipeline } from '../media/mediaPipeline';
import { generateSyntheticDemoStackVideo } from '../media/demoFixtureGenerator';
import { formatTimestampMMSS } from '../media/evidenceCompositor';

import type { PeelSensitivityPreset } from '../types/preferences';

interface Step2VideoInputProps {
  showHoldingGuidePref: boolean;
  peelSensitivity: PeelSensitivityPreset;
  isDemoPreset: boolean;
  videoBlob: Blob | null;
  videoFilename: string;
  provenance: ProvenanceTier;
  countPhaseStartMs: number;
  hasUnboxingPhase: boolean;
  extractedReveals: ExtractedCardReveal[];
  rawVideoSha256: string;
  onVideoLoaded: (params: {
    blob: Blob;
    filename: string;
    provenance: ProvenanceTier;
    countPhaseStartMs: number;
    hasUnboxingPhase: boolean;
    isSyntheticDemo: boolean;
  }) => void;
  onPhaseConfigChange: (countPhaseStartMs: number, hasUnboxingPhase: boolean) => void;
  onExtractionComplete: (result: {
    rawVideoSha256: string;
    durationMs: number;
    fps: number;
    unboxingLabelSnapshotUrl?: string;
    reveals: ExtractedCardReveal[];
  }) => void;
  onProceedToIdentification: () => void;
}

export function Step2VideoInput({
  showHoldingGuidePref,
  peelSensitivity,
  isDemoPreset,
  videoBlob,
  videoFilename,
  provenance,
  countPhaseStartMs,
  hasUnboxingPhase,
  extractedReveals,
  rawVideoSha256,
  onVideoLoaded,
  onPhaseConfigChange,
  onExtractionComplete,
  onProceedToIdentification,
}: Step2VideoInputProps) {
  const [inputMode, setInputMode] = useState<'import' | 'live'>('import');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDurationMs, setVideoDurationMs] = useState<number>(6000);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(0);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [livePhase, setLivePhase] = useState<'UNBOXING' | 'COUNTING'>('UNBOXING');
  const [showHoldingGuide, setShowHoldingGuide] = useState(false);
  const [guideCountdown, setGuideCountdown] = useState(5);
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);

  const [generatingDemo, setGeneratingDemo] = useState(false);
  const [demoGenPct, setDemoGenPct] = useState(0);
  const [extracting, setExtracting] = useState(false);
  const [extractPct, setExtractPct] = useState(0);
  const [livePolygon, setLivePolygon] = useState<CardPolygon | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [manualMarksMs, setManualMarksMs] = useState<number[]>([]);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const liveCountStartMsRef = useRef<number>(0);
  const liveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!videoBlob) {
      setVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoBlob);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoBlob]);

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (liveTimerRef.current) window.clearInterval(liveTimerRef.current);
    };
  }, []);

  function stopCameraStream() {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }

  function triggerHoldingCountdown() {
    if (!showHoldingGuidePref) return;
    setShowHoldingGuide(true);
    setGuideCountdown(5);
    let secs = 5;
    const countdownId = window.setInterval(() => {
      secs -= 1;
      setGuideCountdown(secs);
      if (secs <= 0) {
        window.clearInterval(countdownId);
        setShowHoldingGuide(false);
      }
    }, 1000);
  }

  async function handleStartLiveCamera() {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      mediaStreamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        await liveVideoRef.current.play();
      }
      triggerHoldingCountdown();
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera unavailable (${err.message}). Use Imported-Video or generate the Demo Card Stack.`
          : 'Camera permission denied.'
      );
    }
  }

  function handleBeginRecording() {
    if (!mediaStreamRef.current) return;
    recordedChunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';
    const recorder = new MediaRecorder(mediaStreamRef.current, { mimeType });
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: mimeType });
      const startedCountMs = liveCountStartMsRef.current;
      onVideoLoaded({
        blob,
        filename: `live-captured-session-${Date.now()}.webm`,
        provenance: 'Live-Captured',
        countPhaseStartMs: startedCountMs,
        hasUnboxingPhase: startedCountMs > 250,
        isSyntheticDemo: false,
      });
      setIsRecording(false);
      if (liveTimerRef.current) window.clearInterval(liveTimerRef.current);
      stopCameraStream();
      setInputMode('import');
    };
    recorderRef.current = recorder;
    recordStartPerfRef.current = performance.now();
    liveCountStartMsRef.current = 0;
    setLivePhase('UNBOXING');
    setLiveElapsedMs(0);
    setIsRecording(true);
    recorder.start(100);
    liveTimerRef.current = window.setInterval(() => {
      setLiveElapsedMs(Math.round(performance.now() - recordStartPerfRef.current));
    }, 100);
  }

  function handleMarkLiveCountPhase() {
    const elapsed = Math.round(performance.now() - recordStartPerfRef.current);
    liveCountStartMsRef.current = elapsed;
    setLivePhase('COUNTING');
    triggerHoldingCountdown();
  }

  function handleStopRecording() {
    recorderRef.current?.stop();
  }

  async function handleFileImport(file: File | null) {
    if (!file) return;
    setManualMarksMs([]);
    setExtractError(null);
    onVideoLoaded({
      blob: file,
      filename: file.name,
      provenance: 'Imported-Video',
      countPhaseStartMs: 0,
      hasUnboxingPhase: false,
      isSyntheticDemo: false,
    });
  }

  async function handleGenerateDemoStackVideo() {
    setGeneratingDemo(true);
    setDemoGenPct(5);
    setExtractError(null);
    setManualMarksMs([]);
    try {
      const { videoBlob: demoBlob, countPhaseStartMs: startMs } =
        await generateSyntheticDemoStackVideo((pct) => setDemoGenPct(pct));
      onVideoLoaded({
        blob: demoBlob,
        filename: 'demo-card-stack-unboxing-and-count.webm',
        provenance: 'Live-Captured',
        countPhaseStartMs: startMs,
        hasUnboxingPhase: true,
        isSyntheticDemo: true,
      });
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Failed to generate Demo Stack video.'
      );
    } finally {
      setGeneratingDemo(false);
    }
  }

  function handleMarkCurrentTimestamp() {
    const ts = Math.round(currentTimeMs);
    if (ts < countPhaseStartMs) {
      setExtractError('Move the playhead into the Count Phase before marking a card reveal.');
      return;
    }
    setExtractError(null);
    setManualMarksMs((prev) => {
      if (prev.some((existing) => Math.abs(existing - ts) < 180)) return prev;
      return [...prev, ts].sort((a, b) => a - b);
    });
  }

  async function handleRunPeelExtraction() {
    if (!videoBlob) return;
    setExtracting(true);
    setExtractPct(0);
    setExtractError(null);
    setLivePolygon(null);
    try {
      const pipeline = getMediaPipeline();
      const result = await pipeline.detectAndExtractReveals(
        videoBlob,
        countPhaseStartMs,
        (pct, poly) => {
          setExtractPct(pct);
          if (poly) setLivePolygon(poly);
        },
        manualMarksMs.length > 0 ? manualMarksMs : undefined,
        { peelSensitivity }
      );
      if (result.reveals.length === 0) {
        setExtractError(
          'No card peels were detected automatically in this clip. Scrub to each card reveal and click "Mark Card Reveal", then extract again.'
        );
      } else {
        onExtractionComplete(result);
      }
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Local Peel-Trajectory extraction failed.'
      );
    } finally {
      setExtracting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Compact Single-Row Native Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-ch-border pb-3.5">
        <div>
          <p className="font-mono text-xs text-ch-amber-text tabular-nums">
            02 / Card Stack Video ({peelSensitivity} peel tracking)
          </p>
          <h1 className="mt-0.5 text-xl font-bold text-ch-ink">
            Import or Record Your Card Stack
          </h1>
          <p className="mt-0.5 max-w-[66ch] text-xs text-ch-secondary">
            Mark where the Unboxing Phase ends and the Count Phase begins. Everything before that
            mark and all audio stay strictly on this computer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Mode Segmented Control */}
          <div className="flex items-center gap-1 rounded-lg border border-ch-border bg-ch-well p-1">
            <button
              type="button"
              onClick={() => {
                stopCameraStream();
                setInputMode('import');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                inputMode === 'import'
                  ? 'bg-ch-accent text-white'
                  : 'text-ch-secondary hover:text-ch-ink'
              }`}
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Imported-Video</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('live')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                inputMode === 'live'
                  ? 'bg-ch-accent text-white'
                  : 'text-ch-secondary hover:text-ch-ink'
              }`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live-Captured Webcam</span>
            </button>
          </div>

          <button
            type="button"
            disabled={generatingDemo}
            onClick={handleGenerateDemoStackVideo}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-ch-amber/40 bg-ch-amber/12 px-3.5 py-2 text-xs font-semibold text-ch-amber-text hover:bg-ch-amber/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Video className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {generatingDemo
                ? `Building Demo Video (${demoGenPct}%)...`
                : isDemoPreset && !videoBlob
                  ? 'Generate Demo Card Stack Video (Recommended)'
                  : 'Generate Demo Card Stack Video'}
            </span>
          </button>
        </div>
      </div>

      {/* Quiet Unboxed Inline Holding Tip */}
      {showHoldingGuidePref && (
        <div className="flex items-center gap-2.5 text-xs text-ch-secondary">
          <Hand className="h-3.5 w-3.5 shrink-0 text-ch-amber-text" aria-hidden="true" />
          <p>
            <span className="font-medium text-ch-ink">Holding tip:</span> Grip the Card Stack by
            the mid-sides so bottom collector numbers stay uncovered, slide multi-card sleeves out
            on camera, and peel at ~1 card per second.
          </p>
        </div>
      )}

      {/* Open Two-Pane Desktop Split Separated by Single Vertical Hairline */}
      <div className="grid grid-cols-1 xl:grid-cols-12 items-start">
        {/* LEFT PANE: Media Stage & Phase Boundary */}
        <section className="xl:col-span-7 xl:pr-8 xl:border-r xl:border-ch-border space-y-4">
          {inputMode === 'live' ? (
            <div className="space-y-4">
              <div className="relative aspect-video overflow-hidden rounded-xl border border-ch-border bg-black shadow-[0_12px_32px_rgba(11,25,32,0.16)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.45)]">
                <video
                  ref={liveVideoRef}
                  muted
                  playsInline
                  className="h-full w-full object-contain"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-[76%] aspect-[5/7] rounded border-2 border-dashed border-[#3ED0E6]/75" />
                </div>

                {showHoldingGuide && (
                  <div className="absolute inset-x-4 bottom-4 rounded-lg border border-[#F0B429]/50 bg-[#080E12]/92 p-3.5 text-xs text-white backdrop-blur">
                    <div className="flex items-center justify-between font-mono text-[#F0B429]">
                      <span>5-Second Count Phase Guide</span>
                      <span className="tabular-nums">{guideCountdown}s</span>
                    </div>
                    <p className="mt-1 text-[#C4D7E0]">
                      Hold Card Stack by mid-sides, keep bottom collector numbers visible, and slide
                      out multi-card penny sleeves on camera.
                    </p>
                  </div>
                )}

                {isRecording && (
                  <div className="absolute top-3 left-3 flex items-center gap-3 rounded bg-[#080E12]/90 px-3 py-1.5 font-mono text-xs text-white tabular-nums border border-[#1C2E3A]">
                    <span className="font-bold text-[#E5563A]">REC</span>
                    <span className="border-l border-[#1C2E3A] pl-3">
                      {livePhase === 'UNBOXING' ? 'Unboxing Phase' : 'Count Phase'}
                    </span>
                    <span className="border-l border-[#1C2E3A] pl-3 text-[#3ED0E6]">
                      {formatTimestampMMSS(liveElapsedMs)}
                    </span>
                  </div>
                )}
              </div>

              {cameraError && (
                <p className="rounded-lg border border-ch-amber/40 bg-ch-amber/12 px-3.5 py-2.5 text-xs text-ch-amber-text">
                  {cameraError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                {!mediaStreamRef.current && (
                  <button
                    type="button"
                    onClick={handleStartLiveCamera}
                    className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Enable Camera Preview</span>
                  </button>
                )}

                {mediaStreamRef.current && !isRecording && (
                  <button
                    type="button"
                    onClick={handleBeginRecording}
                    className="inline-flex items-center gap-2 rounded-lg bg-ch-sac px-4 py-2 text-xs font-semibold text-white hover:bg-ch-sac-hover transition-colors whitespace-nowrap"
                  >
                    <span>Start Recording (Unboxing Phase)</span>
                  </button>
                )}

                {isRecording && livePhase === 'UNBOXING' && (
                  <button
                    type="button"
                    onClick={handleMarkLiveCountPhase}
                    className="inline-flex items-center gap-2 rounded-lg bg-ch-emerald px-4 py-2 text-xs font-semibold text-white hover:bg-ch-emerald-hover transition-colors whitespace-nowrap"
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                    <span>Unboxing Phase → Count Phase</span>
                  </button>
                )}

                {isRecording && (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex items-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-4 py-2 text-xs font-semibold text-ch-ink hover:bg-ch-hover transition-colors whitespace-nowrap"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Finish Recording</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {!videoUrl ? (
                <label
                  htmlFor="video-file-input"
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-ch-border-strong bg-ch-surface/75 px-6 py-11 text-center hover:border-ch-accent hover:bg-ch-hover/65 transition-colors"
                >
                  <Upload className="h-6 w-6 text-ch-accent-text" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-semibold text-ch-ink">
                    Drop or select an Imported-Video (.mp4, .mov, .webm)
                  </p>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-ch-secondary">
                    Next: load your video (or click &ldquo;Generate Demo Card Stack Video&rdquo;
                    above), verify the Count Phase start marker, then run local peel extraction.
                  </p>
                  <input
                    id="video-file-input"
                    type="file"
                    aria-label="Upload Imported-Video file"
                    accept="video/mp4,video/quicktime,video/webm,video/*"
                    onChange={(e) => handleFileImport(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
              ) : (
                <>
                  {/* Quiet Unboxed Video Metadata Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-ch-secondary">
                    <span className="truncate max-w-md text-ch-ink">{videoFilename}</span>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <span className="text-ch-accent-text">{provenance}</span>
                      <span aria-hidden="true" className="text-ch-muted">/</span>
                      <span>{formatTimestampMMSS(videoDurationMs)}</span>
                    </div>
                  </div>

                  {/* Direct Media Theater */}
                  <div className="relative aspect-video overflow-hidden rounded-xl border border-ch-border bg-black shadow-[0_12px_32px_rgba(11,25,32,0.16)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.45)]">
                    <video
                      ref={previewVideoRef}
                      src={videoUrl}
                      controls
                      muted
                      playsInline
                      onLoadedMetadata={(e) => {
                        const d = e.currentTarget.duration;
                        if (Number.isFinite(d) && d > 0) {
                          setVideoDurationMs(Math.round(d * 1000));
                        }
                      }}
                      onTimeUpdate={(e) => {
                        setCurrentTimeMs(Math.round(e.currentTarget.currentTime * 1000));
                      }}
                      className="h-full w-full object-contain"
                    />
                    {extracting && livePolygon && (
                      <svg
                        viewBox="0 0 1 1"
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      >
                        <polygon
                          points={livePolygon.corners.map((c) => `${c.x},${c.y}`).join(' ')}
                          fill="none"
                          stroke="#F0B429"
                          strokeWidth="0.006"
                        />
                      </svg>
                    )}
                  </div>

                  {/* Flush Phase Boundary Strip (Hairlines Only, Zero Nested Card Box) */}
                  <div className="border-y border-ch-border py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="count-phase-slider"
                        className="text-xs font-medium text-ch-ink"
                      >
                        Unboxing Phase → Count Phase Boundary
                      </label>
                      <span className="font-mono text-xs font-semibold tabular-nums text-ch-amber-text">
                        Count starts at {(countPhaseStartMs / 1000).toFixed(2)}s
                      </span>
                    </div>

                    <input
                      id="count-phase-slider"
                      type="range"
                      min={0}
                      max={Math.max(500, videoDurationMs - 500)}
                      step={100}
                      value={Math.min(countPhaseStartMs, Math.max(500, videoDurationMs - 500))}
                      onChange={(e) => {
                        const ms = Number(e.target.value);
                        onPhaseConfigChange(ms, ms >= 300);
                      }}
                      className="w-full accent-ch-accent"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          onPhaseConfigChange(currentTimeMs, currentTimeMs >= 300)
                        }
                        className="rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
                      >
                        Set Start to Playhead ({(currentTimeMs / 1000).toFixed(1)}s)
                      </button>

                      <button
                        type="button"
                        onClick={handleMarkCurrentTimestamp}
                        className="inline-flex items-center gap-1.5 rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-ch-body hover:border-ch-emerald hover:text-ch-ink transition-colors whitespace-nowrap"
                      >
                        <PlusCircle className="h-3.5 w-3.5 text-ch-emerald-text" aria-hidden="true" />
                        <span>Mark Card Reveal</span>
                      </button>
                    </div>

                    {manualMarksMs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-xs text-ch-body">
                        <span className="text-ch-muted">Manual marks:</span>
                        {manualMarksMs.map((ms) => (
                          <button
                            key={ms}
                            type="button"
                            onClick={() =>
                              setManualMarksMs((prev) => prev.filter((x) => x !== ms))
                            }
                            className="rounded border border-ch-border bg-ch-surface px-2 py-0.5 hover:border-ch-sac tabular-nums"
                            title="Click to remove mark"
                          >
                            {(ms / 1000).toFixed(2)}s ×
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {!hasUnboxingPhase && (
                    <p className="flex items-center gap-2 text-xs text-ch-amber-text">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Count-only clip — unbroken sealed-package unboxings carry stronger dispute
                        weight.
                      </span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label
                      htmlFor="replace-video-input"
                      className="cursor-pointer text-xs font-medium text-ch-secondary hover:text-ch-ink underline underline-offset-4"
                    >
                      Replace video file
                      <input
                        id="replace-video-input"
                        type="file"
                        aria-label="Replace Imported-Video file"
                        accept="video/mp4,video/quicktime,video/webm,video/*"
                        onChange={(e) => handleFileImport(e.target.files?.[0] ?? null)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={handleRunPeelExtraction}
                      className="inline-flex items-center gap-2 rounded-lg bg-ch-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-ch-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Cpu className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {extracting
                          ? `Tracking Card Peels (${extractPct}%)...`
                          : 'Run Local Peel Extraction'}
                      </span>
                    </button>
                  </div>
                </>
              )}

              {extractError && (
                <p className="rounded-lg border border-ch-sac/40 bg-ch-sac/10 px-3.5 py-2.5 text-xs text-ch-sac-text">
                  {extractError}
                </p>
              )}
            </div>
          )}
        </section>

        {/* RIGHT PANE: Open Contact-Sheet Gallery of Extracted Count Phase Crops */}
        <section className="mt-8 xl:mt-0 xl:col-span-5 xl:pl-8 space-y-4">
          <div className="flex items-baseline justify-between gap-3 border-b border-ch-border pb-3">
            <h2 className="text-base font-semibold text-ch-ink">
              Extracted Count Phase Reveals
            </h2>
            <span className="font-mono text-xs text-ch-secondary tabular-nums">
              {extractedReveals.length} crops
            </span>
          </div>

          {rawVideoSha256 && (
            <div className="border-b border-ch-border pb-3 font-mono text-[11px]">
              <span className="text-ch-secondary">Local Raw Video SHA-256: </span>
              <span className="break-all text-ch-emerald-text tabular-nums">{rawVideoSha256}</span>
            </div>
          )}

          {extractedReveals.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-ch-body">No card reveals extracted yet</p>
              <p className="mt-1 text-xs text-ch-secondary">
                Load or generate a Card Stack video on the left and run local peel extraction.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1">
                {extractedReveals.map((rev) => (
                  <div key={rev.revealIndex} className="space-y-1.5">
                    <img
                      src={rev.primaryCropJpegBase64}
                      alt={`Extracted camera crop for reveal ${rev.revealIndex}`}
                      className="w-full aspect-[3/4] rounded-lg border border-ch-border object-cover bg-ch-well"
                    />
                    <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                      <span className="font-semibold text-ch-ink">#{rev.revealIndex}</span>
                      <span className="text-ch-secondary">
                        {formatTimestampMMSS(rev.timestampMs)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-ch-muted tabular-nums">
                      <span>Glare {(rev.glareScore * 100).toFixed(0)}%</span>
                      {rev.secondaryGlareCropJpegBase64 && (
                        <span className="text-ch-amber-text">+2nd angle</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-ch-border pt-4">
                <p className="flex items-center gap-1.5 text-xs text-ch-emerald-text">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">{extractedReveals.length} crops ready</span>
                </p>
                <button
                  type="button"
                  onClick={onProceedToIdentification}
                  className="rounded-lg bg-ch-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap shrink-0"
                >
                  Continue to Card Verification
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
