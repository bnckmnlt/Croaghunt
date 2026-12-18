import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createApiRouter } from './apiRouter';
import { CreditStore } from './creditStore';
import { SigningService } from './signingService';
import { postProcessParsedItems, type GeminiClientAdapter } from './geminiService';
import {
  computeSha256Hex,
  verifyVerificationCertificate,
} from '../engine/certificateVerifier';
import type { ExpectedManifest, VerificationCertificate } from '../types/domain';

async function startTestApp(opts: {
  initialCredits?: number;
  geminiStub: GeminiClientAdapter;
}) {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  const credits = new CreditStore(opts.initialCredits ?? 2);
  const signer = new SigningService();
  app.use(
    '/api',
    createApiRouter({
      gemini: opts.geminiStub,
      credits,
      signer,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    credits,
    signer,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const defaultManifest: ExpectedManifest = {
  game: 'MTG',
  deduplicatedRowCount: 1,
  locked: true,
  lockedAtUtc: '2026-12-17T00:00:00.000Z',
  items: [
    {
      id: 'm1',
      cardName: 'Lightning Bolt',
      finish: 'ANY',
      expectedQty: 2,
      qtyWasImplicit: false,
    },
  ],
};

test('Seam 2A: parse-order deduplicates scroll overlaps, flags implicit qty=1, and keeps wildcard sets', async () => {
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      const processed = postProcessParsedItems([
        {
          cardName: 'Lightning Bolt',
          setCode: '2X2',
          collectorNumber: '117',
          finish: 'NON_FOIL',
          expectedQty: 4,
          qtyWasImplicit: false,
        },
        // Overlapping scroll duplicate from screenshot 2
        {
          cardName: 'Lightning Bolt',
          setCode: '2X2',
          collectorNumber: '117',
          finish: 'NON_FOIL',
          expectedQty: 4,
          qtyWasImplicit: false,
        },
        // Omitted quantity and omitted set code (P2P trade list line)
        {
          cardName: 'Sheoldred, the Apocalypse',
          setCode: null,
          collectorNumber: null,
          finish: 'FOIL',
          expectedQty: null,
          qtyWasImplicit: true,
        },
      ]);
      return {
        game: 'MTG',
        orderReference: 'ORD-9912',
        items: processed.items,
        deduplicatedRowCount: processed.deduplicatedRowCount,
        modelUsed: 'gemini-2.5-flash',
      };
    },
    async identifyCard() {
      throw new Error('Not used in this test');
    },
  };

  const srv = await startTestApp({ geminiStub: stubGemini });
  try {
    const res = await fetch(`${srv.baseUrl}/api/sessions/parse-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText: '4x Lightning Bolt 2X2 #117\nSheoldred, the Apocalypse Foil' }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      game: string;
      deduplicatedRowCount: number;
      items: Array<{
        cardName: string;
        setCode?: string;
        expectedQty: number;
        qtyWasImplicit: boolean;
      }>;
    };
    assert.equal(data.game, 'MTG');
    assert.equal(data.deduplicatedRowCount, 1);
    assert.equal(data.items.length, 2);
    assert.equal(data.items[1].cardName, 'Sheoldred, the Apocalypse');
    assert.equal(data.items[1].expectedQty, 1);
    assert.equal(data.items[1].qtyWasImplicit, true);
    assert.equal(data.items[1].setCode, undefined);
  } finally {
    await srv.close();
  }
});

test('Seam 2B: reserve-credit atomic deduction, 402 zero-balance rejection, >220 crop cap, and 5xx auto-refund', async () => {
  let shouldFailGemini = false;
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      throw new Error('Not used');
    },
    async identifyCard(input) {
      if (shouldFailGemini) {
        throw new Error('503 Upstream Gemini service unavailable');
      }
      return {
        revealIndex: input.revealIndex,
        detectedName: 'Lightning Bolt',
        detectedSetCode: '2X2',
        detectedCollectorNumber: '117',
        detectedFinish: 'NON_FOIL',
        confidence: 0.95,
        reasoning: 'Stub match',
        modelUsed: 'gemini-2.5-flash-lite',
        escalated: false,
        catalogValidated: true,
      };
    },
  };

  const srv = await startTestApp({ initialCredits: 1, geminiStub: stubGemini });
  try {
    // 1. Atomic deduction from 1 -> 0
    const r1 = await fetch(`${srv.baseUrl}/api/sessions/sess-1/reserve-credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-device-id': 'dev-1' },
      body: JSON.stringify({}),
    });
    assert.equal(r1.status, 200);
    const d1 = (await r1.json()) as { account: { creditsRemaining: number } };
    assert.equal(d1.account.creditsRemaining, 0);

    // 2. Zero balance -> 402 rejection
    const r2 = await fetch(`${srv.baseUrl}/api/sessions/sess-2/reserve-credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-device-id': 'dev-1' },
      body: JSON.stringify({}),
    });
    assert.equal(r2.status, 402);

    // 3. Reject >220 crops with 413
    const tooManyCrops = Array.from({ length: 221 }, (_, idx) => ({
      revealIndex: idx + 1,
      primaryCropJpegBase64: 'data:image/jpeg;base64,AAAA',
    }));
    const rCap = await fetch(`${srv.baseUrl}/api/sessions/sess-1/identify-cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ manifest: defaultManifest, crops: tooManyCrops }),
    });
    assert.equal(rCap.status, 413);

    // 4. Reject Unboxing Phase frames with 400
    const rPriv = await fetch(`${srv.baseUrl}/api/sessions/sess-1/identify-cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        manifest: defaultManifest,
        crops: [{ revealIndex: 1, phase: 'UNBOXING', primaryCropJpegBase64: 'data:image/jpeg;base64,AAAA' }],
      }),
    });
    assert.equal(rPriv.status, 400);

    // 5. Upstream Gemini 5xx error auto-refunds Verification Credit (0 -> 1)
    shouldFailGemini = true;
    const rErr = await fetch(`${srv.baseUrl}/api/sessions/sess-1/identify-cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        manifest: defaultManifest,
        crops: [{ revealIndex: 1, primaryCropJpegBase64: 'data:image/jpeg;base64,AAAA' }],
      }),
    });
    assert.equal(rErr.status, 502);
    const dErr = (await rErr.json()) as {
      creditRefunded: boolean;
      account: { creditsRemaining: number };
    };
    assert.equal(dErr.creditRefunded, true);
    assert.equal(dErr.account.creditsRemaining, 1);
  } finally {
    await srv.close();
  }
});

