import type {
  BundleIntegrityStatus,
  BundleManifest,
  BundleManifestFileEntry,
  CardGame,
  IndexedFileRef,
  IndexedFileRole,
  SessionMetadata,
  SessionOutcomeSummary,
  SessionPurpose,
  SessionRecord,
  TallyResult,
  VerificationAuditEvent,
  VerificationCertificate,
} from '../types/domain';
import type { ResolvedWindowChrome } from '../media/desktopWindowBridge';
import {
  computeSha256Hex,
  verifyVerificationCertificate,
  type CertificateVerificationReport,
} from './certificateVerifier';

export const APP_BUNDLE_VERSION = '1.0.0';

export const SESSION_PURPOSE_LABELS: Record<SessionPurpose, string> = {
  dispute_claim: 'Marketplace Dispute Claim',
  mailday_intake: 'Mailday Order Intake',
  seller_pre_ship: 'Seller Pre-Shipment Proof',
  high_value_audit: 'High-Value Singles Audit',
  custom: 'Custom Verification',
};

export const FILE_ROLE_LABELS: Record<IndexedFileRole, string> = {
  annotated_video: '1080p Annotated Video',
  discrepancy_summary: 'Discrepancy Summary PNG',
  dispute_message: 'Seller Dispute Text',
  verification_certificate: 'Ed25519 Signed Certificate',
  bundle_manifest: 'Bundle Table of Contents',
  raw_video_source: 'Original Raw Video Link',
};

const WINDOWS_RESERVED_BASENAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Sanitizes any path segment so folder and file names are safe on Windows (NTFS),
 * macOS (APFS), and Linux (ext4/btrfs) with zero path traversal or reserved device names.
 */
export function sanitizeCrossPlatformPathSegment(
  raw: string,
  fallback = 'session',
  maxLength = 48
): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>:"/\\|?*#]+/g, '-')
    .replace(/\.\.+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-_]+|[.\-_]+$/g, '')
    .slice(0, maxLength);

  if (!cleaned) return fallback;
  const upperBase = cleaned.split('.')[0].toUpperCase();
  if (WINDOWS_RESERVED_BASENAMES.has(upperBase)) {
    return `ch-${cleaned}`;
  }
  return cleaned;
}

/**
 * Builds a deterministic, chronologically sortable bundle folder name safe across
 * Windows, macOS, and Linux filesystems.
 */
export function buildBundleFolderName(params: {
  sessionId: string;
  caseReferenceId?: string;
  createdAtUtc?: string;
}): string {
  const dateIso = (params.createdAtUtc ?? new Date().toISOString()).slice(0, 10);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : '2026-01-01';
  const safeSession = sanitizeCrossPlatformPathSegment(params.sessionId, 'vs', 28);
  const safeCase = params.caseReferenceId?.trim()
    ? sanitizeCrossPlatformPathSegment(params.caseReferenceId.trim(), '', 28)
    : '';
  return safeCase ? `${safeDate}_${safeCase}_${safeSession}` : `${safeDate}_${safeSession}`;
}

/**
 * Joins a root directory and child folder/file using OS-appropriate separators without
 * requiring Node's `path` module in browser bundles.
 */
export function joinCrossPlatformPath(
  rootPath: string,
  childSegment: string,
  osHint?: ResolvedWindowChrome
): string {
  const trimmedRoot = rootPath.trim();
  const safeChild = sanitizeCrossPlatformPathSegment(childSegment, 'bundle', 96);
  const useBackslash =
    osHint === 'windows' || /^[A-Za-z]:\\|^\\\\/.test(trimmedRoot) || trimmedRoot.includes('\\');
  const sep = useBackslash ? '\\' : '/';
  if (!trimmedRoot) return safeChild;
  const normalizedRoot = trimmedRoot.replace(/[\\/]+$/, '');
  return `${normalizedRoot}${sep}${safeChild}`;
}

