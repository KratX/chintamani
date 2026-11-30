import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api-response.ts';
import {
  attachAuthContext,
  requireOwnerAdmin,
  requireSameOriginOrSpaHeader,
} from '../middleware/auth-middleware.ts';
import type { AuthService } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';
import { ShippingServiceError, type ShippingStore } from '../services/shipping-store.ts';

const serviceabilitySchema = z.object({
  pinCode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code.'),
  postDiscountSubtotalMinor: z.number().int().min(0).max(500_000_000).optional(),
  isGiftOrder: z.boolean().optional(),
  hasBackorderItem: z.boolean().optional(),
  latestBackorderRestockDateIst: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
    .optional(),
  referenceTimestampIso: z.string().datetime().optional(),
});

const upsertPinSchema = z.object({
  officeName: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80).optional(),
  stateName: z.string().trim().min(2).max(80),
  stateCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, 'State code must be 2 letters (e.g., MH, DL, KA).'),
  regionZone: z.enum(['metro', 'regional', 'national', 'remote']),
  serviceable: z.boolean(),
  codAvailable: z.boolean(),
  transitDaysMin: z.number().int().min(1).max(20),
  transitDaysMax: z.number().int().min(1).max(30),
});

const updateZoneSchema = z.object({
  label: z.string().trim().min(3).max(140).optional(),
  flatFeeMinor: z.number().int().min(0).max(500_000).optional(),
  freeShippingThresholdMinor: z.number().int().min(0).max(5_000_000).optional(),
  codFeeMinor: z.number().int().min(0).max(100_000).optional(),
  codMinOrderMinor: z.number().int().min(0).max(5_000_000).optional(),
  codMaxOrderMinor: z.number().int().min(0).max(10_000_000).optional(),
  transitDaysMin: z.number().int().min(1).max(20).optional(),
  transitDaysMax: z.number().int().min(1).max(30).optional(),
  active: z.boolean().optional(),
});

const updateDispatchConfigSchema = z.object({
  originPinCode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Origin PIN must be a valid 6-digit Indian PIN code.')
    .optional(),
  originCity: z.string().trim().min(2).max(80).optional(),
  originStateCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, 'Origin state code must be 2 letters.')
    .optional(),
  cutoffHourIst: z.number().int().min(0).max(23).optional(),
  processingWorkingDays: z.number().int().min(0).max(10).optional(),
});

const addHolidaySchema = z.object({
  dateIst: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  name: z.string().trim().min(2).max(120),
  scope: z.enum(['national', 'regional', 'store_closure']).default('national'),
});

const toggleHolidaySchema = z.object({
  active: z.boolean(),
});

function handleShippingError(err: unknown, req: Request, res: Response): void {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof ShippingServiceError) {
    sendError(res, err.statusCode, err.code, err.message, correlationId, err.details);
    return;
  }
  if (err instanceof z.ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      err.issues[0]?.message ?? 'Invalid shipping request.',
      correlationId,
      { fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    );
    return;
  }
  sendError(
    res,
    400,
    'VALIDATION_ERROR',
    err instanceof Error ? err.message : 'Unable to process shipping request.',
    correlationId,
  );
}