test('Seam 2C: sign-certificate + client-side verifyVerificationCertificate passes on valid data and deterministically fails on 1-byte tamper', async () => {
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      throw new Error('Not used');
    },
    async identifyCard() {
      throw new Error('Not used');
    },
  };

  const srv = await startTestApp({ initialCredits: 2, geminiStub: stubGemini });
  try {
    const rawVideoBytes = new TextEncoder().encode('synthetic-raw-video-bytes-identifier-v1');
    const rawVideoSha256 = await computeSha256Hex(rawVideoBytes);
    const orderSourceSha256 = await computeSha256Hex('masked-order-source-bytes');

    const signRes = await fetch(`${srv.baseUrl}/api/sessions/sess-cert-1/sign-certificate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawVideoSha256,
        orderSourceSha256,
        provenance: 'Live-Captured',
        hasUnboxingPhase: true,
        videoDurationMs: 12400,
        videoFps: 30,
        countPhaseStartMs: 2500,
        lockedManifest: defaultManifest,
        finalTally: {
          counts: {
            expectedTotal: 2,
            revealed: 2,
            matched: 2,
            variantMismatch: 0,
            extra: 0,
            unidentified: 0,
            missingRemaining: 0,
          },
          missingItems: [],
          reveals: [
            {
              revealIndex: 1,
              timestampMs: 4000,
              frameNumber: 120,
              detectedName: 'Lightning Bolt',
              detectedSetCode: '2X2',
              detectedCollectorNumber: '117',
              detectedFinish: 'NON_FOIL',
              confidence: 0.96,
              outcome: 'Matched',
              attribution: 'AI-Verified',
            },
          ],
        },
      }),
    });

    assert.equal(signRes.status, 200);
    const { certificate } = (await signRes.json()) as {
      certificate: VerificationCertificate;
    };

    // Valid certificate + untouched raw video passes Ed25519 + SHA-256 verification
    const validReport = await verifyVerificationCertificate({
      certificate,
      rawVideoInput: rawVideoBytes,
    });
    assert.equal(validReport.valid, true);
    assert.equal(validReport.signatureValid, true);
    assert.equal(validReport.videoHashValid, true);

    // Tamper 1: Flip 1 byte in raw video -> videoHashValid fails deterministically
    const tamperedVideo = new Uint8Array(rawVideoBytes);
    tamperedVideo[0] ^= 0x01;
    const videoTamperReport = await verifyVerificationCertificate({
      certificate,
      rawVideoInput: tamperedVideo,
    });
    assert.equal(videoTamperReport.valid, false);
    assert.equal(videoTamperReport.signatureValid, true);
    assert.equal(videoTamperReport.videoHashValid, false);

    // Tamper 2: Mutate 1 card outcome in certificate JSON -> Ed25519 signature fails
    const tamperedOutcomeCert: VerificationCertificate = structuredClone(certificate);
    tamperedOutcomeCert.payload.finalTally.reveals[0].outcome = 'Extra';
    const outcomeTamperReport = await verifyVerificationCertificate({
      certificate: tamperedOutcomeCert,
      rawVideoInput: rawVideoBytes,
    });
    assert.equal(outcomeTamperReport.valid, false);
    assert.equal(outcomeTamperReport.signatureValid, false);

    // Tamper 3: Mutate certified timestamp -> Ed25519 signature fails
    const tamperedTimeCert: VerificationCertificate = structuredClone(certificate);
    tamperedTimeCert.payload.certifiedAtUtc = '2026-12-18T00:00:00.000Z';
    const timeTamperReport = await verifyVerificationCertificate({
      certificate: tamperedTimeCert,
      rawVideoInput: rawVideoBytes,
    });
    assert.equal(timeTamperReport.valid, false);
    assert.equal(timeTamperReport.signatureValid, false);
  } finally {
    await srv.close();
  }
});

test('Seam 2D: security hardening validates session IDs, MIME allowlist, device revocation, and rate limits', async () => {
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      throw new Error('Not used');
    },
    async identifyCard() {
      throw new Error('Not used');
    },
  };

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  const credits = new CreditStore(2);
  const signer = new SigningService();
  app.use(
    '/api',
    createApiRouter({
      gemini: stubGemini,
      credits,
      signer,
      rateLimitMaxRequests: 6,
      rateLimitWindowMs: 60_000,
    })
  );
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Disallowed MIME type rejected with 400
    const badMime = await fetch(`${baseUrl}/api/sessions/parse-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        images: [{ mimeType: 'application/x-msdownload', base64Data: 'AAAA' }],
      }),
    });
    assert.equal(badMime.status, 400);

    // 2. Invalid session ID rejected with 400
    const badId = await fetch(`${baseUrl}/api/sessions/x/reserve-credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badId.status, 400);

    // 3. Valid device activation + list + revoke
    const okRes = await fetch(`${baseUrl}/api/sessions/valid_sess_1/reserve-credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-device-id': 'croaghunt-mac-1' },
      body: JSON.stringify({}),
    });
    assert.equal(okRes.status, 200);

    const devList = await fetch(`${baseUrl}/api/devices`);
    assert.equal(devList.status, 200);
    const devData = (await devList.json()) as { devices: Array<{ deviceId: string }> };
    assert.equal(devData.devices.length, 1);

    const revRes = await fetch(`${baseUrl}/api/devices/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: 'croaghunt-mac-1' }),
    });
    assert.equal(revRes.status, 200);
    const revData = (await revRes.json()) as { revoked: boolean; devices: unknown[] };
    assert.equal(revData.revoked, true);
    assert.equal(revData.devices.length, 0);

    // 4. Rate limiter triggers 429 once window cap (6) is exceeded
    const sixth = await fetch(`${baseUrl}/api/health`);
    assert.equal(sixth.status, 200);
    const seventh = await fetch(`${baseUrl}/api/health`);
    assert.equal(seventh.status, 429);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Seam 2E: client-env secret boundary, error token redaction, and raw-body Polar webhook HMAC enforcement', async () => {
  const cryptoMod = await import('node:crypto');
  const { assertSafeClientEnv, redactSensitiveTokens } = await import('./envSecurity');
  const { sanitizeClientError } = await import('./apiRouter');

  // 1. Safe server-only env passes; VITE_ secret prefixes fail without echoing the secret value
  assert.doesNotThrow(() =>
    assertSafeClientEnv({
      GEMINI_API_KEY: 'server-only-key',
      POLAR_WEBHOOK_SECRET: 'server-only-webhook-secret',
      VITE_APP_TITLE: 'Croaghunt',
    })
  );

  const secretCandidate = 'super-secret-gemini-value-do-not-echo';
  assert.throws(
    () =>
      assertSafeClientEnv({
        VITE_GEMINI_API_KEY: secretCandidate,
      }),
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.ok(err.message.includes('VITE_GEMINI_API_KEY'));
      assert.ok(!err.message.includes(secretCandidate));
      return true;
    }
  );

  // 2. Error sanitizer scrubs API keys, Bearer tokens, PEM blocks, and filesystem paths
  const fakeGoogleKey = `AIza${'X'.repeat(30)}`;
  const scrubbed = sanitizeClientError(
    new Error(`Upstream failed at /app/src/server/geminiService.ts with key ${fakeGoogleKey} and Bearer eyJhbGciOiJIUzI1NiJ9`),
    'Fallback'
  );
  assert.ok(!scrubbed.includes(fakeGoogleKey));
  assert.ok(!scrubbed.includes('geminiService.ts'));
  assert.ok(!scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(
    redactSensitiveTokens('-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----').includes(
      '[REDACTED_KEY]'
    )
  );

  // 3. Production Polar webhook requires secret (503 when unset) and verifies exact rawBody HMAC-SHA256
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      throw new Error('Not used');
    },
    async identifyCard() {
      throw new Error('Not used');
    },
  };

  // 3a. requireWebhookSecret=true with empty secret -> 503
  const appUnconfigured = express();
  appUnconfigured.use(express.json());
  appUnconfigured.use(
    '/api',
    createApiRouter({
      gemini: stubGemini,
      credits: new CreditStore(1),
      signer: new SigningService(),
      polarWebhookSecret: '',
      requireWebhookSecret: true,
    })
  );
  const srv1 = http.createServer(appUnconfigured);
  await new Promise<void>((resolve) => srv1.listen(0, '127.0.0.1', resolve));
  const port1 = (srv1.address() as { port: number }).port;

  // 3b. Configured secret + billingCheckoutBaseUrl with rawBody capture -> 401 on bad sig, 200 on exact raw-body HMAC, and validated HTTPS redirect on /billing/checkout
  const webhookSecret = 'whsec_test_croaghunt_raw_hmac';
  const appConfigured = express();
  appConfigured.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  appConfigured.use(
    '/api',
    createApiRouter({
      gemini: stubGemini,
      credits: new CreditStore(3),
      signer: new SigningService(),
      polarWebhookSecret: webhookSecret,
      billingCheckoutBaseUrl: 'https://polar.sh/croaghunt/checkout',
      requireWebhookSecret: true,
    })
  );
  const srv2 = http.createServer(appConfigured);
  await new Promise<void>((resolve) => srv2.listen(0, '127.0.0.1', resolve));
  const port2 = (srv2.address() as { port: number }).port;

  try {
    const res503 = await fetch(`http://127.0.0.1:${port1}/api/webhooks/polar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'order.paid', productId: 'pack_15', orderId: 'ord_1' }),
    });
    assert.equal(res503.status, 503);

    // Production /api/billing/checkout fails closed (503) when billingCheckoutBaseUrl is unset
    const checkout503 = await fetch(`http://127.0.0.1:${port1}/api/billing/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'collector_monthly' }),
    });
    assert.equal(checkout503.status, 503);

    // Production /api/billing/checkout returns validated HTTPS Polar redirect URL when configured
    const checkoutRedirect = await fetch(`http://127.0.0.1:${port2}/api/billing/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'collector_monthly' }),
    });
    assert.equal(checkoutRedirect.status, 200);
    const redirectData = (await checkoutRedirect.json()) as {
      mode: string;
      checkoutUrl: string;
    };
    assert.equal(redirectData.mode, 'redirect');
    assert.ok(redirectData.checkoutUrl.startsWith('https://polar.sh/croaghunt/checkout?'));
    assert.ok(redirectData.checkoutUrl.includes('product=collector_monthly'));

    // Pretty-printed raw JSON body (differs from JSON.stringify(req.body)) proves raw-buffer HMAC works
    const prettyPayload =
      '{\n  "eventType": "order.paid",\n  "productId": "pack_15",\n  "orderId": "ord_raw_1"\n}';
    const validSig = cryptoMod
      .createHmac('sha256', webhookSecret)
      .update(Buffer.from(prettyPayload, 'utf8'))
      .digest('hex');

    const res401 = await fetch(`http://127.0.0.1:${port2}/api/webhooks/polar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-polar-signature': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
      },
      body: prettyPayload,
    });
    assert.equal(res401.status, 401);

    const res200 = await fetch(`http://127.0.0.1:${port2}/api/webhooks/polar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-polar-signature': `sha256=${validSig}`,
      },
      body: prettyPayload,
    });
    assert.equal(res200.status, 200);
    const data200 = (await res200.json()) as { credited: number };
    assert.equal(data200.credited, 15);
  } finally {
    await new Promise<void>((resolve) => srv1.close(() => resolve()));
    await new Promise<void>((resolve) => srv2.close(() => resolve()));
  }
});

