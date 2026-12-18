import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type {
  AuthSessionState,
  CardFinish,
  CreditAccountState,
  EvidenceBundleFiles,
  ExpectedManifest,
  ExtractedCardReveal,
  OrderSourceAsset,
  ProvenanceTier,
  RawCardIdentification,
  SessionConfigSnapshot,
  SessionMetadata,
  SessionRecord,
  SessionTransactionRef,
  VerificationCertificate,
} from './types/domain';
import { exchangeSaasSignIn, getAuthHeaders } from './utils/authClient';
import {
  applyDesktopThemeToDom,
  DEFAULT_PREFERENCES,
  detectSystemPrefersDark,
  loadPreferences,
  resolveDesktopTheme,
  savePreferences,
  type CroaghuntPreferences,
} from './types/preferences';
import { resolveWindowChrome } from './media/desktopWindowBridge';
import {
  reconcileTally,
  type UserAnnotationOverride,
} from './engine/tallyReconciler';
import { computeSha256Hex } from './engine/certificateVerifier';
import {
  buildDefaultSessionName,
  getDefaultOsOutputRootHint,
  summarizeSessionOutcome,
} from './engine/bundleManifest';
import {
  deleteLocalSession,
  finalizeAndIndexEvidenceBundle,
  listLocalSessions,
  saveLocalSession,
} from './media/localLedger';
import type { SessionStep } from './components/StepStepper';
import {
  DesktopShell,
  type ActiveWorkspaceTab,
  type SessionFlowStage,
} from './components/DesktopShell';
import { SplashScreen } from './components/SplashScreen';
import { OnboardingModal } from './components/OnboardingModal';
import { PolarCheckoutModal, type PolarProduct } from './components/PolarCheckoutModal';
import { SessionOnboardingView } from './components/SessionOnboardingView';
import { Step1OrderSource } from './components/Step1OrderSource';
import { Step2VideoInput } from './components/Step2VideoInput';
import { Step3Identification } from './components/Step3Identification';
import { Step4PostCountReview } from './components/Step4PostCountReview';

