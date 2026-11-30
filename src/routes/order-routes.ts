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
import { OrderServiceError, type OrderStore } from '../services/order-store.ts';
import type { PaymentProviderName } from '../adapters/payment-gateway.ts';

const checkoutAddressSchema = z.object({
  recipientName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(10).max(20),
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  line1: z.string().trim().min(4).max(200),
  landmark: z.string().trim().max(140).optional(),
  city: z.string().trim().min(2).max(80),
  stateCode: z.string().trim().min(2).max(2),
  pinCode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code.'),
});

const giftNoteSchema = z.object({
  recipientName: z.string().trim().min(1).max(100),
  senderName: z.string().trim().min(1).max(100),
  message: z.string().trim().min(1).max(260),
});

const createQuoteSchema = z.object({
  shippingAddress: checkoutAddressSchema,
  paymentMethod: z.enum(['prepaid_upi_card', 'cod']),
  isGiftOrder: z.boolean().default(false),
  giftNote: giftNoteSchema.nullable().optional(),
});

const codOtpRequestSchema = z.object({
  quoteId: z.string().uuid(),
});

const codOtpVerifySchema = z.object({
  quoteId: z.string().uuid(),
  otpCode: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit OTP code.'),
});

const placeOrderSchema = z.object({
  quoteId: z.string().uuid(),
  quoteHash: z.string().trim().min(32).max(128),
  finalityAcknowledged: z.boolean(),
});

const paymentWebhookBodySchema = z.object({
  eventId: z.string().trim().min(3).max(120),
  eventType: z.enum(['payment.captured', 'payment.failed']),
  providerOrderId: z.string().trim().min(3).max(120),
  providerPaymentId: z.string().trim().min(3).max(120),
  amountMinor: z.number().int().positive(),
});

const updateFulfilmentSchema = z.object({
  status: z.enum(['confirmed', 'packed', 'dispatched', 'delivered']).optional(),
  shareTrackingLink: z.boolean().optional(),
  courierName: z.string().trim().max(80).nullable().optional(),
  awbNumber: z.string().trim().max(80).nullable().optional(),
  trackingUrl: z.string().trim().max(300).nullable().optional(),
});

const replacementOrderSchema = z.object({
  reason: z.string().trim().min(4).max(240),
});

const initiateRtoSchema = z.object({
  reason: z.string().trim().min(3).max(200),
});

const completeRtoQcSchema = z.object({
  outcome: z.enum(['restock', 'damaged_writeoff']),
  qcNotes: z.string().trim().min(3).max(240),
});

const suppressPhoneSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  suppressed: z.boolean(),
  reason: z.string().trim().min(3).max(200),
});

const resolveExceptionSchema = z.object({
  action: z.enum(['fulfill_if_available', 'refund_customer']),
  notes: z.string().trim().min(3).max(240),
});

const updateGstProfileSchema = z.object({
  gstEnabled: z.boolean(),
  legalBusinessName: z.string().trim().min(2).max(140).optional(),
  gstin: z.string().trim().max(20).nullable().optional(),
  sellerStateCode: z.string().trim().min(2).max(2).optional(),
  registeredAddress: z.string().trim().min(5).max(300).optional(),
  accountantSignOffConfirmed: z.boolean().optional(),
});

function extractGuestCartToken(req: Request): string | undefined {
  const headerVal = req.header('x-guest-cart-token')?.trim();
  return headerVal && headerVal.length >= 10 ? headerVal : undefined;
}

function extractGuestOrderToken(req: Request): string | undefined {
  const fromHeader = req.header('x-order-access-token')?.trim();
  if (fromHeader && fromHeader.length >= 10) return fromHeader;
  const fromQuery = typeof req.query.accessToken === 'string' ? req.query.accessToken.trim() : '';
  return fromQuery.length >= 10 ? fromQuery : undefined;
}

function handleOrderError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof OrderServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid checkout or order request.',
      correlationId,
      { fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    );
    return;
  }
  sendError(
    res,
    400,
    'VALIDATION_ERROR',
    err instanceof Error ? err.message : 'Unable to process order request.',
    correlationId,
  );
}

