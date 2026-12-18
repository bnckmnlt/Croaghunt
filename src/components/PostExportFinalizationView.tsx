import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileText,
  Film,
  FolderOpen,
  History,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { IndexedFileRef, SessionRecord } from '../types/domain';
import type { ResolvedWindowChrome } from '../media/desktopWindowBridge';
import {
  FILE_ROLE_LABELS,
  formatByteSize,
  SESSION_PURPOSE_LABELS,
  type BundleVerificationReport,
} from '../engine/bundleManifest';
import {
  getBundleArtifactBlob,
  openLocalBundleFolder,
  reverifyIndexedSession,
  triggerLocalFileDownload,
} from '../media/localLedger';

interface PostExportFinalizationViewProps {
  record: SessionRecord;
  resolvedOs: ResolvedWindowChrome;
  diskWarning?: string | null;
  onRecordUpdated: (next: SessionRecord) => void;
  onViewInHistory: (sessionId: string) => void;
  onOpenInVerifyTab: (record: SessionRecord) => void;
  onStartNewSession: () => void;
  onBackToStep5Player: () => void;
}

function renderRoleIcon(role: IndexedFileRef['role']) {
  switch (role) {
    case 'annotated_video':
      return <Film className="h-4 w-4 text-ch-accent-text shrink-0" aria-hidden="true" />;
    case 'discrepancy_summary':
      return <ImageIcon className="h-4 w-4 text-ch-emerald-text shrink-0" aria-hidden="true" />;
    case 'dispute_message':
      return <FileText className="h-4 w-4 text-ch-amber-text shrink-0" aria-hidden="true" />;
    default:
      return <FileJson className="h-4 w-4 text-ch-accent-text shrink-0" aria-hidden="true" />;
  }
}

