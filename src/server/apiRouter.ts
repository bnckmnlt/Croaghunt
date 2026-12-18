import crypto from 'crypto';
import express from 'express';
import type {
  AuthProviderMode,
  CardGame,
  ExpectedManifest,
  ProvenanceTier,
  RawCardIdentification,
  VerificationCertificatePayload,
} from '../types/domain';
import { CreditStore, POLAR_PRODUCTS, type PolarProductSpec } from './creditStore';
import { redactSensitiveTokens } from './envSecurity';
import { SaasAuthStore } from './saasAuthStore';
import { SigningService } from './signingService';
import type { GeminiClientAdapter } from './geminiService';

export const MAX_CROPS_PER_SESSION = 220;
export const MAX_CROP_BYTES = 450 * 1024; // 450 KB per JPEG crop

const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{3,80}$/;
const DEVICE_ID_PATTERN = /^[a-zA-Z0-9_-]{3,80}$/;
const ALLOWED_ORDER_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

export interface ApiRouterDependencies {
  gemini: GeminiClientAdapter;
  credits: CreditStore;
  signer: SigningService;
  saasAuth?: SaasAuthStore;
  polarWebhookSecret?: string;
  billingCheckoutBaseUrl?: string;
  requireWebhookSecret?: boolean;
  rateLimitMaxRequests?: number;
  rateLimitWindowMs?: number;
}

function estimateBase64Bytes(base64OrDataUrl: string): number {
  const idx = base64OrDataUrl.indexOf(',');
  const raw = idx >= 0 ? base64OrDataUrl.slice(idx + 1) : base64OrDataUrl;
  return Math.floor((raw.length * 3) / 4);
}

export function verifyPolarHmacSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader) return false;
  const hmac = crypto.createHmac('sha256', secret);
  if (Buffer.isBuffer(rawBody)) {
    hmac.update(rawBody);
  } else {
    hmac.update(rawBody, 'utf8');
  }
  const expected = hmac.digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(provided, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeClientError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  // Never expose local filesystem paths, credentials, or raw stack traces to API callers
  const msg = redactSensitiveTokens(err.message).trim();
  if (!msg || msg.length > 260) return fallback;
  return msg;
}

/**
 * Lightweight in-memory sliding-window API rate limiter (zero external deps).
 */
