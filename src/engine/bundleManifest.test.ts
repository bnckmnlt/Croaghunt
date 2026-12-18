import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { SessionRecord, VerificationCertificate } from '../types/domain';
import {
  buildBundleFolderName,
  buildBundleManifestPackage,
  exportHistoryLedgerCsv,
  filterAndSortSessions,
  joinCrossPlatformPath,
  sanitizeCrossPlatformPathSegment,
  validateSessionOnboarding,
  verifyBundleIntegrity,
} from './bundleManifest';
import { canonicalJsonStringify, computeSha256Hex } from './certificateVerifier';

async function createSignedTestCertificate(rawVideoBytes: Uint8Array): Promise<VerificationCertificate> {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const spkiHash = crypto.createHash('sha256').update(spkiDer).digest('hex');
  const rawVideoSha256 = await computeSha256Hex(rawVideoBytes);

  const payload: VerificationCertificate['payload'] = {
    schemaVersion: '1.0',
    sessionId: 'vs_bundle_test_01',
    certifiedAtUtc: '2026-12-17T18:00:00.000Z',
    provenance: 'Live-Captured',
    hasUnboxingPhase: true,
    isTrialVerification: false,
    rawVideoSha256,
    orderSourceSha256: 'a'.repeat(64),
    videoDurationMs: 6000,
    videoFps: 30,
    countPhaseStartMs: 1200,
    lockedManifest: {
      game: 'MTG',
      orderReference: 'TCG-2026-9910',
      items: [],
      deduplicatedRowCount: 0,
      locked: true,
    },
    finalTally: {
      counts: {
        expectedTotal: 5,
        revealed: 4,
        matched: 4,
        variantMismatch: 0,
        extra: 0,
        unidentified: 0,
        missingRemaining: 1,
      },
      missingItems: [],
      reveals: [],
    },
  };

  const canonical = Buffer.from(canonicalJsonStringify(payload), 'utf8');
  const signatureBase64 = crypto.sign(null, canonical, privateKey).toString('base64');

  return {
    payload,
    signatureBase64,
    algorithm: 'Ed25519',
    publicKeyPem,
    publicKeyFingerprint: `sha256:${spkiHash.slice(0, 24)}`,
  };
}

test('Cross-platform path sanitization blocks traversal, illegal NTFS chars, and Windows reserved device names', () => {
  assert.equal(sanitizeCrossPlatformPathSegment('../../etc/passwd'), 'etc-passwd');
  assert.equal(sanitizeCrossPlatformPathSegment('Order <TCG>: #42*?"|'), 'Order-TCG-42');
  assert.equal(sanitizeCrossPlatformPathSegment('CON'), 'ch-CON');
  assert.equal(sanitizeCrossPlatformPathSegment('nul.txt'), 'ch-nul.txt');

  const folder = buildBundleFolderName({
    sessionId: 'vs_abc123',
    caseReferenceId: 'TCG/2026:9910',
    createdAtUtc: '2026-12-17T19:00:00.000Z',
  });
  assert.equal(folder, '2026-12-17_TCG-2026-9910_vs_abc123');

  assert.equal(
    joinCrossPlatformPath('C:\\Users\\Alex\\Documents\\Croaghunt', folder, 'windows'),
    `C:\\Users\\Alex\\Documents\\Croaghunt\\${folder}`
  );
  assert.equal(
    joinCrossPlatformPath('~/Documents/Croaghunt/Bundles/', folder, 'macos'),
    `~/Documents/Croaghunt/Bundles/${folder}`
  );
});

