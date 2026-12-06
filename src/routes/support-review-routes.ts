/**
 * Stage 9 — Express Routes for Ownership-Scoped Support Tickets, Private Photo
 * Evidence Uploads (Backblaze B2 / Private Vault), 1-Click Linked ₹0 Replacements,
 * and Verified-Purchase Product Reviews & Owner Moderation Queue.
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
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_STATUSES,
} from '../domain/support-reviews.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';
import {
  SupportReviewServiceError,
  type SupportReviewStore,
} from '../services/support-review-store.ts';

const createTicketSchema = z.object({
  orderNumber: z.string().trim().max(40).nullable().optional(),
  category: z.enum(SUPPORT_TICKET_CATEGORIES),
  subject: z.string().trim().min(4).max(140),
  message: z.string().trim().min(8).max(2000),
});

const customerReplySchema = z.object({
  body: z.string().trim().min(2).max(2000),
});

const uploadAttachmentSchema = z.object({
  filename: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(80),
  base64Data: z.string().min(8).max(7_500_000),
});

const adminMessageSchema = z.object({
  body: z.string().trim().min(2).max(2000),
  isInternal: z.boolean().default(false),
});

const adminStatusSchema = z.object({
  status: z.enum(SUPPORT_TICKET_STATUSES),
});

const adminReplacementSchema = z.object({
  reason: z.string().trim().min(4).max(240),
});

const submitReviewSchema = z.object({
  orderNumber: z.string().trim().max(40).optional(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(10).max(2000),
});

const moderateReviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().min(3).max(240),
});

function handleSupportReviewError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof SupportReviewServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  sendError(
    res,
    500,
    'INTERNAL_ERROR',
    'Unable to process your support or review request.',
    correlationId,
  );
}

export function createSupportReviewRouter(deps: {
  supportReviewStore: SupportReviewStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const router = Router();
  const withAuth = attachAuthContext(deps.authService);
  const ownerGuard = requireOwnerAdmin({ requireMfa: true });

  // ==========================================================================
  // 1. Customer Ownership-Scoped Support Tickets & Private Photo Evidence
  // ==========================================================================

  router.get(
    '/account/support/tickets',
    withAuth,
    requireAuthenticated,
    (req: Request, res: Response) => {
      const tickets = deps.supportReviewStore.listCustomerTickets(req.authContext!.userId);
      sendSuccess(res, 200, { tickets }, req.correlationId ?? 'unknown');
    },
  );

  router.post(
    '/account/support/tickets',
    requireSameOriginOrSpaHeader,
    withAuth,
    requireAuthenticated,
    async (req: Request, res: Response) => {
      const parsed = createTicketSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid support ticket payload.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const user = await deps.authStore.findUserById(req.authContext!.userId);
        const ticket = deps.supportReviewStore.createCustomerTicket({
          userId: req.authContext!.userId,
          customerName: user?.name ?? 'CHINTAMANI Devotee',
          orderNumber: parsed.data.orderNumber || null,
          category: parsed.data.category,
          subject: parsed.data.subject,
          message: parsed.data.message,
        });
        sendSuccess(res, 201, { ticket }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.get(
    '/account/support/tickets/:ticketNumber',
    withAuth,
    requireAuthenticated,
    (req: Request, res: Response) => {
      try {
        const ticket = deps.supportReviewStore.getCustomerTicket(
          String(req.params.ticketNumber ?? ''),
          req.authContext!.userId,
        );
        sendSuccess(res, 200, { ticket }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.post(
    '/account/support/tickets/:ticketNumber/messages',
    requireSameOriginOrSpaHeader,
    withAuth,
    requireAuthenticated,
    async (req: Request, res: Response) => {
      const parsed = customerReplySchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Please enter a message.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const user = await deps.authStore.findUserById(req.authContext!.userId);
        const ticket = deps.supportReviewStore.addCustomerReply({
          ticketNumber: String(req.params.ticketNumber ?? ''),
          userId: req.authContext!.userId,
          customerName: user?.name ?? 'CHINTAMANI Devotee',
          body: parsed.data.body,
        });
        sendSuccess(res, 200, { ticket }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.post(
    '/account/support/tickets/:ticketNumber/attachments',
    requireSameOriginOrSpaHeader,
    withAuth,
    requireAuthenticated,
    (req: Request, res: Response) => {
      const parsed = uploadAttachmentSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid photo attachment upload.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const actorRole = req.authContext!.role;
        if (actorRole === 'demo_viewer') {
          sendError(
            res,
            403,
            'FORBIDDEN',
            'Portfolio Demo Mode is read-only.',
            req.correlationId ?? 'unknown',
          );
          return;
        }
        const result = deps.supportReviewStore.uploadPrivateAttachment({
          ticketNumber: String(req.params.ticketNumber ?? ''),
          actor: {
            userId: req.authContext!.userId,
            role: actorRole,
          },
          filename: parsed.data.filename,
          mimeType: parsed.data.mimeType,
          base64Data: parsed.data.base64Data,
        });
        sendSuccess(res, 201, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  /**
   * Ownership-verified private attachment binary stream (accessible strictly to
   * the ticket's customer owner or an MFA-verified Owner Admin).
   */
  router.get(
    '/support/tickets/:ticketNumber/attachments/:attachmentId/content',
    withAuth,
    requireAuthenticated,
    (req: Request, res: Response) => {
      try {
        const actorRole = req.authContext!.role;
        if (actorRole === 'demo_viewer') {
          sendError(
            res,
            403,
            'FORBIDDEN',
            'Portfolio Demo Mode cannot access private customer evidence photos.',
            req.correlationId ?? 'unknown',
          );
          return;
        }
        if (actorRole === 'owner_admin' && !req.authContext!.mfaVerified) {
          sendError(
            res,
            403,
            'MFA_REQUIRED',
            'Owner Admin MFA verification is required to view private customer evidence photos.',
            req.correlationId ?? 'unknown',
          );
          return;
        }
        const file = deps.supportReviewStore.readPrivateAttachmentBytes({
          ticketNumber: String(req.params.ticketNumber ?? ''),
          attachmentId: String(req.params.attachmentId ?? ''),
          actor: {
            userId: req.authContext!.userId,
            role: actorRole,
          },
        });
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${file.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.status(200).send(file.buffer);
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // 2. Public & Customer Verified-Purchase Product Reviews
  // ==========================================================================

  router.get('/products/:slug/reviews', withAuth, (req: Request, res: Response) => {
    const slug = String(req.params.slug ?? '').trim();
    const viewerUserId = req.authContext?.userId;
    const data = deps.supportReviewStore.listPublicReviewsForProduct(slug, viewerUserId);
    sendSuccess(res, 200, data, req.correlationId ?? 'unknown');
  });

  router.post(
    '/products/:slug/reviews',
    requireSameOriginOrSpaHeader,
    withAuth,
    requireAuthenticated,
    async (req: Request, res: Response) => {
      const parsed = submitReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Please check your rating, headline, and review text.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const user = await deps.authStore.findUserById(req.authContext!.userId);
        const review = deps.supportReviewStore.submitVerifiedReview({
          productSlug: String(req.params.slug ?? '').trim(),
          userId: req.authContext!.userId,
          authorDisplayName: user?.name ?? 'Verified Devotee',
          orderNumber: parsed.data.orderNumber,
          rating: parsed.data.rating,
          title: parsed.data.title,
          body: parsed.data.body,
        });
        sendSuccess(res, 201, { review }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.post(
    '/reviews/:reviewId/helpful',
    requireSameOriginOrSpaHeader,
    withAuth,
    requireAuthenticated,
    (req: Request, res: Response) => {
      try {
        const review = deps.supportReviewStore.toggleHelpfulVote(
          String(req.params.reviewId ?? ''),
          req.authContext!.userId,
        );
        sendSuccess(res, 200, { review }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // 3. Owner Admin MFA-Protected Support Tickets & Reviews Moderation
  // ==========================================================================

  router.get('/admin/support/tickets', withAuth, ownerGuard, (req: Request, res: Response) => {
    const data = deps.supportReviewStore.listAdminTickets();
    sendSuccess(res, 200, data, req.correlationId ?? 'unknown');
  });

  router.get(
    '/admin/support/tickets/:ticketNumber',
    withAuth,
    ownerGuard,
    (req: Request, res: Response) => {
      try {
        const data = deps.supportReviewStore.getAdminTicketDetail(
          String(req.params.ticketNumber ?? ''),
        );
        sendSuccess(res, 200, data, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/support/tickets/:ticketNumber/messages',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      const parsed = adminMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Please enter a reply or internal note.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const adminUser = await deps.authStore.findUserById(req.authContext!.userId);
        const ticket = deps.supportReviewStore.addAdminMessage({
          ticketNumber: String(req.params.ticketNumber ?? ''),
          adminUserId: req.authContext!.userId,
          adminName: adminUser?.name ?? 'CHINTAMANI Owner',
          body: parsed.data.body,
          isInternal: parsed.data.isInternal,
        });
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: parsed.data.isInternal ? 'support.ticket.internal_note' : 'support.ticket.reply',
          targetType: 'support_ticket',
          targetId: ticket.ticketNumber,
          reason: parsed.data.isInternal
            ? 'Added internal-only custodian note'
            : 'Sent customer-visible support reply',
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, { ticket }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/support/tickets/:ticketNumber/status',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      const parsed = adminStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid support ticket status.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const ticket = deps.supportReviewStore.updateTicketStatus({
          ticketNumber: String(req.params.ticketNumber ?? ''),
          status: parsed.data.status,
        });
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'support.ticket.status_updated',
          targetType: 'support_ticket',
          targetId: ticket.ticketNumber,
          reason: `Status set to ${ticket.status}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, { ticket }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/support/tickets/:ticketNumber/replacement-order',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      const parsed = adminReplacementSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Provide a clear audit reason for issuing a replacement order.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const adminUser = await deps.authStore.findUserById(req.authContext!.userId);
        const result = deps.supportReviewStore.issueReplacementOrderFromTicket({
          ticketNumber: String(req.params.ticketNumber ?? ''),
          reason: parsed.data.reason,
          actorId: req.authContext!.userId,
          actorName: adminUser?.name ?? 'CHINTAMANI Owner',
        });
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'support.ticket.replacement_order_issued',
          targetType: 'support_ticket',
          targetId: result.ticket.ticketNumber,
          reason: `Issued ₹0 Linked Replacement ${result.replacementOrder.orderNumber}: ${parsed.data.reason}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 201, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  router.get('/admin/reviews', withAuth, ownerGuard, (req: Request, res: Response) => {
    const data = deps.supportReviewStore.listAdminReviews();
    sendSuccess(res, 200, data, req.correlationId ?? 'unknown');
  });

  router.post(
    '/admin/reviews/:reviewId/moderate',
    requireSameOriginOrSpaHeader,
    withAuth,
    ownerGuard,
    async (req: Request, res: Response) => {
      const parsed = moderateReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Provide a moderation decision and short audit reason.',
          req.correlationId ?? 'unknown',
        );
        return;
      }

      try {
        const review = deps.supportReviewStore.moderateReview({
          reviewId: String(req.params.reviewId ?? ''),
          decision: parsed.data.decision,
          reason: parsed.data.reason,
          adminUserId: req.authContext!.userId,
        });
        await deps.authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: `reviews.moderation.${parsed.data.decision}`,
          targetType: 'product_review',
          targetId: review.id,
          reason: `${review.productSlug} (${review.orderNumber}): ${parsed.data.reason}`,
          correlationId: req.correlationId,
        });
        sendSuccess(res, 200, { review }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleSupportReviewError(err, req, res);
      }
    },
  );

  return router;
}