function createRateLimiter(maxRequests: number, windowMs: number): express.RequestHandler {
  const hitsByIp = new Map<string, number[]>();

  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const prev = (hitsByIp.get(ip) ?? []).filter((ts) => ts > cutoff);

    if (prev.length >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((prev[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    prev.push(now);
    hitsByIp.set(ip, prev);

    // Opportunistic bound to keep memory strictly bounded
    if (hitsByIp.size > 2000) {
      for (const [key, list] of hitsByIp.entries()) {
        if (list.every((ts) => ts <= cutoff)) {
          hitsByIp.delete(key);
        }
      }
    }

    next();
  };
}

export function createApiRouter(deps: ApiRouterDependencies): express.Router {
  const router = express.Router();
  const saasAuth = deps.saasAuth ?? new SaasAuthStore();

  const maxReqs = deps.rateLimitMaxRequests ?? 120;
  const windowMs = deps.rateLimitWindowMs ?? 60_000;
  router.use(createRateLimiter(maxReqs, windowMs));

  // Reject cross-origin form/text POSTs without application/json Content-Type (415)
  router.use((req, res, next) => {
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      const contentType = (req.header('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        res.status(415).json({
          error: 'Content-Type must be application/json.',
        });
        return;
      }
    }
    next();
  });

  // Validate Authorization: Bearer token whenever supplied on non-logout API routes
  router.use((req, res, next) => {
    if (req.path === '/auth/logout' || req.path === '/auth/saas-exchange' || req.path === '/webhooks/polar') {
      next();
      return;
    }
    const authHeader = req.header('authorization');
    if (authHeader && authHeader.trim().length > 0) {
      const verified = saasAuth.verifyAuthorizationHeader(authHeader);
      if (!verified) {
        res.status(401).json({
          error: 'Invalid or expired Croaghunt session token. Please sign in again.',
        });
        return;
      }
    }
    next();
  });

  router.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'croaghunt-proxy',
      version: '1.0.0',
      saasGateway: saasAuth.hasRemoteUpstream() ? 'remote_upstream' : 'local_emulator',
    });
  });

  /**
   * POST /api/auth/saas-exchange
   * Exchanges a desktop sign-in choice ('croaghunt_cloud' centralized SaaS login vs 'local_builtin'
   * direct server Gemini key) for a short-lived in-memory Bearer token.
   * Never returns or embeds raw GEMINI_API_KEY in client payloads.
   */
  router.post('/auth/saas-exchange', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as {
      provider?: AuthProviderMode;
      emailHint?: string;
    };

    if (body?.provider !== 'croaghunt_cloud' && body?.provider !== 'local_builtin') {
      res.status(400).json({
        error: 'provider must be croaghunt_cloud or local_builtin.',
      });
      return;
    }

    const issued = saasAuth.issueSession({
      provider: body.provider,
      emailHint: typeof body.emailHint === 'string' ? body.emailHint : undefined,
    });
    deps.credits.setAccountEmail(issued.session.accountEmail);

    res.json({
      ok: true,
      accessToken: issued.accessToken,
      session: issued.session,
      account: deps.credits.getState(),
    });
  });

  /**
   * GET /api/auth/session
   * Inspects active in-memory Bearer session state without exposing server secrets.
   */
  router.get('/auth/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = req.header('authorization');
    const verified = saasAuth.verifyAuthorizationHeader(authHeader);
    res.json({
      session: verified ?? saasAuth.getUnauthenticatedFallbackState(),
      account: deps.credits.getState(),
    });
  });

  /**
   * POST /api/auth/logout
   * Revokes the active Bearer session token on the server.
   */
  router.post('/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const revoked = saasAuth.revokeAuthorizationHeader(req.header('authorization'));
    deps.credits.setAccountEmail('collector@croaghunt.local');
    res.json({
      ok: true,
      revoked,
      session: saasAuth.getUnauthenticatedFallbackState(),
      account: deps.credits.getState(),
    });
  });

  router.get('/public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(deps.signer.getPublicKeyInfo());
  });

  router.get('/credits', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const verified = saasAuth.verifyAuthorizationHeader(req.header('authorization'));
    res.json({
      account: deps.credits.getState(),
      products: Object.values(POLAR_PRODUCTS),
      session: verified ?? saasAuth.getUnauthenticatedFallbackState(),
    });
  });

  router.get('/devices', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      devices: deps.credits.listDevices(),
      account: deps.credits.getState(),
    });
  });

  router.post('/devices/revoke', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    if (!DEVICE_ID_PATTERN.test(deviceId)) {
      res.status(400).json({ error: 'Valid deviceId is required.' });
      return;
    }
    const revoked = deps.credits.revokeDevice(deviceId);
    res.json({
      ok: true,
      revoked,
      devices: deps.credits.listDevices(),
      account: deps.credits.getState(),
    });
  });

  /**
   * POST /api/billing/checkout
   * Initiates a Polar.sh / Croaghunt SaaS billing checkout session for a validated product tier.
   * - When CROAGHUNT_SAAS_BILLING_URL or POLAR_CHECKOUT_URL is configured, returns a validated HTTPS
   *   redirect URL so Polar.sh fulfills entitlements asynchronously via POST /api/webhooks/polar.
   * - In production (requireWebhookSecret=true), fails closed (503) if no external checkout URL is set.
   * - In local non-production development when unconfigured, fulfills preview credits cleanly.
   */
  router.post('/billing/checkout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.body as {
      productId?: PolarProductSpec['productId'];
    };

    if (!productId || !(productId in POLAR_PRODUCTS)) {
      res.status(400).json({ error: 'Unknown Polar productId.' });
      return;
    }

    const rawCheckoutBase = (
      deps.billingCheckoutBaseUrl ??
      process.env.CROAGHUNT_SAAS_BILLING_URL ??
      process.env.POLAR_CHECKOUT_URL ??
      ''
    ).trim();
    const isProd = deps.requireWebhookSecret ?? process.env.NODE_ENV === 'production';

    if (rawCheckoutBase.length > 0) {
      let targetUrl: URL;
      try {
        targetUrl = new URL(rawCheckoutBase);
      } catch {
        res.status(500).json({ error: 'Configured billing checkout URL is invalid.' });
        return;
      }

      const isLocalHttp =
        targetUrl.protocol === 'http:' &&
        (targetUrl.hostname === 'localhost' || targetUrl.hostname === '127.0.0.1');
      if (targetUrl.protocol !== 'https:' && !isLocalHttp) {
        res.status(500).json({
          error: 'Configured billing checkout URL must use HTTPS.',
        });
        return;
      }

      const verified = saasAuth.verifyAuthorizationHeader(req.header('authorization'));
      const email = verified?.accountEmail ?? deps.credits.getState().accountEmail;
      targetUrl.searchParams.set('product', productId);
      targetUrl.searchParams.set('email', email);
      targetUrl.searchParams.set('source', 'croaghunt-desktop');

      res.json({
        ok: true,
        mode: 'redirect',
        productId,
        checkoutUrl: targetUrl.toString(),
      });
      return;
    }

    if (isProd) {
      res.status(503).json({
        error:
          'Polar checkout URL (CROAGHUNT_SAAS_BILLING_URL or POLAR_CHECKOUT_URL) must be configured in production.',
      });
      return;
    }

    const previewOrderId = `pol_local_${crypto.randomBytes(6).toString('hex')}`;
    const fulfillment = deps.credits.fulfillPolarPurchase({
      productId,
      orderId: previewOrderId,
    });

    res.json({
      ok: true,
      mode: 'local_preview',
      orderId: previewOrderId,
      credited: fulfillment.credited,
      account: fulfillment.state,
    });
  });

  /**
   * Polar.sh Merchant of Record webhook fulfillment endpoint.
   * Verifies HMAC-SHA256 over exact raw HTTP body bytes when POLAR_WEBHOOK_SECRET is configured,
   * and refuses unauthenticated webhooks in production when requireWebhookSecret is enabled.
   */
  router.post('/webhooks/polar', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const secret = (deps.polarWebhookSecret ?? process.env.POLAR_WEBHOOK_SECRET ?? '').trim();
    const requireSecret =
      deps.requireWebhookSecret ?? process.env.NODE_ENV === 'production';

    if (requireSecret && !secret) {
      res.status(503).json({
        error: 'Polar webhook signing secret is required in production.',
      });
      return;
    }

    if (secret.length > 0) {
      const sig = req.header('x-polar-signature');
      const rawBody =
        (req as express.Request & { rawBody?: Buffer }).rawBody ??
        JSON.stringify(req.body ?? {});
      if (!verifyPolarHmacSignature(rawBody, sig, secret)) {
        res.status(401).json({ error: 'Invalid Polar webhook signature.' });
        return;
      }
    }

    const { eventType, productId, orderId } = req.body as {
      eventType?: string;
      productId?: PolarProductSpec['productId'];
      orderId?: string;
    };

    if (eventType !== 'order.paid' && eventType !== 'subscription.active') {
      res.status(400).json({ error: 'Unsupported Polar webhook eventType.' });
      return;
    }

    if (!productId || !(productId in POLAR_PRODUCTS)) {
      res.status(400).json({ error: 'Unknown Polar productId.' });
      return;
    }

    const resolvedOrderId =
      orderId && orderId.trim() ? orderId.trim() : `pol_${crypto.randomBytes(6).toString('hex')}`;

    const fulfillment = deps.credits.fulfillPolarPurchase({
      productId,
      orderId: resolvedOrderId,
    });

    res.json({
      ok: true,
      orderId: resolvedOrderId,
      credited: fulfillment.credited,
      alreadyProcessed: fulfillment.alreadyProcessed,
      account: fulfillment.state,
    });
  });

  /**
   * POST /api/sessions/parse-order
   * Parses 1..N masked Order Source images/PDFs or raw text/CSV into an Expected Manifest.
   */
  router.post('/sessions/parse-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = req.body as {
        images?: Array<{ mimeType: string; base64Data: string; name?: string }>;
        rawText?: string;
        gameHint?: CardGame;
      };

      const hasImages = Array.isArray(body?.images) && body.images.length > 0;
      const hasText = typeof body?.rawText === 'string' && body.rawText.trim().length > 0;

      if (!hasImages && !hasText) {
        res.status(400).json({
          error: 'Supply at least one Order Source image/PDF or pasted text/CSV.',
        });
        return;
      }

      if (body.images && body.images.length > 15) {
        res.status(400).json({ error: 'Maximum 15 Order Source images per session.' });
        return;
      }

      if (body.images) {
        for (const img of body.images) {
          const mime = (img.mimeType || '').toLowerCase().trim();
          if (!ALLOWED_ORDER_MIMES.has(mime)) {
            res.status(400).json({
              error: `Unsupported Order Source file type: ${mime || 'unknown'}.`,
            });
            return;
          }
          if (!img.base64Data || estimateBase64Bytes(img.base64Data) > 8 * 1024 * 1024) {
            res.status(413).json({
              error: 'Each Order Source image or PDF must be under 8 MB.',
            });
            return;
          }
        }
      }

      if (body.rawText && body.rawText.length > 100_000) {
        res.status(413).json({ error: 'Order Source text exceeds 100 KB limit.' });
        return;
      }

      const parsed = await deps.gemini.parseOrderSource({
        images: body.images,
        rawText: body.rawText,
        gameHint: body.gameHint,
      });

      res.json({
        game: parsed.game,
        orderReference: parsed.orderReference,
        items: parsed.items,
        deduplicatedRowCount: parsed.deduplicatedRowCount,
        modelUsed: parsed.modelUsed,
      });
    } catch (err) {
      res.status(502).json({
        error: sanitizeClientError(err, 'Failed to parse Order Source.'),
      });
    }
  });

  /**
   * POST /api/sessions/:id/reserve-credit
   * Atomically reserves 1 Verification Credit (max 3 devices, 402 on zero balance).
   */
  router.post('/sessions/:id/reserve-credit', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = req.params.id;
    const deviceId = (
      req.header('x-device-id') ||
      (req.body as { deviceId?: string })?.deviceId ||
      'croaghunt-web-1'
    ).trim();

    if (!SESSION_ID_PATTERN.test(sessionId)) {
      res.status(400).json({ error: 'Invalid Verification Session ID.' });
      return;
    }

    if (!DEVICE_ID_PATTERN.test(deviceId)) {
      res.status(400).json({ error: 'Invalid device identifier.' });
      return;
    }

    const ua = req.header('user-agent') || '';
    const platform = /Mac/i.test(ua)
      ? 'macOS Desktop'
      : /Win/i.test(ua)
        ? 'Windows Desktop'
        : /Linux/i.test(ua)
          ? 'Linux Desktop'
          : 'Desktop Browser';

    const verifiedSession = saasAuth.verifyAuthorizationHeader(req.header('authorization'));
    const isUnmeteredLocalKey = verifiedSession?.provider === 'local_builtin';

    const result = deps.credits.reserveCredit(sessionId, deviceId, platform, {
      unmetered: isUnmeteredLocalKey,
    });
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        account: deps.credits.getState(),
      });
      return;
    }

    res.json({
      ok: true,
      sessionId,
      unmetered: result.unmetered,
      reservation: result.reservation,
      account: deps.credits.getState(),
    });
  });

  /**
   * POST /api/sessions/:id/identify-cards
   * Accepts micro-batches of Count Phase card crops (<= 450 KB/crop, max 220/session; zero Unboxing/audio).
   * Auto-refunds reserved Verification Credit on upstream Gemini 5xx error.
   */
  router.post('/sessions/:id/identify-cards', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = req.params.id;
    if (!SESSION_ID_PATTERN.test(sessionId)) {
      res.status(400).json({ error: 'Invalid Verification Session ID.' });
      return;
    }

    const body = req.body as {
      manifest?: ExpectedManifest;
      crops?: Array<{
        revealIndex: number;
        phase?: string;
        audioBase64?: string;
        primaryCropJpegBase64: string;
        secondaryGlareCropJpegBase64?: string;
        glareScore?: number;
      }>;
    };

    if (!body?.manifest || !body.manifest.locked) {
      res.status(400).json({
        error: 'Expected Manifest must be locked before card identification.',
      });
      return;
    }

    if (!Array.isArray(body.crops) || body.crops.length === 0) {
      res.status(400).json({ error: 'At least one Count Phase card crop is required.' });
      return;
    }

    if (body.crops.length > MAX_CROPS_PER_SESSION) {
      res.status(413).json({
        error: `Payload exceeds maximum ${MAX_CROPS_PER_SESSION} Count Phase card crops per Verification Session.`,
      });
      return;
    }

    for (const crop of body.crops) {
      if (crop.phase && crop.phase.toUpperCase() === 'UNBOXING') {
        res.status(400).json({
          error: 'Privacy policy violation: Unboxing Phase frames are never accepted by the backend proxy.',
        });
        return;
      }
      if (crop.audioBase64) {
        res.status(400).json({
          error: 'Privacy policy violation: Audio streams are never accepted by the backend proxy.',
        });
        return;
      }
      if (!crop.primaryCropJpegBase64 || typeof crop.primaryCropJpegBase64 !== 'string') {
        res.status(400).json({
          error: `Reveal #${crop.revealIndex} is missing primaryCropJpegBase64.`,
        });
        return;
      }
      if (estimateBase64Bytes(crop.primaryCropJpegBase64) > MAX_CROP_BYTES) {
        res.status(413).json({
          error: `Reveal #${crop.revealIndex} exceeds the 450 KB per-crop JPEG limit.`,
        });
        return;
      }
      if (
        crop.secondaryGlareCropJpegBase64 &&
        estimateBase64Bytes(crop.secondaryGlareCropJpegBase64) > MAX_CROP_BYTES
      ) {
        res.status(413).json({
          error: `Reveal #${crop.revealIndex} secondary glare crop exceeds the 450 KB JPEG limit.`,
        });
        return;
      }
    }

    try {
      const identifications: RawCardIdentification[] = [];
      for (const crop of body.crops) {
        const identified = await deps.gemini.identifyCard({
          revealIndex: crop.revealIndex,
          primaryCropJpegBase64: crop.primaryCropJpegBase64,
          secondaryGlareCropJpegBase64: crop.secondaryGlareCropJpegBase64,
          glareScore: crop.glareScore,
          manifest: body.manifest,
        });
        identifications.push(identified);
      }

      res.json({
        sessionId,
        identifications,
        account: deps.credits.getState(),
      });
    } catch (err) {
      const refunded = deps.credits.refundCredit(sessionId, 'Upstream Gemini inference error');
      res.status(502).json({
        error: sanitizeClientError(err, 'Upstream Gemini identification error.'),
        creditRefunded: refunded,
        account: deps.credits.getState(),
      });
    }
  });

  /**
   * POST /api/sessions/:id/retry-card
   * Post-Count Review alternate-frame AI retry (escalated directly to Flash).
   */
  router.post('/sessions/:id/retry-card', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!SESSION_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid Verification Session ID.' });
      return;
    }

    const body = req.body as {
      manifest?: ExpectedManifest;
      revealIndex?: number;
      alternateCropJpegBase64?: string;
    };

    if (!body?.manifest || !body.alternateCropJpegBase64 || typeof body.revealIndex !== 'number') {
      res.status(400).json({
        error: 'manifest, revealIndex, and alternateCropJpegBase64 are required.',
      });
      return;
    }

    if (estimateBase64Bytes(body.alternateCropJpegBase64) > MAX_CROP_BYTES) {
      res.status(413).json({ error: 'Alternate frame crop exceeds 450 KB limit.' });
      return;
    }

    try {
      const identification = await deps.gemini.identifyCard({
        revealIndex: body.revealIndex,
        primaryCropJpegBase64: body.alternateCropJpegBase64,
        manifest: body.manifest,
        forceEscalation: true,
      });
      res.json({ identification });
    } catch (err) {
      res.status(502).json({
        error: sanitizeClientError(err, 'Alternate frame retry failed.'),
      });
    }
  });

  /**
   * POST /api/sessions/:id/sign-certificate
   * Stateless cryptographic Ed25519 signing of the Verification Certificate. Zero video bytes stored.
   */
  router.post('/sessions/:id/sign-certificate', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionId = req.params.id;
    if (!SESSION_ID_PATTERN.test(sessionId)) {
      res.status(400).json({ error: 'Invalid Verification Session ID.' });
      return;
    }

    const body = req.body as {
      rawVideoSha256?: string;
      orderSourceSha256?: string;
      provenance?: ProvenanceTier;
      hasUnboxingPhase?: boolean;
      videoDurationMs?: number;
      videoFps?: number;
      countPhaseStartMs?: number;
      lockedManifest?: ExpectedManifest;
      finalTally?: VerificationCertificatePayload['finalTally'];
    };

    if (
      !body?.rawVideoSha256 ||
      !/^[a-f0-9]{64}$/i.test(body.rawVideoSha256) ||
      !body?.orderSourceSha256 ||
      !/^[a-f0-9]{64}$/i.test(body.orderSourceSha256)
    ) {
      res.status(400).json({
        error: 'Valid 64-character hex rawVideoSha256 and orderSourceSha256 hashes are required.',
      });
      return;
    }

    if (body.provenance !== 'Live-Captured' && body.provenance !== 'Imported-Video') {
      res.status(400).json({ error: 'provenance must be Live-Captured or Imported-Video.' });
      return;
    }

    if (!body.lockedManifest?.locked || !body.finalTally) {
      res.status(400).json({ error: 'lockedManifest and finalTally are required.' });
      return;
    }

    const reservation = deps.credits.getReservation(sessionId);
    const isTrialVerification = reservation
      ? reservation.wasTrialCredit
      : deps.credits.getState().isTrialTier;

    const payload: VerificationCertificatePayload = {
      schemaVersion: '1.0',
      sessionId,
      certifiedAtUtc: new Date().toISOString(),
      provenance: body.provenance,
      hasUnboxingPhase: Boolean(body.hasUnboxingPhase),
      isTrialVerification,
      rawVideoSha256: body.rawVideoSha256.toLowerCase(),
      orderSourceSha256: body.orderSourceSha256.toLowerCase(),
      videoDurationMs: Number(body.videoDurationMs ?? 0),
      videoFps: Number(body.videoFps ?? 30),
      countPhaseStartMs: Number(body.countPhaseStartMs ?? 0),
      lockedManifest: body.lockedManifest,
      finalTally: body.finalTally,
    };

    const certificate = deps.signer.signPayload(payload);
    res.json({ certificate });
  });

  return router;
}
