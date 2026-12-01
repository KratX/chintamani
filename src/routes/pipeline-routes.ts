/**
 * Stage 8 — Express Routes for Customer DPDP Communication Consents,
 * Upstash QStash Signed Callback Webhooks, and Owner Admin Kafka/DLQ + Marketing Consents.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import {
  attachAuthContext,
  requireAuthenticated,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';
import {
  PipelineServiceError,
  type EventPipelineStore,
} from '../adapters/kafka-qstash-pipeline.ts';

const updateConsentSchema = z.object({
  whatsappUtility: z.boolean().optional(),
  emailPromotional: z.boolean().optional(),
  whatsappPromotional: z.boolean().optional(),
  analyticsCookies: z.boolean().optional(),
  source: z.string().trim().min(2).max(64).optional(),
});

const qstashCallbackSchema = z.object({
  jobId: z.string().uuid(),
});

const discardDlqSchema = z.object({
  reason: z.string().trim().min(3).max(240),
});

const dispatchTestSchema = z.object({
  templateKey: z.string().trim().min(3).max(80),
  userId: z.string().trim().max(120).nullable().optional(),
  recipientEmail: z.string().trim().email().max(160).nullable().optional().or(z.literal('')),
  recipientPhoneE164: z.string().trim().min(10).max(20).nullable().optional().or(z.literal('')),
  entityRef: z.string().trim().min(2).max(80),
  variables: z.record(z.string(), z.string()).optional(),
});

function handlePipelineError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof PipelineServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  sendError(
    res,
    500,
    'INTERNAL_ERROR',
    'Unable to complete the event pipeline request.',
    correlationId,
  );
}

export function createPipelineRouter(deps: {
  eventPipeline: EventPipelineStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const router = Router();
  const withAuth = attachAuthContext(deps.authService);
  const ownerGuard = requireOwnerAdmin({ requireMfa: true });

  // ==========================================================================
  // 1. Customer Ownership-Scoped DPDP Communication & Privacy Consents
  // ==========================================================================

  router.get('/account/consents', withAuth, requireAuthenticated, (req: Request, res: Response) => {
    const userId = req.authContext!.userId;
    const consent = deps.eventPipeline.getCustomerConsent(userId);
    const auditTrail = deps.eventPipeline.listCustomerConsentAudit(userId);
    sendSuccess(res, 200, { consent, auditTrail }, req.correlationId ?? 'unknown');
  });

  router.patch(
    '/account/consents',
    requireSameOriginOrSpaHeader,
    withAuth,
    requireAuthenticated,
    (req: Request, res: Response) => {
      const parsed = updateConsentSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid consent preferences.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const result = deps.eventPipeline.updateCustomerConsent({
          userId: req.authContext!.userId,
          patch: {
            whatsappUtility: parsed.data.whatsappUtility,
            emailPromotional: parsed.data.emailPromotional,
            whatsappPromotional: parsed.data.whatsappPromotional,
            analyticsCookies: parsed.data.analyticsCookies,
          },
          source: parsed.data.source ?? 'account_settings',
        });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // 2. Upstash QStash Signed Delayed-Trigger Callback (Raw-Body HMAC Verified)
  // ==========================================================================

  router.post('/webhooks/qstash/execute', (req: Request, res: Response) => {
    const correlationId = req.correlationId ?? 'unknown';
    const rawBody =
      (req as Request & { rawBody?: Buffer }).rawBody ??
      Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const signatureHeader =
      req.header('upstash-signature') ?? req.header('x-qstash-signature');

    if (!deps.eventPipeline.verifyQStashCallbackSignature(rawBody, signatureHeader)) {
      sendError(
        res,
        401,
        'FORBIDDEN',
        'Invalid Upstash QStash callback signature.',
        correlationId,
      );
      return;
    }

    const parsed = qstashCallbackSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid QStash job payload.',
        correlationId,
      );
      return;
    }

    try {
      const job = deps.eventPipeline.executeDelayedTriggerById(parsed.data.jobId);
      sendSuccess(res, 200, { job }, correlationId);
    } catch (err) {
      handlePipelineError(err, req, res);
    }
  });

  // ==========================================================================
  // 3. Owner Admin — Kafka Outbox/Inbox, DLQ Replay & QStash Triggers (MFA)
  // ==========================================================================

  router.get('/admin/pipeline/overview', withAuth, ownerGuard, (req: Request, res: Response) => {
    sendSuccess(
      res,
      200,
      deps.eventPipeline.getPipelineOverview(),
      req.correlationId ?? 'unknown',
    );
  });

  router.post(
    '/admin/pipeline/outbox/publish',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      try {
        const result = await deps.eventPipeline.publishPendingOutbox();
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'pipeline.outbox.publish',
          targetType: 'event_outbox',
          targetId: 'batch',
          reason: `Published ${result.publishedCount} pending event(s), consumed ${result.consumedCount}, DLQ ${result.dlqCount}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/pipeline/dlq/:id/replay',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      try {
        const dlqId = String(req.params.id ?? '');
        const replayed = await deps.eventPipeline.replayDlqMessage(dlqId);
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'pipeline.dlq.replay',
          targetType: 'kafka_dlq_message',
          targetId: replayed.id,
          reason: `Replayed zero-PII DLQ event ${replayed.eventType} (attempt #${replayed.replayCount})`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, { message: replayed }, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/pipeline/dlq/:id/discard',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      const parsed = discardDlqSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Provide a reason for discarding this DLQ message.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const dlqId = String(req.params.id ?? '');
        const discarded = deps.eventPipeline.discardDlqMessage(dlqId, parsed.data.reason);
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'pipeline.dlq.discard',
          targetType: 'kafka_dlq_message',
          targetId: discarded.id,
          reason: parsed.data.reason,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, { message: discarded }, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/pipeline/simulate-dlq',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      try {
        const drill = deps.eventPipeline.recordSimulatedDlqDrill();
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'pipeline.dlq.drill_created',
          targetType: 'kafka_dlq_message',
          targetId: drill.id,
          reason: 'Zero-PII DLQ replay drill created from Owner Console',
          correlationId: req.correlationId,
        });
        sendSuccess(res, 201, { message: drill }, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/pipeline/qstash/run-due',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      try {
        const result = deps.eventPipeline.executeDueDelayedTriggers();
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'pipeline.qstash.run_due',
          targetType: 'qstash_delayed_job',
          targetId: 'batch',
          reason: `Executed ${result.executedCount} due QStash trigger(s)`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // 4. Owner Admin — Marketing Consents & NotificationChannel Dispatch (MFA)
  // ==========================================================================

  router.get('/admin/marketing/overview', withAuth, ownerGuard, (req: Request, res: Response) => {
    sendSuccess(
      res,
      200,
      deps.eventPipeline.getMarketingConsentsOverview(),
      req.correlationId ?? 'unknown',
    );
  });

  router.post(
    '/admin/marketing/dispatch-test',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      const parsed = dispatchTestSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid notification dispatch payload.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const dispatch = await deps.eventPipeline.dispatchNotificationWithConsentGate({
          userId: parsed.data.userId || null,
          templateKey: parsed.data.templateKey,
          recipientEmail: parsed.data.recipientEmail || null,
          recipientPhoneE164: parsed.data.recipientPhoneE164 || null,
          entityRef: parsed.data.entityRef,
          variables: parsed.data.variables,
          correlationId: req.correlationId,
        });
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'marketing.notification.dispatch_test',
          targetType: 'notification_dispatch',
          targetId: dispatch.id,
          reason: `${dispatch.templateKey} (${dispatch.status}) for ${dispatch.entityRef}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, { dispatch }, req.correlationId ?? 'unknown');
      } catch (err) {
        handlePipelineError(err, req, res);
      }
    },
  );

  return router;
}
