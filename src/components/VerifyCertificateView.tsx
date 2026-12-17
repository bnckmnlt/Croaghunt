import { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  FileJson,
  Film,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { VerificationCertificate } from '../types/domain';
import {
  verifyVerificationCertificate,
  type CertificateVerificationReport,
} from '../engine/certificateVerifier';
import { formatTimestampMMSS } from '../media/evidenceCompositor';

interface VerifyCertificateViewProps {
  activeSessionVideoBlob: Blob | null;
  activeSessionVideoName: string;
  activeSessionCertificate: VerificationCertificate | null;
}

export function VerifyCertificateView({
  activeSessionVideoBlob,
  activeSessionVideoName,
  activeSessionCertificate,
}: VerifyCertificateViewProps) {
  const [videoFile, setVideoFile] = useState<Blob | null>(null);
  const [videoName, setVideoName] = useState<string>('');
  const [certObj, setCertObj] = useState<VerificationCertificate | null>(null);
  const [certName, setCertName] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [report, setReport] = useState<CertificateVerificationReport | null>(null);

  async function runVerification(
    cert: VerificationCertificate,
    vid: Blob | null
  ) {
    setVerifying(true);
    setParseError(null);
    try {
      const res = await verifyVerificationCertificate({
        certificate: cert,
        rawVideoInput: vid,
      });
      setReport(res);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Verification error.');
    } finally {
      setVerifying(false);
    }
  }

  async function handleCertFileSelected(file: File | null) {
    if (!file) return;
    setParseError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as VerificationCertificate;
      setCertObj(parsed);
      setCertName(file.name);
      await runVerification(parsed, videoFile);
    } catch {
      setParseError('Could not read Verification Certificate JSON file.');
      setReport(null);
    }
  }

  async function handleVideoFileSelected(file: File | null) {
    if (!file) return;
    setVideoFile(file);
    setVideoName(file.name);
    if (certObj) {
      await runVerification(certObj, file);
    }
  }

  async function handleLoadActiveSessionBundle() {
    if (!activeSessionCertificate) return;
    setCertObj(activeSessionCertificate);
    setCertName('verification-certificate.json (Current Session)');
    setVideoFile(activeSessionVideoBlob);
    setVideoName(activeSessionVideoName || 'raw-session-video.webm');
    await runVerification(activeSessionCertificate, activeSessionVideoBlob);
  }

  async function handleSimulateTamperTest() {
    if (!certObj) return;
    const tampered: VerificationCertificate = structuredClone(certObj);
    if (tampered.payload.finalTally.reveals.length > 0) {
      const current = tampered.payload.finalTally.reveals[0].outcome;
      tampered.payload.finalTally.reveals[0].outcome =
        current === 'Matched' ? 'Extra' : 'Matched';
    } else {
      tampered.payload.certifiedAtUtc = '2099-01-01T00:00:00.000Z';
    }
    setCertObj(tampered);
    setCertName(`${certName || 'verification-certificate.json'} [TAMPERED 1 FIELD]`);
    await runVerification(tampered, videoFile);
  }

  return (
    <div className="space-y-5">
      {/* Compact Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-[#1C263E] pb-3.5">
        <div>
          <p className="font-mono text-xs text-[#F5B82E]">Zero-Upload Proof Checker</p>
          <h1 className="mt-0.5 text-xl font-bold text-white">
            Verify an Evidence Bundle Locally
          </h1>
          <p className="mt-0.5 max-w-[66ch] text-xs text-[#8E9DC0]">
            Select a Verification Certificate and its raw video below to confirm neither file was
            modified. Hashing and Ed25519 checks run 100% locally with zero uploads.
          </p>
        </div>

        {activeSessionCertificate && (
          <button
            type="button"
            onClick={handleLoadActiveSessionBundle}
            className="inline-flex items-center gap-2 rounded-lg border border-[#4F7CFF]/45 bg-[#4F7CFF]/12 px-3.5 py-1.5 text-xs font-semibold text-[#8FB0FF] hover:bg-[#4F7CFF]/20 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Load Active Session Bundle</span>
          </button>
        )}
      </div>

      {/* Unified Two-Slot Hairline Intake Strip (Zero Heavy Dashed Card Boxes) */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1C263E] border-y border-[#1C263E]">
        <label
          htmlFor="verify-cert-input"
          className="group flex cursor-pointer items-center justify-between gap-4 py-3.5 md:pr-6 hover:bg-[#0E1628]/55 transition-colors"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <FileJson className="mt-0.5 h-5 w-5 text-[#4F7CFF] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {certName || '1. Select verification-certificate.json'}
              </p>
              <p className="mt-0.5 text-xs text-[#7E8FB4]">
                Checks the server Ed25519 signature and timestamped card log
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs font-medium text-[#C6D1EA] group-hover:border-[#4F7CFF] group-hover:text-white transition-colors whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{certObj ? 'Replace JSON' : 'Choose JSON'}</span>
          </span>
          <input
            id="verify-cert-input"
            type="file"
            aria-label="Upload Verification Certificate JSON"
            accept=".json,application/json"
            onChange={(e) => handleCertFileSelected(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
        </label>

        <label
          htmlFor="verify-video-input"
          className="group flex cursor-pointer items-center justify-between gap-4 py-3.5 md:pl-6 hover:bg-[#0E1628]/55 transition-colors"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <Film className="mt-0.5 h-5 w-5 text-[#22C55E] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {videoName || '2. Select Raw Video (.mp4, .mov, .webm)'}
              </p>
              <p className="mt-0.5 text-xs text-[#7E8FB4]">
                Computes SHA-256 in memory without uploading video bytes
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2A45] bg-[#0B101E]/85 px-3 py-1.5 text-xs font-medium text-[#C6D1EA] group-hover:border-[#22C55E] group-hover:text-white transition-colors whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{videoFile ? 'Replace Video' : 'Choose Video'}</span>
          </span>
          <input
            id="verify-video-input"
            type="file"
            aria-label="Upload raw video file for SHA-256 check"
            accept="video/*"
            onChange={(e) => handleVideoFileSelected(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
        </label>
      </div>

      {parseError && (
        <p className="rounded-lg border border-[#E85D4A]/40 bg-[#E85D4A]/10 px-4 py-3 text-xs text-[#F5A89E]">
          {parseError}
        </p>
      )}

      {/* Open Cryptographic Verification Ledger (Zero Outer Card Box) */}
      {!report || !certObj ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-[#C6D1EA]">
            Waiting for a Verification Certificate
          </p>
          <p className="mt-1 max-w-md mx-auto text-xs leading-relaxed text-[#6F7FA3]">
            Choose a <span className="font-mono text-[#9BA8C7]">verification-certificate.json</span>{' '}
            above{activeSessionCertificate ? ', or load your active session bundle' : ''} to inspect
            its Ed25519 signature and SHA-256 video binding.
          </p>
        </div>
      ) : (
        <section className="space-y-6">
          {/* Open Verdict Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              {report.valid ? (
                <ShieldCheck className="mt-0.5 h-6 w-6 text-[#22C55E] shrink-0" aria-hidden="true" />
              ) : (
                <AlertOctagon className="mt-0.5 h-6 w-6 text-[#E85D4A] shrink-0" aria-hidden="true" />
              )}
              <div>
                <h2
                  className={`text-xl font-bold ${
                    report.valid ? 'text-[#22C55E]' : 'text-[#E85D4A]'
                  }`}
                >
                  {verifying
                    ? 'Checking Cryptographic Proof...'
                    : report.valid
                      ? 'Verification Certificate Authentic & Untampered'
                      : 'Tamper Detected — Verification Failed'}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs font-mono text-[#8E9DC0] tabular-nums">
                  <span>Certified {certObj.payload.certifiedAtUtc}</span>
                  <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                  <span className="text-[#8FB0FF]">{certObj.payload.provenance}</span>
                  <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                  <span>
                    {certObj.payload.hasUnboxingPhase
                      ? 'Unboxing Phase Included'
                      : 'Count-Only Session'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSimulateTamperTest}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5B82E]/40 bg-[#F5B82E]/10 px-3.5 py-2 text-xs font-semibold text-[#F5B82E] hover:bg-[#F5B82E]/18 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Test 1-Field Tamper Detection</span>
            </button>
          </div>

          {/* 3-Column Cryptographic Check Strip Separated Only by Hairlines */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#1C263E] border-y border-[#1C263E] py-5 text-xs font-mono">
            <div className="pb-4 md:pb-0 md:pr-6">
              <p className="text-[#7E8FB4]">Ed25519 Signature</p>
              <p
                className={`mt-1.5 flex items-center gap-1.5 text-sm font-bold ${
                  report.signatureValid ? 'text-[#22C55E]' : 'text-[#E85D4A]'
                }`}
              >
                {report.signatureValid ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertOctagon className="h-4 w-4" />
                )}
                <span>{report.signatureValid ? 'VALID' : 'INVALID'}</span>
              </p>
            </div>

            <div className="py-4 md:py-0 md:px-6">
              <p className="text-[#7E8FB4]">Signer Fingerprint</p>
              <p
                className={`mt-1.5 text-sm font-bold ${
                  report.fingerprintValid ? 'text-[#22C55E]' : 'text-[#E85D4A]'
                }`}
              >
                {report.fingerprintValid ? 'MATCHED' : 'MISMATCH'}
              </p>
              <p className="mt-1 truncate text-[11px] text-[#6F7FA3]">
                {report.computedPublicKeyFingerprint}
              </p>
            </div>

            <div className="pt-4 md:pt-0 md:pl-6">
              <p className="text-[#7E8FB4]">Raw Video SHA-256</p>
              <p
                className={`mt-1.5 text-sm font-bold ${
                  !report.videoHashChecked
                    ? 'text-[#8E9DC0]'
                    : report.videoHashValid
                      ? 'text-[#22C55E]'
                      : 'text-[#E85D4A]'
                }`}
              >
                {!report.videoHashChecked
                  ? 'NO VIDEO SUPPLIED'
                  : report.videoHashValid
                    ? 'BIT-EXACT MATCH'
                    : 'HASH MISMATCH'}
              </p>
              <p className="mt-1 truncate text-[11px] text-[#6F7FA3] tabular-nums">
                {report.computedVideoSha256 || report.expectedVideoSha256}
              </p>
            </div>
          </div>

          {report.failureReasons.length > 0 && (
            <div className="rounded-lg border border-[#E85D4A]/40 bg-[#E85D4A]/10 p-4 space-y-1 text-xs text-[#F5A89E]">
              {report.failureReasons.map((reason, idx) => (
                <p key={idx}>{reason}</p>
              ))}
            </div>
          )}

          {/* Flush Certified Audit Log Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Certified Timestamped Card Tally
              </h3>
              <div className="flex items-center gap-2.5 text-xs font-mono text-[#8E9DC0] tabular-nums">
                <span>{certObj.payload.finalTally.reveals.length} reveals</span>
                <span aria-hidden="true" className="text-[#2E3D61]">/</span>
                <span className="text-[#E85D4A]">
                  {certObj.payload.finalTally.counts.missingRemaining} Missing
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border-y border-[#1C263E]">
              <table className="w-full text-left text-xs font-mono">
                <thead className="border-b border-[#1C263E] text-[#7E8FB4]">
                  <tr>
                    <th className="py-2.5 pr-3 font-medium">#</th>
                    <th className="py-2.5 px-3 font-medium">Time</th>
                    <th className="py-2.5 px-3 font-medium">Card Name</th>
                    <th className="py-2.5 px-3 font-medium">Printing</th>
                    <th className="py-2.5 px-3 font-medium">Outcome</th>
                    <th className="py-2.5 pl-3 font-medium">Attribution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#162036]">
                  {certObj.payload.finalTally.reveals.map((r) => (
                    <tr key={r.revealIndex} className="hover:bg-[#10182C]/65">
                      <td className="py-2.5 pr-3 text-[#7E8FB4] tabular-nums">{r.revealIndex}</td>
                      <td className="py-2.5 px-3 text-[#C6D1EA] tabular-nums">
                        [{formatTimestampMMSS(r.timestampMs)}]
                      </td>
                      <td className="py-2.5 px-3 font-sans font-medium text-white">
                        {r.detectedName || 'Unidentified'}
                      </td>
                      <td className="py-2.5 px-3 text-[#8E9DC0]">
                        <span>
                          {r.detectedSetCode || '—'} #{r.detectedCollectorNumber || '—'}
                        </span>
                        <span className="ml-2.5 text-[#6F7FA3]">{r.detectedFinish}</span>
                      </td>
                      <td
                        className={`py-2.5 px-3 font-semibold ${
                          r.outcome === 'Matched'
                            ? 'text-[#22C55E]'
                            : r.outcome === 'Extra'
                              ? 'text-[#668EFF]'
                              : 'text-[#F5B82E]'
                        }`}
                      >
                        {r.outcome}
                      </td>
                      <td
                        className={`py-2.5 pl-3 ${
                          r.attribution === 'User-Annotated' ? 'text-[#F5B82E]' : 'text-[#8FB0FF]'
                        }`}
                      >
                        {r.attribution}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