export function getDefaultOsOutputRootHint(os: ResolvedWindowChrome): string {
  if (os === 'windows') return 'Documents\\Croaghunt\\Bundles';
  if (os === 'macos') return '~/Documents/Croaghunt/Bundles';
  return '~/Documents/Croaghunt/Bundles';
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function buildDefaultSessionName(game: CardGame, caseRef?: string, date = new Date()): string {
  const stamp = date.toISOString().slice(0, 16).replace('T', ' ');
  const prefix = game === 'POKEMON' ? 'Pokémon TCG' : 'MTG';
  if (caseRef && caseRef.trim()) {
    return `${prefix} Order ${caseRef.trim()}`;
  }
  return `${prefix} Verification ${stamp}`;
}

export interface SessionOnboardingValidationResult {
  valid: boolean;
  errors: Partial<Record<'name' | 'ownerName' | 'caseReferenceId' | 'notes', string>>;
  sanitized: SessionMetadata;
}

export function validateSessionOnboarding(input: {
  name: string;
  purpose: SessionPurpose;
  caseReferenceId?: string;
  ownerName: string;
  game: CardGame;
  notes?: string;
  tags?: string[];
}): SessionOnboardingValidationResult {
  const errors: SessionOnboardingValidationResult['errors'] = {};
  const trimmedName = input.name.trim();
  const trimmedOwner = input.ownerName.trim();
  const trimmedCase = (input.caseReferenceId ?? '').trim();
  const trimmedNotes = (input.notes ?? '').trim();

  if (trimmedName.length < 3) {
    errors.name = 'Session name must be at least 3 characters.';
  } else if (trimmedName.length > 120) {
    errors.name = 'Session name must be 120 characters or fewer.';
  }

  if (trimmedOwner.length < 2) {
    errors.ownerName = 'Owner or operator name is required.';
  } else if (trimmedOwner.length > 80) {
    errors.ownerName = 'Owner name must be 80 characters or fewer.';
  }

  if (trimmedCase.length > 64) {
    errors.caseReferenceId = 'Case or order reference must be 64 characters or fewer.';
  }

  if (trimmedNotes.length > 1000) {
    errors.notes = 'Session notes must be 1,000 characters or fewer.';
  }

  const cleanTags = Array.from(
    new Set(
      (input.tags ?? [])
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && t.length <= 32)
    )
  ).slice(0, 8);

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      name: trimmedName,
      purpose: input.purpose,
      caseReferenceId: trimmedCase || undefined,
      ownerName: trimmedOwner,
      game: input.game === 'POKEMON' ? 'POKEMON' : 'MTG',
      notes: trimmedNotes || undefined,
      tags: cleanTags,
    },
  };
}

export function summarizeSessionOutcome(tally: TallyResult): SessionOutcomeSummary {
  const discrepancyHighlights = tally.reveals
    .filter((r) => r.outcome !== 'Matched')
    .slice(0, 24)
    .map((r) => ({
      revealIndex: r.revealIndex,
      timestampMs: r.timestampMs,
      cardName: r.detectedName || 'Unidentified Card',
      outcome: r.outcome,
      detail: r.discrepancyDetail,
    }));

  const missingCardNames = tally.missingItems.map((m) => m.cardName);
  const discrepancyCount =
    tally.counts.variantMismatch +
    tally.counts.extra +
    tally.counts.unidentified +
    tally.counts.missingRemaining;

  return {
    counts: { ...tally.counts },
    hasDiscrepancies: discrepancyCount > 0,
    discrepancyCount,
    missingCardNames,
    discrepancyHighlights,
  };
}

export interface BundleArtifactInput {
  role: Exclude<IndexedFileRole, 'bundle_manifest'>;
  filename: string;
  mimeType: string;
  data: Blob | Uint8Array | string;
}

export interface BuiltBundleManifestPackage {
  manifest: BundleManifest;
  manifestJsonString: string;
  indexedFiles: IndexedFileRef[];
  initialAuditEvent: VerificationAuditEvent;
}

function getByteSize(data: Blob | Uint8Array | string): number {
  if (typeof data === 'string') return new TextEncoder().encode(data).byteLength;
  if (data instanceof Uint8Array) return data.byteLength;
  return data.size;
}

/**
 * Computes SHA-256 digests for every exported artifact, seals `bundle-manifest.json`,
 * and produces the indexed Table of Contents + initial self-check audit event.
 */