test('Session onboarding validator enforces required name/owner and sanitizes metadata', () => {
  const invalid = validateSessionOnboarding({
    name: 'ab',
    purpose: 'dispute_claim',
    ownerName: ' ',
    game: 'MTG',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.ownerName);

  const valid = validateSessionOnboarding({
    name: '  TCGplayer Mailday Audit  ',
    purpose: 'mailday_intake',
    caseReferenceId: '  ORD-5521  ',
    ownerName: '  Alex Collector ',
    game: 'POKEMON',
    notes: 'Sealed bubble mailer',
    tags: ['TCGplayer', 'TCGplayer', '  '],
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized.name, 'TCGplayer Mailday Audit');
  assert.equal(valid.sanitized.caseReferenceId, 'ORD-5521');
  assert.equal(valid.sanitized.ownerName, 'Alex Collector');
  assert.deepEqual(valid.sanitized.tags, ['TCGplayer']);
});

test('Bundle manifest hashing & integrity verifier pass on untouched files and catch 1-byte tampering or missing files', async () => {
  const rawVideoBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const cert = await createSignedTestCertificate(rawVideoBytes);
  const certJson = JSON.stringify(cert, null, 2);
  const disputeTxt = 'Order #TCG-2026-9910 missing 1x Sheoldred.';
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const videoBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 9, 8, 7]);

  const built = await buildBundleManifestPackage({
    sessionId: 'vs_bundle_test_01',
    metadata: {
      name: 'Order #TCG-2026-9910 Audit',
      purpose: 'dispute_claim',
      caseReferenceId: 'TCG-2026-9910',
      ownerName: 'Alex Collector',
      game: 'MTG',
      tags: [],
    },
    certificate: cert,
    artifacts: [
      {
        role: 'annotated_video',
        filename: 'croaghunt-evidence.webm',
        mimeType: 'video/webm',
        data: videoBytes,
      },
      {
        role: 'discrepancy_summary',
        filename: 'discrepancy-summary.png',
        mimeType: 'image/png',
        data: pngBytes,
      },
      {
        role: 'dispute_message',
        filename: 'dispute-message.txt',
        mimeType: 'text/plain',
        data: disputeTxt,
      },
      {
        role: 'verification_certificate',
        filename: 'verification-certificate.json',
        mimeType: 'application/json',
        data: certJson,
      },
    ],
    folderPath: '~/Documents/Croaghunt/2026-12-17_TCG-2026-9910_vs_bundle_test_01',
    osHint: 'linux',
  });

  assert.equal(built.manifest.files.length, 4);
  assert.equal(built.indexedFiles.length, 5);
  assert.equal(built.initialAuditEvent.overallResult, 'passed');

  // 1. Untouched bundle passes completely (including raw video SHA-256)
  const passReport = await verifyBundleIntegrity({
    manifest: built.manifest,
    fileDataByRole: {
      annotated_video: videoBytes,
      discrepancy_summary: pngBytes,
      dispute_message: disputeTxt,
      verification_certificate: certJson,
    },
    certificate: cert,
    rawVideoInput: rawVideoBytes,
    trigger: 'manual_history_reverify',
  });
  assert.equal(passReport.overallResult, 'passed');
  assert.equal(passReport.integrityStatus, 'verified');
  assert.equal(passReport.filesMatched, 4);
  assert.equal(passReport.auditEvent.rawVideoMatched, true);

  // 2. 1-byte modification in dispute-message.txt triggers deterministic tamper failure
  const tamperedReport = await verifyBundleIntegrity({
    manifest: built.manifest,
    fileDataByRole: {
      annotated_video: videoBytes,
      discrepancy_summary: pngBytes,
      dispute_message: `${disputeTxt} `,
      verification_certificate: certJson,
    },
    certificate: cert,
    rawVideoInput: rawVideoBytes,
    trigger: 'manual_history_reverify',
  });
  assert.equal(tamperedReport.overallResult, 'failed');
  assert.equal(tamperedReport.integrityStatus, 'tampered');
  assert.ok(tamperedReport.failureReasons.some((r) => r.includes('dispute-message.txt')));

  // 3. Missing file reports partial_missing / missing_files
  const missingReport = await verifyBundleIntegrity({
    manifest: built.manifest,
    fileDataByRole: {
      annotated_video: null,
      discrepancy_summary: pngBytes,
      dispute_message: disputeTxt,
      verification_certificate: certJson,
    },
    certificate: cert,
    rawVideoInput: rawVideoBytes,
    trigger: 'manual_history_reverify',
  });
  assert.equal(missingReport.overallResult, 'partial_missing');
  assert.equal(missingReport.integrityStatus, 'missing_files');
});

test('History search/filter engine and CSV export neutralize formula injection', () => {
  const mkRec = (partial: Partial<SessionRecord>): SessionRecord => ({
    sessionId: 'vs_1',
    status: 'finalized',
    createdAtUtc: '2026-12-17T10:00:00.000Z',
    updatedAtUtc: '2026-12-17T10:05:00.000Z',
    finalizedAtUtc: '2026-12-17T10:05:00.000Z',
    lastActiveStep: 5,
    metadata: {
      name: 'EmeraldCitySingles Order',
      purpose: 'dispute_claim',
      caseReferenceId: 'TCG-48192',
      ownerName: 'Alex',
      game: 'MTG',
      tags: [],
    },
    config: {
      outputDirectoryLabel: 'Croaghunt Local Vault',
      outputStorageMode: 'browser_vault',
      privacyBlurAndMute: true,
      peelSensitivity: 'standard',
      includeBundleManifest: true,
      retainRawVideoLink: true,
    },
    resolutionStatus: 'open',
    verificationHistory: [],
    ...partial,
  });

  const records: SessionRecord[] = [
    mkRec({
      sessionId: 'vs_clean',
      metadata: {
        name: '=CMD() Clean Box',
        purpose: 'mailday_intake',
        caseReferenceId: 'PKM-100',
        ownerName: 'Alex',
        game: 'POKEMON',
        tags: [],
      },
      outcomeSummary: {
        counts: {
          expectedTotal: 10,
          revealed: 10,
          matched: 10,
          variantMismatch: 0,
          extra: 0,
          unidentified: 0,
          missingRemaining: 0,
        },
        hasDiscrepancies: false,
        discrepancyCount: 0,
        missingCardNames: [],
        discrepancyHighlights: [],
      },
    }),
    mkRec({
      sessionId: 'vs_disc',
      outcomeSummary: {
        counts: {
          expectedTotal: 5,
          revealed: 4,
          matched: 3,
          variantMismatch: 1,
          extra: 0,
          unidentified: 0,
          missingRemaining: 1,
        },
        hasDiscrepancies: true,
        discrepancyCount: 2,
        missingCardNames: ['The One Ring'],
        discrepancyHighlights: [],
      },
    }),
  ];

  const foundByCard = filterAndSortSessions(records, {
    search: 'one ring',
    statusFilter: 'discrepancies',
    gameFilter: 'MTG',
    purposeFilter: 'ALL',
    sortBy: 'newest',
  });
  assert.equal(foundByCard.length, 1);
  assert.equal(foundByCard[0].sessionId, 'vs_disc');

  const csv = exportHistoryLedgerCsv(records);
  assert.ok(csv.includes("'=CMD() Clean Box"));
  assert.ok(!csv.includes(',=CMD()'));
});
