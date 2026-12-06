/**
 * Stage 12 — Owner Admin Express Router for Live Operations Overview,
 * 1-Click Delayed Backorder Honest Notices, and Audited Async CSV Accounting Reports.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { ASYNC_REPORT_TYPES } from '../domain/operations-reports.ts';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import {
  attachAuthContext,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';
import { CommerceServiceError } from '../services/commerce-store.ts';
import {
  OperationsReportsError,
  type OperationsReportsStore,
} from '../services/operations-reports-store.ts';

const enqueueExportSchema = z.object({
  reportType: z.enum(ASYNC_REPORT_TYPES),
});

function handleOpsError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof OperationsReportsError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof CommerceServiceError) {
    sendError(
      res,
      err.statusCode,
      err.code,
      err.message,
      correlationId,
      err.details as Record<string, unknown> | undefined,
    );
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid operations or report request.',
      correlationId,
    );
    return;
  }
  sendError(
    res,
    500,
    'INTERNAL_ERROR',
    err instanceof Error ? err.message : 'Unable to process operations request.',
    correlationId,
  );
}

export function createOperationsReportsRouter(params: {
  operationsReportsStore: OperationsReportsStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const { operationsReportsStore, authService, authStore } = params;
  const router = Router();

  const ownerOnly = [
    attachAuthContext(authService),
    requireSameOriginOrSpaHeader,
    requireOwnerAdmin({ requireMfa: true }),
  ] as const;

  const noStore = (_req: Request, res: Response, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  // ==========================================================================
  // Live Operations Overview & Delayed Backorders 1-Click Honest Notice
  // ==========================================================================

  router.get('/admin/overview', noStore, ...ownerOnly, (req: Request, res: Response) => {
    try {
      const overview = operationsReportsStore.getLiveOperationsOverview();
      sendSuccess(res, 200, overview, req.correlationId ?? 'unknown');
    } catch (err) {
      handleOpsError(err, req, res);
    }
  });

  router.post(
    '/admin/overview/backorders/:id/delay-notice',
    noStore,
    ...ownerOnly,
    async (req: Request, res: Response) => {
      try {
        const backorderId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const actorId = req.authContext!.userId;
        const updated = operationsReportsStore.sendDelayedBackorderHonestNotice({
          backorderId,
          actorId,
          correlationId: req.correlationId,
        });

        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId,
          action: 'BACKORDER_DELAY_NOTICE_SENT',
          targetType: 'backorder',
          targetId: updated.id,
          reason: `Sent honest restock delay update for ${updated.orderRef} (${updated.sku})`,
          correlationId: req.correlationId,
        });

        sendSuccess(res, 200, { backorder: updated }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOpsError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // Async CSV Accounting Reports & Audited Private Downloads
  // ==========================================================================

  router.get('/admin/reports/exports', noStore, ...ownerOnly, (req: Request, res: Response) => {
    try {
      sendSuccess(
        res,
        200,
        {
          catalog: operationsReportsStore.listReportCatalog(),
          jobs: operationsReportsStore.listExportJobs(),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleOpsError(err, req, res);
    }
  });

  router.post(
    '/admin/reports/exports',
    noStore,
    ...ownerOnly,
    async (req: Request, res: Response) => {
      try {
        const body = enqueueExportSchema.parse(req.body);
        const actorId = req.authContext!.userId;
        const job = operationsReportsStore.enqueueAsyncExport({
          reportType: body.reportType,
          requestedByUserId: actorId,
        });

        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId,
          action: 'REPORT_EXPORT_QUEUED',
          targetType: 'async_export_job',
          targetId: job.id,
          reason: `Queued async CSV accounting report "${job.reportType}" (${job.fileName})`,
          correlationId: req.correlationId,
        });

        sendSuccess(res, 202, { job }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOpsError(err, req, res);
      }
    },
  );

  router.get(
    '/admin/reports/exports/:id/download',
    noStore,
    requireOwnerAdmin({ requireMfa: true, allowDemoViewer: false }),
    async (req: Request, res: Response) => {
      try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const actorId = req.authContext!.userId;
        const downloaded = operationsReportsStore.downloadExportJob(id);

        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId,
          action: 'REPORT_EXPORT_DOWNLOADED',
          targetType: 'async_export_job',
          targetId: downloaded.job.id,
          reason: `Downloaded ${downloaded.fileName} (${downloaded.job.rowCount} rows, sha256:${downloaded.sha256.slice(0, 12)})`,
          correlationId: req.correlationId,
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${downloaded.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Export-Sha256', downloaded.sha256);
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(downloaded.csvText);
      } catch (err) {
        handleOpsError(err, req, res);
      }
    },
  );

  return router;
}
