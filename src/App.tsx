import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type {
  AuthSessionState,
  CardFinish,
  CreditAccountState,
  ExpectedManifest,
  ExtractedCardReveal,
  OrderSourceAsset,
  ProvenanceTier,
  RawCardIdentification,
  VerificationCertificate,
} from './types/domain';
import { exchangeSaasSignIn, getAuthHeaders } from './utils/authClient';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  type CroaghuntPreferences,
} from './types/preferences';
import {
  reconcileTally,
  type UserAnnotationOverride,
} from './engine/tallyReconciler';
import { computeSha256Hex } from './engine/certificateVerifier';
import type { SessionStep } from './components/StepStepper';
import { DesktopShell, type ActiveWorkspaceTab } from './components/DesktopShell';
import { SplashScreen } from './components/SplashScreen';
import { OnboardingModal } from './components/OnboardingModal';
import { PolarCheckoutModal, type PolarProduct } from './components/PolarCheckoutModal';
import { Step1OrderSource } from './components/Step1OrderSource';
import { Step2VideoInput } from './components/Step2VideoInput';
import { Step3Identification } from './components/Step3Identification';
import { Step4PostCountReview } from './components/Step4PostCountReview';

// Code-split secondary heavy workspaces for snappy initial load
const Step5EvidenceBundle = lazy(() =>
  import('./components/Step5EvidenceBundle').then((m) => ({ default: m.Step5EvidenceBundle }))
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
    <div className="py-20 text-center text-sm text-[#8E9DC0]">
      Loading workspace...
    </div>
  );
}

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const autostart = searchParams?.get('autostart') === '1';

  const [preferences, setPreferences] = useState<CroaghuntPreferences>(() => loadPreferences());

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

  // Verification Session workflow state
  const [sessionId] = useState<string>(() => createSessionId());
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [currentStep, setCurrentStep] = useState<SessionStep>(1);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState<SessionStep>(1);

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

  useEffect(() => {
    let active = true;

    async function bootstrapAccountAndSession() {
      try {
        // When splash is bypassed (?autostart=1 or returning user with splash disabled),
        // initialize Built-in Server Key mode automatically in memory.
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
  }

  function handleIdentificationComplete(ids: RawCardIdentification[]) {
    setIdentifications(ids);
    setCertificate(null);
    setMaxUnlockedStep((prev) => (prev < 4 ? 4 : prev));
    setCurrentStep(4);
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

  // 1. Exclusive Whole-Window Desktop Startup & Unified Sign-In Gate
  if (splashOpen) {
    return (
      <SplashScreen
        open={splashOpen}
        isFirstRun={!preferences.onboardingCompleted}
        windowChromeStyle={preferences.windowChromeStyle}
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

  // 3. Main Focus Dock Desktop Application Shell
  return (
    <>
      <DesktopShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        currentStep={currentStep}
        maxUnlockedStep={maxUnlockedStep}
        onSelectStep={setCurrentStep}
        account={account}
        authSession={authSession}
        onOpenCreditsModal={() => setCreditsModalOpen(true)}
        windowChromeStyle={preferences.windowChromeStyle}
        onCloseWindowFallback={() => setSplashOpen(true)}
      >
        {activeTab === 'verify' ? (
          <Suspense fallback={<WorkspaceFallback />}>
            <VerifyCertificateView
              activeSessionVideoBlob={videoBlob}
              activeSessionVideoName={videoFilename}
              activeSessionCertificate={certificate}
            />
          </Suspense>
        ) : activeTab === 'settings' ? (
          <Suspense fallback={<WorkspaceFallback />}>
            <SettingsView
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
              onResetPreferences={handleResetPreferences}
              onReplayOnboarding={() => setOnboardingOpen(true)}
              onReplaySplash={() => setSplashOpen(true)}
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
            {currentStep === 1 && (
              <Step1OrderSource
                defaultGame={preferences.defaultGame}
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
                peelSensitivity={preferences.peelSensitivity}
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
                }}
              />
            )}

            {currentStep === 5 && manifest && tally && (
              <Suspense fallback={<WorkspaceFallback />}>
                <Step5EvidenceBundle
                  defaultPrivacyBlurAndMute={preferences.defaultPrivacyBlurAndMute}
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
