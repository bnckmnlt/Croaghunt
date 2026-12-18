import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Coins,
  FolderOpen,
  History,
  Play,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  AuthSessionState,
  CardGame,
  CreditAccountState,
  SessionConfigSnapshot,
  SessionMetadata,
  SessionPurpose,
  SessionRecord,
} from '../types/domain';
import type { CroaghuntPreferences, PeelSensitivityPreset } from '../types/preferences';
import type { ResolvedWindowChrome } from '../media/desktopWindowBridge';
import {
  buildBundleFolderName,
  buildDefaultSessionName,
  getDefaultOsOutputRootHint,
  joinCrossPlatformPath,
  SESSION_PURPOSE_LABELS,
  validateSessionOnboarding,
} from '../engine/bundleManifest';
import {
  getStorageCapabilityLabel,
  pickLocalOutputFolder,
} from '../media/localLedger';
import { SESSION_STEPS } from './StepStepper';
import {
  ChSegmentedControl,
  ChSelect,
  ChSwitch,
  type ChSelectOption,
} from './ui/primitives';

const PURPOSE_OPTIONS: ReadonlyArray<ChSelectOption<SessionPurpose>> = [
  { value: 'dispute_claim', label: SESSION_PURPOSE_LABELS.dispute_claim },
  { value: 'mailday_intake', label: SESSION_PURPOSE_LABELS.mailday_intake },
  { value: 'seller_pre_ship', label: SESSION_PURPOSE_LABELS.seller_pre_ship },
  { value: 'high_value_audit', label: SESSION_PURPOSE_LABELS.high_value_audit },
  { value: 'custom', label: SESSION_PURPOSE_LABELS.custom },
];

const GAME_OPTIONS = [
  { value: 'MTG' as const, label: 'Magic: The Gathering' },
  { value: 'POKEMON' as const, label: 'Pokémon TCG' },
];

const SENSITIVITY_OPTIONS: ReadonlyArray<{
  value: PeelSensitivityPreset;
  label: string;
}> = [
  { value: 'standard', label: 'Standard' },
  { value: 'sensitive', label: 'Sensitive' },
  { value: 'strict', label: 'Strict' },
];

interface SessionOnboardingViewProps {
  sessionIdPreview: string;
  preferences: CroaghuntPreferences;
  resolvedOs: ResolvedWindowChrome;
  account: CreditAccountState | null;
  authSession: AuthSessionState | null;
  activeDrafts: SessionRecord[];
  historyCount: number;
  templateSeed?: SessionRecord | null;
  onBeginSession: (params: {
    metadata: SessionMetadata;
    config: SessionConfigSnapshot;
    outputDirectoryHandleId?: string;
    saveAsDefaults: boolean;
  }) => void;
  onResumeDraft: (draft: SessionRecord) => void;
  onOpenHistory: () => void;
  onOpenCreditsModal: () => void;
  onDismissWalkthroughForever: () => void;
}