export function createOrderRouter(deps: {
  orderStore: OrderStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const { orderStore, authService, authStore } = deps;
  const router = Router();
  const withAuth = attachAuthContext(authService);
  const adminMfaGuard = requireOwnerAdmin({ requireMfa: true });

  // ==========================================================================
  // 1. Checkout Quote, COD Per-Order OTP & Idempotent Order Placement
  // ==========================================================================

  router.post(
    '/checkout/quote',
    requireSameOriginOrSpaHeader,
    withAuth,
    (req: Request, res: Response) => {
      try {
        const parsed = createQuoteSchema.parse(req.body ?? {});
        const quote = orderStore.createCheckoutQuote({
          identity: {
            userId: req.authContext?.userId,
            guestToken: extractGuestCartToken(req),
          },
          shippingAddress: {
            ...parsed.shippingAddress,
            email: parsed.shippingAddress.email || undefined,
          },
          paymentMethod: parsed.paymentMethod,
          isGiftOrder: parsed.isGiftOrder,
          giftNote: parsed.giftNote ?? null,
        });
        sendSuccess(res, 200, { quote }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/checkout/cod-otp/request',
    requireSameOriginOrSpaHeader,
    withAuth,
    async (req: Request, res: Response) => {
      try {
        const parsed = codOtpRequestSchema.parse(req.body ?? {});
        const result = await orderStore.requestCodOrderOtp({ quoteId: parsed.quoteId });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/checkout/cod-otp/verify',
    requireSameOriginOrSpaHeader,
    withAuth,
    (req: Request, res: Response) => {
      try {
        const parsed = codOtpVerifySchema.parse(req.body ?? {});
        const result = orderStore.verifyCodOrderOtp(parsed);
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/checkout/orders',
    requireSameOriginOrSpaHeader,
    withAuth,
    async (req: Request, res: Response) => {
      try {
        const parsed = placeOrderSchema.parse(req.body ?? {});
        const idempotencyKey = req.header('idempotency-key')?.trim() ?? '';
        const result = await orderStore.placeOrder({
          identity: {
            userId: req.authContext?.userId,
            guestToken: extractGuestCartToken(req),
          },
          quoteId: parsed.quoteId,
          quoteHash: parsed.quoteHash,
          idempotencyKey,
          finalityAcknowledged: parsed.finalityAcknowledged,
        });
        sendSuccess(res, result.idempotentReplay ? 200 : 201, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  // Sandbox dev capture endpoint (exercises the full signed HMAC webhook path internally)
  router.post(
    '/checkout/orders/:orderNumber/sandbox-capture',
    requireSameOriginOrSpaHeader,
    withAuth,
    (req: Request, res: Response) => {
      try {
        const orderNumber = String(req.params.orderNumber ?? '');
        // Enforce caller owns this order (or is owner admin) before triggering sandbox capture
        orderStore.getOrderForActor(orderNumber, {
          userId: req.authContext?.userId,
          role: req.authContext?.role,
          guestOrderAccessToken: extractGuestOrderToken(req),
        });
        const order = orderStore.captureSandboxPayment({ orderNumber });
        sendSuccess(res, 200, { order }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // 2. Payment Gateway Raw-Body HMAC Webhooks (No SPA Header; Verified by HMAC)
  // ==========================================================================

  router.post('/webhooks/payments/:provider', (req: Request, res: Response) => {
    try {
      const provider = z
        .enum(['razorpay', 'cashfree', 'sandbox'])
        .parse(req.params.provider) as PaymentProviderName;
      const parsed = paymentWebhookBodySchema.parse(req.body ?? {});
      const rawBody =
        (req as Request & { rawBody?: Buffer }).rawBody ??
        Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const signatureHeader =
        req.header('x-razorpay-signature') ??
        req.header('x-cashfree-signature') ??
        req.header('x-webhook-signature') ??
        undefined;

      const result = orderStore.processPaymentWebhook({
        provider,
        rawBody,
        signatureHeader,
        ...parsed,
      });
      sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  // ==========================================================================
  // 3. Customer Ownership-Scoped Order History & Private PDF Documents
  // ==========================================================================

  router.get('/account/orders', withAuth, requireAuthenticated, (req: Request, res: Response) => {
    try {
      const orders = orderStore.listCustomerOrders(req.authContext!.userId);
      sendSuccess(res, 200, { orders }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  router.get('/orders/:orderNumber', withAuth, (req: Request, res: Response) => {
    try {
      const order = orderStore.getOrderForActor(String(req.params.orderNumber ?? ''), {
        userId: req.authContext?.userId,
        role: req.authContext?.role,
        guestOrderAccessToken: extractGuestOrderToken(req),
      });
      sendSuccess(res, 200, { order }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  router.get('/orders/:orderNumber/documents/:docType', withAuth, (req: Request, res: Response) => {
    try {
      const docType = z
        .enum(['invoice', 'gift_slip', 'credit_note'])
        .parse(req.params.docType);
      const { buffer, filename } = orderStore.renderOrderDocumentPdf(
        String(req.params.orderNumber ?? ''),
        docType,
        {
          userId: req.authContext?.userId,
          role: req.authContext?.role,
          guestOrderAccessToken: extractGuestOrderToken(req),
        },
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(buffer);
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  // ==========================================================================
  // 4. Owner Admin MFA-Protected Orders, COD/RTO, Payments Recon & GST Routes
  // ==========================================================================

  router.get('/admin/orders', withAuth, adminMfaGuard, (req: Request, res: Response) => {
    try {
      sendSuccess(res, 200, { orders: orderStore.listAdminOrders() }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  router.patch(
    '/admin/orders/:orderNumber/fulfilment',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = updateFulfilmentSchema.parse(req.body ?? {});
        const order = orderStore.updateOrderFulfilment({
          orderNumber: String(req.params.orderNumber ?? ''),
          ...parsed,
        });
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'orders.fulfilment.updated',
          targetType: 'order',
          targetId: order.orderNumber,
          reason: `Status=${order.status}, shareTracking=${order.shareTrackingLink}`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: { status: order.status, shareTrackingLink: order.shareTrackingLink },
        });
        sendSuccess(res, 200, { order }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/orders/:orderNumber/replacement',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = replacementOrderSchema.parse(req.body ?? {});
        const replacement = orderStore.createLinkedReplacementOrder({
          parentOrderNumber: String(req.params.orderNumber ?? ''),
          reason: parsed.reason,
          actorId: req.authContext!.userId,
        });
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'orders.replacement.created',
          targetType: 'order',
          targetId: replacement.orderNumber,
          reason: `Linked ₹0 replacement for ${replacement.parentOrderNumber}: ${parsed.reason}`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: {
            parentOrderNumber: replacement.parentOrderNumber,
            payableMinor: replacement.payableMinor,
          },
        });
        sendSuccess(res, 201, { order: replacement }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  // COD & RTO Ops
  router.get('/admin/cod-rto/overview', withAuth, adminMfaGuard, (req: Request, res: Response) => {
    try {
      sendSuccess(res, 200, orderStore.getCodRtoOverview(), req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  router.post(
    '/admin/cod-rto/:orderNumber/initiate',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = initiateRtoSchema.parse(req.body ?? {});
        const record = orderStore.initiateCodRto({
          orderNumber: String(req.params.orderNumber ?? ''),
          reason: parsed.reason,
        });
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'cod_rto.initiated',
          targetType: 'order',
          targetId: record.orderNumber,
          reason: parsed.reason,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, { record }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/cod-rto/:orderNumber/receive',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const record = orderStore.markRtoReceivedQcPending(String(req.params.orderNumber ?? ''));
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'cod_rto.received_qc_pending',
          targetType: 'order',
          targetId: record.orderNumber,
          reason: 'RTO parcel physically received; awaiting QC check before restock',
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, { record }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/cod-rto/:orderNumber/qc',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = completeRtoQcSchema.parse(req.body ?? {});
        const record = orderStore.completeRtoQc({
          orderNumber: String(req.params.orderNumber ?? ''),
          outcome: parsed.outcome,
          qcNotes: parsed.qcNotes,
          actorId: req.authContext!.userId,
        });
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: `cod_rto.qc.${parsed.outcome}`,
          targetType: 'order',
          targetId: record.orderNumber,
          reason: parsed.qcNotes,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, { record }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.put(
    '/admin/cod-rto/suppressions',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = suppressPhoneSchema.parse(req.body ?? {});
        const entry = orderStore.setPhoneCodSuppression(parsed);
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'cod_rto.phone_suppression.updated',
          targetType: 'cod_phone',
          targetId: entry.phoneE164,
          reason: `suppressed=${entry.suppressed}: ${entry.reason}`,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, { entry }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  // Payments Reconciliation & Late-Success Exception Queue
  router.get('/admin/payments/overview', withAuth, adminMfaGuard, (req: Request, res: Response) => {
    try {
      sendSuccess(res, 200, orderStore.getPaymentsReconOverview(), req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  router.post(
    '/admin/payments/reconcile-sweep',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const summary = await orderStore.runUpiReconciliationAndExpirySweep();
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'payments.reconciliation_sweep.executed',
          targetType: 'payment_attempts',
          targetId: 'sweep',
          reason: `polled=${summary.polledCount}, captured=${summary.capturedCount}, expired=${summary.expiredCount}`,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, summary, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/payments/exceptions/:id/resolve',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = resolveExceptionSchema.parse(req.body ?? {});
        const exception = await orderStore.resolveLateSuccessException({
          exceptionId: String(req.params.id ?? ''),
          action: parsed.action,
          notes: parsed.notes,
          actorId: req.authContext!.userId,
        });
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: `payments.late_success.${parsed.action}`,
          targetType: 'late_success_exception',
          targetId: exception.id,
          reason: parsed.notes,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, { exception }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  // GST Profile & Sequential Invoices / Credit Notes
  router.get('/admin/gst/overview', withAuth, adminMfaGuard, (req: Request, res: Response) => {
    try {
      sendSuccess(res, 200, orderStore.getGstOverview(), req.correlationId ?? 'unknown');
    } catch (err) {
      handleOrderError(err, req, res);
    }
  });

  router.patch(
    '/admin/gst/profile',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = updateGstProfileSchema.parse(req.body ?? {});
        const profile = orderStore.updateGstProfile(parsed);
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'gst.profile.updated',
          targetType: 'gst_store_profile',
          targetId: 'default',
          reason: `gstEnabled=${profile.gstEnabled}, sellerStateCode=${profile.sellerStateCode}`,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 200, { profile }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/gst/orders/:orderNumber/credit-note',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const document = orderStore.issueCreditNote(String(req.params.orderNumber ?? ''));
        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'gst.credit_note.issued',
          targetType: 'order_invoice',
          targetId: document.documentNumber,
          reason: `Credit Note issued for order ${document.orderNumber}`,
          correlationId: req.correlationId ?? 'unknown',
        });
        sendSuccess(res, 201, { document }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleOrderError(err, req, res);
      }
    },
  );

  return router;
}