export async function buildBundleManifestPackage(params: {
  sessionId: string;
  metadata: SessionMetadata;
  certificate: VerificationCertificate;
  artifacts: BundleArtifactInput[];
  folderPath?: string;
  osHint?: ResolvedWindowChrome;
  exportedAtUtc?: string;
}): Promise<BuiltBundleManifestPackage> {
  const exportedAtUtc = params.exportedAtUtc ?? new Date().toISOString();
  const bundleId = `bnd_${Date.now().toString(36)}_${params.sessionId.slice(-5)}`;

  const manifestEntries: BundleManifestFileEntry[] = [];
  const indexedFiles: IndexedFileRef[] = [];

  for (const art of params.artifacts) {
    const safeFilename = sanitizeCrossPlatformPathSegment(art.filename, `${art.role}.bin`, 120);
    const sha256 = await computeSha256Hex(art.data);
    const byteSize = getByteSize(art.data);
    manifestEntries.push({
      role: art.role,
      filename: safeFilename,
      relativePath: safeFilename,
      mimeType: art.mimeType,
      byteSize,
      sha256,
    });
    indexedFiles.push({
      role: art.role,
      filename: safeFilename,
      relativePath: safeFilename,
      absolutePath: params.folderPath
        ? joinCrossPlatformPath(params.folderPath, safeFilename, params.osHint)
        : undefined,
      blobStoreKey: `${params.sessionId}:${art.role}`,
      mimeType: art.mimeType,
      byteSize,
      sha256,
      availability: 'available',
      lastCheckedAtUtc: exportedAtUtc,
    });
  }

  const manifest: BundleManifest = {
    schemaVersion: '1.0',
    bundleId,
    sessionId: params.sessionId,
    exportedAtUtc,
    appVersion: APP_BUNDLE_VERSION,
    metadata: params.metadata,
    certificateFingerprint: params.certificate.publicKeyFingerprint,
    rawVideoSha256: params.certificate.payload.rawVideoSha256,
    orderSourceSha256: params.certificate.payload.orderSourceSha256,
    files: manifestEntries,
  };

  const manifestJsonString = JSON.stringify(manifest, null, 2);
  const manifestSha = await computeSha256Hex(manifestJsonString);
  const manifestByteSize = getByteSize(manifestJsonString);

  indexedFiles.push({
    role: 'bundle_manifest',
    filename: 'bundle-manifest.json',
    relativePath: 'bundle-manifest.json',
    absolutePath: params.folderPath
      ? joinCrossPlatformPath(params.folderPath, 'bundle-manifest.json', params.osHint)
      : undefined,
    blobStoreKey: `${params.sessionId}:bundle_manifest`,
    mimeType: 'application/json',
    byteSize: manifestByteSize,
    sha256: manifestSha,
    availability: 'available',
    lastCheckedAtUtc: exportedAtUtc,
  });

  const certCheck = await verifyVerificationCertificate({
    certificate: params.certificate,
  });

  const initialAuditEvent: VerificationAuditEvent = {
    id: `ver_${Date.now().toString(36)}`,
    verifiedAtUtc: exportedAtUtc,
    trigger: 'export_self_check',
    overallResult: certCheck.valid ? 'passed' : 'failed',
    signatureValid: certCheck.signatureValid,
    fingerprintValid: certCheck.fingerprintValid,
    rawVideoMatched: certCheck.videoHashChecked ? certCheck.videoHashValid : null,
    filesChecked: indexedFiles.length,
    filesMatched: indexedFiles.length,
    failureReasons: certCheck.failureReasons,
  };

  return {
    manifest,
    manifestJsonString,
    indexedFiles,
    initialAuditEvent,
  };
}

export interface FileCheckResult {
  role: IndexedFileRole;
  filename: string;
  expectedSha256: string;
  computedSha256?: string;
  status: 'available' | 'missing' | 'modified';
}

export interface BundleVerificationReport {
  overallResult: 'passed' | 'failed' | 'partial_missing';
  integrityStatus: BundleIntegrityStatus;
  certificateReport: CertificateVerificationReport | null;
  fileResults: FileCheckResult[];
  filesChecked: number;
  filesMatched: number;
  failureReasons: string[];
  auditEvent: VerificationAuditEvent;
}

/**
 * Verifies every artifact declared in `bundle-manifest.json` against actual local bytes
 * AND verifies the Ed25519 signature + optional raw video SHA-256 binding.
 */
