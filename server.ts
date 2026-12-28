import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getEnv, isDatabaseConfigured } from './src/lib/env.ts';
import { logger } from './src/lib/logger.ts';
import { sendError, sendSuccess } from './src/lib/api-response.ts';
import { requestContextMiddleware } from './src/middleware/request-context.ts';
import {
  createRateLimiterFromEnv,
  createRateLimitMiddleware,
  type RateLimiter,
} from './src/adapters/rate-limiter.ts';
import { createSmsProviderFromEnv, type SmsProvider } from './src/adapters/sms-provider.ts';
import {
  createPaymentGatewayFromEnv,
  QStashReconciliationScheduler,
  type PaymentGateway,
} from './src/adapters/payment-gateway.ts';
import { EventPipelineStore } from './src/adapters/kafka-qstash-pipeline.ts';
import { closeDatabasePool } from './src/db/index.ts';
import { CustomerDataAccessLayer } from './src/dal/customer-dal.ts';
import { createAuthRouter } from './src/routes/auth-routes.ts';
import { createCatalogRouter } from './src/routes/catalog-routes.ts';
import { createCommerceRouter } from './src/routes/commerce-routes.ts';
import { createShippingRouter } from './src/routes/shipping-routes.ts';
import { createOrderRouter } from './src/routes/order-routes.ts';
import { createPipelineRouter } from './src/routes/pipeline-routes.ts';
import { createSupportReviewRouter } from './src/routes/support-review-routes.ts';
import { createCmsSeoRouter } from './src/routes/cms-seo-routes.ts';
import { createAiGuideRouter } from './src/routes/ai-guide-routes.ts';
import { createOperationsReportsRouter } from './src/routes/operations-reports-routes.ts';
import { AuthService } from './src/services/auth-service.ts';
import { createAuthStoreFromEnv, type AuthStore } from './src/services/auth-store.ts';
import { CatalogStore } from './src/services/catalog-store.ts';
import { CommerceStore } from './src/services/commerce-store.ts';
import { ShippingStore } from './src/services/shipping-store.ts';
import { OrderStore } from './src/services/order-store.ts';
import { SupportReviewStore } from './src/services/support-review-store.ts';
import { CmsSeoStore } from './src/services/cms-seo-store.ts';
import { AiGuideStore } from './src/services/ai-guide-store.ts';
import { OperationsReportsStore } from './src/services/operations-reports-store.ts';
import { seedPortfolioShowcaseData } from './src/data/seed-portfolio-demo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CreateAppOptions {
  authStore?: AuthStore;
  catalogStore?: CatalogStore;
  commerceStore?: CommerceStore;
  shippingStore?: ShippingStore;
  orderStore?: OrderStore;
  eventPipeline?: EventPipelineStore;
  supportReviewStore?: SupportReviewStore;
  cmsSeoStore?: CmsSeoStore;
  aiGuideStore?: AiGuideStore;
  operationsReportsStore?: OperationsReportsStore;
  paymentGateway?: PaymentGateway;
  rateLimiter?: RateLimiter;
  smsProvider?: SmsProvider;
  seedPortfolioDemo?: boolean;
}

