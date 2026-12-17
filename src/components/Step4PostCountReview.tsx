import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Edit3,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import type {
  CardFinish,
  ExpectedManifest,
  ReconciledCardReveal,
  TallyResult,
} from '../types/domain';
import type { UserAnnotationOverride } from '../engine/tallyReconciler';
import { formatPrintingLabel } from '../engine/tallyReconciler';
import { formatTimestampMMSS } from '../media/evidenceCompositor';
import { getMediaPipeline } from '../media/mediaPipeline';
import { getAuthHeaders } from '../utils/authClient';

interface Step4PostCountReviewProps {
  sessionId: string;
  videoBlob: Blob | null;
  manifest: ExpectedManifest;
  tally: TallyResult;
  onApplyUserOverride: (override: UserAnnotationOverride) => void;
  onAlternateRetrySuccess: (
    revealIndex: number,
    updatedCrop: string,
    newId: {
      detectedName: string | null;
      detectedSetCode?: string | null;
      detectedCollectorNumber?: string | null;
      detectedFinish: CardFinish;
      confidence: number;
      reasoning: string;
      modelUsed: string;
      escalated: boolean;
      catalogValidated: boolean;
      catalogMatchNote?: string;
    }
  ) => void;
  onProceedToEvidenceBundle: () => void;
}

type FilterOutcome =
  | 'ALL'
  | 'DISCREPANCIES'
  | 'Unidentified'
  | 'Variant Mismatch'
  | 'Extra'
  | 'Matched';

function outcomeTextColor(outcome: ReconciledCardReveal['outcome']): string {
  switch (outcome) {
    case 'Matched':
      return 'text-[#22C55E]';
    case 'Variant Mismatch':
    case 'Unidentified':
      return 'text-[#F5B82E]';
    case 'Extra':
      return 'text-[#668EFF]';
  }
}

