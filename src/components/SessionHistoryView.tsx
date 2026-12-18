import { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDown,
  FileJson,
  FileText,
  Film,
  FolderInput,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  CardGame,
  IndexedFileRef,
  SessionPurpose,
  SessionRecord,
  SessionResolutionStatus,
} from '../types/domain';
import type { ResolvedWindowChrome } from '../media/desktopWindowBridge';
import {
  exportHistoryLedgerCsv,
  FILE_ROLE_LABELS,
  filterAndSortSessions,
  formatByteSize,
  SESSION_PURPOSE_LABELS,
  type HistorySortOption,
  type HistoryStatusFilter,
} from '../engine/bundleManifest';
import { formatTimestampMMSS } from '../media/evidenceCompositor';
import {
  getBundleArtifactBlob,
  importOrRelinkBundleFromFiles,
  openLocalBundleFolder,
  reverifyIndexedSession,
  saveLocalSession,
  triggerLocalFileDownload,
} from '../media/localLedger';
import {
  ChSegmentedControl,
  ChSelect,
  type ChSelectOption,
} from './ui/primitives';

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: HistoryStatusFilter;
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'discrepancies', label: 'Discrepancies' },
  { value: 'clean', label: 'Clean Match' },
  { value: 'drafts', label: 'Drafts' },
  { value: 'attention', label: 'Needs Attention' },
];

const GAME_FILTER_OPTIONS: ReadonlyArray<ChSelectOption<'ALL' | CardGame>> = [
  { value: 'ALL', label: 'All Games' },
  { value: 'MTG', label: 'Magic: The Gathering' },
  { value: 'POKEMON', label: 'Pokémon TCG' },
];

const PURPOSE_FILTER_OPTIONS: ReadonlyArray<ChSelectOption<'ALL' | SessionPurpose>> = [
  { value: 'ALL', label: 'All Purposes' },
  { value: 'dispute_claim', label: SESSION_PURPOSE_LABELS.dispute_claim },
  { value: 'mailday_intake', label: SESSION_PURPOSE_LABELS.mailday_intake },
  { value: 'seller_pre_ship', label: SESSION_PURPOSE_LABELS.seller_pre_ship },
  { value: 'high_value_audit', label: SESSION_PURPOSE_LABELS.high_value_audit },
  { value: 'custom', label: SESSION_PURPOSE_LABELS.custom },
];

