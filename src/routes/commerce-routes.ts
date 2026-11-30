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
import { CommerceServiceError, type CommerceStore } from '../services/commerce-store.ts';

const addCartItemSchema = z
  .object({
    itemType: z.enum(['variant', 'bundle']).default('variant'),
    variantId: z.string().trim().min(1).max(120).optional(),
    sku: z.string().trim().min(2).max(60).optional(),
    bundleId: z.string().trim().min(1).max(120).optional(),
    quantity: z.number().int().min(1).max(20).default(1),
  })
  .refine(
    (data) =>
      (data.itemType === 'variant' && Boolean(data.variantId || data.sku)) ||
      (data.itemType === 'bundle' && Boolean(data.bundleId)),
    { message: 'Provide variantId/sku for variant items or bundleId for bundles.' },
  );

const updateCartQtySchema = z.object({
  quantity: z.number().int().min(0).max(20),
});

const applyCouponSchema = z.object({
  code: z.string().trim().max(40).nullable(),
});

const mergeGuestCartSchema = z.object({
  guestToken: z.string().trim().min(10).max(160),
});

const adjustStockSchema = z.object({
  sellableUnitId: z.string().trim().min(2).max(120),
  deltaQty: z.number().int().refine((n) => n !== 0, 'Adjustment delta must be non-zero.'),
  reason: z.string().trim().min(3).max(200),
});

const receiveRestockSchema = z.object({
  sellableUnitId: z.string().trim().min(2).max(120),
  receivedQty: z.number().int().min(1).max(50_000),
  reason: z.string().trim().min(3).max(200),
});

const placeBackorderSchema = z.object({
  orderRef: z.string().trim().min(3).max(60),
  sellableUnitId: z.string().trim().min(2).max(120),
  customerLabel: z.string().trim().min(2).max(120),
  requestedQty: z.number().int().min(1).max(50),
  promisedRestockDateIst: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  confirmedAtIso: z.string().datetime().optional(),
});

const createPromotionSchema = z.object({
  name: z.string().trim().min(3).max(120),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{3,32}$/, 'Coupon code must be 3–32 alphanumeric characters.')
    .nullable()
    .optional(),
  kind: z.enum(['percentage', 'flat_minor']),
  value: z.number().int().positive(),
  maxDiscountMinor: z.number().int().positive().nullable().optional(),
  minSubtotalMinor: z.number().int().min(0).default(0),
  startsAtIso: z.string().datetime(),
  endsAtIso: z.string().datetime(),
  active: z.boolean().default(true),
  priority: z.number().int().min(1).max(1000).default(20),
  eligibleCategorySlugs: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  perCustomerLimit: z.number().int().min(1).max(100).nullable().optional(),
});

const togglePromotionSchema = z.object({
  active: z.boolean(),
});

function extractGuestCartToken(req: Request): string | undefined {
  const headerVal = req.header('x-guest-cart-token')?.trim();
  return headerVal && headerVal.length >= 10 ? headerVal : undefined;
}

function handleCommerceError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof CommerceServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid commerce request.',
      correlationId,
      { fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    );
    return;
  }
  sendError(
    res,
    400,
    'VALIDATION_ERROR',
    err instanceof Error ? err.message : 'Unable to process commerce request.',
    correlationId,
  );
}