export function createApp(options: CreateAppOptions = {}) {
  const env = getEnv();
  const app = express();

  // Trust proxy headers in Cloud Run / reverse proxy environments
  app.set('trust proxy', 1);

  // Stage 12 Security Headers: helmet baseline + strict Referrer-Policy, Permissions-Policy,
  // X-Content-Type-Options: nosniff, and production Content-Security-Policy
  // (frameguard disabled & frame-ancestors omitted so AI Studio preview iframe embeds cleanly).
  app.use(
    helmet({
      frameguard: false,
      contentSecurityPolicy:
        env.NODE_ENV === 'production'
          ? {
              useDefaults: false,
              directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                objectSrc: ["'none'"],
                scriptSrc: ["'self'", 'https://apis.google.com'],
                styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
                fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
                imgSrc: ["'self'", 'data:', 'blob:', 'https://ik.imagekit.io', 'https://lh3.googleusercontent.com'],
                connectSrc: [
                  "'self'",
                  'https://identitytoolkit.googleapis.com',
                  'https://securetoken.googleapis.com',
                  'https://upload.imagekit.io',
                  'https://*.backblazeb2.com',
                ],
                frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
                formAction: ["'self'"],
              },
            }
          : false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(requestContextMiddleware);

  // Parse JSON (1mb global cap; 8mb strictly scoped to authenticated support evidence photo uploads)
  // while preserving raw body buffer for HMAC-verified webhooks
  const standardJsonParser = express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      if ((req as Request).originalUrl?.startsWith('/api/v1/webhooks/')) {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      }
    },
  });
  const attachmentJsonParser = express.json({ limit: '8mb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.originalUrl?.includes('/attachments')) {
      attachmentJsonParser(req, res, next);
      return;
    }
    standardJsonParser(req, res, next);
  });

  const rateLimiter = options.rateLimiter ?? createRateLimiterFromEnv(env);
  const authStore = options.authStore ?? createAuthStoreFromEnv(env);
  const catalogStore = options.catalogStore ?? new CatalogStore();
  const commerceStore = options.commerceStore ?? new CommerceStore(catalogStore);
  const shippingStore = options.shippingStore ?? new ShippingStore();
  const smsProvider = options.smsProvider ?? createSmsProviderFromEnv(env);
  const paymentGateway = options.paymentGateway ?? createPaymentGatewayFromEnv(env);
  const qstashScheduler = new QStashReconciliationScheduler({
    qstashToken: env.QSTASH_TOKEN,
    appBaseUrl: env.APP_URL,
  });
  const eventPipeline = options.eventPipeline ?? new EventPipelineStore({ env });
  const orderStore =
    options.orderStore ??
    new OrderStore({
      catalogStore,
      commerceStore,
      shippingStore,
      paymentGateway,
      qstashScheduler,
      smsProvider,
      eventPipeline,
      quoteSigningSecret: env.BETTER_AUTH_SECRET,
    });
  const supportReviewStore =
    options.supportReviewStore ??
    new SupportReviewStore({
      catalogStore,
      orderStore,
      eventPipeline,
      env,
    });
  const cmsSeoStore =
    options.cmsSeoStore ??
    new CmsSeoStore({
      catalogStore,
      env,
    });
  const aiGuideStore =
    options.aiGuideStore ??
    new AiGuideStore({
      catalogStore,
      cmsSeoStore,
      env,
    });
  const operationsReportsStore =
    options.operationsReportsStore ??
    new OperationsReportsStore({
      catalogStore,
      commerceStore,
      orderStore,
      supportReviewStore,
      eventPipeline,
      cmsSeoStore,
      aiGuideStore,
      env,
    });

  if (options.seedPortfolioDemo) {
    void seedPortfolioShowcaseData({
      catalogStore,
      commerceStore,
      orderStore,
      supportReviewStore,
    });
  }
  const authService = new AuthService({
    store: authStore,
    rateLimiter,
    smsProvider,
    env,
  });
  const customerDal = new CustomerDataAccessLayer(authStore);

  // Safe public liveness/readiness endpoint — registered before rate limiting so Cloud Run
  // health probes never receive 429, and never exposes secrets, URLs, or credentials
  app.get('/api/v1/health', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(
      res,
      200,
      {
        status: 'ok',
        storeName: env.STORE_NAME,
        environment: env.APP_ENV,
        currency: env.STORE_CURRENCY,
        timezone: env.STORE_TIMEZONE,
        integrations: {
          databaseConfigured: isDatabaseConfigured(env),
          authStoreBackend: authStore.backend,
          redisConfigured: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
          rateLimiterBackend: rateLimiter.backend,
          authConfigured: Boolean(env.BETTER_AUTH_SECRET),
          googleOAuthConfigured: authService.getGoogleOAuthStatus().configured,
          imageKitConfigured: Boolean(env.IMAGEKIT_PUBLIC_KEY && env.IMAGEKIT_URL_ENDPOINT),
          privateStorageConfigured: Boolean(env.B2_BUCKET_NAME && env.B2_S3_ENDPOINT),
          kafkaEnabled: env.KAFKA_ENABLED && Boolean(env.KAFKA_BROKERS),
          qstashConfigured: Boolean(env.QSTASH_TOKEN),
          paymentProvider: env.PAYMENT_PROVIDER,
          smsProvider: env.SMS_PROVIDER,
          aiEnabled: aiGuideStore.getPublicStatus().aiEnabled,
        },
      },
      req.correlationId ?? 'unknown',
    );
  });

  const apiLimiter = createRateLimitMiddleware({
    scope: 'api-public',
    limit: 120,
    windowSeconds: 60,
    limiter: rateLimiter,
  });

  app.use('/api/v1', apiLimiter);

  // Stage 3 Identity, Phone OTP, Owner Admin MFA & Ownership-Scoped DAL routes
  app.use('/api/v1', createAuthRouter(authService, customerDal));

  // Stage 4 Catalogue, sellable_units, Bundles, Search, Bulk CSV & Media Adapters
  app.use(
    '/api/v1',
    createCatalogRouter({ catalogStore, authService, authStore, env }),
  );

  // Stage 5 Inventory Ledger, Reservations, FIFO Backorders, Carts, Wishlist & Promotions
  app.use(
    '/api/v1',
    createCommerceRouter({ commerceStore, authService, authStore }),
  );

  // Stage 6 Seeded India Post PIN Directory, Shipping Zones & Mon–Sat Holiday Calendar
  app.use(
    '/api/v1',
    createShippingRouter({ shippingStore, authService, authStore }),
  );

  // Stage 7 Hashed Checkout Quotes, Gift Checkout, Idempotent Orders, Webhooks, COD/RTO & GST
  app.use(
    '/api/v1',
    createOrderRouter({ orderStore, authService, authStore }),
  );

  // Stage 8 Zero-PII Kafka Outbox/Inbox + DLQ, Upstash QStash Triggers & Notification Consents
  app.use(
    '/api/v1',
    createPipelineRouter({ eventPipeline, authService, authStore }),
  );

  // Stage 9 Support Tickets (Private Photo Uploads) & Verified-Purchase Product Reviews
  app.use(
    '/api/v1',
    createSupportReviewRouter({ supportReviewStore, authService, authStore }),
  );

  // Stage 10 Editorial Journal CMS, Versioned Policies, Homepage Curation & SEO Redirects
  app.use(
    '/api/v1',
    createCmsSeoRouter({ cmsSeoStore, authService, authStore }),
  );

  // Stage 11 Server-Side Grounded Gemini AI Shopping Guide & Admin AI Governance
  app.use(
    '/api/v1',
    createAiGuideRouter({ aiGuideStore, authService, authStore, rateLimiter }),
  );

  // Stage 12 Live Operations Overview, Delayed Backorder Notice & Async CSV Accounting Reports
  app.use(
    '/api/v1',
    createOperationsReportsRouter({ operationsReportsStore, authService, authStore }),
  );

  // Stage 10 Dynamic XML Sitemap & Robots.txt (strictly excludes drafts, /admin, /account, /checkout)
  const resolvePublicBaseUrl = (req: Request) => {
    const host = req.get('host');
    if (host) return `${req.protocol}://${host}`;
    return env.APP_URL || 'https://chintamani.in';
  };

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).send(cmsSeoStore.buildSitemapXml(resolvePublicBaseUrl(req)));
  });

  app.get('/robots.txt', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).send(cmsSeoStore.buildRobotsTxt(resolvePublicBaseUrl(req)));
  });

  // Stage 10 Server-Side 301/302 SEO Redirect Middleware (same-origin internal targets only)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const p = req.path;
    if (
      p.startsWith('/api') ||
      p.startsWith('/admin') ||
      p.startsWith('/src/') ||
      p.startsWith('/assets/') ||
      p.startsWith('/node_modules/') ||
      p.startsWith('/@')
    ) {
      next();
      return;
    }
    const match = cmsSeoStore.matchActiveRedirect(p);
    if (match) {
      res.redirect(match.statusCode, match.targetPath);
      return;
    }
    next();
  });

  // Catch-all 404 for unknown API paths so they return JSON instead of HTML
  app.use('/api', (req: Request, res: Response) => {
    sendError(res, 404, 'NOT_FOUND', 'API endpoint not found.', req.correlationId ?? 'unknown');
  });

  // Centralized error boundary — never leaks stack traces or raw SQL errors to clients
  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    logger.error(
      {
        correlationId: req.correlationId,
        path: req.path,
        errorName: err.name,
        message: err.message,
      },
      'Unhandled Express error',
    );
    sendError(
      res,
      500,
      'INTERNAL_ERROR',
      'An unexpected error occurred. Please try again later.',
      req.correlationId ?? 'unknown',
    );
  });

  return app;
}

async function startServer() {
  const env = getEnv();
  const app = createApp({ seedPortfolioDemo: env.APP_ENV !== 'production' });

  if (env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info({ port: env.PORT }, 'Server started');
  });

  // Graceful SIGTERM/SIGINT shutdown (drains Neon pg.Pool cleanly)
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down server gracefully');
    server.close(async () => {
      await closeDatabasePool();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

// Only start listening when executed directly (allows unit/integration tests to import createApp)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  startServer().catch((err) => {
    logger.fatal({ message: err instanceof Error ? err.message : String(err) }, 'Server failed to start');
    process.exit(1);
  });
}
