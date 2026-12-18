import type {
  BundleManifest,
  EvidenceBundleFiles,
  IndexedFileRef,
  IndexedFileRole,
  ProvenanceTier,
  SessionConfigSnapshot,
  SessionMetadata,
  SessionRecord,
  SessionTransactionRef,
  TallyResult,
  VerificationAuditEvent,
  VerificationCertificate,
} from '../types/domain';
import {
  buildBundleFolderName,
  buildBundleManifestPackage,
  getDefaultOsOutputRootHint,
  joinCrossPlatformPath,
  summarizeSessionOutcome,
  verifyBundleIntegrity,
  type BundleArtifactInput,
  type BundleVerificationReport,
} from '../engine/bundleManifest';
import {
  isTauriWindowRuntime,
  type ResolvedWindowChrome,
} from './desktopWindowBridge';

const IDB_NAME = 'croaghunt_local_ledger_v1';
const IDB_VERSION = 1;
const STORE_SESSIONS = 'sessions';
const STORE_BLOBS = 'bundle_blobs';
const STORE_DIR_HANDLES = 'dir_handles';
const LS_MIRROR_KEY = 'croaghunt_session_ledger_mirror_v1';

interface TauriInternals {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
}

interface FsDirectoryHandleLike {
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FsDirectoryHandleLike>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FsFileHandleLike>;
  queryPermission?(opts?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(opts?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}

interface FsFileHandleLike {
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: Blob | Uint8Array | string): Promise<void>;
    close(): Promise<void>;
  }>;
}

function getTauriBridge(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  return win.__TAURI_INTERNALS__ && typeof win.__TAURI_INTERNALS__.invoke === 'function'
    ? win.__TAURI_INTERNALS__
    : null;
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (isTauriWindowRuntime()) return true;
  return typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export function getStorageCapabilityLabel(os: ResolvedWindowChrome): string {
  if (isTauriWindowRuntime()) {
    const osName = os === 'macos' ? 'macOS' : os === 'windows' ? 'Windows' : 'Linux';
    return `Native ${osName} Filesystem + Local Ledger`;
  }
  if (supportsDirectoryPicker()) {
    return 'Local Folder Access + IndexedDB Vault';
  }
  return 'Local Browser Vault (IndexedDB) + Direct Downloads';
}

function openLedgerDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
          db.createObjectStore(STORE_SESSIONS, { keyPath: 'sessionId' });
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS);
        }
        if (!db.objectStoreNames.contains(STORE_DIR_HANDLES)) {
          db.createObjectStore(STORE_DIR_HANDLES);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readMirrorFromLocalStorage(): SessionRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_MIRROR_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SessionRecord[]) : [];
  } catch {
    return [];
  }
}

function writeMirrorToLocalStorage(records: SessionRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep mirror compact (omit heavy draft checkpoints if quota is tight)
    const serialized = JSON.stringify(records);
    window.localStorage.setItem(LS_MIRROR_KEY, serialized);
  } catch {
    try {
      const slim = records.map((r) => ({ ...r, draftCheckpoint: undefined }));
      window.localStorage.setItem(LS_MIRROR_KEY, JSON.stringify(slim));
    } catch {
      // ignore quota failures
    }
  }
}

