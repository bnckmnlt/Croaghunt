// Canonical Croaghunt domain vocabulary & media pipeline port contracts

export type ProvenanceTier = 'Live-Captured' | 'Imported-Video';
export type SessionPhase = 'UNBOXING' | 'COUNTING' | 'SUMMARY';
export type TallyOutcome =
  | 'Matched'
  | 'Variant Mismatch'
  | 'Missing'
  | 'Extra'
  | 'Unidentified';
export type AttributionBadge = 'AI-Verified' | 'User-Annotated';
export type CardGame = 'MTG' | 'POKEMON';
export type CardFinish = 'NON_FOIL' | 'FOIL' | 'REVERSE_HOLO' | 'ANY';

export interface Point2D {
  x: number;
  y: number;
}

export interface CardPolygon {
  // Normalized [0..1] 4-corner quad in clockwise order: TL, TR, BR, BL
  corners: [Point2D, Point2D, Point2D, Point2D];
}

export interface ExtractedCardReveal {
  revealIndex: number; // 1-based physical peel count
  timestampMs: number; // Exact video timestamp of best settled frame
  frameNumber: number;
  polygon: CardPolygon;
  primaryCropJpegBase64: string; // De-skewed ~768x1024 card crop (<450 KB)
  secondaryGlareCropJpegBase64?: string; // Optional 2nd angle when specular glare > threshold
  glareScore: number;
  sharpnessScore?: number;
}

export interface OrderSourceAsset {
  id: string;
  name: string;
  mimeType: string;
  originalDataUrl?: string;
  maskedDataUrl?: string; // Privacy-redacted data URL sent to backend
  rawText?: string;
  maskStrokeCount: number;
}

export interface ExpectedManifestItem {
  id: string;
  cardName: string;
  setCode?: string; // undefined => wildcard set match
  collectorNumber?: string;
  finish: CardFinish; // 'ANY' => wildcard finish match
  expectedQty: number;
  qtyWasImplicit: boolean;
}

export interface ExpectedManifest {
  game: CardGame;
  orderReference?: string;
  items: ExpectedManifestItem[];
  deduplicatedRowCount: number;
  locked: boolean;
  lockedAtUtc?: string;
}