export function createCommerceRouter(deps: {
  commerceStore: CommerceStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const router = Router();
  const { commerceStore, authService, authStore } = deps;

  const authAttach = attachAuthContext(authService);
  const authOnly = [authAttach, requireAuthenticated];
  const adminOnly = [authAttach, requireOwnerAdmin({ requireMfa: true })];

  // ==========================================================================
  // Persistent Cart + SHA-256 Guest Merge + Live One-Best-Offer Promotions
  // ==========================================================================

  router.get('/cart', authAttach, (req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const cart = commerceStore.getCart({
        userId: req.authContext?.userId,
        guestToken: extractGuestCartToken(req),
      });
      sendSuccess(res, 200, cart, req.correlationId ?? 'unknown');
    } catch (err) {
      handleCommerceError(err, req, res);
    }
  });

  router.post(
    '/cart/items',
    requireSameOriginOrSpaHeader,
    authAttach,
    (req: Request, res: Response) => {
      try {
        const body = addCartItemSchema.parse(req.body);
        const cart = commerceStore.addCartItem(
          {
            userId: req.authContext?.userId,
            guestToken: extractGuestCartToken(req),
          },
          body,
        );
        sendSuccess(res, 200, cart, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.patch(
    '/cart/items/:itemId',
    requireSameOriginOrSpaHeader,
    authAttach,
    (req: Request, res: Response) => {
      try {
        const body = updateCartQtySchema.parse(req.body);
        const cart = commerceStore.updateCartItemQuantity(
          {
            userId: req.authContext?.userId,
            guestToken: extractGuestCartToken(req),
          },
          String(req.params.itemId ?? ''),
          body.quantity,
        );
        sendSuccess(res, 200, cart, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.delete(
    '/cart/items/:itemId',
    requireSameOriginOrSpaHeader,
    authAttach,
    (req: Request, res: Response) => {
      try {
        const cart = commerceStore.removeCartItem(
          {
            userId: req.authContext?.userId,
            guestToken: extractGuestCartToken(req),
          },
          String(req.params.itemId ?? ''),
        );
        sendSuccess(res, 200, cart, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/cart/coupon',
    requireSameOriginOrSpaHeader,
    authAttach,
    (req: Request, res: Response) => {
      try {
        const body = applyCouponSchema.parse(req.body);
        const cart = commerceStore.applyCoupon(
          {
            userId: req.authContext?.userId,
            guestToken: extractGuestCartToken(req),
          },
          body.code,
        );
        sendSuccess(res, 200, cart, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/cart/merge',
    requireSameOriginOrSpaHeader,
    ...authOnly,
    (req: Request, res: Response) => {
      try {
        const body = mergeGuestCartSchema.parse(req.body);
        const result = commerceStore.mergeGuestCartIntoUser({
          guestToken: body.guestToken,
          userId: req.authContext!.userId,
        });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/cart/reserve',
    requireSameOriginOrSpaHeader,
    authAttach,
    (req: Request, res: Response) => {
      try {
        const reservation = commerceStore.reserveCartForCheckout({
          userId: req.authContext?.userId,
          guestToken: extractGuestCartToken(req),
        });
        sendSuccess(res, 201, reservation, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  // ==========================================================================
  // Ownership-Scoped Customer Wishlist & Buy Again
  // ==========================================================================

  router.get('/account/wishlist', ...authOnly, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const items = commerceStore.listWishlist(req.authContext!.userId);
    sendSuccess(res, 200, { items }, req.correlationId ?? 'unknown');
  });

  router.post(
    '/account/wishlist/:productId',
    requireSameOriginOrSpaHeader,
    ...authOnly,
    (req: Request, res: Response) => {
      try {
        const result = commerceStore.toggleWishlist(
          req.authContext!.userId,
          String(req.params.productId ?? ''),
        );
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.delete(
    '/account/wishlist/:productId',
    requireSameOriginOrSpaHeader,
    ...authOnly,
    (req: Request, res: Response) => {
      try {
        const items = commerceStore.removeWishlistItem(
          req.authContext!.userId,
          String(req.params.productId ?? ''),
        );
        sendSuccess(res, 200, { items }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.get('/account/buy-again', ...authOnly, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const items = commerceStore.listBuyAgain(req.authContext!.userId);
    sendSuccess(res, 200, { items }, req.correlationId ?? 'unknown');
  });

  // ==========================================================================
  // Owner Admin MFA-Protected Inventory Ledger, FIFO Restock & Promotions
  // ==========================================================================

  router.get('/admin/inventory/overview', ...adminOnly, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const overview = commerceStore.getInventoryOverview();
    sendSuccess(res, 200, overview, req.correlationId ?? 'unknown');
  });

  router.post(
    '/admin/inventory/adjust',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    async (req: Request, res: Response) => {
      try {
        const body = adjustStockSchema.parse(req.body);
        const result = commerceStore.adjustStock({
          sellableUnitId: body.sellableUnitId,
          deltaQty: body.deltaQty,
          reason: body.reason,
          actorId: req.authContext!.userId,
        });
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'inventory.stock_adjusted',
          targetType: 'sellable_unit',
          targetId: body.sellableUnitId,
          reason: body.reason,
          correlationId: req.correlationId,
          metadata: { deltaQty: body.deltaQty, onHandAfter: result.balance.onHand },
        });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/inventory/restock',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    async (req: Request, res: Response) => {
      try {
        const body = receiveRestockSchema.parse(req.body);
        const result = commerceStore.receiveRestockBatch({
          sellableUnitId: body.sellableUnitId,
          receivedQty: body.receivedQty,
          reason: body.reason,
          actorId: req.authContext!.userId,
        });
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'inventory.restock_received_fifo',
          targetType: 'sellable_unit',
          targetId: body.sellableUnitId,
          reason: body.reason,
          correlationId: req.correlationId,
          metadata: {
            receivedQty: body.receivedQty,
            allocatedToBackorders: result.fifoSummary.totalAllocatedToBackorders,
            surplusForPublicSale: result.fifoSummary.surplusForPublicSale,
          },
        });
        sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/inventory/backorders',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    async (req: Request, res: Response) => {
      try {
        const body = placeBackorderSchema.parse(req.body);
        const created = commerceStore.placeBackorder({
          ...body,
          actorId: req.authContext!.userId,
        });
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'inventory.backorder_queued',
          targetType: 'backorder',
          targetId: created.id,
          reason: `Queued backorder ${created.orderRef}`,
          correlationId: req.correlationId,
          metadata: { sellableUnitId: body.sellableUnitId, requestedQty: body.requestedQty },
        });
        sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/inventory/backorders/:id/notify-delay',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    async (req: Request, res: Response) => {
      try {
        const updated = commerceStore.recordBackorderDelayNotice(String(req.params.id ?? ''));
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'inventory.backorder_delay_notified',
          targetType: 'backorder',
          targetId: updated.id,
          reason: `Customer delay update triggered for ${updated.orderRef}`,
          correlationId: req.correlationId,
          metadata: { orderRef: updated.orderRef, promisedRestockDateIst: updated.promisedRestockDateIst },
        });
        sendSuccess(res, 200, updated, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/inventory/expire-reservations',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    (req: Request, res: Response) => {
      const expiredCount = commerceStore.expireStaleReservations();
      sendSuccess(res, 200, { expiredCount }, req.correlationId ?? 'unknown');
    },
  );

  router.get('/admin/promotions', ...adminOnly, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(
      res,
      200,
      { promotions: commerceStore.listPromotions() },
      req.correlationId ?? 'unknown',
    );
  });

  router.post(
    '/admin/promotions',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    async (req: Request, res: Response) => {
      try {
        const body = createPromotionSchema.parse(req.body);
        const created = commerceStore.createPromotion(body);
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: 'promotion.created',
          targetType: 'promotion',
          targetId: created.id,
          reason: `Created promotion '${created.name}'`,
          correlationId: req.correlationId,
          metadata: { code: created.code ?? 'AUTO', kind: created.kind, value: created.value },
        });
        sendSuccess(res, 201, created, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/promotions/:id/toggle',
    requireSameOriginOrSpaHeader,
    ...adminOnly,
    async (req: Request, res: Response) => {
      try {
        const body = togglePromotionSchema.parse(req.body);
        const updated = commerceStore.togglePromotionActive(
          String(req.params.id ?? ''),
          body.active,
        );
        await authStore.appendAuditEvent({
          actorType: 'owner_admin',
          actorId: req.authContext!.userId,
          action: body.active ? 'promotion.activated' : 'promotion.paused',
          targetType: 'promotion',
          targetId: updated.id,
          reason: `Set promotion '${updated.name}' active=${body.active}`,
          correlationId: req.correlationId,
          metadata: { code: updated.code ?? 'AUTO', active: body.active },
        });
        sendSuccess(res, 200, updated, req.correlationId ?? 'unknown');
      } catch (err) {
        handleCommerceError(err, req, res);
      }
    },
  );

  return router;
}