// Code-split secondary heavy workspaces for snappy initial load
const Step5EvidenceBundle = lazy(() =>
  import('./components/Step5EvidenceBundle').then((m) => ({ default: m.Step5EvidenceBundle }))
);
const PostExportFinalizationView = lazy(() =>
  import('./components/PostExportFinalizationView').then((m) => ({
    default: m.PostExportFinalizationView,
  }))
);
const SessionHistoryView = lazy(() =>
  import('./components/SessionHistoryView').then((m) => ({ default: m.SessionHistoryView }))
);
const VerifyCertificateView = lazy(() =>
  import('./components/VerifyCertificateView').then((m) => ({ default: m.VerifyCertificateView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

function createSessionId(): string {
  return `vs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'croaghunt_desktop_node';
  const key = 'croaghunt_device_id_v1';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated = `ch_desk_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return 'croaghunt_desktop_local';
  }
}

function WorkspaceFallback() {
  return (
    <div className="py-20 text-center text-sm text-ch-secondary">
      Loading workspace...
    </div>
  );
}

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const autostart = searchParams?.get('autostart') === '1';

  const [preferences, setPreferences] = useState<CroaghuntPreferences>(() => loadPreferences());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    detectSystemPrefersDark()
  );

  const resolvedTheme = useMemo(
    () => resolveDesktopTheme(preferences.themeMode, systemPrefersDark),
    [preferences.themeMode, systemPrefersDark]
  );

  const resolvedOs = useMemo(
    () => resolveWindowChrome(preferences.windowChromeStyle),
    [preferences.windowChromeStyle]
  );

  useEffect(() => {
    applyDesktopThemeToDom(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Show Splash Screen first on fresh launch (before Onboarding on first run)
  const [splashOpen, setSplashOpen] = useState<boolean>(() => {
    if (autostart) return false;
    const loaded = loadPreferences();
    return loaded.showSplashOnLaunch || !loaded.onboardingCompleted;
  });

  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    if (autostart) return false;
    return !loadPreferences().onboardingCompleted;
  });

  const [activeTab, setActiveTab] = useState<ActiveWorkspaceTab>('session');
  const [creditsModalOpen, setCreditsModalOpen] = useState(false);
  const [account, setAccount] = useState<CreditAccountState | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [polarProducts, setPolarProducts] = useState<PolarProduct[]>([]);

  // Local Session Ledger & Lifecycle Stage
  const [sessionHistory, setSessionHistory] = useState<SessionRecord[]>([]);
  const [ledgerLoaded, setLedgerLoaded] = useState(false);
  const [sessionStage, setSessionStage] = useState<SessionFlowStage>('onboarding');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [templateSeed, setTemplateSeed] = useState<SessionRecord | null>(null);
  const [preloadedVerifyRecord, setPreloadedVerifyRecord] = useState<SessionRecord | null>(null);

  // Active Verification Session state
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [currentStep, setCurrentStep] = useState<SessionStep>(1);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState<SessionStep>(1);
  const [activeSessionRecord, setActiveSessionRecord] = useState<SessionRecord | null>(null);
  const [outputDirHandleId, setOutputDirHandleId] = useState<string | undefined>(undefined);
  const [finalizedDiskWarning, setFinalizedDiskWarning] = useState<string | null>(null);

  // Step 1 state
  const [orderSources, setOrderSources] = useState<OrderSourceAsset[]>([]);
  const [orderRawText, setOrderRawText] = useState<string>('');
  const [manifest, setManifest] = useState<ExpectedManifest | null>(null);
  const [orderSourceSha256, setOrderSourceSha256] = useState<string>('');
  const [isDemoPreset, setIsDemoPreset] = useState<boolean>(false);

  // Step 2 state
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [videoFilename, setVideoFilename] = useState<string>('');
  const [provenance, setProvenance] = useState<ProvenanceTier>('Imported-Video');
  const [countPhaseStartMs, setCountPhaseStartMs] = useState<number>(0);
  const [hasUnboxingPhase, setHasUnboxingPhase] = useState<boolean>(false);
  const [isSyntheticDemoVideo, setIsSyntheticDemoVideo] = useState<boolean>(false);
  const [rawVideoSha256, setRawVideoSha256] = useState<string>('');
  const [videoDurationMs, setVideoDurationMs] = useState<number>(6000);
  const [videoFps, setVideoFps] = useState<number>(30);
  const [unboxingLabelSnapshotUrl, setUnboxingLabelSnapshotUrl] = useState<string | undefined>();
  const [extractedReveals, setExtractedReveals] = useState<ExtractedCardReveal[]>([]);

  // Step 3 & 4 state
  const [identifications, setIdentifications] = useState<RawCardIdentification[]>([]);
  const [userOverrides, setUserOverrides] = useState<Record<number, UserAnnotationOverride>>({});

  // Step 5 state
  const [certificate, setCertificate] = useState<VerificationCertificate | null>(null);

  // Load Local Session History on boot; returning users with history land on Session Hub before onboarding
  useEffect(() => {
    let active = true;
    (async () => {
      const records = await listLocalSessions();
      if (!active) return;
      setSessionHistory(records);
      setLedgerLoaded(true);
      if (records.length > 0 && !autostart) {
        setSessionStage('hub');
      }
    })();
    return () => {
      active = false;
    };
  }, [autostart]);

  useEffect(() => {
    let active = true;

    async function bootstrapAccountAndSession() {
      try {
        if (!splashOpen) {
          const exchanged = await exchangeSaasSignIn('local_builtin');
          if (active) {
            setAuthSession(exchanged.session);
            setAccount(exchanged.account);
          }
        }

        const res = await fetch('/api/credits', {
          headers: { ...getAuthHeaders() },
        });
        const data = (await res.json()) as {
          account?: CreditAccountState;
          products?: PolarProduct[];
          session?: AuthSessionState;
        };
        if (!active) return;
        if (data.account) setAccount(data.account);
        if (data.products) setPolarProducts(data.products);
        if (data.session) {
          setAuthSession((prev) => prev ?? data.session ?? null);
        }
      } catch {
        // Ignore transient startup error
      }
    }

    void bootstrapAccountAndSession();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tally = useMemo(() => {
    if (!manifest) return null;
    return reconcileTally(manifest, extractedReveals, identifications, userOverrides);
  }, [manifest, extractedReveals, identifications, userOverrides]);

  const activeDrafts = useMemo(
    () => sessionHistory.filter((r) => r.status === 'draft'),
    [sessionHistory]
  );

  function buildFallbackRecord(targetId: string): SessionRecord {
    const now = new Date().toISOString();
    return {
      sessionId: targetId,
      status: 'draft',
      createdAtUtc: now,
      updatedAtUtc: now,
      lastActiveStep: currentStep,
      metadata: {
        name: buildDefaultSessionName(preferences.defaultGame),
        purpose: 'dispute_claim',
        ownerName: authSession?.displayName || account?.accountEmail || 'Local Collector',
        game: preferences.defaultGame,
        tags: [],
      },
      config: {
        outputDirectoryLabel:
          preferences.defaultOutputFolderLabel || getDefaultOsOutputRootHint(resolvedOs),
        outputDirectoryPath: preferences.defaultOutputFolderPath,
        outputStorageMode: 'browser_vault',
        privacyBlurAndMute: preferences.defaultPrivacyBlurAndMute,
        peelSensitivity: preferences.peelSensitivity,
        includeBundleManifest: true,
        retainRawVideoLink: true,
      },
      resolutionStatus: 'open',
      verificationHistory: [],
    };
  }

  async function persistDraftPatch(patch: Partial<SessionRecord>) {
    const base = activeSessionRecord ?? buildFallbackRecord(sessionId);
    const updated: SessionRecord = {
      ...base,
      ...patch,
      updatedAtUtc: new Date().toISOString(),
    };
    setActiveSessionRecord(updated);
    const nextList = await saveLocalSession(updated);
    setSessionHistory(nextList);
  }

  function resetWorkingSessionState(nextTemplate?: SessionRecord) {
    setSessionId(createSessionId());
    setCurrentStep(1);
    setMaxUnlockedStep(1);
    setActiveSessionRecord(null);
    setOutputDirHandleId(undefined);
    setFinalizedDiskWarning(null);
    setOrderSources([]);
    setOrderRawText('');
    setManifest(null);
    setOrderSourceSha256('');
    setIsDemoPreset(false);
    setVideoBlob(null);
    setVideoFilename('');
    setProvenance('Imported-Video');
    setCountPhaseStartMs(0);
    setHasUnboxingPhase(false);
    setIsSyntheticDemoVideo(false);
    setRawVideoSha256('');
    setVideoDurationMs(6000);
    setVideoFps(30);
    setUnboxingLabelSnapshotUrl(undefined);
    setExtractedReveals([]);
    setIdentifications([]);
    setUserOverrides({});
    setCertificate(null);
    setTemplateSeed(nextTemplate ?? null);
    setActiveTab('session');
    setSessionStage('onboarding');
  }

  function handleUpdatePreferences(patch: Partial<CroaghuntPreferences>) {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }

  function handleResetPreferences() {
    const reset: CroaghuntPreferences = {
      ...DEFAULT_PREFERENCES,
      onboardingCompleted: true,
    };
    setPreferences(reset);
    savePreferences(reset);
  }

  function handleCompleteOnboarding() {
    handleUpdatePreferences({ onboardingCompleted: true });
    setOnboardingOpen(false);
  }

  function handleToggleQuickTheme() {
    handleUpdatePreferences({
      themeMode: resolvedTheme === 'dark' ? 'light' : 'dark',
    });
  }

  async function handleBeginConfiguredSession(params: {
    metadata: SessionMetadata;
    config: SessionConfigSnapshot;
    outputDirectoryHandleId?: string;
    saveAsDefaults: boolean;
  }) {
    if (params.saveAsDefaults) {
      handleUpdatePreferences({
        defaultGame: params.metadata.game,
        defaultPrivacyBlurAndMute: params.config.privacyBlurAndMute,
        peelSensitivity: params.config.peelSensitivity,
        defaultOutputFolderLabel: params.config.outputDirectoryLabel,
        defaultOutputFolderPath: params.config.outputDirectoryPath,
      });
    }

    const now = new Date().toISOString();
    const record: SessionRecord = {
      sessionId,
      status: 'draft',
      createdAtUtc: now,
      updatedAtUtc: now,
      lastActiveStep: 1,
      metadata: params.metadata,
      config: params.config,
      resolutionStatus: 'open',
      verificationHistory: [],
    };
    setActiveSessionRecord(record);
    setOutputDirHandleId(params.outputDirectoryHandleId);
    setTemplateSeed(null);
    setCurrentStep(1);
    setMaxUnlockedStep(1);
    setSessionStage('steps');
    setActiveTab('session');

    const nextList = await saveLocalSession(record);
    setSessionHistory(nextList);
  }

  function handleResumeDraft(draft: SessionRecord) {
    setSessionId(draft.sessionId);
    setActiveSessionRecord(draft);
    setOrderRawText(draft.draftCheckpoint?.orderRawText ?? '');
    setManifest(draft.draftCheckpoint?.manifest ?? null);
    setOrderSourceSha256(draft.draftCheckpoint?.orderSourceSha256 ?? '');
    setIsDemoPreset(Boolean(draft.draftCheckpoint?.isDemoPreset));
    setVideoFilename(draft.draftCheckpoint?.rawVideoFilename ?? '');
    setCountPhaseStartMs(draft.draftCheckpoint?.countPhaseStartMs ?? 0);
    setHasUnboxingPhase(Boolean(draft.draftCheckpoint?.hasUnboxingPhase));
    setVideoBlob(null);
    setExtractedReveals([]);
    setIdentifications([]);
    setUserOverrides({});
    setCertificate(null);
    // If the user had locked Step 1, allow resuming at Step 2 (video must be re-attached in memory)
    const resumeStep: SessionStep = draft.draftCheckpoint?.manifest ? 2 : 1;
    setCurrentStep(resumeStep);
    setMaxUnlockedStep(resumeStep);
    setSessionStage('steps');
    setActiveTab('session');
  }

  async function handleDeleteHistoryEntry(targetId: string) {
    const next = await deleteLocalSession(targetId, true);
    setSessionHistory(next);
    if (activeSessionRecord?.sessionId === targetId) {
      setActiveSessionRecord(null);
    }
    if (selectedHistoryId === targetId) {
      setSelectedHistoryId(null);
    }
  }

  function handleLoadSamplePreset(
    sampleAsset: OrderSourceAsset,
    sampleText: string,
    sampleManifest: ExpectedManifest
  ) {
    setOrderSources([sampleAsset]);
    setOrderRawText(sampleText);
    setManifest(sampleManifest);
    setIsDemoPreset(true);
    setCertificate(null);
  }

  async function handleLockManifestAndProceed(
    lockedManifest: ExpectedManifest,
    demoFlag: boolean
  ) {
    setManifest(lockedManifest);
    setIsDemoPreset(demoFlag);
    setCertificate(null);

    const hashInput = [
      orderRawText,
      ...orderSources.map((s) => s.maskedDataUrl || s.originalDataUrl || s.name),
      JSON.stringify(lockedManifest.items),
    ].join('|');
    const sha = await computeSha256Hex(hashInput);
    setOrderSourceSha256(sha);

    setMaxUnlockedStep((prev) => (prev < 2 ? 2 : prev));
    setCurrentStep(2);

    const nextCaseRef =
      activeSessionRecord?.metadata.caseReferenceId || lockedManifest.orderReference;
    void persistDraftPatch({
      lastActiveStep: 2,
      metadata: activeSessionRecord
        ? {
            ...activeSessionRecord.metadata,
            game: lockedManifest.game,
            caseReferenceId: nextCaseRef,
          }
        : undefined,
      draftCheckpoint: {
        orderRawText,
        manifest: lockedManifest,
        orderSourceSha256: sha,
        isDemoPreset: demoFlag,
      },
    });
  }

  function handleVideoLoaded(params: {
    blob: Blob;
    filename: string;
    provenance: ProvenanceTier;
    countPhaseStartMs: number;
    hasUnboxingPhase: boolean;
    isSyntheticDemo: boolean;
  }) {
    setVideoBlob(params.blob);
    setVideoFilename(params.filename);
    setProvenance(params.provenance);
    setCountPhaseStartMs(params.countPhaseStartMs);
    setHasUnboxingPhase(params.hasUnboxingPhase);
    setIsSyntheticDemoVideo(params.isSyntheticDemo);
    setExtractedReveals([]);
    setIdentifications([]);
    setUserOverrides({});
    setCertificate(null);
  }

  function handleExtractionComplete(result: {
    rawVideoSha256: string;
    durationMs: number;
    fps: number;
    unboxingLabelSnapshotUrl?: string;
    reveals: ExtractedCardReveal[];
  }) {
    setRawVideoSha256(result.rawVideoSha256);
    setVideoDurationMs(result.durationMs);
    setVideoFps(result.fps);
    setUnboxingLabelSnapshotUrl(result.unboxingLabelSnapshotUrl);
    setExtractedReveals(result.reveals);
    setIdentifications([]);
    setUserOverrides({});
    setCertificate(null);
    setMaxUnlockedStep((prev) => (prev < 3 ? 3 : prev));

    void persistDraftPatch({
      lastActiveStep: 3,
      provenance,
      hasUnboxingPhase,
      draftCheckpoint: {
        ...(activeSessionRecord?.draftCheckpoint ?? {}),
        rawVideoFilename: videoFilename,
        countPhaseStartMs,
        hasUnboxingPhase,
      },
    });
  }

  function handleIdentificationComplete(ids: RawCardIdentification[]) {
    setIdentifications(ids);
    setCertificate(null);
    setMaxUnlockedStep((prev) => (prev < 4 ? 4 : prev));
    setCurrentStep(4);

    const provider = authSession?.provider ?? 'local_builtin';
    const latestReserveTx = account?.recentTransactions.find((t) => t.type === 'RESERVE');
    const txRef: SessionTransactionRef = {
      provider,
      creditDelta: provider === 'local_builtin' ? 0 : -1,
      transactionId: latestReserveTx?.id,
      planNameAtRun:
        provider === 'local_builtin'
          ? 'Own Server Key'
          : account?.planName ?? 'Starter Trial',
      isTrialVerification:
        provider === 'local_builtin' ? false : (account?.isTrialTier ?? true),
      recordedAtUtc: new Date().toISOString(),
    };

    const nextOutcome = manifest
      ? summarizeSessionOutcome(reconcileTally(manifest, extractedReveals, ids, {}))
      : undefined;

    void persistDraftPatch({
      lastActiveStep: 4,
      transaction: txRef,
      outcomeSummary: nextOutcome,
    });
  }

  function handleApplyUserOverride(override: UserAnnotationOverride) {
    setUserOverrides((prev) => ({ ...prev, [override.revealIndex]: override }));
    setCertificate(null);
  }

  function handleAlternateRetrySuccess(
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
  ) {
    setExtractedReveals((prev) =>
      prev.map((r) =>
        r.revealIndex === revealIndex ? { ...r, primaryCropJpegBase64: updatedCrop } : r
      )
    );
    setIdentifications((prev) => {
      const exists = prev.some((p) => p.revealIndex === revealIndex);
      const nextItem: RawCardIdentification = { revealIndex, ...newId };
      return exists
        ? prev.map((p) => (p.revealIndex === revealIndex ? nextItem : p))
        : [...prev, nextItem];
    });
    setUserOverrides((prev) => {
      const next = { ...prev };
      delete next[revealIndex];
      return next;
    });
    setCertificate(null);
  }

  async function handleFinalizeBundleExport(files: EvidenceBundleFiles) {
    if (!certificate || !tally) return;
    const baseRecord = activeSessionRecord ?? buildFallbackRecord(sessionId);
    const finalized = await finalizeAndIndexEvidenceBundle({
      existingRecord: baseRecord,
      metadata: {
        ...baseRecord.metadata,
        game: manifest?.game ?? baseRecord.metadata.game,
        caseReferenceId: baseRecord.metadata.caseReferenceId || manifest?.orderReference,
      },
      config: baseRecord.config,
      provenance,
      hasUnboxingPhase,
      tally,
      certificate,
      bundleFiles: files,
      rawVideoBlob: videoBlob,
      rawVideoFilename: videoFilename,
      transaction: baseRecord.transaction,
      osHint: resolvedOs,
      outputDirectoryHandleId: outputDirHandleId,
    });

    setActiveSessionRecord(finalized.record);
    setFinalizedDiskWarning(finalized.diskWarning ?? null);
    setSessionHistory((prev) => {
      const exists = prev.some((r) => r.sessionId === finalized.record.sessionId);
      return exists
        ? prev.map((r) => (r.sessionId === finalized.record.sessionId ? finalized.record : r))
        : [finalized.record, ...prev];
    });
    setSessionStage('finalized');
  }

  function handleOpenRecordInVerifyTab(record: SessionRecord) {
    setPreloadedVerifyRecord(record);
    setActiveTab('verify');
  }

  function handleViewRecordInHistory(targetSessionId: string) {
    setSelectedHistoryId(targetSessionId);
    setActiveTab('history');
  }

  // 1. Exclusive Whole-Window Desktop Startup & Unified Sign-In Gate
  if (splashOpen) {
    return (
      <SplashScreen
        open={splashOpen}
        isFirstRun={!preferences.onboardingCompleted}
        windowChromeStyle={preferences.windowChromeStyle}
        resolvedTheme={resolvedTheme}
        onToggleTheme={handleToggleQuickTheme}
        activeSession={authSession}
        onAuthenticated={({ session, account: nextAccount }) => {
          setAuthSession(session);
          setAccount(nextAccount);
        }}
        onComplete={() => setSplashOpen(false)}
      />
    );
  }

  // 2. Exclusive Whole-Window First-Run Setup Screen
  if (onboardingOpen) {
    return (
      <OnboardingModal
        open={onboardingOpen}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  const effectiveGame = activeSessionRecord?.metadata.game ?? preferences.defaultGame;
  const effectivePeelSensitivity =
    activeSessionRecord?.config.peelSensitivity ?? preferences.peelSensitivity;
  const effectivePrivacyBlur =
    activeSessionRecord?.config.privacyBlurAndMute ?? preferences.defaultPrivacyBlurAndMute;

  // 3. Main Focus Dock Desktop Application Shell
  return (
    <>
      <DesktopShell
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'history') {
            setSelectedHistoryId(null);
          }
        }}
        sessionStage={sessionStage}
        currentStep={currentStep}
        maxUnlockedStep={maxUnlockedStep}
        onSelectStep={(step) => {
          setCurrentStep(step);
          setSessionStage('steps');
        }}
        historyCount={sessionHistory.length}
        account={account}
        authSession={authSession}
        onOpenCreditsModal={() => setCreditsModalOpen(true)}
        windowChromeStyle={preferences.windowChromeStyle}
        resolvedTheme={resolvedTheme}
        onToggleTheme={handleToggleQuickTheme}
        onCloseWindowFallback={() => setSplashOpen(true)}
      >
        {activeTab === 'history' ? (
          <Suspense fallback={<WorkspaceFallback />}>
            <SessionHistoryView
              records={sessionHistory}
              selectedSessionId={selectedHistoryId}
              resolvedOs={resolvedOs}
              onSelectSessionId={setSelectedHistoryId}
              onRecordsChanged={setSessionHistory}
              onStartNewSession={(template) => resetWorkingSessionState(template)}
              onResumeDraft={handleResumeDraft}
              onDeleteSession={(id) => void handleDeleteHistoryEntry(id)}
              onOpenInVerifyTab={handleOpenRecordInVerifyTab}
            />
          </Suspense>
        ) : activeTab === 'verify' ? (
          <Suspense fallback={<WorkspaceFallback />}>
            <VerifyCertificateView
              activeSessionVideoBlob={videoBlob}
              activeSessionVideoName={videoFilename}
              activeSessionCertificate={certificate}
              preloadedRecord={preloadedVerifyRecord}
              onClearPreloadedRecord={() => setPreloadedVerifyRecord(null)}
            />
          </Suspense>
        ) : activeTab === 'settings' ? (
          <Suspense fallback={<WorkspaceFallback />}>
            <SettingsView
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
              onResetPreferences={handleResetPreferences}
              account={account}
              authSession={authSession}
              products={polarProducts}
              onCreditsUpdated={setAccount}
              onAuthSessionUpdated={(nextSession, nextAccount) => {
                setAuthSession(nextSession);
                if (nextAccount) setAccount(nextAccount);
              }}
              onSignOutToWelcome={() => setSplashOpen(true)}
            />
          </Suspense>
        ) : (
          <>
            {/* Stage 0A: Session Hub / History Launcher (returning users before onboarding) */}
            {sessionStage === 'hub' && ledgerLoaded && (
              <Suspense fallback={<WorkspaceFallback />}>
                <SessionHistoryView
                  records={sessionHistory}
                  selectedSessionId={selectedHistoryId}
                  resolvedOs={resolvedOs}
                  headingKicker="Session Hub / Recent Audits"
                  onSelectSessionId={setSelectedHistoryId}
                  onRecordsChanged={setSessionHistory}
                  onStartNewSession={(template) => resetWorkingSessionState(template)}
                  onResumeDraft={handleResumeDraft}
                  onDeleteSession={(id) => void handleDeleteHistoryEntry(id)}
                  onOpenInVerifyTab={handleOpenRecordInVerifyTab}
                />
              </Suspense>
            )}

            {/* Stage 0B: Pre-Session Onboarding & Initialization */}
            {sessionStage === 'onboarding' && (
              <SessionOnboardingView
                sessionIdPreview={sessionId}
                preferences={preferences}
                resolvedOs={resolvedOs}
                account={account}
                authSession={authSession}
                activeDrafts={activeDrafts}
                historyCount={sessionHistory.length}
                templateSeed={templateSeed}
                onBeginSession={(params) => void handleBeginConfiguredSession(params)}
                onResumeDraft={handleResumeDraft}
                onOpenHistory={() => {
                  setSelectedHistoryId(null);
                  setActiveTab('history');
                }}
                onOpenCreditsModal={() => setCreditsModalOpen(true)}
                onDismissWalkthroughForever={() =>
                  handleUpdatePreferences({ showSessionWalkthrough: false })
                }
              />
            )}

            {/* Stage 1–5: Existing Core Verification Workflow (Intact) */}
            {sessionStage === 'steps' && (
              <>
                {currentStep === 1 && (
                  <Step1OrderSource
                    defaultGame={effectiveGame}
                    orderSources={orderSources}
                    onOrderSourcesChange={setOrderSources}
                    rawText={orderRawText}
                    onRawTextChange={setOrderRawText}
                    manifest={manifest}
                    onManifestChange={setManifest}
                    onLockManifestAndProceed={handleLockManifestAndProceed}
                    onLoadSamplePreset={handleLoadSamplePreset}
                  />
                )}

                {currentStep === 2 && (
                  <Step2VideoInput
                    showHoldingGuidePref={preferences.showHoldingGuide}
                    peelSensitivity={effectivePeelSensitivity}
                    isDemoPreset={isDemoPreset}
                    videoBlob={videoBlob}
                    videoFilename={videoFilename}
                    provenance={provenance}
                    countPhaseStartMs={countPhaseStartMs}
                    hasUnboxingPhase={hasUnboxingPhase}
                    extractedReveals={extractedReveals}
                    rawVideoSha256={rawVideoSha256}
                    onVideoLoaded={handleVideoLoaded}
                    onPhaseConfigChange={(startMs, hasUnboxing) => {
                      setCountPhaseStartMs(startMs);
                      setHasUnboxingPhase(hasUnboxing);
                    }}
                    onExtractionComplete={handleExtractionComplete}
                    onProceedToIdentification={() => {
                      setMaxUnlockedStep((prev) => (prev < 3 ? 3 : prev));
                      setCurrentStep(3);
                    }}
                  />
                )}

                {currentStep === 3 && manifest && (
                  <Step3Identification
                    sessionId={sessionId}
                    deviceId={deviceId}
                    isSyntheticDemoVideo={isSyntheticDemoVideo}
                    manifest={manifest}
                    extractedReveals={extractedReveals}
                    identifications={identifications}
                    account={account}
                    authSession={authSession}
                    onAccountUpdated={setAccount}
                    onOpenCreditsModal={() => setCreditsModalOpen(true)}
                    onIdentificationComplete={handleIdentificationComplete}
                  />
                )}

                {currentStep === 4 && manifest && tally && (
                  <Step4PostCountReview
                    sessionId={sessionId}
                    videoBlob={videoBlob}
                    manifest={manifest}
                    tally={tally}
                    onApplyUserOverride={handleApplyUserOverride}
                    onAlternateRetrySuccess={handleAlternateRetrySuccess}
                    onProceedToEvidenceBundle={() => {
                      setMaxUnlockedStep(5);
                      setCurrentStep(5);
                      void persistDraftPatch({ lastActiveStep: 5 });
                    }}
                  />
                )}

                {currentStep === 5 && manifest && tally && (
                  <Suspense fallback={<WorkspaceFallback />}>
                    <Step5EvidenceBundle
                      defaultPrivacyBlurAndMute={effectivePrivacyBlur}
                      sessionId={sessionId}
                      videoBlob={videoBlob}
                      provenance={provenance}
                      hasUnboxingPhase={hasUnboxingPhase}
                      isTrialVerification={
                        authSession?.provider === 'local_builtin'
                          ? false
                          : (account?.isTrialTier ?? true)
                      }
                      countPhaseStartMs={countPhaseStartMs}
                      durationMs={videoDurationMs}
                      fps={videoFps}
                      rawVideoSha256={rawVideoSha256}
                      orderSourceSha256={orderSourceSha256}
                      orderSourcePreviewUrl={
                        orderSources[0]?.maskedDataUrl || orderSources[0]?.originalDataUrl
                      }
                      unboxingLabelSnapshotUrl={unboxingLabelSnapshotUrl}
                      manifest={manifest}
                      tally={tally}
                      certificate={certificate}
                      onCertificateSigned={setCertificate}
                      onJumpToVerifyTab={() => setActiveTab('verify')}
                      onBundleExported={handleFinalizeBundleExport}
                      isFinalized={activeSessionRecord?.status === 'finalized'}
                      onViewFinalizationSummary={() => setSessionStage('finalized')}
                    />
                  </Suspense>
                )}
              </>
            )}

            {/* Stage 6: Post-Export Finalization & Closure */}
            {sessionStage === 'finalized' && activeSessionRecord && (
              <Suspense fallback={<WorkspaceFallback />}>
                <PostExportFinalizationView
                  record={activeSessionRecord}
                  resolvedOs={resolvedOs}
                  diskWarning={finalizedDiskWarning}
                  onRecordUpdated={(updated) => {
                    setActiveSessionRecord(updated);
                    setSessionHistory((prev) =>
                      prev.map((r) => (r.sessionId === updated.sessionId ? updated : r))
                    );
                  }}
                  onViewInHistory={handleViewRecordInHistory}
                  onOpenInVerifyTab={handleOpenRecordInVerifyTab}
                  onStartNewSession={() => resetWorkingSessionState()}
                  onBackToStep5Player={() => {
                    setCurrentStep(5);
                    setSessionStage('steps');
                  }}
                />
              </Suspense>
            )}
          </>
        )}
      </DesktopShell>

      <PolarCheckoutModal
        open={creditsModalOpen}
        onClose={() => setCreditsModalOpen(false)}
        account={account}
        authSession={authSession}
        products={polarProducts}
        onCreditsUpdated={setAccount}
        onAuthSessionUpdated={(nextSession, nextAccount) => {
          setAuthSession(nextSession);
          if (nextAccount) setAccount(nextAccount);
        }}
      />
    </>
  );
}