export function Step4PostCountReview({
  sessionId,
  videoBlob,
  manifest,
  tally,
  onApplyUserOverride,
  onAlternateRetrySuccess,
  onProceedToEvidenceBundle,
}: Step4PostCountReviewProps) {
  const [filter, setFilter] = useState<FilterOutcome>('ALL');
  const firstPriority =
    tally.reveals.find((r) => r.outcome === 'Unidentified') ??
    tally.reveals.find((r) => r.outcome !== 'Matched') ??
    tally.reveals[0] ??
    null;

  const [selectedRevealIdx, setSelectedRevealIdx] = useState<number>(
    firstPriority?.revealIndex ?? 1
  );

  const [offsetMs, setOffsetMs] = useState<number>(0);
  const [altCropPreview, setAltCropPreview] = useState<string | null>(null);
  const [extractingAlt, setExtractingAlt] = useState(false);
  const [retryingAi, setRetryingAi] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const [manualName, setManualName] = useState('');
  const [manualSet, setManualSet] = useState('');
  const [manualNum, setManualNum] = useState('');
  const [manualFinish, setManualFinish] = useState<CardFinish>('NON_FOIL');
  const [manualNote, setManualNote] = useState('');
  const [overrideSavedMsg, setOverrideSavedMsg] = useState<string | null>(null);

  const selectedReveal =
    tally.reveals.find((r) => r.revealIndex === selectedRevealIdx) ?? tally.reveals[0] ?? null;

  useEffect(() => {
    if (!selectedReveal) return;
    setOffsetMs(0);
    setAltCropPreview(null);
    setRetryError(null);
    setOverrideSavedMsg(null);
    setManualName(selectedReveal.detectedName ?? '');
    setManualSet(selectedReveal.detectedSetCode ?? '');
    setManualNum(selectedReveal.detectedCollectorNumber ?? '');
    setManualFinish(selectedReveal.detectedFinish);
    setManualNote(selectedReveal.userOverrideNote ?? '');
  }, [selectedReveal?.revealIndex]);

  const filteredReveals = tally.reveals.filter((r) => {
    if (filter === 'ALL') return true;
    if (filter === 'DISCREPANCIES') return r.outcome !== 'Matched';
    return r.outcome === filter;
  });

  async function handleScrubOffsetChange(newOffset: number) {
    setOffsetMs(newOffset);
    if (!videoBlob || !selectedReveal) return;
    setExtractingAlt(true);
    setRetryError(null);
    try {
      const targetTs = Math.max(0, selectedReveal.timestampMs + newOffset);
      const crop = await getMediaPipeline().extractAlternateFrameCrop(videoBlob, targetTs);
      setAltCropPreview(crop);
    } catch (err) {
      setRetryError(
        err instanceof Error ? err.message : 'Could not extract alternate frame crop.'
      );
    } finally {
      setExtractingAlt(false);
    }
  }

  async function handleRetryAlternateFrameAi() {
    if (!selectedReveal) return;
    const cropToSend = altCropPreview || selectedReveal.primaryCropJpegBase64;
    setRetryingAi(true);
    setRetryError(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/retry-card`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          manifest,
          revealIndex: selectedReveal.revealIndex,
          alternateCropJpegBase64: cropToSend,
        }),
      });
      const data = (await res.json()) as {
        identification?: {
          detectedName: string | null;
          detectedSetCode?: string | null;
          detectedCollectorNumber?: string | null;
          detectedFinish: CardFinish;
          confidence: number;
          reasoning: string;
          modelUsed: string;
          escalated: boolean;
          catalogValidated: boolean;
          catalogMatchNote?: string;
        };
        error?: string;
      };
      if (!res.ok || !data.identification) {
        throw new Error(data.error || 'Alternate frame AI retry failed.');
      }
      onAlternateRetrySuccess(selectedReveal.revealIndex, cropToSend, data.identification);
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetryingAi(false);
    }
  }

  function handleSaveManualAnnotation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReveal || !manualName.trim()) {
      setRetryError('Enter a card name to assign as User-Annotated.');
      return;
    }
    setRetryError(null);
    onApplyUserOverride({
      revealIndex: selectedReveal.revealIndex,
      cardName: manualName.trim(),
      setCode: manualSet.trim().toUpperCase() || null,
      collectorNumber: manualNum.trim() || null,
      finish: manualFinish,
      note: manualNote.trim() || 'Confirmed by buyer during Post-Count Review.',
    });
    setOverrideSavedMsg(
      `Reveal #${selectedReveal.revealIndex} updated and permanently badged User-Annotated.`
    );
  }

  function handleQuickFillFromMissing(itemIndex: number) {
    const missing = tally.missingItems[itemIndex];
    if (!missing) return;
    setManualName(missing.cardName);
    setManualSet(missing.setCode ?? '');
    setManualNum(missing.collectorNumber ?? '');
    setManualFinish(missing.finish === 'ANY' ? 'NON_FOIL' : missing.finish);
  }

  return (
    <div className="space-y-4">
      {/* Compact Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-[#1C263E] pb-3.5">
        <div>
          <p className="font-mono text-xs text-[#F5B82E] tabular-nums">04 / Post-Count Review</p>
          <h1 className="mt-0.5 text-xl font-bold text-white">
            Inspect Discrepancies &amp; Resolve Unidentified Cards
          </h1>
          <p className="mt-0.5 max-w-[66ch] text-xs text-[#8E9DC0]">
            Select any card below to scrub ±1.0s for a clearer frame or assign it manually
            (permanently badged User-Annotated).
          </p>
        </div>

        <button
          type="button"
          onClick={onProceedToEvidenceBundle}
          className="inline-flex items-center gap-2 rounded-lg bg-[#4F7CFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#668EFF] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Lock Review &amp; Build Evidence Bundle</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Flush Horizontal Tally Summary Strip (Zero Card Boxes, Hairline Dividers Only) */}
      <div className="grid grid-cols-3 sm:grid-cols-6 divide-x divide-[#1C263E] border-b border-[#1C263E] pb-3.5">
        {[
          { label: 'Expected', val: tally.counts.expectedTotal, cls: 'text-white' },
          { label: 'Revealed', val: tally.counts.revealed, cls: 'text-white' },
          { label: 'Matched', val: tally.counts.matched, cls: 'text-[#22C55E]' },
          { label: 'Missing', val: tally.counts.missingRemaining, cls: 'text-[#E85D4A]' },
          { label: 'Variant Mismatch', val: tally.counts.variantMismatch, cls: 'text-[#F5B82E]' },
          {
            label: 'Extra / Unid.',
            val: `${tally.counts.extra} / ${tally.counts.unidentified}`,
            cls: 'text-[#668EFF]',
          },
        ].map((kpi, idx) => (
          <div key={kpi.label} className={idx === 0 ? 'pr-3' : 'px-3'}>
            <p className="font-mono text-[11px] text-[#7E8FB4] truncate">{kpi.label}</p>
            <p className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${kpi.cls}`}>
              {kpi.val}
            </p>
          </div>
        ))}
      </div>

      {/* True Master-Detail Desktop Split (Single Vertical Hairline, Zero Outer Card Boxes) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 items-start">
        {/* LEFT MASTER PANE: Revealed Card List & Missing Ledger */}
        <section className="xl:col-span-5 xl:pr-8 xl:border-r xl:border-[#1C263E] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Revealed Cards</h2>
            <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-[#1E2A45] bg-[#0B101E]/85 p-0.5 text-[11px]">
              {(
                [
                  ['ALL', 'All'],
                  ['DISCREPANCIES', 'Anomalies'],
                  ['Unidentified', 'Unidentified'],
                  ['Variant Mismatch', 'Mismatch'],
                  ['Extra', 'Extra'],
                ] as Array<[FilterOutcome, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                    filter === key
                      ? 'bg-[#4F7CFF] text-white'
                      : 'text-[#8E9DC0] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#162036] border-y border-[#1C263E] max-h-[460px] overflow-y-auto">
            {filteredReveals.map((rev) => {
              const isSelected = selectedReveal?.revealIndex === rev.revealIndex;
              return (
                <button
                  key={rev.revealIndex}
                  type="button"
                  onClick={() => setSelectedRevealIdx(rev.revealIndex)}
                  className={`flex w-full items-center gap-3.5 px-2.5 py-3 text-left transition-colors ${
                    isSelected ? 'bg-[#15203B]' : 'hover:bg-[#10182C]/70'
                  }`}
                >
                  <img
                    src={rev.primaryCropJpegBase64}
                    alt={`Camera crop #${rev.revealIndex}`}
                    className="h-14 w-11 shrink-0 rounded object-cover border border-[#1E2A45] bg-black"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-xs font-semibold ${outcomeTextColor(
                          rev.outcome
                        )}`}
                      >
                        {rev.outcome}
                      </span>
                      <span className="font-mono text-xs text-[#7E8FB4] tabular-nums">
                        [{formatTimestampMMSS(rev.timestampMs)}]
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-sm font-semibold text-white">
                      {rev.detectedName || 'Unidentified Card'}
                    </p>
                    <div className="mt-0.5 flex items-center gap-3 font-mono text-[11px] text-[#7E8FB4] tabular-nums">
                      <span>#{rev.revealIndex}</span>
                      <span
                        className={
                          rev.attribution === 'User-Annotated' ? 'text-[#F5B82E]' : 'text-[#8FB0FF]'
                        }
                      >
                        {rev.attribution}
                      </span>
                      <span className="ml-auto">{Math.round(rev.confidence * 100)}%</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Flush Remaining Missing Manifest Items */}
          <div className="space-y-2 pt-1">
            <h3 className="font-mono text-xs font-semibold text-[#E85D4A] tabular-nums">
              Missing from Expected Manifest ({tally.counts.missingRemaining})
            </h3>
            {tally.missingItems.length === 0 ? (
              <p className="text-xs text-[#22C55E]">Zero Missing cards remaining.</p>
            ) : (
              <div className="divide-y divide-[#162036] border-y border-[#1C263E]">
                {tally.missingItems.map((m) => (
                  <div
                    key={m.manifestItemId}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="font-medium text-white">
                      <span className="mr-2 font-mono font-bold text-[#E85D4A] tabular-nums">
                        {m.missingQty}x
                      </span>
                      {m.cardName}
                    </span>
                    <span className="font-mono text-[11px] text-[#8E9DC0]">
                      {formatPrintingLabel(m.setCode, m.collectorNumber, m.finish)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT DETAIL INSPECTOR: Open Crop & Resolution Workbench */}
        <section className="mt-8 xl:mt-0 xl:col-span-7 xl:pl-8 space-y-5">
          {!selectedReveal ? (
            <p className="py-16 text-center text-sm text-[#8E9DC0]">
              Select a revealed card on the left to inspect its camera crop.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1C263E] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs text-[#8E9DC0] tabular-nums">
                    <span>Reveal #{selectedReveal.revealIndex}</span>
                    <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                    <span>Frame {selectedReveal.frameNumber}</span>
                    <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                    <span>[{formatTimestampMMSS(selectedReveal.timestampMs)}]</span>
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-white">
                    {selectedReveal.detectedName || 'Unidentified Card'}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-xs">
                    <span className={outcomeTextColor(selectedReveal.outcome)}>
                      {selectedReveal.outcome}
                    </span>
                    <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                    <span
                      className={
                        selectedReveal.attribution === 'User-Annotated'
                          ? 'font-semibold text-[#F5B82E]'
                          : 'text-[#8FB0FF]'
                      }
                    >
                      {selectedReveal.attribution}
                    </span>
                    <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                    <span className="text-[#8E9DC0]">
                      {formatPrintingLabel(
                        selectedReveal.detectedSetCode,
                        selectedReveal.detectedCollectorNumber,
                        selectedReveal.detectedFinish
                      )}
                    </span>
                  </div>
                </div>

                {selectedReveal.discrepancyDetail && (
                  <p className="rounded-lg border border-[#F5B82E]/35 bg-[#F5B82E]/10 px-3 py-2 text-xs text-[#F5D07A] max-w-xs">
                    {selectedReveal.discrepancyDetail}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-12 items-start">
                {/* Buyer Camera Crop */}
                <div className="md:col-span-5 space-y-2.5">
                  <p className="font-mono text-[11px] text-[#7E8FB4]">
                    {altCropPreview
                      ? `Alternate frame (${offsetMs >= 0 ? '+' : ''}${offsetMs}ms)`
                      : 'Buyer camera crop'}
                  </p>
                  <img
                    src={altCropPreview || selectedReveal.primaryCropJpegBase64}
                    alt={`Buyer camera crop for reveal ${selectedReveal.revealIndex}`}
                    className="w-full aspect-[3/4] rounded-xl border border-[#1E2A45] object-cover bg-black shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
                  />
                  <p className="text-xs leading-relaxed text-[#8E9DC0]">
                    {selectedReveal.reasoning}
                  </p>
                </div>

                {/* Open Hairline-Divided Resolution Controls */}
                <div className="md:col-span-7 space-y-5">
                  {/* ±1s Frame Scrubber */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Sliders className="h-3.5 w-3.5 text-[#4F7CFF]" aria-hidden="true" />
                        <span>Scrub ±1.0s for Clearer Frame</span>
                      </span>
                      <span className="font-mono text-xs text-[#F5B82E] tabular-nums">
                        {offsetMs >= 0 ? `+${offsetMs}ms` : `${offsetMs}ms`}
                      </span>
                    </div>

                    <input
                      type="range"
                      aria-label="Scrub frame offset milliseconds"
                      min={-1000}
                      max={1000}
                      step={100}
                      value={offsetMs}
                      onChange={(e) => handleScrubOffsetChange(Number(e.target.value))}
                      className="w-full accent-[#4F7CFF]"
                    />

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#6F7FA3]">
                        {extractingAlt
                          ? 'Extracting local frame crop...'
                          : 'Pick a lower-glare frame locally before retrying'}
                      </span>
                      <button
                        type="button"
                        disabled={retryingAi || extractingAlt}
                        onClick={handleRetryAlternateFrameAi}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs font-semibold text-white hover:border-[#4F7CFF] disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{retryingAi ? 'Retrying...' : 'Retry AI on Frame'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Manual Assignment Separated by Single Hairline */}
                  <form
                    onSubmit={handleSaveManualAnnotation}
                    className="border-t border-[#1C263E] pt-5 space-y-3.5"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Edit3 className="h-3.5 w-3.5 text-[#F5B82E]" aria-hidden="true" />
                      <span>Manual Assignment (Badged User-Annotated)</span>
                    </span>

                    {tally.missingItems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[#6F7FA3]">Quick-fill Missing:</span>
                        {tally.missingItems.map((m, idx) => (
                          <button
                            key={m.manifestItemId}
                            type="button"
                            onClick={() => handleQuickFillFromMissing(idx)}
                            className="rounded border border-[#1E2A45] bg-[#0B101E]/80 px-2 py-0.5 font-mono text-[#8FB0FF] hover:border-[#4F7CFF] transition-colors"
                          >
                            {m.cardName}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="manual-card-name"
                          className="mb-1 block font-mono text-[11px] text-[#8E9DC0]"
                        >
                          Card Name
                        </label>
                        <input
                          id="manual-card-name"
                          type="text"
                          value={manualName}
                          onChange={(e) => setManualName(e.target.value)}
                          placeholder="e.g. Orcish Bowmasters"
                          className="w-full rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs text-white focus:border-[#4F7CFF] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="manual-set-code"
                          className="mb-1 block font-mono text-[11px] text-[#8E9DC0]"
                        >
                          Set Code
                        </label>
                        <input
                          id="manual-set-code"
                          type="text"
                          value={manualSet}
                          onChange={(e) => setManualSet(e.target.value)}
                          placeholder="e.g. LTR"
                          className="w-full rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 font-mono uppercase text-xs text-white focus:border-[#4F7CFF] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="manual-collector-num"
                          className="mb-1 block font-mono text-[11px] text-[#8E9DC0]"
                        >
                          Collector No.
                        </label>
                        <input
                          id="manual-collector-num"
                          type="text"
                          value={manualNum}
                          onChange={(e) => setManualNum(e.target.value)}
                          placeholder="e.g. 103"
                          className="w-full rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 font-mono text-xs text-white focus:border-[#4F7CFF] focus:outline-none tabular-nums"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="manual-finish"
                          className="mb-1 block font-mono text-[11px] text-[#8E9DC0]"
                        >
                          Finish
                        </label>
                        <select
                          id="manual-finish"
                          value={manualFinish}
                          onChange={(e) => setManualFinish(e.target.value as CardFinish)}
                          className="w-full rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#4F7CFF] focus:outline-none"
                        >
                          <option value="NON_FOIL">Non-Foil</option>
                          <option value="FOIL">Foil</option>
                          <option value="REVERSE_HOLO">Reverse Holo</option>
                          <option value="ANY">Any</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="manual-note"
                          className="mb-1 block font-mono text-[11px] text-[#8E9DC0]"
                        >
                          Audit Note
                        </label>
                        <input
                          id="manual-note"
                          type="text"
                          value={manualNote}
                          onChange={(e) => setManualNote(e.target.value)}
                          placeholder="Glare cleared at +200ms"
                          className="w-full rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs text-white focus:border-[#4F7CFF] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="flex items-center gap-1.5 text-[11px] text-[#F5B82E]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Permanently marked User-Annotated</span>
                      </span>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#F5B82E] px-3.5 py-1.5 text-xs font-bold text-[#0A0E19] hover:bg-[#FFC74D] transition-colors whitespace-nowrap"
                      >
                        Assign as User-Annotated
                      </button>
                    </div>
                  </form>

                  {overrideSavedMsg && (
                    <p className="flex items-center gap-1.5 text-xs text-[#22C55E]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{overrideSavedMsg}</span>
                    </p>
                  )}

                  {retryError && <p className="text-xs text-[#E85D4A]">{retryError}</p>}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