export function PostExportFinalizationView({
  record,
  resolvedOs,
  diskWarning,
  onRecordUpdated,
  onViewInHistory,
  onOpenInVerifyTab,
  onStartNewSession,
  onBackToStep5Player,
}: PostExportFinalizationViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [folderFeedback, setFolderFeedback] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [liveReport, setLiveReport] = useState<BundleVerificationReport | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const bundle = record.bundle;
  const counts = record.outcomeSummary?.counts;
  const discrepancyCount = record.outcomeSummary?.discrepancyCount ?? 0;

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  }

  async function handleOpenFolder() {
    const res = await openLocalBundleFolder(record, resolvedOs);
    setFolderFeedback(res.message);
  }

  async function handleDownloadFile(fileRef: IndexedFileRef) {
    const blob = await getBundleArtifactBlob(
      record.sessionId,
      fileRef.role,
      fileRef,
      bundle?.directoryHandleId
    );
    if (!blob) {
      setFolderFeedback(
        `Could not locate local bytes for ${fileRef.filename}. Use Relink Folder in History if it was moved.`
      );
      return;
    }
    triggerLocalFileDownload(blob, fileRef.filename);
  }

  async function handleDownloadAllFiles() {
    if (!bundle) return;
    for (const fileRef of bundle.files) {
      await handleDownloadFile(fileRef);
    }
  }

  async function handleVerifyBundleNow() {
    setVerifying(true);
    setVerifyError(null);
    try {
      const { updatedRecord, report } = await reverifyIndexedSession(record, {
        trigger: 'manual_history_reverify',
      });
      setLiveReport(report);
      onRecordUpdated(updatedRecord);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Bundle verification failed.');
    } finally {
      setVerifying(false);
    }
  }

  const integrityStatus = bundle?.integrityStatus ?? 'unverified';
  const isVerified = integrityStatus === 'verified';

  return (
    <div className="space-y-5">
      {/* Finalized Closure Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-ch-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ch-emerald-text">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Session Finalized &amp; Indexed</span>
            </span>
            <span aria-hidden="true" className="text-ch-border-strong">/</span>
            <span className="text-ch-secondary tabular-nums">{record.sessionId}</span>
            {record.metadata.caseReferenceId && (
              <>
                <span aria-hidden="true" className="text-ch-border-strong">/</span>
                <span className="text-ch-amber-text">
                  Ref {record.metadata.caseReferenceId}
                </span>
              </>
            )}
          </div>

          <h1 className="text-xl font-bold text-ch-ink">
            {record.metadata.name}
          </h1>

          <p className="text-xs text-ch-secondary">
            {discrepancyCount > 0
              ? `Sealed with ${discrepancyCount} documented ${
                  discrepancyCount === 1 ? 'discrepancy' : 'discrepancies'
                } and ${bundle?.files.length ?? 5} checksum-indexed local files.`
              : `Sealed with all ${counts?.matched ?? 0} cards matched and ${
                  bundle?.files.length ?? 5
                } checksum-indexed local files.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToStep5Player}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Step 5 Video Player</span>
          </button>
          <button
            type="button"
            onClick={onStartNewSession}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start New Session</span>
          </button>
        </div>
      </div>

      {/* Primary Closure Action Strip */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={verifying}
          onClick={handleVerifyBundleNow}
          className="inline-flex items-center gap-2 rounded-lg border border-ch-emerald/45 bg-ch-emerald/12 px-3.5 py-2 text-xs font-semibold text-ch-emerald-text hover:bg-ch-emerald/20 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{verifying ? 'Verifying Checksums...' : 'Verify Bundle'}</span>
        </button>

        <button
          type="button"
          onClick={handleOpenFolder}
          className="inline-flex items-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-2 text-xs font-medium text-ch-ink hover:border-ch-accent transition-colors whitespace-nowrap"
        >
          <FolderOpen className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
          <span>Open Folder</span>
        </button>

        <button
          type="button"
          onClick={() => onViewInHistory(record.sessionId)}
          className="inline-flex items-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-2 text-xs font-medium text-ch-ink hover:border-ch-accent transition-colors whitespace-nowrap"
        >
          <History className="h-3.5 w-3.5 text-ch-accent-text" aria-hidden="true" />
          <span>View in History</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenInVerifyTab(record)}
          className="inline-flex items-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-2 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-ch-emerald-text" aria-hidden="true" />
          <span>Open in Verify Tab</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadAllFiles}
          className="inline-flex items-center gap-2 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-2 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download All 5 Files</span>
        </button>
      </div>

      {/* Feedback / Warnings / Live Re-Verification Result */}
      {diskWarning && (
        <div className="flex items-start gap-2.5 rounded-lg border border-ch-amber/40 bg-ch-amber/10 px-4 py-3 text-xs text-ch-amber-text">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{diskWarning}</span>
        </div>
      )}

      {folderFeedback && (
        <div className="rounded-lg border border-ch-border bg-ch-surface px-4 py-2.5 text-xs text-ch-body">
          {folderFeedback}
        </div>
      )}

      {verifyError && (
        <div className="rounded-lg border border-ch-sac/40 bg-ch-sac/10 px-4 py-3 text-xs text-ch-sac-text">
          {verifyError}
        </div>
      )}

      {liveReport && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            liveReport.overallResult === 'passed'
              ? 'border-ch-emerald/45 bg-ch-emerald/10 text-ch-emerald-text'
              : 'border-ch-sac/45 bg-ch-sac/10 text-ch-sac-text'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {liveReport.overallResult === 'passed' ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <div>
              <p className="font-semibold">
                {liveReport.overallResult === 'passed'
                  ? `Bundle Re-Verification Passed — ${liveReport.filesMatched}/${liveReport.filesChecked} File Checksums & Ed25519 Signature Valid`
                  : `Bundle Verification Flagged Issues (${liveReport.filesMatched}/${liveReport.filesChecked} matched)`}
              </p>
              {liveReport.failureReasons.length > 0 && (
                <p className="mt-1 text-[11px]">{liveReport.failureReasons.join(' ')}</p>
              )}
            </div>
          </div>
          <span className="font-mono text-[11px] tabular-nums shrink-0">
            Checked {liveReport.auditEvent.verifiedAtUtc.slice(11, 19)} UTC
          </span>
        </div>
      )}

      {/* 4-Column Outcome & Audit Snapshot Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-ch-border border-y border-ch-border py-4 text-xs">
        <div className="pb-3 sm:pb-0 sm:pr-5">
          <p className="font-mono text-[11px] text-ch-muted">Verified Card Tally</p>
          <p className="mt-1 font-mono text-base font-bold text-ch-ink tabular-nums">
            {counts ? `${counts.matched} / ${counts.expectedTotal} Matched` : 'Recorded'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-ch-secondary tabular-nums">
            {counts
              ? `${counts.missingRemaining} Missing / ${counts.variantMismatch} Variant / ${counts.extra} Extra`
              : SESSION_PURPOSE_LABELS[record.metadata.purpose]}
          </p>
        </div>

        <div className="py-3 sm:py-0 sm:px-5">
          <p className="font-mono text-[11px] text-ch-muted">Provenance &amp; Privacy</p>
          <p className="mt-1 text-sm font-semibold text-ch-accent-text">
            {record.provenance ?? 'Imported-Video'}
          </p>
          <p className="mt-0.5 text-[11px] text-ch-secondary">
            {record.hasUnboxingPhase ? 'Unboxing Included' : 'Count-Only'} /{' '}
            {record.config.privacyBlurAndMute ? 'Privacy Blur & Mute' : 'Unmasked Audio'}
          </p>
        </div>

        <div className="py-3 sm:py-0 sm:px-5">
          <p className="font-mono text-[11px] text-ch-muted">Cryptographic Proof</p>
          <p
            className={`mt-1 font-mono text-sm font-bold ${
              isVerified ? 'text-ch-emerald-text' : 'text-ch-amber-text'
            }`}
          >
            {isVerified ? 'Ed25519 + SHA-256 Verified' : integrityStatus.toUpperCase()}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-ch-secondary">
            {bundle?.manifest.certificateFingerprint ?? 'Signed'}
          </p>
        </div>

        <div className="pt-3 sm:pt-0 sm:pl-5">
          <p className="font-mono text-[11px] text-ch-muted">Quota &amp; Transaction</p>
          <p className="mt-1 font-mono text-sm font-semibold text-ch-ink tabular-nums">
            {record.transaction?.provider === 'local_builtin'
              ? 'Server Key (0 Credits)'
              : record.transaction
                ? `${Math.abs(record.transaction.creditDelta)} Cloud Credit Used`
                : 'Local Session'}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-ch-secondary">
            {record.transaction?.planNameAtRun ?? 'Croaghunt Desktop'}
          </p>
        </div>
      </div>

      {/* Saved Local Destination Bar */}
      {bundle && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-ch-border bg-ch-well/70 px-4 py-3 text-xs">
          <div className="min-w-0">
            <p className="font-mono text-[11px] text-ch-muted">
              Saved Local Evidence Destination ({bundle.storageMode.replace(/_/g, ' ')})
            </p>
            <p className="mt-0.5 truncate font-mono text-xs text-ch-ink" title={bundle.folderLabel}>
              {bundle.folderPath || bundle.folderLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('folder-path', bundle.folderPath || bundle.folderLabel)}
            className="inline-flex items-center gap-1.5 rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-xs text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap shrink-0"
          >
            {copiedKey === 'folder-path' ? (
              <>
                <Check className="h-3.5 w-3.5 text-ch-emerald-text" aria-hidden="true" />
                <span>Copied Path</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Path</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Two-Column Detail Split: Indexed Bundle TOC + Ready-to-Send Dispute Text */}
      <div className="grid grid-cols-1 xl:grid-cols-12 items-start gap-8">
        <section className="xl:col-span-8 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-ch-ink">
              Indexed Bundle Table of Contents (SHA-256)
            </h2>
            <span className="font-mono text-[11px] text-ch-muted tabular-nums">
              {bundle?.files.length ?? 0} artifacts indexed
            </span>
          </div>

          <div className="overflow-x-auto border-y border-ch-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-ch-border font-mono text-[11px] text-ch-muted">
                <tr>
                  <th className="py-2.5 pr-3 font-medium">Artifact</th>
                  <th className="py-2.5 px-3 font-medium">Size</th>
                  <th className="py-2.5 px-3 font-medium">SHA-256 Digest</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 pl-3 text-right font-medium">File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ch-border-subtle">
                {(bundle?.files ?? []).map((f) => (
                  <tr key={f.role} className="hover:bg-ch-hover/65">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {renderRoleIcon(f.role)}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ch-ink">{f.filename}</p>
                          <p className="font-mono text-[11px] text-ch-muted">
                            {FILE_ROLE_LABELS[f.role]}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-ch-secondary tabular-nums whitespace-nowrap">
                      {formatByteSize(f.byteSize)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-ch-secondary tabular-nums">
                      <button
                        type="button"
                        onClick={() => copyText(`sha:${f.role}`, f.sha256)}
                        title={`Copy full SHA-256: ${f.sha256}`}
                        className="inline-flex items-center gap-1.5 hover:text-ch-ink"
                      >
                        <span>
                          {f.sha256.slice(0, 14)}...{f.sha256.slice(-8)}
                        </span>
                        {copiedKey === `sha:${f.role}` ? (
                          <Check className="h-3 w-3 text-ch-emerald-text" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3 opacity-60" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                      <span
                        className={
                          f.availability === 'available'
                            ? 'text-ch-emerald-text font-semibold'
                            : f.availability === 'modified'
                              ? 'text-ch-sac-text font-semibold'
                              : 'text-ch-amber-text font-semibold'
                        }
                      >
                        {f.availability === 'available'
                          ? 'Verified'
                          : f.availability === 'modified'
                            ? 'Modified'
                            : 'Missing'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(f)}
                        className="inline-flex items-center gap-1 rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-[11px] font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>Save</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Quick Dispute Copy */}
        <section className="xl:col-span-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ch-ink">Seller Dispute Copy</h2>
            {bundle?.disputeMessagePreview && (
              <button
                type="button"
                onClick={() => copyText('dispute-msg', bundle.disputeMessagePreview ?? '')}
                className="inline-flex items-center gap-1.5 rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-xs text-ch-ink hover:border-ch-accent transition-colors whitespace-nowrap"
              >
                {copiedKey === 'dispute-msg' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-ch-emerald-text" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>
            )}
          </div>
          <pre className="max-h-64 overflow-y-auto rounded-xl border border-ch-border bg-ch-well p-3.5 whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-ch-body">
            {bundle?.disputeMessagePreview ||
              'Dispute text saved in dispute-message.txt inside your local Evidence Bundle.'}
          </pre>
        </section>
      </div>
    </div>
  );
}