export async function verifyBundleIntegrity(params: {
  manifest: BundleManifest;
  fileDataByRole: Partial<Record<IndexedFileRole, Blob | Uint8Array | string | null>>;
  certificate?: VerificationCertificate | null;
  rawVideoInput?: Blob | Uint8Array | ArrayBuffer | null;
  trigger: VerificationAuditEvent['trigger'];
}): Promise<BundleVerificationReport> {
  const checkedAtUtc = new Date().toISOString();
  const failureReasons: string[] = [];
  const fileResults: FileCheckResult[] = [];
  let filesMatched = 0;
  let missingCount = 0;
  let modifiedCount = 0;

  let resolvedCert: VerificationCertificate | null = params.certificate ?? null;

  for (const entry of params.manifest.files) {
    const rawData = params.fileDataByRole[entry.role];
    if (rawData === undefined || rawData === null) {
      missingCount += 1;
      fileResults.push({
        role: entry.role,
        filename: entry.filename,
        expectedSha256: entry.sha256,
        status: 'missing',
      });
      failureReasons.push(`Missing bundle file: ${entry.filename}`);
      continue;
    }

    const computedSha256 = await computeSha256Hex(rawData);
    const matched = computedSha256.toLowerCase() === entry.sha256.toLowerCase();
    if (matched) {
      filesMatched += 1;
      fileResults.push({
        role: entry.role,
        filename: entry.filename,
        expectedSha256: entry.sha256,
        computedSha256,
        status: 'available',
      });
    } else {
      modifiedCount += 1;
      fileResults.push({
        role: entry.role,
        filename: entry.filename,
        expectedSha256: entry.sha256,
        computedSha256,
        status: 'modified',
      });
      failureReasons.push(`Checksum mismatch for ${entry.filename} (file modified on disk).`);
    }

    if (entry.role === 'verification_certificate' && !resolvedCert) {
      try {
        const text =
          typeof rawData === 'string'
            ? rawData
            : rawData instanceof Uint8Array
              ? new TextDecoder().decode(rawData)
              : await rawData.text();
        resolvedCert = JSON.parse(text) as VerificationCertificate;
      } catch {
        failureReasons.push('verification-certificate.json could not be parsed as valid JSON.');
      }
    }
  }

  let certificateReport: CertificateVerificationReport | null = null;
  if (resolvedCert) {
    certificateReport = await verifyVerificationCertificate({
      certificate: resolvedCert,
      rawVideoInput: params.rawVideoInput ?? null,
    });
    if (!certificateReport.valid) {
      failureReasons.push(...certificateReport.failureReasons);
    }
    if (
      certificateReport.computedPublicKeyFingerprint &&
      params.manifest.certificateFingerprint &&
      certificateReport.computedPublicKeyFingerprint !== params.manifest.certificateFingerprint
    ) {
      failureReasons.push('Certificate signer fingerprint does not match bundle-manifest.json.');
    }
  } else {
    failureReasons.push('No Verification Certificate available to check Ed25519 signature.');
  }

  const certValid = Boolean(certificateReport?.valid);
  let overallResult: VerificationAuditEvent['overallResult'] = 'passed';
  let integrityStatus: BundleIntegrityStatus = 'verified';

  if (modifiedCount > 0 || !certValid) {
    overallResult = 'failed';
    integrityStatus = 'tampered';
  } else if (missingCount > 0) {
    overallResult = 'partial_missing';
    integrityStatus = 'missing_files';
  }

  const auditEvent: VerificationAuditEvent = {
    id: `ver_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    verifiedAtUtc: checkedAtUtc,
    trigger: params.trigger,
    overallResult,
    signatureValid: certificateReport?.signatureValid ?? false,
    fingerprintValid: certificateReport?.fingerprintValid ?? false,
    rawVideoMatched: certificateReport?.videoHashChecked ? certificateReport.videoHashValid : null,
    filesChecked: params.manifest.files.length,
    filesMatched,
    failureReasons,
  };

  return {
    overallResult,
    integrityStatus,
    certificateReport,
    fileResults,
    filesChecked: params.manifest.files.length,
    filesMatched,
    failureReasons,
    auditEvent,
  };
}

export type HistoryStatusFilter =
  | 'all'
  | 'discrepancies'
  | 'clean'
  | 'drafts'
  | 'attention';

export type HistorySortOption =
  | 'newest'
  | 'oldest'
  | 'discrepancies_desc'
  | 'name_asc';

export interface HistoryQueryParams {
  search: string;
  statusFilter: HistoryStatusFilter;
  gameFilter: 'ALL' | CardGame;
  purposeFilter: 'ALL' | SessionPurpose;
  sortBy: HistorySortOption;
}

export function filterAndSortSessions(
  records: ReadonlyArray<SessionRecord>,
  query: HistoryQueryParams
): SessionRecord[] {
  const needle = query.search.trim().toLowerCase();

  const filtered = records.filter((rec) => {
    if (query.gameFilter !== 'ALL' && rec.metadata.game !== query.gameFilter) {
      return false;
    }
    if (query.purposeFilter !== 'ALL' && rec.metadata.purpose !== query.purposeFilter) {
      return false;
    }

    if (query.statusFilter === 'drafts' && rec.status !== 'draft') return false;
    if (query.statusFilter === 'discrepancies') {
      if (rec.status !== 'finalized' || !rec.outcomeSummary?.hasDiscrepancies) return false;
    }
    if (query.statusFilter === 'clean') {
      if (rec.status !== 'finalized' || rec.outcomeSummary?.hasDiscrepancies) return false;
    }
    if (query.statusFilter === 'attention') {
      const integ = rec.bundle?.integrityStatus;
      if (integ !== 'missing_files' && integ !== 'tampered') return false;
    }

    if (needle) {
      const haystack = [
        rec.sessionId,
        rec.metadata.name,
        rec.metadata.caseReferenceId ?? '',
        rec.metadata.ownerName,
        rec.metadata.notes ?? '',
        rec.followUpNotes ?? '',
        ...rec.metadata.tags,
        ...(rec.outcomeSummary?.missingCardNames ?? []),
        ...(rec.outcomeSummary?.discrepancyHighlights.map((d) => d.cardName) ?? []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (query.sortBy === 'oldest') {
      return (a.finalizedAtUtc ?? a.updatedAtUtc).localeCompare(b.finalizedAtUtc ?? b.updatedAtUtc);
    }
    if (query.sortBy === 'discrepancies_desc') {
      const diff =
        (b.outcomeSummary?.discrepancyCount ?? -1) - (a.outcomeSummary?.discrepancyCount ?? -1);
      if (diff !== 0) return diff;
    }
    if (query.sortBy === 'name_asc') {
      return a.metadata.name.localeCompare(b.metadata.name);
    }
    return (b.finalizedAtUtc ?? b.updatedAtUtc).localeCompare(a.finalizedAtUtc ?? a.updatedAtUtc);
  });

  return sorted;
}

function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const raw = value === undefined || value === null ? '' : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function exportHistoryLedgerCsv(records: ReadonlyArray<SessionRecord>): string {
  const headers = [
    'Session ID',
    'Status',
    'Resolution',
    'Session Name',
    'Case / Order Ref',
    'Purpose',
    'Game',
    'Owner',
    'Finalized UTC',
    'Expected Cards',
    'Matched',
    'Discrepancies',
    'Bundle Integrity',
    'Credit Mode',
    'Credit Delta',
    'Bundle Folder',
  ];

  const rows = records.map((r) => [
    r.sessionId,
    r.status,
    r.resolutionStatus,
    r.metadata.name,
    r.metadata.caseReferenceId ?? '',
    SESSION_PURPOSE_LABELS[r.metadata.purpose],
    r.metadata.game,
    r.metadata.ownerName,
    r.finalizedAtUtc ?? r.updatedAtUtc,
    r.outcomeSummary?.counts.expectedTotal ?? 0,
    r.outcomeSummary?.counts.matched ?? 0,
    r.outcomeSummary?.discrepancyCount ?? 0,
    r.bundle?.integrityStatus ?? 'unverified',
    r.transaction?.provider ?? '',
    r.transaction?.creditDelta ?? 0,
    r.bundle?.folderPath ?? r.bundle?.folderLabel ?? '',
  ]);

  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');
}
