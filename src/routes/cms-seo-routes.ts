/**
 * Stage 10 — Express Router for Public Journal / Policy Pages / Homepage Config
 * and MFA-Protected Owner Admin CMS, Policy Versioning & SEO Redirects.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  CMS_ARTICLE_CATEGORIES,
  CMS_ARTICLE_STATUSES,
} from '../domain/cms-seo.ts';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import {
  attachAuthContext,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';
import { CmsSeoServiceError, type CmsSeoStore } from '../services/cms-seo-store.ts';

const createArticleSchema = z.object({
  slug: z.string().trim().min(3).max(96),
  title: z.string().trim().min(4).max(180),
  subtitle: z.string().trim().max(220).optional(),
  category: z.enum(CMS_ARTICLE_CATEGORIES),
  status: z.enum(CMS_ARTICLE_STATUSES).default('draft'),
  coverImageKey: z.string().trim().max(64).optional(),
  excerpt: z.string().trim().min(10).max(400),
  contentDoc: z.unknown(),
  metaTitle: z.string().trim().max(120).optional(),
  metaDescription: z.string().trim().max(220).optional(),
  authorName: z.string().trim().max(80).optional(),
  scheduledPublishAt: z.string().datetime().nullable().optional(),
});

const updateArticleSchema = z.object({
  title: z.string().trim().min(4).max(180).optional(),
  subtitle: z.string().trim().max(220).optional(),
  category: z.enum(CMS_ARTICLE_CATEGORIES).optional(),
  status: z.enum(CMS_ARTICLE_STATUSES).optional(),
  excerpt: z.string().trim().min(10).max(400).optional(),
  contentDoc: z.unknown().optional(),
  metaTitle: z.string().trim().max(120).optional(),
  metaDescription: z.string().trim().max(220).optional(),
  scheduledPublishAt: z.string().datetime().nullable().optional(),
  changeSummary: z.string().trim().min(3).max(200),
});

const rollbackArticleSchema = z.object({
  targetRevisionNumber: z.number().int().positive(),
  reason: z.string().trim().min(3).max(160),
});

const updatePolicySchema = z.object({
  title: z.string().trim().min(4).max(180).optional(),
  summary: z.string().trim().min(8).max(320).optional(),
  contentDoc: z.unknown(),
  effectiveDateIst: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reason: z.string().trim().min(3).max(200).optional(),
});

const updateHomepageSchema = z.object({
  announcementBarEnabled: z.boolean().optional(),
  announcementBarText: z.string().trim().min(4).max(160).optional(),
  heroEyebrow: z.string().trim().min(3).max(100).optional(),
  heroHeadline: z.string().trim().min(4).max(120).optional(),
  heroSubheadline: z.string().trim().min(8).max(320).optional(),
  heroPrimaryCtaLabel: z.string().trim().min(2).max(48).optional(),
  heroPrimaryCtaPath: z.string().trim().min(1).max(160).optional(),
  featuredSectionTitle: z.string().trim().min(3).max(100).optional(),
  featuredProductSlugs: z.array(z.string().trim().min(1).max(96)).max(4).optional(),
  journalSectionEnabled: z.boolean().optional(),
});

const createRedirectSchema = z.object({
  sourcePath: z.string().trim().min(1).max(200),
  targetPath: z.string().trim().min(1).max(240),
  statusCode: z.union([z.literal(301), z.literal(302)]).default(301),
  reason: z.string().trim().min(3).max(200),
});

const toggleRedirectSchema = z.object({
  isActive: z.boolean(),
});

function handleCmsError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof CmsSeoServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid request payload.',
      correlationId,
    );
    return;
  }
  sendError(res, 500, 'INTERNAL_ERROR', 'Unexpected CMS service error.', correlationId);
}

export function createCmsSeoRouter(deps: {
  cmsSeoStore: CmsSeoStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const router = Router();
  const withAuth = attachAuthContext(deps.authService);
  const ownerOnly = [
    withAuth,
    requireOwnerAdmin({ requireMfa: true }),
    requireSameOriginOrSpaHeader,
  ] as const;

  // ==========================================================================
  // Public Storefront Endpoints (Published Content Only)
  // ==========================================================================

  router.get('/cms/homepage', (req, res) => {
    try {
      sendSuccess(
        res,
        200,
        { homepage: deps.cmsSeoStore.getHomepageConfig() },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/cms/journal', (req, res) => {
    try {
      sendSuccess(
        res,
        200,
        { articles: deps.cmsSeoStore.listPublishedArticles() },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/cms/journal/:slug', (req, res) => {
    try {
      const slug = String(req.params.slug ?? '');
      const article = deps.cmsSeoStore.getPublishedArticleBySlug(slug);
      sendSuccess(res, 200, { article }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/cms/policies', (req, res) => {
    try {
      sendSuccess(
        res,
        200,
        { policies: deps.cmsSeoStore.listPolicyPages() },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/cms/policies/:slug', (req, res) => {
    try {
      const slug = String(req.params.slug ?? '');
      const policy = deps.cmsSeoStore.getPolicyPageBySlug(slug);
      sendSuccess(res, 200, { policy }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  // ==========================================================================
  // Owner Admin MFA Endpoints (Audited)
  // ==========================================================================

  router.get('/admin/cms/articles', ...ownerOnly, (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const data = deps.cmsSeoStore.listAdminArticles();
      sendSuccess(res, 200, data, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.post('/admin/cms/articles', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const parsed = createArticleSchema.parse(req.body ?? {});
      const article = deps.cmsSeoStore.createArticle({
        slug: parsed.slug,
        title: parsed.title,
        subtitle: parsed.subtitle,
        category: parsed.category,
        status: parsed.status,
        coverImageKey: parsed.coverImageKey,
        excerpt: parsed.excerpt,
        contentDoc: parsed.contentDoc,
        metaTitle: parsed.metaTitle,
        metaDescription: parsed.metaDescription,
        authorName: parsed.authorName,
        scheduledPublishAt: parsed.scheduledPublishAt,
        actorId: req.authContext!.userId,
      });

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'cms.article.created',
        targetType: 'cms_article',
        targetId: article.id,
        reason: `Created editorial article "${article.slug}" (${article.status})`,
        correlationId: req.correlationId ?? 'unknown',
        metadata: { slug: article.slug, status: article.status },
      });

      sendSuccess(res, 201, { article }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.patch('/admin/cms/articles/:id', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const articleId = String(req.params.id ?? '');
      const parsed = updateArticleSchema.parse(req.body ?? {});
      const article = deps.cmsSeoStore.updateArticle({
        articleId,
        title: parsed.title,
        subtitle: parsed.subtitle,
        category: parsed.category,
        status: parsed.status,
        excerpt: parsed.excerpt,
        contentDoc: parsed.contentDoc,
        metaTitle: parsed.metaTitle,
        metaDescription: parsed.metaDescription,
        scheduledPublishAt: parsed.scheduledPublishAt,
        changeSummary: parsed.changeSummary,
        actorId: req.authContext!.userId,
      });

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'cms.article.updated',
        targetType: 'cms_article',
        targetId: article.id,
        reason: parsed.changeSummary,
        correlationId: req.correlationId ?? 'unknown',
        metadata: {
          slug: article.slug,
          status: article.status,
          revisionNumber: article.currentRevisionNumber,
        },
      });

      sendSuccess(res, 200, { article }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.post('/admin/cms/articles/:id/rollback', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const articleId = String(req.params.id ?? '');
      const parsed = rollbackArticleSchema.parse(req.body ?? {});
      const article = deps.cmsSeoStore.rollbackArticleToRevision({
        articleId,
        targetRevisionNumber: parsed.targetRevisionNumber,
        reason: parsed.reason,
        actorId: req.authContext!.userId,
      });

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'cms.article.rolled_back',
        targetType: 'cms_article',
        targetId: article.id,
        reason: parsed.reason,
        correlationId: req.correlationId ?? 'unknown',
        metadata: {
          slug: article.slug,
          restoredRevision: parsed.targetRevisionNumber,
          newRevisionNumber: article.currentRevisionNumber,
        },
      });

      sendSuccess(res, 200, { article }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/admin/cms/policies', ...ownerOnly, (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      sendSuccess(
        res,
        200,
        { policies: deps.cmsSeoStore.listPolicyPages() },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.patch('/admin/cms/policies/:slug', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const slug = String(req.params.slug ?? '');
      const parsed = updatePolicySchema.parse(req.body ?? {});
      const policy = deps.cmsSeoStore.updatePolicyPage({
        slug,
        title: parsed.title,
        summary: parsed.summary,
        contentDoc: parsed.contentDoc,
        effectiveDateIst: parsed.effectiveDateIst,
        actorId: req.authContext!.userId,
      });

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'cms.policy.updated',
        targetType: 'cms_policy_page',
        targetId: policy.slug,
        reason: parsed.reason ?? `Updated policy page to ${policy.versionLabel}`,
        correlationId: req.correlationId ?? 'unknown',
        metadata: { slug: policy.slug, versionLabel: policy.versionLabel },
      });

      sendSuccess(res, 200, { policy }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/admin/cms/homepage', ...ownerOnly, (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      sendSuccess(
        res,
        200,
        { homepage: deps.cmsSeoStore.getHomepageConfig() },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.patch('/admin/cms/homepage', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const parsed = updateHomepageSchema.parse(req.body ?? {});
      const homepage = deps.cmsSeoStore.updateHomepageConfig(parsed);

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'cms.homepage.updated',
        targetType: 'homepage_config',
        targetId: 'default',
        reason: 'Updated curated storefront homepage configuration',
        correlationId: req.correlationId ?? 'unknown',
        metadata: { featuredCount: homepage.featuredProductSlugs.length },
      });

      sendSuccess(res, 200, { homepage }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.get('/admin/seo/redirects', ...ownerOnly, (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      sendSuccess(
        res,
        200,
        { redirects: deps.cmsSeoStore.listRedirects() },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.post('/admin/seo/redirects', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const parsed = createRedirectSchema.parse(req.body ?? {});
      const redirect = deps.cmsSeoStore.createRedirect({
        sourcePath: parsed.sourcePath,
        targetPath: parsed.targetPath,
        statusCode: parsed.statusCode,
        reason: parsed.reason,
        actorId: req.authContext!.userId,
      });

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'seo.redirect.created',
        targetType: 'seo_redirect',
        targetId: redirect.id,
        reason: parsed.reason,
        correlationId: req.correlationId ?? 'unknown',
        metadata: {
          sourcePath: redirect.sourcePath,
          targetPath: redirect.targetPath,
          statusCode: redirect.statusCode,
        },
      });

      sendSuccess(res, 201, { redirect }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.patch('/admin/seo/redirects/:id', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id ?? '');
      const parsed = toggleRedirectSchema.parse(req.body ?? {});
      const redirect = deps.cmsSeoStore.toggleRedirect(id, parsed.isActive);

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'seo.redirect.toggled',
        targetType: 'seo_redirect',
        targetId: redirect.id,
        reason: `Set redirect ${redirect.sourcePath} active=${parsed.isActive}`,
        correlationId: req.correlationId ?? 'unknown',
        metadata: { sourcePath: redirect.sourcePath, isActive: redirect.isActive },
      });

      sendSuccess(res, 200, { redirect }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  router.delete('/admin/seo/redirects/:id', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id ?? '');
      const removed = deps.cmsSeoStore.deleteRedirect(id);

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'seo.redirect.deleted',
        targetType: 'seo_redirect',
        targetId: removed.id,
        reason: `Deleted redirect rule for ${removed.sourcePath}`,
        correlationId: req.correlationId ?? 'unknown',
        metadata: { sourcePath: removed.sourcePath },
      });

      sendSuccess(res, 200, { redirect: removed }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCmsError(err, req, res);
    }
  });

  return router;
}
