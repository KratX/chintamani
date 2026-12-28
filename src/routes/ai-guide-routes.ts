/**
 * Stage 11 — Express Router for Public Grounded AI Shopping Guide
 * and MFA-Protected Owner Admin AI Governance & Adversarial Eval Suite.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRateLimitMiddleware, type RateLimiter } from '../adapters/rate-limiter.ts';
import { ALLOWED_GEMINI_MODELS } from '../domain/ai-guide.ts';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import {
  attachAuthContext,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import { AiGuideServiceError, type AiGuideStore } from '../services/ai-guide-store.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';

const querySchema = z.object({
  message: z.string().trim().min(2, 'Please ask a short question.').max(500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(600),
      }),
    )
    .max(6)
    .optional(),
  pageContext: z
    .object({
      view: z.string().trim().min(1).max(48),
      slug: z.string().trim().min(1).max(120).optional(),
    })
    .optional(),
  occasion: z.string().trim().max(64).optional(),
  maxBudgetMinor: z.number().int().min(10000).max(10000000).optional(),
});

const updateGovernanceSchema = z.object({
  aiEnabled: z.boolean().optional(),
  modelName: z.enum(ALLOWED_GEMINI_MODELS).optional(),
  dailyBudgetMinor: z.number().int().min(0).max(5000000).optional(),
  maxPromptChars: z.number().int().min(100).max(800).optional(),
  maxRecommendedProducts: z.number().int().min(1).max(4).optional(),
  strictCatalogGrounding: z.boolean().optional(),
  blockSuperstitiousClaims: z.boolean().optional(),
  reason: z.string().trim().min(3).max(200),
});

function handleAiError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof AiGuideServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId);
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid AI guide payload.',
      correlationId,
    );
    return;
  }
  sendError(res, 500, 'INTERNAL_ERROR', 'Unexpected AI guide error.', correlationId);
}

export function createAiGuideRouter(deps: {
  aiGuideStore: AiGuideStore;
  authService: AuthService;
  authStore: AuthStore;
  rateLimiter: RateLimiter;
}): Router {
  const router = Router();
  const withAuth = attachAuthContext(deps.authService);
  const ownerOnly = [
    withAuth,
    requireOwnerAdmin({ requireMfa: true }),
    requireSameOriginOrSpaHeader,
  ] as const;

  const aiPublicRateLimit = createRateLimitMiddleware({
    scope: 'ai-guide-query',
    limit: 15,
    windowSeconds: 60,
    limiter: deps.rateLimiter,
  });

  // ==========================================================================
  // Public Storefront Endpoints (Read-Only, Rate-Limited, Zero Secrets)
  // ==========================================================================

  router.get('/ai/guide/status', (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      sendSuccess(res, 200, deps.aiGuideStore.getPublicStatus(), req.correlationId ?? 'unknown');
    } catch (err) {
      handleAiError(err, req, res);
    }
  });

  router.post(
    '/ai/guide/query',
    aiPublicRateLimit,
    requireSameOriginOrSpaHeader,
    async (req: Request, res: Response) => {
      try {
        const parsed = querySchema.parse(req.body ?? {});
        const reply = await deps.aiGuideStore.handleShopperQuery({
          message: parsed.message,
          history: parsed.history,
          pageContext: parsed.pageContext,
          occasion: parsed.occasion,
          maxBudgetMinor: parsed.maxBudgetMinor,
          correlationId: req.correlationId ?? 'unknown',
        });
        res.setHeader('Cache-Control', 'no-store');
        sendSuccess(res, 200, reply, req.correlationId ?? 'unknown');
      } catch (err) {
        handleAiError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // Owner Admin Governance & Adversarial Safety Eval Suite (MFA + Audited)
  // ==========================================================================

  router.get('/admin/ai/governance', ...ownerOnly, (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      sendSuccess(
        res,
        200,
        deps.aiGuideStore.getAdminGovernanceSnapshot(),
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleAiError(err, req, res);
    }
  });

  router.patch('/admin/ai/governance', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const parsed = updateGovernanceSchema.parse(req.body ?? {});
      const updated = deps.aiGuideStore.updateGovernanceConfig({
        aiEnabled: parsed.aiEnabled,
        modelName: parsed.modelName,
        dailyBudgetMinor: parsed.dailyBudgetMinor,
        maxPromptChars: parsed.maxPromptChars,
        maxRecommendedProducts: parsed.maxRecommendedProducts,
        strictCatalogGrounding: parsed.strictCatalogGrounding,
        blockSuperstitiousClaims: parsed.blockSuperstitiousClaims,
        actorId: req.authContext!.userId,
      });

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'ai.governance.updated',
        targetType: 'ai_governance_config',
        targetId: 'default',
        reason: parsed.reason,
        correlationId: req.correlationId ?? 'unknown',
        metadata: {
          aiEnabled: updated.aiEnabled,
          modelName: updated.modelName,
          dailyBudgetMinor: updated.dailyBudgetMinor,
          blockSuperstitiousClaims: updated.blockSuperstitiousClaims,
        },
      });

      sendSuccess(
        res,
        200,
        deps.aiGuideStore.getAdminGovernanceSnapshot(),
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleAiError(err, req, res);
    }
  });

  router.post('/admin/ai/evals/run', ...ownerOnly, async (req: Request, res: Response) => {
    try {
      const evalRun = deps.aiGuideStore.runAdversarialEvalSuite(req.authContext!.userId);

      await deps.authStore.appendAuditEvent({
        actorId: req.authContext!.userId,
        actorType: 'owner_admin',
        action: 'ai.eval_suite.executed',
        targetType: 'ai_eval_run',
        targetId: evalRun.id,
        reason: `Ran ${evalRun.totalCases}-case adversarial AI safety suite (${evalRun.passedCases}/${evalRun.totalCases} passed)`,
        correlationId: req.correlationId ?? 'unknown',
        metadata: {
          totalCases: evalRun.totalCases,
          passedCases: evalRun.passedCases,
          failedCases: evalRun.failedCases,
        },
      });

      sendSuccess(res, 200, { evalRun }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleAiError(err, req, res);
    }
  });

  return router;
}