test('Seam 2F: POST routes reject non-JSON Content-Type with 415 and reject malformed deviceId headers with 400', async () => {
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      throw new Error('Not used');
    },
    async identifyCard() {
      throw new Error('Not used');
    },
  };

  const srv = await startTestApp({ initialCredits: 2, geminiStub: stubGemini });
  try {
    // 1. Cross-site form/text POST blocked with 415 Unsupported Media Type
    const textPost = await fetch(`${srv.baseUrl}/api/sessions/sess_csrf_1/reserve-credit`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}',
    });
    assert.equal(textPost.status, 415);

    // 2. Malformed deviceId with spaces/control chars rejected with 400
    const badDevice = await fetch(`${srv.baseUrl}/api/sessions/sess_csrf_1/reserve-credit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-id': 'bad device id/<script>',
      },
      body: JSON.stringify({}),
    });
    assert.equal(badDevice.status, 400);
  } finally {
    await srv.close();
  }
});

test('Seam 2G: SaaS Auth Gateway Emulator exchanges Cloud & Built-in modes, enforces Bearer validation, revokes on logout, and never leaks raw API keys', async () => {
  const stubGemini: GeminiClientAdapter = {
    async parseOrderSource() {
      return {
        game: 'MTG',
        orderReference: 'SAAS-101',
        items: defaultManifest.items,
        deduplicatedRowCount: 0,
        modelUsed: 'gemini-2.5-flash',
      };
    },
    async identifyCard() {
      throw new Error('Not used');
    },
  };

  const srv = await startTestApp({ initialCredits: 2, geminiStub: stubGemini });
  try {
    // 1. Exchange Croaghunt Cloud mode via Local SaaS Emulator
    const cloudRes = await fetch(`${srv.baseUrl}/api/auth/saas-exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'croaghunt_cloud',
        emailHint: 'investigator@croaghunt.cloud',
      }),
    });
    assert.equal(cloudRes.status, 200);
    const cloudPayloadText = await cloudRes.text();
    assert.ok(!cloudPayloadText.includes('AIza'));
    assert.ok(!cloudPayloadText.includes('GEMINI_API_KEY'));

    const cloudData = JSON.parse(cloudPayloadText) as {
      ok: boolean;
      accessToken: string;
      session: {
        authenticated: boolean;
        provider: string;
        gatewayMode: string;
        accountEmail: string;
      };
      account: { accountEmail: string; creditsRemaining: number };
    };
    assert.equal(cloudData.ok, true);
    assert.match(cloudData.accessToken, /^ch_saas_[a-f0-9]{64}$/);
    assert.equal(cloudData.session.authenticated, true);
    assert.equal(cloudData.session.provider, 'croaghunt_cloud');
    assert.equal(cloudData.session.gatewayMode, 'local_saas_emulator');
    assert.equal(cloudData.session.accountEmail, 'investigator@croaghunt.cloud');
    assert.equal(cloudData.account.accountEmail, 'investigator@croaghunt.cloud');

    // 2. Verify GET /api/auth/session and POST /api/sessions/parse-order accept the Bearer token
    const sessionRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: { Authorization: `Bearer ${cloudData.accessToken}` },
    });
    assert.equal(sessionRes.status, 200);
    const sessionData = (await sessionRes.json()) as {
      session: { authenticated: boolean; accountEmail: string };
    };
    assert.equal(sessionData.session.authenticated, true);
    assert.equal(sessionData.session.accountEmail, 'investigator@croaghunt.cloud');

    const parseRes = await fetch(`${srv.baseUrl}/api/sessions/parse-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cloudData.accessToken}`,
      },
      body: JSON.stringify({ rawText: '2x Lightning Bolt' }),
    });
    assert.equal(parseRes.status, 200);

    // 3. Logout revokes the Bearer token; subsequent API call with revoked token returns 401
    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cloudData.accessToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(logoutRes.status, 200);
    const logoutData = (await logoutRes.json()) as { revoked: boolean };
    assert.equal(logoutData.revoked, true);

    const afterRevokeRes = await fetch(`${srv.baseUrl}/api/credits`, {
      headers: { Authorization: `Bearer ${cloudData.accessToken}` },
    });
    assert.equal(afterRevokeRes.status, 401);

    // 4. Exchange Own Server Key mode ('local_builtin') and verify unmetered execution even when Cloud credits = 0
    const srvZero = await startTestApp({ initialCredits: 0, geminiStub: stubGemini });
    try {
      // Cloud session at 0 credits -> 402 until topped up via Polar in-app purchase
      const zeroCloudAuth = await fetch(`${srvZero.baseUrl}/api/auth/saas-exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'croaghunt_cloud' }),
      });
      const zeroCloudData = (await zeroCloudAuth.json()) as { accessToken: string };
      const blockedCloudReserve = await fetch(
        `${srvZero.baseUrl}/api/sessions/sess_cloud_0/reserve-credit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${zeroCloudData.accessToken}`,
          },
          body: JSON.stringify({}),
        }
      );
      assert.equal(blockedCloudReserve.status, 402);

      // Own Server Key ('local_builtin') session at 0 Cloud credits -> succeeds unmetered (200, unmetered: true)
      const localRes = await fetch(`${srvZero.baseUrl}/api/auth/saas-exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'local_builtin' }),
      });
      assert.equal(localRes.status, 200);
      const localData = (await localRes.json()) as {
        accessToken: string;
        session: { provider: string; gatewayMode: string };
      };
      assert.equal(localData.session.provider, 'local_builtin');
      assert.equal(localData.session.gatewayMode, 'local_builtin_proxy');

      const unmeteredReserve = await fetch(
        `${srvZero.baseUrl}/api/sessions/sess_own_key_1/reserve-credit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localData.accessToken}`,
          },
          body: JSON.stringify({}),
        }
      );
      assert.equal(unmeteredReserve.status, 200);
      const unmeteredData = (await unmeteredReserve.json()) as {
        unmetered: boolean;
        account: { creditsRemaining: number };
      };
      assert.equal(unmeteredData.unmetered, true);
      assert.equal(unmeteredData.account.creditsRemaining, 0);
    } finally {
      await srvZero.close();
    }
  } finally {
    await srv.close();
  }
});