async function idbGetAllSessions(db: IDBDatabase): Promise<SessionRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SESSIONS, 'readonly');
      const req = tx.objectStore(STORE_SESSIONS).getAll();
      req.onsuccess = () => resolve((req.result as SessionRecord[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbPutSession(db: IDBDatabase, record: SessionRecord): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      tx.objectStore(STORE_SESSIONS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteSession(db: IDBDatabase, sessionId: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      tx.objectStore(STORE_SESSIONS).delete(sessionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbPutValue(
  db: IDBDatabase,
  storeName: string,
  key: string,
  value: unknown
): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGetValue<T>(
  db: IDBDatabase,
  storeName: string,
  key: string
): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDeleteKey(db: IDBDatabase, storeName: string, key: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listLocalSessions(): Promise<SessionRecord[]> {
  const tauri = getTauriBridge();
  if (tauri) {
    try {
      const nativeRecords = await tauri.invoke<SessionRecord[]>('croaghunt_ledger_list_sessions');
      if (Array.isArray(nativeRecords)) {
        return nativeRecords.sort((a, b) =>
          (b.finalizedAtUtc ?? b.updatedAtUtc).localeCompare(a.finalizedAtUtc ?? a.updatedAtUtc)
        );
      }
    } catch {
      // Fall through to IndexedDB / localStorage ledger when desktop IPC command is not registered
    }
  }

  const db = await openLedgerDb();
  let records: SessionRecord[] = [];
  if (db) {
    records = await idbGetAllSessions(db);
  }
  if (records.length === 0) {
    records = readMirrorFromLocalStorage();
  }
  return records.sort((a, b) =>
    (b.finalizedAtUtc ?? b.updatedAtUtc).localeCompare(a.finalizedAtUtc ?? a.updatedAtUtc)
  );
}

export async function saveLocalSession(record: SessionRecord): Promise<SessionRecord[]> {
  const tauri = getTauriBridge();
  if (tauri) {
    try {
      await tauri.invoke('croaghunt_ledger_save_session', { record });
    } catch {
      // Continue saving in local web ledger as fallback
    }
  }

  const db = await openLedgerDb();
  if (db) {
    await idbPutSession(db, record);
  }

  const existing = await listLocalSessions();
  const next = existing.some((r) => r.sessionId === record.sessionId)
    ? existing.map((r) => (r.sessionId === record.sessionId ? record : r))
    : [record, ...existing];
  writeMirrorToLocalStorage(next);
  return next;
}

export async function deleteLocalSession(
  sessionId: string,
  removeCachedBlobs = false
): Promise<SessionRecord[]> {
  const tauri = getTauriBridge();
  if (tauri) {
    try {
      await tauri.invoke('croaghunt_ledger_delete_session', { sessionId });
    } catch {
      // Continue deleting from web ledger
    }
  }

  const db = await openLedgerDb();
  if (db) {
    await idbDeleteSession(db, sessionId);
    if (removeCachedBlobs) {
      const roles: IndexedFileRole[] = [
        'annotated_video',
        'discrepancy_summary',
        'dispute_message',
        'verification_certificate',
        'bundle_manifest',
        'raw_video_source',
      ];
      for (const role of roles) {
        await idbDeleteKey(db, STORE_BLOBS, `${sessionId}:${role}`);
      }
      await idbDeleteKey(db, STORE_DIR_HANDLES, `session:${sessionId}`);
    }
  }

  const next = (await listLocalSessions()).filter((r) => r.sessionId !== sessionId);
  writeMirrorToLocalStorage(next);
  return next;
}

export interface PickedOutputDestination {
  label: string;
  path?: string;
  storageMode: 'tauri_native' | 'fs_access_handle' | 'browser_vault';
  directoryHandleId?: string;
  cancelled?: boolean;
  note?: string;
}

/**
 * Lets the user pick a local output directory on Windows/macOS/Linux (Tauri native dialog),
 * Chromium desktop browsers (File System Access API), or gracefully falls back to Browser Local Vault.
 */
export async function pickLocalOutputFolder(
  os: ResolvedWindowChrome
): Promise<PickedOutputDestination> {
  const tauri = getTauriBridge();
  if (tauri) {
    try {
      const selectedPath = await tauri.invoke<string | null>('croaghunt_pick_output_folder', {
        defaultPath: getDefaultOsOutputRootHint(os),
      });
      if (!selectedPath) {
        return {
          label: getDefaultOsOutputRootHint(os),
          storageMode: 'tauri_native',
          cancelled: true,
        };
      }
      return {
        label: selectedPath,
        path: selectedPath,
        storageMode: 'tauri_native',
      };
    } catch {
      // Fallback to browser folder picker if desktop dialog plugin is unavailable
    }
  }

  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: { id?: string; mode?: 'readwrite' }) => Promise<FsDirectoryHandleLike>;
    }
  ).showDirectoryPicker;

  if (typeof picker === 'function') {
    try {
      const handle = await picker({ id: 'croaghunt-bundles', mode: 'readwrite' });
      const handleId = `root_${Date.now().toString(36)}`;
      const db = await openLedgerDb();
      if (db) {
        await idbPutValue(db, STORE_DIR_HANDLES, handleId, handle);
        await idbPutValue(db, STORE_DIR_HANDLES, 'default_output_root', handle);
      }
      return {
        label: `${handle.name} (Local Folder)`,
        path: handle.name,
        storageMode: 'fs_access_handle',
        directoryHandleId: handleId,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {
          label: 'Croaghunt Local Vault',
          storageMode: 'browser_vault',
          cancelled: true,
        };
      }
      return {
        label: 'Croaghunt Local Vault',
        storageMode: 'browser_vault',
        note: 'Direct folder access was blocked by the browser frame; bundles will save to Local Browser Vault with 1-click downloads.',
      };
    }
  }

  return {
    label: 'Croaghunt Local Vault',
    storageMode: 'browser_vault',
    note: 'Bundles are indexed locally in IndexedDB with instant SHA-256 verification and direct file downloads.',
  };
}

export async function getBundleArtifactBlob(
  sessionId: string,
  role: IndexedFileRole,
  fallbackFileRef?: IndexedFileRef,
  directoryHandleId?: string
): Promise<Blob | null> {
  // 1. Try native Tauri disk read first when running on desktop with an absolute path
  const tauri = getTauriBridge();
  if (tauri && fallbackFileRef?.absolutePath) {
    try {
      const bytes = await tauri.invoke<number[]>('croaghunt_read_bundle_file', {
        path: fallbackFileRef.absolutePath,
      });
      if (Array.isArray(bytes) && bytes.length > 0) {
        return new Blob([new Uint8Array(bytes)], { type: fallbackFileRef.mimeType });
      }
    } catch {
      // Fall through to handle/IndexedDB read
    }
  }

  const db = await openLedgerDb();
  if (!db) return null;

  // 2. Try File System Access API handle if available
  if (directoryHandleId && fallbackFileRef?.filename) {
    try {
      const dirHandle = await idbGetValue<FsDirectoryHandleLike>(
        db,
        STORE_DIR_HANDLES,
        directoryHandleId
      );
      if (dirHandle) {
        const perm = dirHandle.queryPermission
          ? await dirHandle.queryPermission({ mode: 'read' })
          : 'granted';
        if (perm === 'granted') {
          const fh = await dirHandle.getFileHandle(fallbackFileRef.filename);
          return await fh.getFile();
        }
      }
    } catch {
      // Fall through to IndexedDB cached blob
    }
  }

  // 3. Read from local IndexedDB vault
  const key = fallbackFileRef?.blobStoreKey ?? `${sessionId}:${role}`;
  return idbGetValue<Blob>(db, STORE_BLOBS, key);
}

export function triggerLocalFileDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export interface FinalizeBundleParams {
  existingRecord: SessionRecord;
  metadata: SessionMetadata;
  config: SessionConfigSnapshot;
  provenance: ProvenanceTier;
  hasUnboxingPhase: boolean;
  tally: TallyResult;
  certificate: VerificationCertificate;
  bundleFiles: EvidenceBundleFiles;
  rawVideoBlob?: Blob | null;
  rawVideoFilename?: string;
  transaction?: SessionTransactionRef;
  osHint: ResolvedWindowChrome;
  outputDirectoryHandleId?: string;
}

export interface FinalizeBundleResult {
  record: SessionRecord;
  manifestJsonString: string;
  wroteToNativeDisk: boolean;
  diskWarning?: string;
}

/**
 * Atomically hashes all 4 evidence artifacts, seals `bundle-manifest.json`, writes all 5 files
 * to local storage (Tauri native FS, File System Access folder, and/or IndexedDB local vault),
 * and commits the finalized `SessionRecord` into the local ledger.
 */
export async function finalizeAndIndexEvidenceBundle(
  params: FinalizeBundleParams
): Promise<FinalizeBundleResult> {
  const exportedAtUtc = new Date().toISOString();
  const folderName = buildBundleFolderName({
    sessionId: params.existingRecord.sessionId,
    caseReferenceId: params.metadata.caseReferenceId,
    createdAtUtc: exportedAtUtc,
  });

  const effectiveRootPath =
    params.config.outputDirectoryPath ||
    (isTauriWindowRuntime() ? getDefaultOsOutputRootHint(params.osHint) : undefined);
  const computedFolderPath = effectiveRootPath
    ? joinCrossPlatformPath(effectiveRootPath, folderName, params.osHint)
    : undefined;

  const disputeBlob = new Blob([params.bundleFiles.disputeMessageText], {
    type: 'text/plain;charset=utf-8',
  });
  const certBlob = new Blob([params.bundleFiles.certificateJsonString], {
    type: 'application/json;charset=utf-8',
  });

  const artifacts: BundleArtifactInput[] = [
    {
      role: 'annotated_video',
      filename: params.bundleFiles.annotatedVideoFilename,
      mimeType: params.bundleFiles.annotatedVideoBlob.type || 'video/webm',
      data: params.bundleFiles.annotatedVideoBlob,
    },
    {
      role: 'discrepancy_summary',
      filename: 'discrepancy-summary.png',
      mimeType: 'image/png',
      data: params.bundleFiles.discrepancySummaryPngBlob,
    },
    {
      role: 'dispute_message',
      filename: 'dispute-message.txt',
      mimeType: 'text/plain;charset=utf-8',
      data: disputeBlob,
    },
    {
      role: 'verification_certificate',
      filename: 'verification-certificate.json',
      mimeType: 'application/json;charset=utf-8',
      data: certBlob,
    },
  ];

  const built = await buildBundleManifestPackage({
    sessionId: params.existingRecord.sessionId,
    metadata: params.metadata,
    certificate: params.certificate,
    artifacts,
    folderPath: computedFolderPath,
    osHint: params.osHint,
    exportedAtUtc,
  });

  const manifestBlob = new Blob([built.manifestJsonString], {
    type: 'application/json;charset=utf-8',
  });

  const allBlobsByRole: Array<{
    role: IndexedFileRole;
    filename: string;
    blob: Blob;
  }> = [
    {
      role: 'annotated_video',
      filename: built.indexedFiles.find((f) => f.role === 'annotated_video')?.filename ?? 'annotated-evidence.webm',
      blob: params.bundleFiles.annotatedVideoBlob,
    },
    {
      role: 'discrepancy_summary',
      filename: 'discrepancy-summary.png',
      blob: params.bundleFiles.discrepancySummaryPngBlob,
    },
    {
      role: 'dispute_message',
      filename: 'dispute-message.txt',
      blob: disputeBlob,
    },
    {
      role: 'verification_certificate',
      filename: 'verification-certificate.json',
      blob: certBlob,
    },
    {
      role: 'bundle_manifest',
      filename: 'bundle-manifest.json',
      blob: manifestBlob,
    },
  ];

  let wroteToNativeDisk = false;
  let diskWarning: string | undefined;
  let resolvedStorageMode: 'tauri_native' | 'fs_access_handle' | 'browser_vault' = 'browser_vault';
  let resolvedFolderLabel = `Croaghunt Local Vault / ${folderName}`;
  let resolvedFolderPath = computedFolderPath;
  let sessionDirHandleId: string | undefined;

  const db = await openLedgerDb();

  // Always cache all 5 evidence blobs (+ optional raw video if small enough <= 75MB) in local IndexedDB vault
  // so 1-click re-verify and downloads work reliably across reloads on every platform.
  if (db) {
    for (const item of allBlobsByRole) {
      await idbPutValue(
        db,
        STORE_BLOBS,
        `${params.existingRecord.sessionId}:${item.role}`,
        item.blob
      );
    }
    if (
      params.config.retainRawVideoLink &&
      params.rawVideoBlob &&
      params.rawVideoBlob.size <= 75 * 1024 * 1024
    ) {
      await idbPutValue(
        db,
        STORE_BLOBS,
        `${params.existingRecord.sessionId}:raw_video_source`,
        params.rawVideoBlob
      );
    }
  }

  // Attempt native Tauri folder write on Windows / macOS / Linux
  const tauri = getTauriBridge();
  if (tauri && computedFolderPath) {
    try {
      const payloadFiles = await Promise.all(
        allBlobsByRole.map(async (item) => ({
          filename: item.filename,
          bytes: Array.from(new Uint8Array(await item.blob.arrayBuffer())),
        }))
      );
      const writtenPath = await tauri.invoke<string>('croaghunt_write_bundle_folder', {
        folderPath: computedFolderPath,
        files: payloadFiles,
      });
      wroteToNativeDisk = true;
      resolvedStorageMode = 'tauri_native';
      resolvedFolderPath = writtenPath || computedFolderPath;
      resolvedFolderLabel = resolvedFolderPath;
    } catch {
      diskWarning =
        'Desktop folder write plugin unavailable; all 5 files were indexed in Local Vault and are ready for direct download.';
    }
  } else if (db && params.config.outputStorageMode === 'fs_access_handle') {
    // Attempt File System Access API subfolder write when user granted a local folder handle
    try {
      const rootHandle =
        (params.outputDirectoryHandleId
          ? await idbGetValue<FsDirectoryHandleLike>(
              db,
              STORE_DIR_HANDLES,
              params.outputDirectoryHandleId
            )
          : null) ??
        (await idbGetValue<FsDirectoryHandleLike>(db, STORE_DIR_HANDLES, 'default_output_root'));

      if (rootHandle) {
        const perm = rootHandle.queryPermission
          ? await rootHandle.queryPermission({ mode: 'readwrite' })
          : 'granted';
        const granted =
          perm === 'granted' ||
          (rootHandle.requestPermission
            ? (await rootHandle.requestPermission({ mode: 'readwrite' })) === 'granted'
            : false);

        if (granted) {
          const subDir = await rootHandle.getDirectoryHandle(folderName, { create: true });
          for (const item of allBlobsByRole) {
            const fh = await subDir.getFileHandle(item.filename, { create: true });
            const writable = await fh.createWritable();
            await writable.write(item.blob);
            await writable.close();
          }
          sessionDirHandleId = `session:${params.existingRecord.sessionId}`;
          await idbPutValue(db, STORE_DIR_HANDLES, sessionDirHandleId, subDir);
          wroteToNativeDisk = true;
          resolvedStorageMode = 'fs_access_handle';
          resolvedFolderLabel = `${rootHandle.name} / ${folderName}`;
          resolvedFolderPath = `${rootHandle.name}/${folderName}`;
        } else {
          diskWarning =
            'Folder write permission was declined; bundle is safely indexed in Local Browser Vault and can be downloaded individually.';
        }
      }
    } catch {
      diskWarning =
        'Could not write directly to the selected local folder; bundle is safely indexed in Local Browser Vault.';
    }
  }

  const outcomeSummary = summarizeSessionOutcome(params.tally);

  const finalizedRecord: SessionRecord = {
    ...params.existingRecord,
    status: 'finalized',
    updatedAtUtc: exportedAtUtc,
    finalizedAtUtc: exportedAtUtc,
    lastActiveStep: 5,
    metadata: params.metadata,
    config: {
      ...params.config,
      outputStorageMode: resolvedStorageMode,
      outputDirectoryLabel: resolvedFolderLabel,
      outputDirectoryPath: resolvedFolderPath,
    },
    provenance: params.provenance,
    hasUnboxingPhase: params.hasUnboxingPhase,
    outcomeSummary,
    transaction: params.transaction ?? params.existingRecord.transaction,
    bundle: {
      bundleId: built.manifest.bundleId,
      folderName,
      folderLabel: resolvedFolderLabel,
      folderPath: resolvedFolderPath,
      directoryHandleId: sessionDirHandleId,
      storageMode: resolvedStorageMode,
      integrityStatus: built.initialAuditEvent.overallResult === 'passed' ? 'verified' : 'tampered',
      lastVerifiedAtUtc: exportedAtUtc,
      manifest: built.manifest,
      files: built.indexedFiles,
      disputeMessagePreview: params.bundleFiles.disputeMessageText,
      certificate: params.certificate,
    },
    verificationHistory: [built.initialAuditEvent, ...params.existingRecord.verificationHistory],
    draftCheckpoint: undefined,
  };

  await saveLocalSession(finalizedRecord);

  return {
    record: finalizedRecord,
    manifestJsonString: built.manifestJsonString,
    wroteToNativeDisk,
    diskWarning,
  };
}

/**
 * Re-verifies an indexed session's bundle by reading all stored/disk files, checking every
 * SHA-256 checksum against `bundle-manifest.json`, and checking the Ed25519 signature +
 * raw video SHA-256 when available. Persists the resulting VerificationAuditEvent.
 */
export async function reverifyIndexedSession(
  record: SessionRecord,
  options?: {
    trigger?: VerificationAuditEvent['trigger'];
    rawVideoOverride?: Blob | null;
  }
): Promise<{
  updatedRecord: SessionRecord;
  report: BundleVerificationReport;
}> {
  if (!record.bundle) {
    throw new Error('This session does not have an exported Evidence Bundle yet.');
  }

  const fileDataByRole: Partial<Record<IndexedFileRole, Blob | null>> = {};
  for (const fileRef of record.bundle.files) {
    if (fileRef.role === 'bundle_manifest') continue;
    fileDataByRole[fileRef.role] = await getBundleArtifactBlob(
      record.sessionId,
      fileRef.role,
      fileRef,
      record.bundle.directoryHandleId
    );
  }

  const rawVideoBlob =
    options?.rawVideoOverride ??
    (await getBundleArtifactBlob(
      record.sessionId,
      'raw_video_source',
      undefined,
      record.bundle.directoryHandleId
    ));

  const report = await verifyBundleIntegrity({
    manifest: record.bundle.manifest,
    fileDataByRole,
    certificate: record.bundle.certificate ?? null,
    rawVideoInput: rawVideoBlob,
    trigger: options?.trigger ?? 'manual_history_reverify',
  });

  const checkedAtUtc = report.auditEvent.verifiedAtUtc;
  const statusMap = new Map(report.fileResults.map((r) => [r.role, r.status]));

  const updatedFiles: IndexedFileRef[] = record.bundle.files.map((f) => {
    if (f.role === 'bundle_manifest') {
      return { ...f, availability: 'available', lastCheckedAtUtc: checkedAtUtc };
    }
    const status = statusMap.get(f.role) ?? 'missing';
    return {
      ...f,
      availability: status,
      lastCheckedAtUtc: checkedAtUtc,
    };
  });

  const updatedRecord: SessionRecord = {
    ...record,
    updatedAtUtc: checkedAtUtc,
    bundle: {
      ...record.bundle,
      integrityStatus: report.integrityStatus,
      lastVerifiedAtUtc: checkedAtUtc,
      files: updatedFiles,
    },
    verificationHistory: [report.auditEvent, ...record.verificationHistory].slice(0, 30),
  };

  await saveLocalSession(updatedRecord);
  return { updatedRecord, report };
}

/**
 * Opens the local bundle folder on Windows/macOS/Linux (Tauri native shell) or returns a
 * structured non-blocking status message for Web preview.
 */
export async function openLocalBundleFolder(
  record: SessionRecord,
  os: ResolvedWindowChrome
): Promise<{ openedNatively: boolean; message: string }> {
  const folderPath = record.bundle?.folderPath;
  const tauri = getTauriBridge();
  if (tauri && folderPath) {
    try {
      await tauri.invoke('croaghunt_open_folder', { path: folderPath });
      const explorerName =
        os === 'macos' ? 'Finder' : os === 'windows' ? 'File Explorer' : 'File Manager';
      return {
        openedNatively: true,
        message: `Opened bundle directory in ${explorerName}.`,
      };
    } catch {
      // Fall through to browser response
    }
  }

  return {
    openedNatively: false,
    message: folderPath
      ? `Bundle location: ${folderPath}. Use the Download buttons below to save copies directly from Local Vault.`
      : 'Running in Web preview: all 5 bundle files are indexed in Local Browser Vault and ready to open or download below.',
  };
}

/**
 * Relinks a moved folder OR imports an external Evidence Bundle folder (via multi-file or
 * webkitdirectory selection) by parsing `bundle-manifest.json` + `verification-certificate.json`,
 * verifying every SHA-256 digest, and storing the files in the local ledger.
 */
export async function importOrRelinkBundleFromFiles(
  selectedFiles: File[],
  existingRecord?: SessionRecord
): Promise<{
  record: SessionRecord;
  report: BundleVerificationReport;
}> {
  const byLowerName = new Map<string, File>();
  for (const f of selectedFiles) {
    byLowerName.set(f.name.toLowerCase(), f);
  }

  const manifestFile = byLowerName.get('bundle-manifest.json');
  const certFile = byLowerName.get('verification-certificate.json');

  if (!manifestFile && !certFile) {
    throw new Error(
      'Selected folder must contain bundle-manifest.json or verification-certificate.json.'
    );
  }

  let manifest: BundleManifest | null = null;
  if (manifestFile) {
    const parsed = JSON.parse(await manifestFile.text()) as BundleManifest;
    if (!parsed || parsed.schemaVersion !== '1.0' || !Array.isArray(parsed.files)) {
      throw new Error('bundle-manifest.json has an unrecognized schema version.');
    }
    manifest = parsed;
  }

  let certificate: VerificationCertificate | null = null;
  if (certFile) {
    certificate = JSON.parse(await certFile.text()) as VerificationCertificate;
  }

  if (existingRecord && manifest && existingRecord.bundle) {
    if (
      manifest.sessionId !== existingRecord.sessionId &&
      manifest.bundleId !== existingRecord.bundle.bundleId
    ) {
      throw new Error(
        `Folder belongs to session ${manifest.sessionId}, not ${existingRecord.sessionId}.`
      );
    }
  }

  const nowIso = new Date().toISOString();
  const targetSessionId =
    existingRecord?.sessionId ??
    manifest?.sessionId ??
    certificate?.payload.sessionId ??
    `vs_imp_${Date.now().toString(36)}`;

  // If only verification-certificate.json was supplied without bundle-manifest.json, synthesize a manifest
  if (!manifest && certificate) {
    const certText = JSON.stringify(certificate, null, 2);
    const built = await buildBundleManifestPackage({
      sessionId: targetSessionId,
      metadata: {
        name:
          existingRecord?.metadata.name ??
          `Imported Bundle ${certificate.payload.lockedManifest.orderReference ?? targetSessionId}`,
        purpose: existingRecord?.metadata.purpose ?? 'dispute_claim',
        caseReferenceId: certificate.payload.lockedManifest.orderReference,
        ownerName: existingRecord?.metadata.ownerName ?? 'Imported Local Operator',
        game: certificate.payload.lockedManifest.game,
        tags: ['Imported'],
      },
      certificate,
      artifacts: [
        {
          role: 'verification_certificate',
          filename: 'verification-certificate.json',
          mimeType: 'application/json',
          data: certText,
        },
      ],
      exportedAtUtc: certificate.payload.certifiedAtUtc || nowIso,
    });
    manifest = built.manifest;
  }

  if (!manifest) {
    throw new Error('Unable to resolve bundle manifest.');
  }

  const db = await openLedgerDb();
  const fileDataByRole: Partial<Record<IndexedFileRole, Blob | null>> = {};

  for (const entry of manifest.files) {
    const matchedFile = byLowerName.get(entry.filename.toLowerCase()) ?? null;
    fileDataByRole[entry.role] = matchedFile;
    if (matchedFile && db) {
      await idbPutValue(db, STORE_BLOBS, `${targetSessionId}:${entry.role}`, matchedFile);
    }
  }
  if (manifestFile && db) {
    await idbPutValue(db, STORE_BLOBS, `${targetSessionId}:bundle_manifest`, manifestFile);
  }

  // Detect optional raw video file in folder
  const rawVideoCandidate = selectedFiles.find(
    (f) =>
      f.type.startsWith('video/') &&
      !manifest!.files.some((mf) => mf.filename.toLowerCase() === f.name.toLowerCase())
  );

  const report = await verifyBundleIntegrity({
    manifest,
    fileDataByRole,
    certificate,
    rawVideoInput: rawVideoCandidate ?? null,
    trigger: 'verify_tab_import',
  });

  const relPathRoot =
    (selectedFiles[0] as File & { webkitRelativePath?: string })?.webkitRelativePath?.split('/')[0] ||
    buildBundleFolderName({
      sessionId: targetSessionId,
      caseReferenceId: manifest.metadata.caseReferenceId,
      createdAtUtc: manifest.exportedAtUtc,
    });

  const statusByRole = new Map(report.fileResults.map((r) => [r.role, r.status]));
  const indexedFiles: IndexedFileRef[] = [
    ...manifest.files.map((mf) => ({
      ...mf,
      blobStoreKey: `${targetSessionId}:${mf.role}`,
      availability: statusByRole.get(mf.role) ?? ('missing' as const),
      lastCheckedAtUtc: nowIso,
    })),
    {
      role: 'bundle_manifest' as const,
      filename: 'bundle-manifest.json',
      relativePath: 'bundle-manifest.json',
      blobStoreKey: `${targetSessionId}:bundle_manifest`,
      mimeType: 'application/json',
      byteSize: manifestFile?.size ?? JSON.stringify(manifest).length,
      sha256: await import('../engine/certificateVerifier').then((m) =>
        m.computeSha256Hex(manifestFile ?? JSON.stringify(manifest, null, 2))
      ),
      availability: 'available' as const,
      lastCheckedAtUtc: nowIso,
    },
  ];

  const disputeText = byLowerName.get('dispute-message.txt')
    ? await byLowerName.get('dispute-message.txt')!.text()
    : existingRecord?.bundle?.disputeMessagePreview;

  const outcomeSummary =
    existingRecord?.outcomeSummary ??
    (certificate
      ? {
          counts: certificate.payload.finalTally.counts,
          hasDiscrepancies:
            certificate.payload.finalTally.counts.variantMismatch +
              certificate.payload.finalTally.counts.extra +
              certificate.payload.finalTally.counts.unidentified +
              certificate.payload.finalTally.counts.missingRemaining >
            0,
          discrepancyCount:
            certificate.payload.finalTally.counts.variantMismatch +
            certificate.payload.finalTally.counts.extra +
            certificate.payload.finalTally.counts.unidentified +
            certificate.payload.finalTally.counts.missingRemaining,
          missingCardNames: certificate.payload.finalTally.missingItems.map((m) => m.cardName),
          discrepancyHighlights: certificate.payload.finalTally.reveals
            .filter((r) => r.outcome !== 'Matched')
            .slice(0, 24)
            .map((r) => ({
              revealIndex: r.revealIndex,
              timestampMs: r.timestampMs,
              cardName: r.detectedName || 'Unidentified Card',
              outcome: r.outcome,
              detail: r.discrepancyDetail,
            })),
        }
      : undefined);

  const nextRecord: SessionRecord = {
    sessionId: targetSessionId,
    status: 'finalized',
    createdAtUtc: existingRecord?.createdAtUtc ?? manifest.exportedAtUtc,
    updatedAtUtc: nowIso,
    finalizedAtUtc: existingRecord?.finalizedAtUtc ?? manifest.exportedAtUtc,
    lastActiveStep: 5,
    metadata: existingRecord?.metadata ?? manifest.metadata,
    config: existingRecord?.config ?? {
      outputDirectoryLabel: relPathRoot,
      outputStorageMode: 'browser_vault',
      privacyBlurAndMute: true,
      peelSensitivity: 'standard',
      includeBundleManifest: true,
      retainRawVideoLink: Boolean(rawVideoCandidate),
    },
    resolutionStatus: existingRecord?.resolutionStatus ?? 'open',
    followUpNotes: existingRecord?.followUpNotes,
    provenance: existingRecord?.provenance ?? certificate?.payload.provenance,
    hasUnboxingPhase: existingRecord?.hasUnboxingPhase ?? certificate?.payload.hasUnboxingPhase,
    outcomeSummary,
    transaction: existingRecord?.transaction,
    bundle: {
      bundleId: manifest.bundleId,
      folderName: relPathRoot,
      folderLabel: relPathRoot,
      folderPath: existingRecord?.bundle?.folderPath,
      storageMode: existingRecord?.bundle?.storageMode ?? 'browser_vault',
      integrityStatus: report.integrityStatus,
      lastVerifiedAtUtc: nowIso,
      manifest,
      files: indexedFiles,
      disputeMessagePreview: disputeText,
      certificate: certificate ?? existingRecord?.bundle?.certificate,
    },
    verificationHistory: [report.auditEvent, ...(existingRecord?.verificationHistory ?? [])].slice(
      0,
      30
    ),
  };

  await saveLocalSession(nextRecord);
  return { record: nextRecord, report };
}