export function SessionOnboardingView({
  sessionIdPreview,
  preferences,
  resolvedOs,
  account,
  authSession,
  activeDrafts,
  historyCount,
  templateSeed,
  onBeginSession,
  onResumeDraft,
  onOpenHistory,
  onOpenCreditsModal,
  onDismissWalkthroughForever,
}: SessionOnboardingViewProps) {
  const initialGame: CardGame = templateSeed?.metadata.game ?? preferences.defaultGame;
  const defaultOwner =
    templateSeed?.metadata.ownerName ||
    authSession?.displayName ||
    authSession?.accountEmail ||
    account?.accountEmail ||
    'Local Collector';

  const [game, setGame] = useState<CardGame>(initialGame);
  const [purpose, setPurpose] = useState<SessionPurpose>(
    templateSeed?.metadata.purpose ?? 'dispute_claim'
  );
  const [caseReferenceId, setCaseReferenceId] = useState<string>('');
  const [nameTouched, setNameTouched] = useState<boolean>(false);
  const [sessionName, setSessionName] = useState<string>(() =>
    templateSeed
      ? `${templateSeed.metadata.name} (Copy)`
      : buildDefaultSessionName(initialGame)
  );
  const [ownerName, setOwnerName] = useState<string>(defaultOwner);
  const [notes, setNotes] = useState<string>(templateSeed?.metadata.notes ?? '');

  const [outputLabel, setOutputLabel] = useState<string>(
    templateSeed?.config.outputDirectoryLabel ||
      preferences.defaultOutputFolderLabel ||
      getDefaultOsOutputRootHint(resolvedOs)
  );
  const [outputPath, setOutputPath] = useState<string | undefined>(
    templateSeed?.config.outputDirectoryPath ?? preferences.defaultOutputFolderPath
  );
  const [storageMode, setStorageMode] = useState<
    'tauri_native' | 'fs_access_handle' | 'browser_vault'
  >(templateSeed?.config.outputStorageMode ?? 'browser_vault');
  const [outputHandleId, setOutputHandleId] = useState<string | undefined>(undefined);
  const [pickerNotice, setPickerNotice] = useState<string | null>(null);

  const [privacyBlurAndMute, setPrivacyBlurAndMute] = useState<boolean>(
    templateSeed?.config.privacyBlurAndMute ?? preferences.defaultPrivacyBlurAndMute
  );
  const [peelSensitivity, setPeelSensitivity] = useState<PeelSensitivityPreset>(
    templateSeed?.config.peelSensitivity ?? preferences.peelSensitivity
  );
  const [includeBundleManifest, setIncludeBundleManifest] = useState<boolean>(
    templateSeed?.config.includeBundleManifest ?? true
  );
  const [retainRawVideoLink, setRetainRawVideoLink] = useState<boolean>(
    templateSeed?.config.retainRawVideoLink ?? true
  );
  const [saveAsDefaults, setSaveAsDefaults] = useState<boolean>(false);

  const [showWalkthrough, setShowWalkthrough] = useState<boolean>(
    preferences.showSessionWalkthrough && historyCount === 0
  );
  const [validationErrors, setValidationErrors] = useState<
    Partial<Record<'name' | 'ownerName' | 'caseReferenceId' | 'notes', string>>
  >({});

  const folderNamePreview = useMemo(
    () =>
      buildBundleFolderName({
        sessionId: sessionIdPreview,
        caseReferenceId,
      }),
    [sessionIdPreview, caseReferenceId]
  );

  const fullDestinationPreview = useMemo(() => {
    const base = outputPath || outputLabel || getDefaultOsOutputRootHint(resolvedOs);
    return joinCrossPlatformPath(base, folderNamePreview, resolvedOs);
  }, [outputPath, outputLabel, folderNamePreview, resolvedOs]);

  const storageCapability = useMemo(() => getStorageCapabilityLabel(resolvedOs), [resolvedOs]);

  const isUnmeteredOwnKey = authSession?.provider === 'local_builtin';
  const creditsRemaining = account?.creditsRemaining ?? 3;
  const latestDraft = activeDrafts[0] ?? null;

  function handleCaseRefChange(next: string) {
    setCaseReferenceId(next);
    if (!nameTouched) {
      setSessionName(buildDefaultSessionName(game, next));
    }
  }

  function handleGameChange(next: CardGame) {
    setGame(next);
    if (!nameTouched) {
      setSessionName(buildDefaultSessionName(next, caseReferenceId));
    }
  }

  async function handleChooseOutputFolder() {
    setPickerNotice(null);
    const picked = await pickLocalOutputFolder(resolvedOs);
    if (picked.cancelled) return;
    setOutputLabel(picked.label);
    setOutputPath(picked.path);
    setStorageMode(picked.storageMode);
    setOutputHandleId(picked.directoryHandleId);
    if (picked.note) {
      setPickerNotice(picked.note);
    }
  }

  function buildConfigSnapshot(): SessionConfigSnapshot {
    return {
      outputDirectoryLabel: outputLabel,
      outputDirectoryPath: outputPath,
      outputStorageMode: storageMode,
      privacyBlurAndMute,
      peelSensitivity,
      includeBundleManifest,
      retainRawVideoLink,
    };
  }

  function handleSubmit() {
    const result = validateSessionOnboarding({
      name: sessionName,
      purpose,
      caseReferenceId,
      ownerName,
      game,
      notes,
      tags: templateSeed?.metadata.tags ?? [],
    });

    if (!result.valid) {
      setValidationErrors(result.errors);
      return;
    }

    setValidationErrors({});
    onBeginSession({
      metadata: result.sanitized,
      config: buildConfigSnapshot(),
      outputDirectoryHandleId: outputHandleId,
      saveAsDefaults,
    });
  }

  function handleQuickStart() {
    const autoName = buildDefaultSessionName(game, caseReferenceId);
    const fallbackOwner = ownerName.trim() || defaultOwner;
    const result = validateSessionOnboarding({
      name: sessionName.trim().length >= 3 ? sessionName : autoName,
      purpose,
      caseReferenceId,
      ownerName: fallbackOwner,
      game,
      notes,
      tags: [],
    });
    onBeginSession({
      metadata: result.sanitized,
      config: buildConfigSnapshot(),
      outputDirectoryHandleId: outputHandleId,
      saveAsDefaults: false,
    });
  }

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-ch-border pb-3.5">
        <div>
          <p className="font-mono text-xs text-ch-amber-text">00 / Session Initialization</p>
          <h1 className="mt-0.5 text-xl font-bold text-ch-ink">
            Configure Verification Session
          </h1>
          <p className="mt-0.5 max-w-[68ch] text-xs text-ch-secondary">
            Label this audit, confirm your local Evidence Bundle folder, and review capture settings
            before loading your Order Source in Step 1.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {historyCount > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-body hover:border-ch-accent hover:text-ch-ink transition-colors whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5 text-ch-accent-text" aria-hidden="true" />
              <span>Session History ({historyCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleQuickStart}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ch-accent/45 bg-ch-accent/12 px-3 py-1.5 text-xs font-semibold text-ch-accent-text hover:bg-ch-accent/20 transition-colors whitespace-nowrap"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quick Start with Defaults</span>
          </button>
        </div>
      </div>

      {/* Conditional Active Draft Resume Strip */}
      {latestDraft && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-ch-amber/40 bg-ch-amber/10 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ch-amber-text">
              In-Progress Draft Available
            </p>
            <p className="mt-0.5 truncate text-xs text-ch-body">
              <span className="font-semibold text-ch-ink">{latestDraft.metadata.name}</span>
              {latestDraft.metadata.caseReferenceId && (
                <span className="ml-2 font-mono text-ch-secondary">
                  Ref {latestDraft.metadata.caseReferenceId}
                </span>
              )}
              <span className="ml-2 font-mono text-ch-muted">
                / Paused at Step {latestDraft.lastActiveStep}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onResumeDraft(latestDraft)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ch-amber px-3.5 py-1.5 text-xs font-semibold text-[#161005] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Resume Draft at Step {latestDraft.lastActiveStep}</span>
          </button>
        </div>
      )}

      {/* Optional First-Run Walkthrough Panel */}
      {showWalkthrough && (
        <section className="rounded-xl border border-ch-border bg-ch-surface/85 px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-ch-accent-text" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ch-ink">
                How a Local-First Croaghunt Audit Works
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowWalkthrough(false);
                  onDismissWalkthroughForever();
                }}
                className="text-ch-muted hover:text-ch-ink underline underline-offset-4 whitespace-nowrap"
              >
                Don&apos;t show again
              </button>
              <button
                type="button"
                onClick={() => setShowWalkthrough(false)}
                className="text-ch-secondary hover:text-ch-ink whitespace-nowrap"
              >
                Hide
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-ch-border pt-3 text-xs">
            <div>
              <p className="font-mono text-[11px] font-semibold text-ch-amber-text">
                1. Local Media Privacy
              </p>
              <p className="mt-1 leading-relaxed text-ch-secondary">
                Raw unboxing videos never leave your machine. Only de-skewed card crops and redacted
                order text are sent for identification.
              </p>
            </div>
            <div>
              <p className="font-mono text-[11px] font-semibold text-ch-accent-text">
                2. Sealed Evidence &amp; Manifest
              </p>
              <p className="mt-1 leading-relaxed text-ch-secondary">
                Step 5 exports 4 dispute files plus a SHA-256 indexed{' '}
                <span className="font-mono text-ch-ink">bundle-manifest.json</span> and Ed25519
                certificate so nothing gets orphaned on disk.
              </p>
            </div>
            <div>
              <p className="font-mono text-[11px] font-semibold text-ch-emerald-text">
                3. Instant Re-Verification
              </p>
              <p className="mt-1 leading-relaxed text-ch-secondary">
                Every finalized session is logged in local History for 1-click checksum checks,
                folder opening, and dispute resolution tracking.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Column Open Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 items-start gap-8">
        {/* LEFT (7 cols): Metadata + Output + Evidence Settings */}
        <section className="xl:col-span-7 space-y-6">
          {/* Session Identity & Metadata */}
          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-2 border-b border-ch-border pb-2">
              <h2 className="text-sm font-semibold text-ch-ink">Session Metadata</h2>
              <span className="font-mono text-[11px] text-ch-muted">
                ID {sessionIdPreview}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="onboard-session-name"
                  className="block text-xs font-medium text-ch-body"
                >
                  Session Name
                </label>
                <input
                  id="onboard-session-name"
                  type="text"
                  value={sessionName}
                  onChange={(e) => {
                    setNameTouched(true);
                    setSessionName(e.target.value);
                  }}
                  placeholder="e.g. TCGplayer EmeraldCitySingles Mailday"
                  className="w-full rounded-lg border border-ch-border bg-ch-surface px-3 py-2 text-xs text-ch-ink placeholder:text-ch-muted focus:border-ch-accent focus:outline-none focus:ring-2 focus:ring-ch-accent/30"
                />
                {validationErrors.name && (
                  <p className="text-[11px] text-ch-sac-text">{validationErrors.name}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="onboard-case-ref"
                  className="block text-xs font-medium text-ch-body"
                >
                  Case or Order Reference ID{' '}
                  <span className="text-ch-muted font-normal">(optional)</span>
                </label>
                <input
                  id="onboard-case-ref"
                  type="text"
                  value={caseReferenceId}
                  onChange={(e) => handleCaseRefChange(e.target.value)}
                  placeholder="e.g. TCG-2026-48192"
                  className="w-full rounded-lg border border-ch-border bg-ch-surface px-3 py-2 font-mono text-xs text-ch-ink placeholder:text-ch-muted focus:border-ch-accent focus:outline-none focus:ring-2 focus:ring-ch-accent/30"
                />
                {validationErrors.caseReferenceId && (
                  <p className="text-[11px] text-ch-sac-text">
                    {validationErrors.caseReferenceId}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="onboard-owner"
                  className="block text-xs font-medium text-ch-body"
                >
                  Owner / Operator
                </label>
                <input
                  id="onboard-owner"
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Collector name or handle"
                  className="w-full rounded-lg border border-ch-border bg-ch-surface px-3 py-2 text-xs text-ch-ink placeholder:text-ch-muted focus:border-ch-accent focus:outline-none focus:ring-2 focus:ring-ch-accent/30"
                />
                {validationErrors.ownerName && (
                  <p className="text-[11px] text-ch-sac-text">{validationErrors.ownerName}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="onboard-purpose"
                  className="block text-xs font-medium text-ch-body"
                >
                  Session Purpose
                </label>
                <ChSelect
                  id="onboard-purpose"
                  ariaLabel="Session Purpose"
                  value={purpose}
                  onChange={setPurpose}
                  options={PURPOSE_OPTIONS}
                  mono={false}
                  className="w-full py-2"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ch-body">Card Game Catalog</span>
                <ChSegmentedControl
                  value={game}
                  onChange={handleGameChange}
                  options={GAME_OPTIONS}
                  ariaLabel="Card game catalog for this session"
                  className="w-full justify-between"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="onboard-notes"
                  className="block text-xs font-medium text-ch-body"
                >
                  Audit Notes <span className="text-ch-muted font-normal">(optional)</span>
                </label>
                <textarea
                  id="onboard-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Seller handle, outer envelope condition, tracking number, or claim context..."
                  className="w-full rounded-lg border border-ch-border bg-ch-surface px-3 py-2 text-xs text-ch-ink placeholder:text-ch-muted focus:border-ch-accent focus:outline-none focus:ring-2 focus:ring-ch-accent/30"
                />
                {validationErrors.notes && (
                  <p className="text-[11px] text-ch-sac-text">{validationErrors.notes}</p>
                )}
              </div>
            </div>
          </div>

          {/* Local Output & Evidence Settings */}
          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-2 border-b border-ch-border pb-2">
              <h2 className="text-sm font-semibold text-ch-ink">
                Local Output Folder &amp; Evidence Settings
              </h2>
              <span className="font-mono text-[11px] text-ch-accent-text">
                {storageCapability}
              </span>
            </div>

            {/* Output Location Picker */}
            <div className="rounded-xl border border-ch-border bg-ch-well/70 p-3.5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ch-ink">Bundle Output Destination</p>
                  <p
                    className="mt-0.5 truncate font-mono text-[11px] text-ch-secondary"
                    title={fullDestinationPreview}
                  >
                    {fullDestinationPreview}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleChooseOutputFolder}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ch-border bg-ch-surface px-3 py-1.5 text-xs font-medium text-ch-ink hover:border-ch-accent transition-colors whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-ch-amber-text" aria-hidden="true" />
                  <span>Choose Local Folder</span>
                </button>
              </div>
              {pickerNotice && (
                <p className="text-[11px] text-ch-amber-text">{pickerNotice}</p>
              )}
            </div>

            {/* Evidence Switches & Peel Sensitivity */}
            <div className="divide-y divide-ch-border-subtle border-y border-ch-border text-xs">
              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ch-ink">
                    Mute audio &amp; blur shipping label post-unboxing
                  </p>
                  <p className="text-[11px] text-ch-muted">
                    Applied by default during Step 5 1080p Evidence Bundle rendering.
                  </p>
                </div>
                <ChSwitch
                  checked={privacyBlurAndMute}
                  onChange={setPrivacyBlurAndMute}
                  ariaLabel="Mute audio and blur shipping label post-unboxing"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ch-ink">
                    Seal bundle-manifest.json checksum index
                  </p>
                  <p className="text-[11px] text-ch-muted">
                    Hashes every exported file with SHA-256 for instant re-verification in History.
                  </p>
                </div>
                <ChSwitch
                  checked={includeBundleManifest}
                  onChange={setIncludeBundleManifest}
                  ariaLabel="Seal bundle-manifest.json checksum index"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ch-ink">
                    Keep local raw video reference linked
                  </p>
                  <p className="text-[11px] text-ch-muted">
                    Enables 1-click SHA-256 video re-verification later without re-selecting the file.
                  </p>
                </div>
                <ChSwitch
                  checked={retainRawVideoLink}
                  onChange={setRetainRawVideoLink}
                  ariaLabel="Keep local raw video reference linked"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-ch-ink">Peel-Trajectory Sensitivity</p>
                  <p className="text-[11px] text-ch-muted">
                    Controls how strictly Step 2 filters hand jitter vs subtle card peels.
                  </p>
                </div>
                <ChSegmentedControl
                  value={peelSensitivity}
                  onChange={setPeelSensitivity}
                  options={SENSITIVITY_OPTIONS}
                  ariaLabel="Peel trajectory sensitivity"
                  size="xs"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-ch-body">
                    Save output folder &amp; capture preferences as default
                  </p>
                </div>
                <ChSwitch
                  checked={saveAsDefaults}
                  onChange={setSaveAsDefaults}
                  ariaLabel="Save output folder and capture preferences as default"
                />
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT (5 cols): Step Overview + Readiness Checklist + Quota Check */}
        <aside className="xl:col-span-5 xl:border-l xl:border-ch-border xl:pl-8 space-y-6">
          {/* 5-Step Pipeline Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-ch-border pb-2">
              <h2 className="text-sm font-semibold text-ch-ink">Steps Ahead</h2>
              {!showWalkthrough && (
                <button
                  type="button"
                  onClick={() => setShowWalkthrough(true)}
                  className="text-[11px] font-medium text-ch-accent-text hover:text-ch-ink underline underline-offset-4"
                >
                  Show walkthrough
                </button>
              )}
            </div>

            <ol className="space-y-2.5">
              {SESSION_STEPS.map((s) => (
                <li key={s.step} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-ch-border bg-ch-surface font-mono text-[11px] font-semibold text-ch-amber-text tabular-nums">
                    {s.step}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ch-ink">{s.label}</p>
                    <p className="text-[11px] text-ch-secondary">{s.description}</p>
                  </div>
                </li>
              ))}
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-ch-emerald/45 bg-ch-emerald/15 font-mono text-[11px] font-semibold text-ch-emerald-text">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ch-ink">
                    Finalize, Index &amp; Verify
                  </p>
                  <p className="text-[11px] text-ch-secondary">
                    Seal checksums, confirm saved folder, and archive into Session History.
                  </p>
                </div>
              </li>
            </ol>
          </div>

          {/* Pre-Flight Readiness Checklist */}
          <div className="space-y-3 border-t border-ch-border pt-5">
            <h2 className="text-sm font-semibold text-ch-ink">What to Have Ready</h2>
            <ul className="space-y-2 text-xs text-ch-secondary">
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 text-ch-emerald-text shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Order confirmation screenshots, packing slip PDF, or CSV/text card list (you can
                  redact personal addresses in Step 1).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 text-ch-emerald-text shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Single continuous unboxing &amp; card-peel video (
                  <span className="font-mono text-ch-ink">.mp4</span>,{' '}
                  <span className="font-mono text-ch-ink">.mov</span>,{' '}
                  <span className="font-mono text-ch-ink">.webm</span>) or a top-down webcam ready
                  to record live.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 text-ch-emerald-text shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Local disk space for your 1080p annotated video and signed proof files—nothing is
                  uploaded to cloud storage.
                </span>
              </li>
            </ul>
          </div>

          {/* Quota & Billing Readiness Card */}
          <div className="rounded-xl border border-ch-border bg-ch-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-ch-amber-text" aria-hidden="true" />
                <span className="text-xs font-semibold text-ch-ink">
                  Identification Quota Status
                </span>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-ch-emerald-text">
                {isUnmeteredOwnKey
                  ? 'Server Key (Unmetered)'
                  : `${creditsRemaining} ${creditsRemaining === 1 ? 'Credit' : 'Credits'}`}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-ch-secondary">
              {isUnmeteredOwnKey
                ? 'Running with your own server-side Gemini key. Zero Cloud credits will be deducted during Step 3.'
                : creditsRemaining > 0
                  ? '1 Verification Credit is reserved only when Step 3 runs AI card identification (up to 200 cards per session). Starting setup is free.'
                  : 'Your Croaghunt Cloud balance is 0 credits. Add credits or switch to Own Server Key before Step 3.'}
            </p>
            {!isUnmeteredOwnKey && creditsRemaining === 0 && (
              <button
                type="button"
                onClick={onOpenCreditsModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ch-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Verification Credits</span>
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Sticky-Free Confirmation Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-ch-border pt-4">
        <p className="text-xs text-ch-muted">
          You can pause at any step—Croaghunt saves a local draft automatically until finalized.
        </p>
        <button
          type="button"
          onClick={handleSubmit}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-ch-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-ch-accent-hover transition-colors whitespace-nowrap shrink-0"
        >
          <span>Initialize Session &amp; Continue to Step 1</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