const SORT_OPTIONS: ReadonlyArray<ChSelectOption<HistorySortOption>> = [
  { value: 'newest', label: 'Newest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'discrepancies_desc', label: 'Most Discrepancies' },
  { value: 'name_asc', label: 'Name A–Z' },
];

const RESOLUTION_OPTIONS: ReadonlyArray<{
  value: SessionResolutionStatus;
  label: string;
}> = [
  { value: 'open', label: 'Open' },
  { value: 'submitted', label: 'Dispute Submitted' },
  { value: 'resolved', label: 'Resolved' },
];

interface SessionHistoryViewProps {
  records: SessionRecord[];
  selectedSessionId: string | null;
  resolvedOs: ResolvedWindowChrome;
  headingKicker?: string;
  onSelectSessionId: (id: string | null) => void;
  onRecordsChanged: (next: SessionRecord[]) => void;
  onStartNewSession: (template?: SessionRecord) => void;
  onResumeDraft: (draft: SessionRecord) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenInVerifyTab: (record: SessionRecord) => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

function renderArtifactIcon(role: IndexedFileRef['role']) {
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

export function SessionHistoryView({
  records,
  selectedSessionId,
  resolvedOs,
  headingKicker = 'Local Evidence Ledger',
  onSelectSessionId,
  onRecordsChanged,
  onStartNewSession,
  onResumeDraft,
  onDeleteSession,
  onOpenInVerifyTab,
}: SessionHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>('all');
  const [gameFilter, setGameFilter] = useState<'ALL' | CardGame>('ALL');
  const [purposeFilter, setPurposeFilter] = useState<'ALL' | SessionPurpose>('ALL');
  const [sortBy, setSortBy] = useState<HistorySortOption>('newest');

  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [batchVerifying, setBatchVerifying] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'neutral' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);

  const selectedRecord = useMemo(
    () => records.find((r) => r.sessionId === selectedSessionId) ?? null,
    [records, selectedSessionId]
  );

  const drafts = useMemo(() => records.filter((r) => r.status === 'draft'), [records]);

  const filteredRecords = useMemo(
    () =>
      filterAndSortSessions(records, {
        search,
        statusFilter,
        gameFilter,
        purposeFilter,
        sortBy,
      }),
    [records, search, statusFilter, gameFilter, purposeFilter, sortBy]
  );

  const ledgerStats = useMemo(() => {
    const finalized = records.filter((r) => r.status === 'finalized');
    const totalBytes = finalized.reduce(
      (sum, r) => sum + (r.bundle?.files.reduce((fs, f) => fs + f.byteSize, 0) ?? 0),
      0
    );
    return {
      finalizedCount: finalized.length,
      draftCount: drafts.length,
      totalBytes,
    };
  }, [records, drafts]);

  async function handleReverifyOne(record: SessionRecord) {
    if (!record.bundle) return;
    setBusySessionId(record.sessionId);
    setBannerMessage(null);
    try {
      const { updatedRecord, report } = await reverifyIndexedSession(record, {
        trigger: 'manual_history_reverify',
      });
      const next = records.map((r) =>
        r.sessionId === updatedRecord.sessionId ? updatedRecord : r
      );
      onRecordsChanged(next);
      setBannerMessage({
        tone: report.overallResult === 'passed' ? 'success' : 'error',
        text:
          report.overallResult === 'passed'
            ? `Verified "${record.metadata.name}": ${report.filesMatched}/${report.filesChecked} file SHA-256 digests and Ed25519 signature passed.`
            : `Verification flagged "${record.metadata.name}": ${report.failureReasons[0] ?? 'Integrity mismatch detected.'}`,
      });
    } catch (err) {
      setBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Re-verification failed.',
      });
    } finally {
      setBusySessionId(null);
    }
  }

  async function handleBatchVerifyAll() {
    const finalized = records.filter((r) => r.status === 'finalized' && r.bundle);
    if (finalized.length === 0) return;
    setBatchVerifying(true);
    setBannerMessage(null);
    let passed = 0;
    let flagged = 0;
    const updatedMap = new Map<string, SessionRecord>();
    try {
      for (const rec of finalized) {
        const { updatedRecord, report } = await reverifyIndexedSession(rec, {
          trigger: 'batch_audit',
        });
        updatedMap.set(updatedRecord.sessionId, updatedRecord);
        if (report.overallResult === 'passed') passed += 1;
        else flagged += 1;
      }
      onRecordsChanged(records.map((r) => updatedMap.get(r.sessionId) ?? r));
      setBannerMessage({
        tone: flagged === 0 ? 'success' : 'error',
        text: `Batch integrity sweep finished: ${passed} passed, ${flagged} flagged across ${finalized.length} local bundles.`,
      });
    } catch (err) {
      setBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Batch audit failed.',
      });
    } finally {
      setBatchVerifying(false);
    }
  }

  async function handleOpenFolder(record: SessionRecord) {
    const res = await openLocalBundleFolder(record, resolvedOs);
    setBannerMessage({ tone: 'neutral', text: res.message });
  }

  async function handleDownloadFile(record: SessionRecord, fileRef: IndexedFileRef) {
    const blob = await getBundleArtifactBlob(
      record.sessionId,
      fileRef.role,
      fileRef,
      record.bundle?.directoryHandleId
    );
    if (!blob) {
      setBannerMessage({
        tone: 'error',
        text: `Local bytes for ${fileRef.filename} are not currently linked. Use "Relink Moved Folder" to reconnect them.`,
      });
      return;
    }
    triggerLocalFileDownload(blob, fileRef.filename);
  }

  async function handleImportOrRelinkFiles(
    fileList: FileList | null,
    targetRecord?: SessionRecord
  ) {
    if (!fileList || fileList.length === 0) return;
    setBannerMessage(null);
    try {
      const { record: imported, report } = await importOrRelinkBundleFromFiles(
        Array.from(fileList),
        targetRecord
      );
      const next = records.some((r) => r.sessionId === imported.sessionId)
        ? records.map((r) => (r.sessionId === imported.sessionId ? imported : r))
        : [imported, ...records];
      onRecordsChanged(next);
      onSelectSessionId(imported.sessionId);
      setBannerMessage({
        tone: report.overallResult === 'passed' ? 'success' : 'error',
        text:
          report.overallResult === 'passed'
            ? `${targetRecord ? 'Relinked' : 'Imported'} "${imported.metadata.name}" — ${report.filesMatched}/${report.filesChecked} files verified.`
            : `${targetRecord ? 'Relinked' : 'Imported'} "${imported.metadata.name}" with warnings: ${report.failureReasons[0] ?? 'Check audit log.'}`,
      });
    } catch (err) {
      setBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not import bundle files.',
      });
    }
  }

  function handleExportCsv() {
    const csv = exportHistoryLedgerCsv(filteredRecords);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerLocalFileDownload(blob, `croaghunt-session-history-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  async function handleUpdateResolutionOrNotes(
    record: SessionRecord,
    patch: { resolutionStatus?: SessionResolutionStatus; followUpNotes?: string }
  ) {
    const updated: SessionRecord = {
      ...record,
      ...patch,
      updatedAtUtc: new Date().toISOString(),
    };
    const next = await saveLocalSession(updated);
    onRecordsChanged(next);
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore
    }
  }

  // DETAIL VIEW
  if (selectedRecord) {
    const bundle = selectedRecord.bundle;
    const counts = selectedRecord.outcomeSummary?.counts;
    const isBusy = busySessionId === selectedRecord.sessionId;

    return (
      <div className="space-y-5">
        {/* Hidden input for Relink Moved Folder */}
        <input
          ref={relinkInputRef}
          type="file"
          multiple
          aria-label="Relink moved Evidence Bundle folder files"
          onChange={(e) => {
            void handleImportOrRelinkFiles(e.target.files, selectedRecord);
            e.target.value = '';
          }}
          className="sr-only"
        />

        {/* Detail Breadcrumb & Action Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-ch-border pb-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteId(null);
                onSelectSessionId(null);
              }}
              className="inline-flex items-center gap-1.5 font-mono text-xs text-ch-accent-text hover:text-ch-ink transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Session History</span>
            </button>
            <h1 className="text-xl font-bold text-ch-ink">{selectedRecord.metadata.name}</h1>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-ch-secondary tabular-nums">
              <span>{selectedRecord.sessionId}</span>
              {selectedRecord.metadata.caseReferenceId && (
                <>
                  <span aria-hidden="true" className="text-ch-border-strong">/</span>
                  <span className="text-ch-amber-text">
                    Ref {selectedRecord.metadata.caseReferenceId}
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-ch-border-strong">/</span>
              <span>{selectedRecord.metadata.game}</span>
              <span aria-hidden="true" className="text-ch-border-strong">/</span>
              <span>{formatShortDate(selectedRecord.finalizedAtUtc ?? selectedRecord.updatedAtUtc)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedRecord.status === 'draft' ? (
              <button
                type="button"
                onClick={() => onResumeDraft(selectedRecord)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume Draft at Step {selectedRecord.lastActiveStep}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isBusy || !bundle}
                  onClick={() => void handleReverifyOne(selectedRecord)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ch-emerald/45 bg-ch-emerald/12 px-3.5 py-1.5 text-xs font-semibold text-ch-emerald-text hover:bg-ch-emerald/20 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isBusy ? 'Verifying...' : 'Re-Verify Bundle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenFolder(selectedRecord)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-ink hover:border-ch-accent transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
                  <span>Open Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInVerifyTab(selectedRecord)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-ch-emerald-text" aria-hidden="true" />
                  <span>Open in Verify Tab</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onStartNewSession(selectedRecord)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Duplicate Setup</span>
            </button>
          </div>
        </div>

        {bannerMessage && (
          <div
            className={`rounded-lg border px-4 py-3 text-xs ${
              bannerMessage.tone === 'success'
                ? 'border-ch-emerald/40 bg-ch-emerald/10 text-ch-emerald-text'
                : bannerMessage.tone === 'error'
                  ? 'border-ch-sac/40 bg-ch-sac/10 text-ch-sac-text'
                  : 'border-ch-border bg-ch-surface text-ch-body'
            }`}
          >
            {bannerMessage.text}
          </div>
        )}

        {/* 2-Column Metadata & Proof Ledger */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
          {/* Left: Session Profile + Dispute Resolution Tracker */}
          <section className="xl:col-span-6 space-y-4">
            <h2 className="text-sm font-semibold text-ch-ink">Session Profile &amp; Resolution</h2>

            <dl className="divide-y divide-ch-border-subtle border-y border-ch-border text-xs">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Purpose</dt>
                <dd className="font-medium text-ch-ink">
                  {SESSION_PURPOSE_LABELS[selectedRecord.metadata.purpose]}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Owner / Operator</dt>
                <dd className="text-ch-ink">{selectedRecord.metadata.ownerName}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Provenance</dt>
                <dd className="font-mono text-ch-accent-text">
                  {selectedRecord.provenance ?? 'Pending Video'} /{' '}
                  {selectedRecord.hasUnboxingPhase ? 'With Unboxing' : 'Count-Only'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ch-muted">Credit Transaction</dt>
                <dd className="font-mono text-ch-body tabular-nums">
                  {selectedRecord.transaction?.provider === 'local_builtin'
                    ? 'Own Server Key (0 Credits)'
                    : selectedRecord.transaction
                      ? `${selectedRecord.transaction.creditDelta} Credit (${selectedRecord.transaction.planNameAtRun})`
                      : 'No credit consumed'}
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5">
                <dt className="text-ch-muted">Dispute Status</dt>
                <dd>
                  <ChSegmentedControl
                    value={selectedRecord.resolutionStatus}
                    onChange={(next) =>
                      void handleUpdateResolutionOrNotes(selectedRecord, {
                        resolutionStatus: next,
                      })
                    }
                    options={RESOLUTION_OPTIONS}
                    ariaLabel="Dispute resolution status"
                    size="xs"
                  />
                </dd>
              </div>
            </dl>

            {/* Editable Local Follow-Up Notes (never modifies signed certificate) */}
            <div className="space-y-1.5">
              <label
                htmlFor="detail-followup-notes"
                className="block text-xs font-medium text-ch-body"
              >
                Local Follow-Up Notes{' '}
                <span className="text-ch-muted font-normal">
                  (saved locally outside signed certificate)
                </span>
              </label>
              <textarea
                id="detail-followup-notes"
                rows={3}
                defaultValue={selectedRecord.followUpNotes ?? selectedRecord.metadata.notes ?? ''}
                onBlur={(e) =>
                  void handleUpdateResolutionOrNotes(selectedRecord, {
                    followUpNotes: e.target.value.trim() || undefined,
                  })
                }
                placeholder="Record marketplace ticket number, seller reply, or refund confirmation..."
                className="w-full rounded-lg border border-ch-border bg-ch-surface px-3 py-2 text-xs text-ch-ink placeholder:text-ch-muted focus:border-ch-accent focus:outline-none focus:ring-2 focus:ring-ch-accent/30"
              />
            </div>
          </section>

          {/* Right: Outcome Summary & Signing Proof */}
          <section className="xl:col-span-6 space-y-4">
            <h2 className="text-sm font-semibold text-ch-ink">
              Outcome Summary &amp; Cryptographic Anchors
            </h2>

            {counts && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 rounded-xl border border-ch-border bg-ch-well/70 p-3 text-center font-mono">
                <div>
                  <p className="text-[10px] text-ch-muted">Expected</p>
                  <p className="mt-0.5 text-sm font-bold text-ch-ink tabular-nums">
                    {counts.expectedTotal}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ch-muted">Matched</p>
                  <p className="mt-0.5 text-sm font-bold text-ch-emerald-text tabular-nums">
                    {counts.matched}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ch-muted">Missing</p>
                  <p className="mt-0.5 text-sm font-bold text-ch-sac-text tabular-nums">
                    {counts.missingRemaining}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ch-muted">Variant</p>
                  <p className="mt-0.5 text-sm font-bold text-ch-amber-text tabular-nums">
                    {counts.variantMismatch}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ch-muted">Extra</p>
                  <p className="mt-0.5 text-sm font-bold text-ch-accent-text tabular-nums">
                    {counts.extra}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ch-muted">Unknown</p>
                  <p className="mt-0.5 text-sm font-bold text-ch-amber-text tabular-nums">
                    {counts.unidentified}
                  </p>
                </div>
              </div>
            )}

            {selectedRecord.outcomeSummary &&
              selectedRecord.outcomeSummary.discrepancyHighlights.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] text-ch-muted">Logged Discrepancies</p>
                  <ul className="divide-y divide-ch-border-subtle border-y border-ch-border text-xs">
                    {selectedRecord.outcomeSummary.discrepancyHighlights.map((d) => (
                      <li
                        key={`${d.revealIndex}-${d.timestampMs}`}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <span className="truncate text-ch-ink">
                          <span className="mr-2 font-mono text-ch-muted tabular-nums">
                            [{formatTimestampMMSS(d.timestampMs)}] #{d.revealIndex}
                          </span>
                          {d.cardName}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-ch-amber-text whitespace-nowrap">
                          {d.outcome}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

            {bundle && (
              <dl className="divide-y divide-ch-border-subtle border-y border-ch-border font-mono text-[11px]">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-ch-muted">Bundle Folder</dt>
                  <dd className="truncate text-ch-ink" title={bundle.folderPath || bundle.folderLabel}>
                    {bundle.folderPath || bundle.folderLabel}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-ch-muted">Ed25519 Fingerprint</dt>
                  <dd className="truncate text-ch-emerald-text">
                    {bundle.manifest.certificateFingerprint}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-ch-muted">Raw Video SHA-256</dt>
                  <dd className="truncate text-ch-secondary tabular-nums">
                    {bundle.manifest.rawVideoSha256}
                  </dd>
                </div>
              </dl>
            )}
          </section>
        </div>

        {/* Indexed Bundle Files & Relink Recovery */}
        {bundle && (
          <section className="space-y-3 border-t border-ch-border pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ch-ink">
                  Bundle Manifest &amp; Local File References
                </h2>
                <p className="text-xs text-ch-muted">
                  Integrity Status:{' '}
                  <span
                    className={`font-mono font-semibold ${
                      bundle.integrityStatus === 'verified'
                        ? 'text-ch-emerald-text'
                        : bundle.integrityStatus === 'tampered'
                          ? 'text-ch-sac-text'
                          : 'text-ch-amber-text'
                    }`}
                  >
                    {bundle.integrityStatus.replace(/_/g, ' ').toUpperCase()}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => relinkInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
              >
                <FolderInput className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
                <span>Relink Moved Folder / Files</span>
              </button>
            </div>

            <div className="overflow-x-auto border-y border-ch-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-ch-border font-mono text-[11px] text-ch-muted">
                  <tr>
                    <th className="py-2.5 pr-3 font-medium">Artifact</th>
                    <th className="py-2.5 px-3 font-medium">Size</th>
                    <th className="py-2.5 px-3 font-medium">SHA-256</th>
                    <th className="py-2.5 px-3 font-medium">State</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ch-border-subtle">
                  {bundle.files.map((f) => (
                    <tr key={f.role} className="hover:bg-ch-hover/65">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          {renderArtifactIcon(f.role)}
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
                          onClick={() => void copyValue(`det:${f.role}`, f.sha256)}
                          className="inline-flex items-center gap-1 hover:text-ch-ink"
                        >
                          <span>
                            {f.sha256.slice(0, 14)}...{f.sha256.slice(-8)}
                          </span>
                          {copiedKey === `det:${f.role}` ? (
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
                          {f.availability}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleDownloadFile(selectedRecord, f)}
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
        )}

        {/* Verification Audit History */}
        <section className="space-y-3 border-t border-ch-border pt-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ch-ink">Verification Audit Log</h2>
            <span className="font-mono text-[11px] text-ch-muted tabular-nums">
              {selectedRecord.verificationHistory.length} checks recorded
            </span>
          </div>

          {selectedRecord.verificationHistory.length === 0 ? (
            <p className="text-xs text-ch-muted">
              No verification checks recorded yet for this draft.
            </p>
          ) : (
            <ul className="divide-y divide-ch-border-subtle border-y border-ch-border text-xs font-mono">
              {selectedRecord.verificationHistory.map((ev) => (
                <li
                  key={ev.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    {ev.overallResult === 'passed' ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-ch-emerald-text shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertOctagon
                        className="h-3.5 w-3.5 text-ch-sac-text shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={
                        ev.overallResult === 'passed'
                          ? 'font-semibold text-ch-emerald-text'
                          : 'font-semibold text-ch-sac-text'
                      }
                    >
                      {ev.overallResult.toUpperCase()}
                    </span>
                    <span className="text-ch-secondary">
                      {ev.filesMatched}/{ev.filesChecked} files / Ed25519{' '}
                      {ev.signatureValid ? 'Valid' : 'Invalid'}
                    </span>
                    <span className="text-ch-muted">({ev.trigger.replace(/_/g, ' ')})</span>
                  </div>
                  <span className="text-ch-muted tabular-nums">
                    {formatShortDate(ev.verifiedAtUtc)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {/* Safe Delete Index Entry Control */}
          <div className="flex items-center justify-end pt-3">
            {confirmDeleteId === selectedRecord.sessionId ? (
              <div className="inline-flex items-center gap-2 text-xs">
                <span className="text-ch-secondary">
                  Remove from local History index? (Your downloaded files stay on disk.)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteSession(selectedRecord.sessionId);
                    onSelectSessionId(null);
                    setConfirmDeleteId(null);
                  }}
                  className="rounded-md bg-ch-sac px-3 py-1 font-semibold text-white hover:opacity-90"
                >
                  Confirm Remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded-md border border-ch-border px-2.5 py-1 text-ch-body hover:text-ch-ink"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedRecord.sessionId)}
                className="inline-flex items-center gap-1.5 text-xs text-ch-muted hover:text-ch-sac-text transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove Entry from History</span>
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  // LIST VIEW (SESSION HUB / HISTORY LEDGER)
  return (
    <div className="space-y-5">
      {/* Hidden multi-file picker for Import External Bundle Folder */}
      <input
        ref={importInputRef}
        type="file"
        multiple
        aria-label="Import existing Evidence Bundle files"
        onChange={(e) => {
          void handleImportOrRelinkFiles(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Top Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-ch-border pb-3.5">
        <div>
          <p className="font-mono text-xs text-ch-amber-text">{headingKicker}</p>
          <h1 className="mt-0.5 text-xl font-bold text-ch-ink">
            Session History &amp; Evidence Bundles
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono text-xs text-ch-secondary tabular-nums">
            <span>{ledgerStats.finalizedCount} finalized</span>
            <span aria-hidden="true" className="text-ch-border-strong">/</span>
            <span>{ledgerStats.draftCount} drafts</span>
            <span aria-hidden="true" className="text-ch-border-strong">/</span>
            <span>{formatByteSize(ledgerStats.totalBytes)} indexed locally</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
          >
            <FolderInput className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
            <span>Import Bundle</span>
          </button>

          {ledgerStats.finalizedCount > 0 && (
            <>
              <button
                type="button"
                disabled={batchVerifying}
                onClick={() => void handleBatchVerifyAll()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-emerald hover:text-ch-ink disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-ch-emerald-text ${batchVerifying ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{batchVerifying ? 'Auditing...' : 'Verify All'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onStartNewSession()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start New Session</span>
          </button>
        </div>
      </div>

      {bannerMessage && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            bannerMessage.tone === 'success'
              ? 'border-ch-emerald/40 bg-ch-emerald/10 text-ch-emerald-text'
              : bannerMessage.tone === 'error'
                ? 'border-ch-sac/40 bg-ch-sac/10 text-ch-sac-text'
                : 'border-ch-border bg-ch-surface text-ch-body'
          }`}
        >
          {bannerMessage.text}
        </div>
      )}

      {/* Active Drafts Quick-Resume Strip */}
      {drafts.length > 0 && (
        <section className="rounded-xl border border-ch-amber/40 bg-ch-amber/8 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs font-semibold text-ch-amber-text">
              Active Drafts Ready to Resume
            </h2>
            <span className="font-mono text-[11px] text-ch-muted tabular-nums">
              {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}
            </span>
          </div>
          <div className="divide-y divide-ch-amber/20">
            {drafts.map((draft) => (
              <div
                key={draft.sessionId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ch-ink">
                    {draft.metadata.name}
                  </p>
                  <p className="font-mono text-[11px] text-ch-secondary">
                    Step {draft.lastActiveStep} of 5 / {draft.metadata.game}
                    {draft.metadata.caseReferenceId ? ` / Ref ${draft.metadata.caseReferenceId}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResumeDraft(draft)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-ch-amber px-3 py-1 text-xs font-semibold text-[#161005] hover:opacity-95 transition-opacity whitespace-nowrap"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(draft.sessionId)}
                    aria-label={`Discard draft ${draft.metadata.name}`}
                    className="rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-xs text-ch-secondary hover:border-ch-sac hover:text-ch-sac-text transition-colors"
                  >
                    Discard
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ch-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search past sessions"
            placeholder="Search session name, order ref, card name, or notes..."
            className="w-full rounded-lg border border-ch-border bg-ch-surface py-1.5 pl-9 pr-3 text-xs text-ch-ink placeholder:text-ch-muted focus:border-ch-accent focus:outline-none focus:ring-2 focus:ring-ch-accent/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ChSegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_FILTER_OPTIONS}
            ariaLabel="Filter sessions by outcome"
            size="xs"
          />
          <ChSelect
            ariaLabel="Filter by card game"
            value={gameFilter}
            onChange={setGameFilter}
            options={GAME_FILTER_OPTIONS}
            size="sm"
            mono={false}
          />
          <ChSelect
            ariaLabel="Filter by session purpose"
            value={purposeFilter}
            onChange={setPurposeFilter}
            options={PURPOSE_FILTER_OPTIONS}
            size="sm"
            mono={false}
          />
          <ChSelect
            ariaLabel="Sort sessions"
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
            size="sm"
            mono={false}
          />
        </div>
      </div>

      {/* High-Density Session Ledger Table */}
      {records.length === 0 ? (
        <div className="border-y border-ch-border py-14 text-center space-y-3">
          <p className="text-sm font-semibold text-ch-ink">No verification sessions indexed yet</p>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-ch-muted">
            Completed Verification Sessions and their local Evidence Bundles appear here
            automatically with SHA-256 checksums, transaction logs, and 1-click re-verification.
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onStartNewSession()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ch-accent px-4 py-2 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Start Your First Session</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3.5 py-2 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors"
            >
              <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import Existing Bundle</span>
            </button>
          </div>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="border-y border-ch-border py-10 text-center text-xs text-ch-muted">
          No sessions match your current search or filter criteria.
        </div>
      ) : (
        <div className="overflow-x-auto border-y border-ch-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-ch-border font-mono text-[11px] text-ch-muted">
              <tr>
                <th className="py-2.5 pr-3 font-medium">Session &amp; Reference</th>
                <th className="py-2.5 px-3 font-medium">Timestamp</th>
                <th className="py-2.5 px-3 font-medium">Outcome</th>
                <th className="py-2.5 px-3 font-medium">Integrity</th>
                <th className="py-2.5 px-3 font-medium">Quota</th>
                <th className="py-2.5 pl-3 text-right font-medium">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ch-border-subtle">
              {filteredRecords.map((rec) => {
                const counts = rec.outcomeSummary?.counts;
                const disc = rec.outcomeSummary?.discrepancyCount ?? 0;
                const integ = rec.bundle?.integrityStatus;
                const isBusy = busySessionId === rec.sessionId;

                return (
                  <tr key={rec.sessionId} className="hover:bg-ch-hover/65">
                    <td className="py-3 pr-3 max-w-[280px]">
                      <button
                        type="button"
                        onClick={() => onSelectSessionId(rec.sessionId)}
                        className="text-left group"
                      >
                        <p className="truncate font-semibold text-ch-ink group-hover:text-ch-accent-text transition-colors">
                          {rec.metadata.name}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-ch-muted">
                          {rec.metadata.caseReferenceId
                            ? `Ref ${rec.metadata.caseReferenceId} / `
                            : ''}
                          {rec.metadata.game} / {rec.metadata.ownerName}
                        </p>
                      </button>
                    </td>

                    <td className="py-3 px-3 font-mono text-[11px] text-ch-secondary tabular-nums whitespace-nowrap">
                      <p>{formatShortDate(rec.finalizedAtUtc ?? rec.updatedAtUtc)}</p>
                      <p className="text-ch-muted">
                        {rec.status === 'finalized'
                          ? `Finalized / ${rec.resolutionStatus}`
                          : `Draft (Step ${rec.lastActiveStep})`}
                      </p>
                    </td>

                    <td className="py-3 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                      {rec.status === 'draft' || !counts ? (
                        <span className="text-ch-muted">In Progress</span>
                      ) : disc > 0 ? (
                        <span className="font-semibold text-ch-amber-text">
                          {counts.matched}/{counts.expectedTotal} Matched / {disc} Flagged
                        </span>
                      ) : (
                        <span className="font-semibold text-ch-emerald-text">
                          {counts.matched}/{counts.expectedTotal} Clean Match
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                      {!rec.bundle ? (
                        <span className="text-ch-muted">Not Exported</span>
                      ) : integ === 'verified' ? (
                        <span className="font-semibold text-ch-emerald-text">
                          Verified ({rec.bundle.files.length}/{rec.bundle.files.length})
                        </span>
                      ) : integ === 'tampered' ? (
                        <span className="font-semibold text-ch-sac-text">Tampered</span>
                      ) : (
                        <span className="font-semibold text-ch-amber-text">Missing Files</span>
                      )}
                    </td>

                    <td className="py-3 px-3 font-mono text-[11px] text-ch-secondary tabular-nums whitespace-nowrap">
                      {rec.transaction?.provider === 'local_builtin'
                        ? 'Server Key'
                        : rec.transaction
                          ? `${rec.transaction.creditDelta} Credit`
                          : '—'}
                    </td>

                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {rec.status === 'draft' ? (
                          <button
                            type="button"
                            onClick={() => onResumeDraft(rec)}
                            className="rounded-md bg-ch-amber px-2.5 py-1 text-[11px] font-semibold text-[#161005] hover:opacity-95"
                          >
                            Resume
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectSessionId(rec.sessionId)}
                              className="rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-[11px] font-medium text-ch-ink hover:border-ch-accent transition-colors"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReverifyOne(rec)}
                              aria-label={`Re-verify bundle for ${rec.metadata.name}`}
                              className="rounded-md border border-ch-border bg-ch-surface px-2.5 py-1 text-[11px] font-medium text-ch-emerald-text hover:border-ch-emerald disabled:opacity-50 transition-colors"
                            >
                              {isBusy ? '...' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenFolder(rec)}
                              aria-label={`Open folder for ${rec.metadata.name}`}
                              className="rounded-md border border-ch-border bg-ch-surface p-1 text-ch-secondary hover:border-ch-accent hover:text-ch-ink transition-colors"
                            >
                              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
