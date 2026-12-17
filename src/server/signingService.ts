import crypto from 'crypto';
import type {
  VerificationCertificate,
  VerificationCertificatePayload,
} from '../types/domain';
import { canonicalJsonStringify } from '../engine/certificateVerifier';

export class SigningService {
  private readonly privateKey: crypto.KeyObject;
  private readonly publicKeyPem: string;
  private readonly publicKeyFingerprint: string;

  constructor(privateKeyPem?: string) {
    if (privateKeyPem && privateKeyPem.trim().length > 0) {
      this.privateKey = crypto.createPrivateKey(privateKeyPem);
      const pubKey = crypto.createPublicKey(this.privateKey);
      this.publicKeyPem = pubKey.export({ type: 'spki', format: 'pem' }).toString();
      const spkiDer = pubKey.export({ type: 'spki', format: 'der' });
      const hash = crypto.createHash('sha256').update(spkiDer).digest('hex');
      this.publicKeyFingerprint = `sha256:${hash.slice(0, 24)}`;
    } else {
      const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
      this.privateKey = privateKey;
      this.publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
      const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
      const hash = crypto.createHash('sha256').update(spkiDer).digest('hex');
      this.publicKeyFingerprint = `sha256:${hash.slice(0, 24)}`;
    }
  }

  public getPublicKeyInfo(): {
    algorithm: 'Ed25519';
    publicKeyPem: string;
    publicKeyFingerprint: string;
  } {
    return {
      algorithm: 'Ed25519',
      publicKeyPem: this.publicKeyPem,
      publicKeyFingerprint: this.publicKeyFingerprint,
    };
  }

  public signPayload(payload: VerificationCertificatePayload): VerificationCertificate {
    const canonical = canonicalJsonStringify(payload);
    const signature = crypto.sign(null, Buffer.from(canonical, 'utf8'), this.privateKey);
    return {
      payload,
      signatureBase64: signature.toString('base64'),
      algorithm: 'Ed25519',
      publicKeyPem: this.publicKeyPem,
      publicKeyFingerprint: this.publicKeyFingerprint,
    };
  }
}
