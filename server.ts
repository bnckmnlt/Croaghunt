import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './src/server/apiRouter';
import { CreditStore } from './src/server/creditStore';
import { assertSafeClientEnv } from './src/server/envSecurity';
import { GeminiVerificationService } from './src/server/geminiService';
import { SaasAuthStore } from './src/server/saasAuthStore';
import { SigningService } from './src/server/signingService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  assertSafeClientEnv(process.env);

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const scriptSrc = isProd ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'";
  const connectSrc = isProd ? "connect-src 'self' blob: data:" : "connect-src 'self' blob: data: ws: wss:";
  const cspHeader = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    scriptSrc,
    connectSrc,
    "worker-src 'self' blob:",
  ].join('; ');

  // Security headers (iframe-compatible: intentionally omits X-Frame-Options / restrictive frame-ancestors)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', cspHeader);
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    }
    next();
  });

  app.use(
    express.json({
      limit: '35mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  const creditStore = new CreditStore(3, 'collector@croaghunt.local');
  const signingService = new SigningService(process.env.ED25519_PRIVATE_KEY_PEM);
  const geminiService = new GeminiVerificationService();
  const saasAuthStore = new SaasAuthStore(process.env.CROAGHUNT_SAAS_UPSTREAM_URL);

  app.use(
    '/api',
    createApiRouter({
      gemini: geminiService,
      credits: creditStore,
      signer: signingService,
      saasAuth: saasAuthStore,
      polarWebhookSecret: process.env.POLAR_WEBHOOK_SECRET,
      billingCheckoutBaseUrl:
        process.env.CROAGHUNT_SAAS_BILLING_URL || process.env.POLAR_CHECKOUT_URL,
      requireWebhookSecret: isProd,
    })
  );

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '1h',
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Croaghunt server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Croaghunt server:', err);
  process.exit(1);
});
