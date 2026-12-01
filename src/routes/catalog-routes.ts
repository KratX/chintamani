import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  createB2PresignedUrl,
  createImageKitUploadSignature,
  getMediaAdaptersFromEnv,
} from '../adapters/media-adapters.ts';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import type { AppEnv } from '../lib/env.ts';
import {
  attachAuthContext,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';
import { CatalogServiceError, type CatalogStore } from '../services/catalog-store.ts';

const createCategorySchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{3,60}$/, 'Slug must be lowercase letters, digits, and hyphens.'),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).default(''),
  status: z.enum(['active', 'draft', 'archived']).default('draft'),
});

const updateCategoryStatusSchema = z.object({
  status: z.enum(['active', 'draft', 'archived']),
});

const createProductSchema = z.object({
  categorySlug: z.string().trim().min(2).max(60),
  slug: z.string().trim().regex(/^[a-z0-9-]{3,80}$/, 'Product slug must be lowercase letters, digits, and hyphens.'),
  title: z.string().trim().min(3).max(140),
  subtitle: z.string().trim().max(220).default(''),
  materialSummary: z.string().trim().min(3).max(240),
  status: z.enum(['active', 'draft', 'archived']).default('draft'),
  occasionTags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  whatsInBox: z.array(z.string().trim().min(2).max(140)).min(1).max(12),
  dimensionsSummary: z.string().trim().min(2).max(140),
  weightGrams: z.number().int().min(1).max(50000),
  packagingNotes: z.string().trim().max(240).default('Protective corrugated box'),
  careInstructions: z.string().trim().max(300).default('Wipe gently with a soft dry cotton cloth.'),
  countryOfOrigin: z.string().trim().min(2).max(60).default('India'),
  packerDetails: z.string().trim().min(3).max(180).default('CHINTAMANI Crafts, India'),
  hsnCode: z.string().trim().regex(/^\d{4,8}$/, 'HSN code must be 4-8 digits.'),
  gstRateBps: z.number().int().min(0).max(2800).default(1200),
  truthfulnessNotice: z.string().trim().max(300).optional(),
  imageKey: z.string().trim().max(60).optional(),
  imageUrl: z.string().url().nullable().optional(),
  imageAlt: z.string().trim().max(180).optional(),
  variant: z.object({
    sku: z.string().trim().regex(/^[A-Z0-9-]{4,40}$/, 'SKU must be uppercase letters, digits, or hyphens.'),
    label: z.string().trim().min(1).max(80),
    mrpMinor: z.number().int().positive(),
    stockState: z.enum(['in_stock', 'backorder', 'out_of_stock']).default('in_stock'),
    availableQty: z.number().int().min(0).max(100000),
    backorderRestockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
});

const createBundleSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{3,80}$/, 'Bundle slug must be lowercase letters, digits, and hyphens.'),
  title: z.string().trim().min(3).max(140),
  subtitle: z.string().trim().max(240).default(''),
  bundleType: z.enum(['fixed', 'custom_kit']).default('fixed'),
  status: z.enum(['active', 'draft', 'archived']).default('active'),
  priceMinor: z.number().int().positive(),
  occasionTags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  imageKey: z.string().trim().max(60).optional(),
  components: z
    .array(
      z.object({
        sellableUnitId: z.string().trim().min(2),
        quantity: z.number().int().min(1).max(20),
        isOptional: z.boolean().optional(),
      }),
    )
    .min(2),
});

const createCollectionSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{3,80}$/, 'Collection slug must be lowercase letters, digits, and hyphens.'),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(4).max(320),
  status: z.enum(['active', 'draft']).default('active'),
  productSlugs: z.array(z.string().trim().min(2).max(100)).min(1).max(20),
});

const updateCollectionStatusSchema = z.object({
  status: z.enum(['active', 'draft']),
});

const csvImportSchema = z.object({
  csvText: z.string().min(10).max(500_000),
  dryRun: z.boolean().default(true),
});