export function createShippingRouter(deps: {
  shippingStore: ShippingStore;
  authService: AuthService;
  authStore: AuthStore;
}): Router {
  const { shippingStore, authService, authStore } = deps;
  const router = Router();
  const withAuth = attachAuthContext(authService);
  const adminMfaGuard = requireOwnerAdmin({ requireMfa: true });

  // ==========================================================================
  // Public Storefront & Address Auto-Fill Endpoints
  // ==========================================================================

  router.get('/shipping/pin/:pinCode', (req: Request, res: Response) => {
    try {
      const pin = shippingStore.lookupPin(String(req.params.pinCode ?? ''));
      sendSuccess(res, 200, { pin }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleShippingError(err, req, res);
    }
  });

  router.post('/shipping/serviceability', (req: Request, res: Response) => {
    try {
      const parsed = serviceabilitySchema.parse(req.body ?? {});
      const result = shippingStore.checkServiceability(parsed);
      sendSuccess(res, 200, result, req.correlationId ?? 'unknown');
    } catch (err) {
      handleShippingError(err, req, res);
    }
  });

  router.get('/shipping/holidays', (req: Request, res: Response) => {
    try {
      sendSuccess(
        res,
        200,
        {
          dispatchConfig: shippingStore.getDispatchConfig(),
          holidays: shippingStore.listHolidays(true),
        },
        req.correlationId ?? 'unknown',
      );
    } catch (err) {
      handleShippingError(err, req, res);
    }
  });

  // ==========================================================================
  // Owner Admin MFA-Protected Shipping & Holiday Calendar Endpoints
  // ==========================================================================

  router.get('/admin/shipping/overview', withAuth, adminMfaGuard, (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const overview = shippingStore.getAdminOverview(q);
      sendSuccess(res, 200, overview, req.correlationId ?? 'unknown');
    } catch (err) {
      handleShippingError(err, req, res);
    }
  });

  router.get('/admin/shipping/pins', withAuth, adminMfaGuard, (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const limit = Number(req.query.limit ?? 80);
      const pins = shippingStore.searchPinDirectory(q, Number.isFinite(limit) ? limit : 80);
      sendSuccess(res, 200, { pins }, req.correlationId ?? 'unknown');
    } catch (err) {
      handleShippingError(err, req, res);
    }
  });

  router.put(
    '/admin/shipping/pins/:pinCode',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const pinCode = String(req.params.pinCode ?? '').trim();
        const parsed = upsertPinSchema.parse(req.body ?? {});
        const pin = shippingStore.upsertPinOverride({ pinCode, ...parsed });

        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'shipping.pin.upserted',
          targetType: 'india_pin',
          targetId: pin.pinCode,
          reason: `PIN ${pin.pinCode} (${pin.city}, ${pin.stateCode}) serviceable=${pin.serviceable} cod=${pin.codAvailable}`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: {
            regionZone: pin.regionZone,
            serviceable: pin.serviceable,
            codAvailable: pin.codAvailable,
          },
        });

        sendSuccess(res, 200, { pin }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleShippingError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/shipping/zones/:zoneCode',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const zoneCode = z
          .enum(['metro', 'regional', 'national', 'remote'])
          .parse(req.params.zoneCode);
        const parsed = updateZoneSchema.parse(req.body ?? {});
        const zone = shippingStore.updateShippingZone(zoneCode, parsed);

        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'shipping.zone.updated',
          targetType: 'shipping_zone',
          targetId: zone.zoneCode,
          reason: `Updated shipping zone ${zone.zoneCode} (flat=${zone.flatFeeMinor}, freeAbove=${zone.freeShippingThresholdMinor})`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: {
            flatFeeMinor: zone.flatFeeMinor,
            freeShippingThresholdMinor: zone.freeShippingThresholdMinor,
            codFeeMinor: zone.codFeeMinor,
            active: zone.active,
          },
        });

        sendSuccess(res, 200, { zone }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleShippingError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/shipping/dispatch-config',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = updateDispatchConfigSchema.parse(req.body ?? {});
        const dispatchConfig = shippingStore.updateDispatchConfig(parsed);

        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'shipping.dispatch_config.updated',
          targetType: 'shipping_dispatch_config',
          targetId: 'default',
          reason: `Dispatch cutoff ${dispatchConfig.cutoffHourIst}:00 IST, processing ${dispatchConfig.processingWorkingDays} working days`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: {
            cutoffHourIst: dispatchConfig.cutoffHourIst,
            processingWorkingDays: dispatchConfig.processingWorkingDays,
            originPinCode: dispatchConfig.originPinCode,
          },
        });

        sendSuccess(res, 200, { dispatchConfig }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleShippingError(err, req, res);
      }
    },
  );

  router.post(
    '/admin/shipping/holidays',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = addHolidaySchema.parse(req.body ?? {});
        const holiday = shippingStore.addHoliday(parsed);

        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'shipping.holiday.added',
          targetType: 'dispatch_holiday',
          targetId: holiday.id,
          reason: `Added ${holiday.scope} holiday ${holiday.dateIst}: ${holiday.name}`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: { dateIst: holiday.dateIst, scope: holiday.scope },
        });

        sendSuccess(res, 201, { holiday }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleShippingError(err, req, res);
      }
    },
  );

  router.patch(
    '/admin/shipping/holidays/:id',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const parsed = toggleHolidaySchema.parse(req.body ?? {});
        const holiday = shippingStore.toggleHoliday(String(req.params.id ?? ''), parsed.active);

        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'shipping.holiday.toggled',
          targetType: 'dispatch_holiday',
          targetId: holiday.id,
          reason: `Set holiday ${holiday.dateIst} (${holiday.name}) active=${holiday.active}`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: { dateIst: holiday.dateIst, active: holiday.active },
        });

        sendSuccess(res, 200, { holiday }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleShippingError(err, req, res);
      }
    },
  );

  router.delete(
    '/admin/shipping/holidays/:id',
    requireSameOriginOrSpaHeader,
    withAuth,
    adminMfaGuard,
    async (req: Request, res: Response) => {
      try {
        const holiday = shippingStore.deleteHoliday(String(req.params.id ?? ''));

        await authStore.appendAuditEvent({
          actorId: req.authContext!.userId,
          actorType: 'owner_admin',
          action: 'shipping.holiday.deleted',
          targetType: 'dispatch_holiday',
          targetId: holiday.id,
          reason: `Deleted holiday ${holiday.dateIst} (${holiday.name})`,
          correlationId: req.correlationId ?? 'unknown',
          metadata: { dateIst: holiday.dateIst },
        });

        sendSuccess(res, 200, { deleted: holiday }, req.correlationId ?? 'unknown');
      } catch (err) {
        handleShippingError(err, req, res);
      }
    },
  );

  return router;
}
