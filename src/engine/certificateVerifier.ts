import type { VerificationCertificate } from '../types/domain';

/**
 * Deterministic canonical JSON stringification (deep sorted object keys, no whitespace).
 * Used identically on server (Ed25519 signing) and client (Web Crypto Ed25519 verification).
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`);
  return `{${entries.join(',')}}`;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

export function pemToSpkiDerBytes(pem: string): Uint8Array {
  const stripped = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  return base64ToBytes(stripped);
}

export async function computeSha256Hex(
  input: ArrayBuffer | Uint8Array | Blob | string
): Promise<string> {
  let buffer: ArrayBuffer;
  if (typeof input === 'string') {
    const encoded = new TextEncoder().encode(input);
    buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
  } else if (input instanceof Uint8Array) {
    buffer = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer;
  } else if (typeof Blob !== 'undefined' && input instanceof Blob) {
    buffer = await input.arrayBuffer();
  } else {
    buffer = input as ArrayBuffer;
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  return bytesToHex(new Uint8Array(digest));
}

export interface CertificateVerificationReport {
  valid: boolean;
  signatureValid: boolean;
  fingerprintValid: boolean;
  videoHashChecked: boolean;
  videoHashValid: boolean | null;
  computedVideoSha256?: string;
  expectedVideoSha256: string;
  computedPublicKeyFingerprint: string;
  failureReasons: string[];
}

/**
 * Zero-upload client-side (and Node-compatible) Ed25519 + SHA-256 Verification Certificate checker.
 */
export async function verifyVerificationCertificate(params: {
  certificate: VerificationCertificate;
  rawVideoInput?: ArrayBuffer | Uint8Array | Blob | null;
  expectedPublicKeyPem?: string;
}): Promise<CertificateVerificationReport> {
  const { certificate, rawVideoInput, expectedPublicKeyPem } = params;
  const failureReasons: string[] = [];

  if (!certificate || !certificate.payload || !certificate.signatureBase64 || !certificate.publicKeyPem) {
    return {
      valid: false,
      signatureValid: false,
      fingerprintValid: false,
      videoHashChecked: false,
      videoHashValid: null,
      expectedVideoSha256: '',
      computedPublicKeyFingerprint: '',
      failureReasons: ['Certificate JSON is missing required payload, signature, or public key fields.'],
    };
  }

  let signatureValid = false;
  let fingerprintValid = false;
  let computedPublicKeyFingerprint = '';

  try {
    const pemToUse = expectedPublicKeyPem ?? certificate.publicKeyPem;
    const spkiBytes = pemToSpkiDerBytes(pemToUse);
    const spkiHash = await computeSha256Hex(spkiBytes);
    computedPublicKeyFingerprint = `sha256:${spkiHash.slice(0, 24)}`;
    fingerprintValid =
      certificate.publicKeyFingerprint === computedPublicKeyFingerprint ||
      certificate.publicKeyFingerprint === spkiHash;

    if (!fingerprintValid) {
      failureReasons.push('Public key fingerprint mismatch against embedded SPKI key.');
    }

    const spkiBuf = spkiBytes.buffer.slice(
      spkiBytes.byteOffset,
      spkiBytes.byteOffset + spkiBytes.byteLength
    ) as ArrayBuffer;

    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'spki',
      spkiBuf,
      { name: 'Ed25519' },
      false,
      ['verify']
    );

    const canonicalPayloadBytes = new TextEncoder().encode(
      canonicalJsonStringify(certificate.payload)
    );
    const sigBytes = base64ToBytes(certificate.signatureBase64);
    const sigBuf = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;
    const payloadBuf = canonicalPayloadBytes.buffer.slice(
      canonicalPayloadBytes.byteOffset,
      canonicalPayloadBytes.byteOffset + canonicalPayloadBytes.byteLength
    ) as ArrayBuffer;

    signatureValid = await globalThis.crypto.subtle.verify(
      { name: 'Ed25519' },
      cryptoKey,
      sigBuf,
      payloadBuf
    );

    if (!signatureValid) {
      failureReasons.push(
        'Ed25519 cryptographic signature verification failed: certificate payload or timestamp was altered.'
      );
    }
  } catch (err) {
    failureReasons.push(
      `Cryptographic verification error: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  let videoHashChecked = false;
  let videoHashValid: boolean | null = null;
  let computedVideoSha256: string | undefined;

  if (rawVideoInput) {
    videoHashChecked = true;
    computedVideoSha256 = await computeSha256Hex(rawVideoInput);
    videoHashValid =
      computedVideoSha256.toLowerCase() === certificate.payload.rawVideoSha256.toLowerCase();
    if (!videoHashValid) {
      failureReasons.push(
        'Raw video SHA-256 hash does not match the certified hash in Verification Certificate.'
      );
    }
  }

  const valid =
    signatureValid && fingerprintValid && (!videoHashChecked || videoHashValid === true);

  return {
    valid,
    signatureValid,
    fingerprintValid,
    videoHashChecked,
    videoHashValid,
    computedVideoSha256,
    expectedVideoSha256: certificate.payload.rawVideoSha256,
    computedPublicKeyFingerprint,
    failureReasons,
  };
}