const imageKitSignSchema = z.object({
  folder: z.enum(['/chintamani/products', '/chintamani/editorial']).default('/chintamani/products'),
});

const b2PresignSchema = z.object({
  method: z.enum(['GET', 'PUT']),
  objectKey: z.string().trim().min(4).max(240),
  expiresInSeconds: z.number().int().min(30).max(300).default(180),
});

function handleCatalogError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof CatalogServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid catalogue request.',
      correlationId,
      { fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    );
    return;
  }
  sendError(
    res,
    400,
    'VALIDATION_ERROR',
    err instanceof Error ? err.message : 'Unable to process catalogue request.',
    correlationId,
  );
}

export function createCatalogRouter(params: {
  catalogStore: CatalogStore;
  authService: AuthService;
  authStore: AuthStore;
  env: AppEnv;
}): Router {
  const { catalogStore, authService, authStore, env } = params;
  const router = Router();

  router.use(attachAuthContext(authService));
  router.use(requireSameOriginOrSpaHeader);

  // ==========================================================================
  // Public Storefront Catalogue, Search, Bundles & Collections
  // Invariant: Draft categories & draft products NEVER appear here.
  // ==========================================================================

  router.get('/catalog/categories', (req, res) => {
    const categories = catalogStore.listPublicCategories();
    sendSuccess(res, 200, { categories }, req.correlationId ?? 'unknown');
  });

  router.get('/catalog/products', (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const categorySlug = typeof req.query.category === 'string' ? req.query.category : undefined;
    const occasion = typeof req.query.occasion === 'string' ? req.query.occasion : undefined;
    const inStockOnly = req.query.inStockOnly === 'true';
    const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
    const sort =
      sortRaw === 'price_asc' || sortRaw === 'price_desc' ? sortRaw : 'relevance';

    const products = catalogStore.searchPublicProducts({
      query,
      categorySlug,
      occasion,
      inStockOnly,
      sort,
    });

    sendSuccess(
      res,
      200,
      {
        products,
        total: products.length,
        query: query ?? null,
      },
      req.correlationId ?? 'unknown',
    );
  });

  router.get('/catalog/products/:slug', (req, res) => {
    const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const product = catalogStore.getPublicProductBySlug(slug);
    if (!product) {
      sendError(res, 404, 'NOT_FOUND', 'Product not found.', req.correlationId ?? 'unknown');
      return;
    }
    sendSuccess(res, 200, product, req.correlationId ?? 'unknown');
  });

  router.get('/catalog/bundles', (req, res) => {
    const bundles = catalogStore.listPublicBundles();
    sendSuccess(res, 200, { bundles }, req.correlationId ?? 'unknown');
  });

  router.get('/catalog/collections', (req, res) => {
    const collections = catalogStore.listPublicCollections();
    sendSuccess(res, 200, { collections }, req.correlationId ?? 'unknown');
  });

  // ==========================================================================
  // MFA-Protected Owner Admin Catalogue, Bundles, Bulk CSV & Media Routes
  // ==========================================================================

  router.use('/admin/catalog', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.use('/admin/media', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get(
    '/admin/catalog/overview',
    requireOwnerAdmin({ requireMfa: true }),
    (req, res) => {
      const overview = catalogStore.getAdminOverview();
      const media = getMediaAdaptersFromEnv(env).status;
      sendSuccess(res, 200, { ...overview, media }, req.correlationId ?? 'unknown');
    },
  );

  router.post(
    '/admin/catalog/categories',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const body = createCategorySchema.parse(req.body);
        const created = catalogStore.createCategory(body);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'CATALOG_CATEGORY_CREATED',
          targetType: 'category',
          targetId: created.id,
          reason: `Created category "${created.name}" (${created.status})`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/catalog/categories/:id',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const body = updateCategoryStatusSchema.parse(req.body);
        const updated = catalogStore.updateCategoryStatus(id, body.status);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'CATALOG_CATEGORY_STATUS_UPDATED',
          targetType: 'category',
          targetId: updated.id,
          reason: `Changed "${updated.name}" status to ${updated.status}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, updated, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/catalog/products',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const body = createProductSchema.parse(req.body);
        const created = catalogStore.createProductWithVariant(body);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'CATALOG_PRODUCT_CREATED',
          targetType: 'product',
          targetId: created.id,
          reason: `Created "${created.title}" (${created.variants[0]?.sku})`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/catalog/bundles',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const body = createBundleSchema.parse(req.body);
        const created = catalogStore.createBundle(body);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'CATALOG_BUNDLE_CREATED',
          targetType: 'bundle',
          targetId: created.id,
          reason: `Created ${created.bundleType} bundle "${created.title}" (${created.components.length} units)`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/catalog/collections',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const body = createCollectionSchema.parse(req.body);
        const created = catalogStore.createCollection(body);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'CATALOG_COLLECTION_CREATED',
          targetType: 'collection',
          targetId: created.id,
          reason: `Created ${created.status} collection "${created.title}" (${created.productSlugs.length} items)`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/catalog/collections/:id',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const body = updateCollectionStatusSchema.parse(req.body);
        const updated = catalogStore.updateCollectionStatus(id, body.status);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'CATALOG_COLLECTION_STATUS_UPDATED',
          targetType: 'collection',
          targetId: updated.id,
          reason: `Updated collection "${updated.title}" visibility to ${updated.status}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, updated, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.get(
    '/admin/catalog/export.csv',
    requireOwnerAdmin({ requireMfa: true }),
    (_req, res) => {
      const csv = catalogStore.exportCsv();
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="chintamani-catalogue.csv"');
      res.status(200).send(csv);
    },
  );

  router.post(
    '/admin/catalog/import-csv',
    requireOwnerAdmin({ requireMfa: true }),
    async (req, res) => {
      try {
        const body = csvImportSchema.parse(req.body);
        const result = catalogStore.importCsv(body.csvText, body.dryRun);
        if (result.applied) {
          await authStore.appendAuditEvent({
            actorType: 'owner_admin',
            actorId: req.authContext!.userId,
            action: 'CATALOG_BULK_CSV_IMPORTED',
            targetType: 'catalogue',
            targetId: 'bulk-csv',
            reason: `Imported ${result.validRowCount} row(s): ${result.createdCount} created, ${result.updatedCount} updated`,
            correlationId: req.correlationId,
          });
        }
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCatalogError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/media/imagekit-signature',
    requireOwnerAdmin({ requireMfa: true }),
    (req, res) => {
      try {
        const body = imageKitSignSchema.parse(req.body ?? {});
        const { imageKit } = getMediaAdaptersFromEnv(env);
        const auth = createImageKitUploadSignature(imageKit, { folder: body.folder });
        sendSuccess(res, 200, auth, req.correlationId ?? 'unknown');
      } catch (err) {
        sendError(
          res,
          503,
          'INTEGRATION_UNAVAILABLE',
          err instanceof Error ? err.message : 'ImageKit is not configured.',
          req.correlationId ?? 'unknown',
        );
      }
    },
  );

  router.post(
    '/admin/media/b2-presign',
    requireOwnerAdmin({ requireMfa: true }),
    (req, res) => {
      try {
        const body = b2PresignSchema.parse(req.body);
        const { b2 } = getMediaAdaptersFromEnv(env);
        const presigned = createB2PresignedUrl(b2, body);
        sendSuccess(res, 200, presigned, req.correlationId ?? 'unknown');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Backblaze B2 signing failed.';
        const status = msg.includes('not configured') ? 503 : 400;
        sendError(
          res,
          status,
          status === 503 ? 'INTEGRATION_UNAVAILABLE' : 'VALIDATION_ERROR',
          msg,
          req.correlationId ?? 'unknown',
        );
      }
    },
  );

  return router;
}