export interface RawCardIdentification {
  revealIndex: number;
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

export interface ReconciledCardReveal {
  revealIndex: number;
  timestampMs: number;
  frameNumber: number;
  polygon: CardPolygon;
  primaryCropJpegBase64: string;
  secondaryGlareCropJpegBase64?: string;
  glareScore: number;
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
  matchedManifestItemId?: string;
  outcome: Exclude<TallyOutcome, 'Missing'>;
  discrepancyDetail?: string;
  attribution: AttributionBadge;
  userOverrideNote?: string;
}

export interface MissingManifestItem {
  manifestItemId: string;
  cardName: string;
  setCode?: string;
  collectorNumber?: string;
  finish: CardFinish;
  expectedQty: number;
  satisfiedQty: number;
  missingQty: number;
}

export interface TallySummaryCounts {
  expectedTotal: number;
  revealed: number;
  matched: number;
  variantMismatch: number;
  extra: number;
  unidentified: number;
  missingRemaining: number;
}

export interface TallyResult {
  reveals: ReconciledCardReveal[];
  missingItems: MissingManifestItem[];
  counts: TallySummaryCounts;
}

export interface VerificationCertificatePayload {
  schemaVersion: '1.0';
  sessionId: string;
  certifiedAtUtc: string;
  provenance: ProvenanceTier;
  hasUnboxingPhase: boolean;
  isTrialVerification: boolean;
  rawVideoSha256: string;
  orderSourceSha256: string;
  videoDurationMs: number;
  videoFps: number;
  countPhaseStartMs: number;
  lockedManifest: ExpectedManifest;
  finalTally: {
    counts: TallySummaryCounts;
    missingItems: MissingManifestItem[];
    reveals: Array<{
      revealIndex: number;
      timestampMs: number;
      frameNumber: number;
      detectedName: string | null;
      detectedSetCode?: string | null;
      detectedCollectorNumber?: string | null;
      detectedFinish: CardFinish;
      confidence: number;
      outcome: Exclude<TallyOutcome, 'Missing'>;
      attribution: AttributionBadge;
      discrepancyDetail?: string;
    }>;
  };
}

export interface VerificationCertificate {
  payload: VerificationCertificatePayload;
  signatureBase64: string;
  algorithm: 'Ed25519';
  publicKeyPem: string;
  publicKeyFingerprint: string;
}

export interface RenderBundleRequest {
  sessionId: string;
  videoSource: File | Blob;
  provenance: ProvenanceTier;
  hasUnboxingPhase: boolean;
  isTrialVerification: boolean;
  countPhaseStartMs: number;
  durationMs: number;
  fps: number;
  orderSourcePreviewUrl?: string;
  unboxingLabelSnapshotUrl?: string;
  manifest: ExpectedManifest;
  tally: TallyResult;
  certificate: VerificationCertificate;
  privacyPostUnboxingBlurAndMute: boolean;
}

export interface EvidenceBundleFiles {
  annotatedVideoBlob: Blob;
  annotatedVideoFilename: string;
  discrepancySummaryPngBlob: Blob;
  discrepancySummaryDataUrl: string;
  disputeMessageText: string;
  certificateJsonString: string;
}

export interface DetectRevealsOptions {
  peelSensitivity?: 'standard' | 'sensitive' | 'strict';
}

export interface MediaPipelinePort {
  readonly runtime: 'browser-preview' | 'tauri-native';
  detectAndExtractReveals(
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
  }>;
  extractAlternateFrameCrop(videoSource: File | Blob, timestampMs: number): Promise<string>;
  renderEvidenceBundle(
    input: RenderBundleRequest,
    onProgress: (pct: number) => void
  ): Promise<EvidenceBundleFiles>;
}

export interface CreditAccountState {
  accountEmail: string;
  creditsRemaining: number;
  isTrialTier: boolean;
  planName: 'Starter Trial' | 'Pay-As-You-Go' | 'Collector Monthly' | 'Investigator Pro';
  activeDevices: number;
  maxDevices: number;
  recentTransactions: Array<{
    id: string;
    type: 'TRIAL_GRANT' | 'PURCHASE' | 'RESERVE' | 'REFUND';
    delta: number;
    label: string;
    timestampUtc: string;
  }>;
}

export type AuthProviderMode = 'croaghunt_cloud' | 'local_builtin';

export type SaasGatewayRuntimeMode =
  | 'local_saas_emulator'
  | 'remote_saas_gateway'
  | 'local_builtin_proxy';

export interface AuthSessionState {
  authenticated: boolean;
  provider: AuthProviderMode;
  gatewayMode: SaasGatewayRuntimeMode;
  geminiRoutingLabel: string;
  accountEmail: string;
  displayName: string;
  expiresAtUtc: string;
}

// Session Lifecycle, Onboarding, Post-Export Finalization & Local History Ledger

export type SessionLifecycleStatus = 'draft' | 'exporting' | 'finalized' | 'incomplete';

export type BundleIntegrityStatus =
  | 'verified'
  | 'unverified'
  | 'missing_files'
  | 'tampered';

export type SessionPurpose =
  | 'dispute_claim'
  | 'mailday_intake'
  | 'seller_pre_ship'
  | 'high_value_audit'
  | 'custom';

export type SessionResolutionStatus = 'open' | 'submitted' | 'resolved';

export interface SessionMetadata {
  name: string;
  purpose: SessionPurpose;
  caseReferenceId?: string;
  ownerName: string;
  game: CardGame;
  notes?: string;
  tags: string[];
}

export interface SessionConfigSnapshot {
  outputDirectoryLabel: string;
  outputDirectoryPath?: string;
  outputStorageMode: 'tauri_native' | 'fs_access_handle' | 'browser_vault';
  privacyBlurAndMute: boolean;
  peelSensitivity: 'standard' | 'sensitive' | 'strict';
  includeBundleManifest: boolean;
  retainRawVideoLink: boolean;
}

export interface SessionTransactionRef {
  provider: AuthProviderMode;
  creditDelta: number;
  transactionId?: string;
  planNameAtRun: string;
  isTrialVerification: boolean;
  recordedAtUtc: string;
}

export type IndexedFileRole =
  | 'annotated_video'
  | 'discrepancy_summary'
  | 'dispute_message'
  | 'verification_certificate'
  | 'bundle_manifest'
  | 'raw_video_source';

export interface IndexedFileRef {
  role: IndexedFileRole;
  filename: string;
  relativePath: string;
  absolutePath?: string;
  blobStoreKey?: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  availability: 'available' | 'missing' | 'permission_required' | 'modified';
  lastCheckedAtUtc?: string;
}

export interface BundleManifestFileEntry {
  role: IndexedFileRole;
  filename: string;
  relativePath: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
}

export interface BundleManifest {
  schemaVersion: '1.0';
  bundleId: string;
  sessionId: string;
  exportedAtUtc: string;
  appVersion: string;
  metadata: SessionMetadata;
  certificateFingerprint: string;
  rawVideoSha256: string;
  orderSourceSha256: string;
  files: BundleManifestFileEntry[];
}

export interface VerificationAuditEvent {
  id: string;
  verifiedAtUtc: string;
  trigger: 'export_self_check' | 'manual_history_reverify' | 'verify_tab_import' | 'batch_audit';
  overallResult: 'passed' | 'failed' | 'partial_missing';
  signatureValid: boolean;
  fingerprintValid: boolean;
  rawVideoMatched: boolean | null;
  filesChecked: number;
  filesMatched: number;
  failureReasons: string[];
}

export interface SessionOutcomeSummary {
  counts: TallySummaryCounts;
  hasDiscrepancies: boolean;
  discrepancyCount: number;
  missingCardNames: string[];
  discrepancyHighlights: Array<{
    revealIndex: number;
    timestampMs: number;
    cardName: string;
    outcome: Exclude<TallyOutcome, 'Missing'>;
    detail?: string;
  }>;
}

export interface SessionDraftCheckpoint {
  orderRawText?: string;
  manifest?: ExpectedManifest;
  orderSourceSha256?: string;
  rawVideoFilename?: string;
  countPhaseStartMs?: number;
  hasUnboxingPhase?: boolean;
  isDemoPreset?: boolean;
}

export interface SessionBundleIndex {
  bundleId: string;
  folderName: string;
  folderLabel: string;
  folderPath?: string;
  directoryHandleId?: string;
  storageMode: 'tauri_native' | 'fs_access_handle' | 'browser_vault';
  integrityStatus: BundleIntegrityStatus;
  lastVerifiedAtUtc?: string;
  manifest: BundleManifest;
  files: IndexedFileRef[];
  disputeMessagePreview?: string;
  certificate?: VerificationCertificate;
}

export interface SessionRecord {
  sessionId: string;
  status: SessionLifecycleStatus;
  createdAtUtc: string;
  updatedAtUtc: string;
  finalizedAtUtc?: string;
  lastActiveStep: 1 | 2 | 3 | 4 | 5;
  metadata: SessionMetadata;
  config: SessionConfigSnapshot;
  resolutionStatus: SessionResolutionStatus;
  followUpNotes?: string;
  provenance?: ProvenanceTier;
  hasUnboxingPhase?: boolean;
  outcomeSummary?: SessionOutcomeSummary;
  transaction?: SessionTransactionRef;
  bundle?: SessionBundleIndex;
  verificationHistory: VerificationAuditEvent[];
  draftCheckpoint?: SessionDraftCheckpoint;
}


