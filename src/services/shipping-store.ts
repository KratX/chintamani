/**
 * Stage 6 — Shipping, India Post PIN Serviceability & Mon–Sat Holiday Calendar Store
 * (Master Blueprint v3.3).
 *
 * Enforces:
 * - 6-digit India PIN validation & City/State auto-fill from India Post directory + circle fallback
 * - Free shipping threshold evaluated STRICTLY on post-discount merchandise subtotal
 * - Prepaid-only guards for Gift orders, Backorder items, remote PINs, and COD caps
 * - Single authoritative Mon–Sat IST (Asia/Kolkata) dispatch & holiday estimator
 * - Audited Owner Admin overrides for PINs, shipping zones, cutoff hours, and holidays
 */

import crypto from 'crypto';
import type { ApiErrorCode } from '../lib/api-response.ts';
import {
  INDIA_PIN_REGEX,
  resolveIndiaPinCircleFallback,
  SEED_INDIA_PIN_DIRECTORY,
  type ShippingZoneCode,
} from '../data/india-pin-directory.ts';
import {
  addCalendarDaysIso,
  estimateDispatchDate,
  parseIstDateIso,
  type DispatchEstimateResult,
} from '../domain/dispatch-calendar.ts';

export class ShippingServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ShippingServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface PinDirectoryRecord {
  pinCode: string;
  officeName: string;
  city: string;
  district: string;
  stateName: string;
  stateCode: string;
  regionZone: ShippingZoneCode;
  serviceable: boolean;
  codAvailable: boolean;
  transitDaysMin: number;
  transitDaysMax: number;
  source: 'india_post_seed' | 'admin_override' | 'india_post_circle_fallback';
  exactMatch: boolean;
  updatedAt: string;
}

export interface ShippingZoneRuleDto {
  zoneCode: ShippingZoneCode;
  label: string;
  flatFeeMinor: number;
  freeShippingThresholdMinor: number;
  codFeeMinor: number;
  codMinOrderMinor: number;
  codMaxOrderMinor: number;
  transitDaysMin: number;
  transitDaysMax: number;
  active: boolean;
  updatedAt: string;
}

export interface DispatchConfigDto {
  originPinCode: string;
  originCity: string;
  originStateCode: string;
  cutoffHourIst: number;
  processingWorkingDays: number;
  workingDaysMask: 'MON_SAT';
  timezone: 'Asia/Kolkata';
  updatedAt: string;
}

export type HolidayScope = 'national' | 'regional' | 'store_closure';

export interface DispatchHolidayDto {
  id: string;
  dateIst: string; // YYYY-MM-DD
  name: string;
  scope: HolidayScope;
  active: boolean;
  createdAt: string;
}

export type CodBlockedReason =
  | 'PIN_UNSERVICEABLE'
  | 'PIN_COD_UNAVAILABLE'
  | 'GIFT_ORDERS_PREPAID_ONLY'
  | 'BACKORDER_PREPAID_ONLY'
  | 'ORDER_BELOW_COD_MINIMUM'
  | 'ORDER_ABOVE_COD_LIMIT';

export interface ServiceabilityRequest {
  pinCode: string;
  /** Post-discount merchandise subtotal in integer paise (INR) */
  postDiscountSubtotalMinor?: number;
  isGiftOrder?: boolean;
  hasBackorderItem?: boolean;
  latestBackorderRestockDateIst?: string;
  /** Optional ISO timestamp override for deterministic tests or simulator */
  referenceTimestampIso?: string;
}

export interface ServiceabilityResultDto {
  pin: PinDirectoryRecord;
  zone: ShippingZoneRuleDto;
  serviceable: boolean;
  unserviceableReason: string | null;
  prepaidAvailable: boolean;
  codAvailable: boolean;
  codBlockedReason: CodBlockedReason | null;
  codBlockedMessage: string | null;
  shippingFeeMinor: number;
  codFeeMinor: number;
  freeShippingThresholdMinor: number;
  qualifiesForFreeShipping: boolean;
  remainingForFreeShippingMinor: number;
  dispatch: DispatchEstimateResult;
  cutoffHourIst: number;
  processingWorkingDays: number;
  transitDaysMin: number;
  transitDaysMax: number;
  estimatedDeliveryStartIst: string | null;
  estimatedDeliveryEndIst: string | null;
}

export interface AdminShippingOverviewDto {
  dispatchConfig: DispatchConfigDto;
  zones: ShippingZoneRuleDto[];
  holidays: DispatchHolidayDto[];
  directoryStats: {
    seededCount: number;
    overrideCount: number;
    unserviceableCount: number;
    codBlockedCount: number;
  };
  pins: PinDirectoryRecord[];
}

const COD_BLOCKED_MESSAGES: Record<CodBlockedReason, string> = {
  PIN_UNSERVICEABLE: 'Delivery is currently unavailable to this PIN code.',
  PIN_COD_UNAVAILABLE: 'Cash on Delivery is unavailable for this PIN code. Prepaid UPI / Cards are supported.',
  GIFT_ORDERS_PREPAID_ONLY: 'Gift orders are strictly prepaid-only so recipients never see a cash demand.',
  BACKORDER_PREPAID_ONLY: 'Orders containing backorder items are prepaid-only and ship whole-order once ready.',
  ORDER_BELOW_COD_MINIMUM: 'Order subtotal is below the minimum eligible amount for Cash on Delivery.',
  ORDER_ABOVE_COD_LIMIT: 'Order subtotal exceeds the maximum Cash on Delivery limit for this zone. Please use Prepaid UPI / Cards.',
};

const SEED_SHIPPING_ZONES: readonly Omit<ShippingZoneRuleDto, 'updatedAt'>[] = [
  {
    zoneCode: 'metro',
    label: 'Metro Cities (Mumbai, Delhi NCR, Bengaluru, Hyderabad, Chennai, Kolkata)',
    flatFeeMinor: 9900, // ₹99
    freeShippingThresholdMinor: 149900, // ₹1,499 post-discount
    codFeeMinor: 5000, // ₹50
    codMinOrderMinor: 49900, // ₹499
    codMaxOrderMinor: 1000000, // ₹10,000
    transitDaysMin: 2,
    transitDaysMax: 4,
    active: true,
  },
  {
    zoneCode: 'regional',
    label: 'West & Central Regional (Maharashtra, Gujarat, Goa, Western MP)',
    flatFeeMinor: 9900, // ₹99
    freeShippingThresholdMinor: 149900, // ₹1,499 post-discount
    codFeeMinor: 5000, // ₹50
    codMinOrderMinor: 49900,
    codMaxOrderMinor: 1000000,
    transitDaysMin: 2,
    transitDaysMax: 5,
    active: true,
  },
  {
    zoneCode: 'national',
    label: 'Rest of India (Pan-India Standard Air/Surface)',
    flatFeeMinor: 12900, // ₹129
    freeShippingThresholdMinor: 149900, // ₹1,499 post-discount
    codFeeMinor: 6000, // ₹60
    codMinOrderMinor: 49900,
    codMaxOrderMinor: 800000, // ₹8,000
    transitDaysMin: 4,
    transitDaysMax: 6,
    active: true,
  },
  {
    zoneCode: 'remote',
    label: 'Himalayan, North-East & Island Territories',
    flatFeeMinor: 19900, // ₹199
    freeShippingThresholdMinor: 249900, // ₹2,499 post-discount
    codFeeMinor: 9000, // ₹90
    codMinOrderMinor: 49900,
    codMaxOrderMinor: 500000, // ₹5,000
    transitDaysMin: 6,
    transitDaysMax: 10,
    active: true,
  },
];

const SEED_HOLIDAYS: readonly { dateIst: string; name: string; scope: HolidayScope }[] = [
  { dateIst: '2026-01-26', name: 'Republic Day', scope: 'national' },
  { dateIst: '2026-03-04', name: 'Holi (Dhulandi)', scope: 'national' },
  { dateIst: '2026-08-15', name: 'Independence Day', scope: 'national' },
  { dateIst: '2026-10-02', name: 'Gandhi Jayanti', scope: 'national' },
  { dateIst: '2026-10-20', name: 'Vijayadashami (Dussehra)', scope: 'national' },
  { dateIst: '2026-11-08', name: 'Deepavali (Diwali)', scope: 'national' },
  { dateIst: '2026-12-25', name: 'Christmas Day', scope: 'national' },
  { dateIst: '2027-01-26', name: 'Republic Day', scope: 'national' },
  { dateIst: '2027-03-22', name: 'Holi (Dhulandi)', scope: 'national' },
];

export class ShippingStore {
  private readonly pins = new Map<string, PinDirectoryRecord>();
  private readonly zones = new Map<ShippingZoneCode, ShippingZoneRuleDto>();
  private readonly holidays = new Map<string, DispatchHolidayDto>();
  private dispatchConfig: DispatchConfigDto;

  constructor() {
    const nowIso = new Date().toISOString();

    for (const seed of SEED_INDIA_PIN_DIRECTORY) {
      this.pins.set(seed.pinCode, {
        ...seed,
        source: 'india_post_seed',
        exactMatch: true,
        updatedAt: nowIso,
      });
    }

    for (const zone of SEED_SHIPPING_ZONES) {
      this.zones.set(zone.zoneCode, {
        ...zone,
        updatedAt: nowIso,
      });
    }

    for (const h of SEED_HOLIDAYS) {
      const id = crypto.randomUUID();
      this.holidays.set(id, {
        id,
        dateIst: h.dateIst,
        name: h.name,
        scope: h.scope,
        active: true,
        createdAt: nowIso,
      });
    }

    this.dispatchConfig = {
      originPinCode: '400001',
      originCity: 'Mumbai',
      originStateCode: 'MH',
      cutoffHourIst: 14,
      processingWorkingDays: 2,
      workingDaysMask: 'MON_SAT',
      timezone: 'Asia/Kolkata',
      updatedAt: nowIso,
    };
  }

  private normalizePin(pinCode: string): string {
    const cleaned = pinCode.trim();
    if (!INDIA_PIN_REGEX.test(cleaned)) {
      throw new ShippingServiceError(
        400,
        'VALIDATION_ERROR',
        'Please enter a valid 6-digit Indian PIN code (cannot start with 0).',
      );
    }
    return cleaned;
  }

  public lookupPin(rawPinCode: string): PinDirectoryRecord {
    const pinCode = this.normalizePin(rawPinCode);
    const exact = this.pins.get(pinCode);
    if (exact) {
      return { ...exact };
    }

    const fallback = resolveIndiaPinCircleFallback(pinCode);
    if (!fallback) {
      throw new ShippingServiceError(
        404,
        'NOT_FOUND',
        `PIN code ${pinCode} does not match an active India Post postal circle.`,
      );
    }

    return {
      pinCode,
      officeName: `India Post Circle (${pinCode})`,
      city: fallback.defaultCityHint,
      district: fallback.defaultCityHint,
      stateName: fallback.stateName,
      stateCode: fallback.stateCode,
      regionZone: fallback.regionZone,
      serviceable: true,
      codAvailable: fallback.codAvailable,
      transitDaysMin: fallback.transitDaysMin,
      transitDaysMax: fallback.transitDaysMax,
      source: 'india_post_circle_fallback',
      exactMatch: false,
      updatedAt: this.dispatchConfig.updatedAt,
    };
  }

  public getDispatchConfig(): DispatchConfigDto {
    return { ...this.dispatchConfig };
  }

  public listZones(): ShippingZoneRuleDto[] {
    return Array.from(this.zones.values()).map((z) => ({ ...z }));
  }

  public listHolidays(activeOnly = false): DispatchHolidayDto[] {
    return Array.from(this.holidays.values())
      .filter((h) => (activeOnly ? h.active : true))
      .sort((a, b) => a.dateIst.localeCompare(b.dateIst))
      .map((h) => ({ ...h }));
  }

  public checkServiceability(input: ServiceabilityRequest): ServiceabilityResultDto {
    const pin = this.lookupPin(input.pinCode);
    const zone = this.zones.get(pin.regionZone);
    if (!zone) {
      throw new ShippingServiceError(500, 'INTERNAL_ERROR', `Shipping zone ${pin.regionZone} is not configured.`);
    }

    const postDiscountSubtotalMinor = Math.max(0, Math.trunc(input.postDiscountSubtotalMinor ?? 0));
    const isGiftOrder = Boolean(input.isGiftOrder);
    const hasBackorderItem = Boolean(input.hasBackorderItem);
    const referenceTimestampIso = input.referenceTimestampIso ?? new Date().toISOString();

    const activeHolidayDates = this.listHolidays(true).map((h) => h.dateIst);
    const dispatch = estimateDispatchDate({
      orderPlacedAtIso: referenceTimestampIso,
      processingWorkingDays: this.dispatchConfig.processingWorkingDays,
      cutoffHourIst: this.dispatchConfig.cutoffHourIst,
      holidayDatesIst: activeHolidayDates,
      latestBackorderRestockDateIst: hasBackorderItem
        ? input.latestBackorderRestockDateIst
        : undefined,
    });

    const serviceable = pin.serviceable && zone.active;
    const unserviceableReason = !pin.serviceable
      ? `Courier service is currently unavailable for PIN ${pin.pinCode} (${pin.city}, ${pin.stateName}).`
      : !zone.active
        ? `Deliveries to ${zone.label} are temporarily paused.`
        : null;

    // Free shipping threshold ALWAYS evaluates on post-discount merchandise subtotal
    const qualifiesForFreeShipping =
      serviceable && postDiscountSubtotalMinor >= zone.freeShippingThresholdMinor;
    const shippingFeeMinor = !serviceable
      ? 0
      : qualifiesForFreeShipping
        ? 0
        : zone.flatFeeMinor;
    const remainingForFreeShippingMinor = serviceable
      ? Math.max(0, zone.freeShippingThresholdMinor - postDiscountSubtotalMinor)
      : 0;

    // Determine COD eligibility in deterministic priority order
    let codBlockedReason: CodBlockedReason | null = null;
    if (!serviceable) {
      codBlockedReason = 'PIN_UNSERVICEABLE';
    } else if (isGiftOrder) {
      codBlockedReason = 'GIFT_ORDERS_PREPAID_ONLY';
    } else if (hasBackorderItem) {
      codBlockedReason = 'BACKORDER_PREPAID_ONLY';
    } else if (!pin.codAvailable) {
      codBlockedReason = 'PIN_COD_UNAVAILABLE';
    } else if (postDiscountSubtotalMinor > 0 && postDiscountSubtotalMinor < zone.codMinOrderMinor) {
      codBlockedReason = 'ORDER_BELOW_COD_MINIMUM';
    } else if (postDiscountSubtotalMinor > zone.codMaxOrderMinor) {
      codBlockedReason = 'ORDER_ABOVE_COD_LIMIT';
    }

    const transitDaysMin = Math.max(1, pin.transitDaysMin || zone.transitDaysMin);
    const transitDaysMax = Math.max(transitDaysMin, pin.transitDaysMax || zone.transitDaysMax);

    let estimatedDeliveryStartIst: string | null = null;
    let estimatedDeliveryEndIst: string | null = null;
    if (serviceable) {
      estimatedDeliveryStartIst = this.rollOffSunday(
        addCalendarDaysIso(dispatch.estimatedDispatchDateIst, transitDaysMin),
      );
      estimatedDeliveryEndIst = this.rollOffSunday(
        addCalendarDaysIso(dispatch.estimatedDispatchDateIst, transitDaysMax),
      );
      if (estimatedDeliveryEndIst < estimatedDeliveryStartIst) {
        estimatedDeliveryEndIst = estimatedDeliveryStartIst;
      }
    }

    return {
      pin,
      zone: { ...zone },
      serviceable,
      unserviceableReason,
      prepaidAvailable: serviceable,
      codAvailable: codBlockedReason === null,
      codBlockedReason,
      codBlockedMessage: codBlockedReason ? COD_BLOCKED_MESSAGES[codBlockedReason] : null,
      shippingFeeMinor,
      codFeeMinor: codBlockedReason === null ? zone.codFeeMinor : 0,
      freeShippingThresholdMinor: zone.freeShippingThresholdMinor,
      qualifiesForFreeShipping,
      remainingForFreeShippingMinor,
      dispatch,
      cutoffHourIst: this.dispatchConfig.cutoffHourIst,
      processingWorkingDays: this.dispatchConfig.processingWorkingDays,
      transitDaysMin,
      transitDaysMax,
      estimatedDeliveryStartIst,
      estimatedDeliveryEndIst,
    };
  }

  private rollOffSunday(dateIso: string): string {
    const { dayOfWeek } = parseIstDateIso(dateIso);
    return dayOfWeek === 0 ? addCalendarDaysIso(dateIso, 1) : dateIso;
  }

  // --------------------------------------------------------------------------
  // Owner Admin Operations
  // --------------------------------------------------------------------------

  public searchPinDirectory(query = '', limit = 60): PinDirectoryRecord[] {
    const q = query.trim().toLowerCase();
    const all = Array.from(this.pins.values()).sort((a, b) => a.pinCode.localeCompare(b.pinCode));
    const filtered = q
      ? all.filter(
          (p) =>
            p.pinCode.includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.stateName.toLowerCase().includes(q) ||
            p.stateCode.toLowerCase() === q ||
            p.officeName.toLowerCase().includes(q),
        )
      : all;
    return filtered.slice(0, Math.min(200, Math.max(1, limit))).map((p) => ({ ...p }));
  }

  public getAdminOverview(pinQuery = ''): AdminShippingOverviewDto {
    const allPins = Array.from(this.pins.values());
    return {
      dispatchConfig: this.getDispatchConfig(),
      zones: this.listZones(),
      holidays: this.listHolidays(false),
      directoryStats: {
        seededCount: allPins.filter((p) => p.source === 'india_post_seed').length,
        overrideCount: allPins.filter((p) => p.source === 'admin_override').length,
        unserviceableCount: allPins.filter((p) => !p.serviceable).length,
        codBlockedCount: allPins.filter((p) => p.serviceable && !p.codAvailable).length,
      },
      pins: this.searchPinDirectory(pinQuery, 80),
    };
  }

  public upsertPinOverride(input: {
    pinCode: string;
    officeName?: string;
    city: string;
    district?: string;
    stateName: string;
    stateCode: string;
    regionZone: ShippingZoneCode;
    serviceable: boolean;
    codAvailable: boolean;
    transitDaysMin: number;
    transitDaysMax: number;
  }): PinDirectoryRecord {
    const pinCode = this.normalizePin(input.pinCode);
    if (input.transitDaysMax < input.transitDaysMin) {
      throw new ShippingServiceError(
        400,
        'VALIDATION_ERROR',
        'Maximum transit days must be greater than or equal to minimum transit days.',
      );
    }

    const existing = this.pins.get(pinCode);
    const nowIso = new Date().toISOString();
    const record: PinDirectoryRecord = {
      pinCode,
      officeName: input.officeName?.trim() || existing?.officeName || `${input.city.trim()} P.O.`,
      city: input.city.trim(),
      district: input.district?.trim() || existing?.district || input.city.trim(),
      stateName: input.stateName.trim(),
      stateCode: input.stateCode.trim().toUpperCase(),
      regionZone: input.regionZone,
      serviceable: input.serviceable,
      codAvailable: input.serviceable ? input.codAvailable : false,
      transitDaysMin: input.transitDaysMin,
      transitDaysMax: input.transitDaysMax,
      source: 'admin_override',
      exactMatch: true,
      updatedAt: nowIso,
    };

    this.pins.set(pinCode, record);
    return { ...record };
  }

  public updateShippingZone(
    zoneCode: ShippingZoneCode,
    patch: Partial<{
      label: string;
      flatFeeMinor: number;
      freeShippingThresholdMinor: number;
      codFeeMinor: number;
      codMinOrderMinor: number;
      codMaxOrderMinor: number;
      transitDaysMin: number;
      transitDaysMax: number;
      active: boolean;
    }>,
  ): ShippingZoneRuleDto {
    const existing = this.zones.get(zoneCode);
    if (!existing) {
      throw new ShippingServiceError(404, 'NOT_FOUND', `Unknown shipping zone: ${zoneCode}`);
    }

    const nextMin = patch.transitDaysMin ?? existing.transitDaysMin;
    const nextMax = patch.transitDaysMax ?? existing.transitDaysMax;
    if (nextMax < nextMin) {
      throw new ShippingServiceError(
        400,
        'VALIDATION_ERROR',
        'Maximum transit days cannot be less than minimum transit days.',
      );
    }

    const nextCodMin = patch.codMinOrderMinor ?? existing.codMinOrderMinor;
    const nextCodMax = patch.codMaxOrderMinor ?? existing.codMaxOrderMinor;
    if (nextCodMax < nextCodMin) {
      throw new ShippingServiceError(
        400,
        'VALIDATION_ERROR',
        'Maximum COD order limit cannot be less than minimum COD order limit.',
      );
    }

    const updated: ShippingZoneRuleDto = {
      ...existing,
      ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
      ...(patch.flatFeeMinor !== undefined ? { flatFeeMinor: patch.flatFeeMinor } : {}),
      ...(patch.freeShippingThresholdMinor !== undefined
        ? { freeShippingThresholdMinor: patch.freeShippingThresholdMinor }
        : {}),
      ...(patch.codFeeMinor !== undefined ? { codFeeMinor: patch.codFeeMinor } : {}),
      codMinOrderMinor: nextCodMin,
      codMaxOrderMinor: nextCodMax,
      transitDaysMin: nextMin,
      transitDaysMax: nextMax,
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      updatedAt: new Date().toISOString(),
    };

    this.zones.set(zoneCode, updated);
    return { ...updated };
  }

  public updateDispatchConfig(
    patch: Partial<{
      originPinCode: string;
      originCity: string;
      originStateCode: string;
      cutoffHourIst: number;
      processingWorkingDays: number;
    }>,
  ): DispatchConfigDto {
    const nextOriginPin = patch.originPinCode
      ? this.normalizePin(patch.originPinCode)
      : this.dispatchConfig.originPinCode;

    if (
      patch.cutoffHourIst !== undefined &&
      (!Number.isInteger(patch.cutoffHourIst) || patch.cutoffHourIst < 0 || patch.cutoffHourIst > 23)
    ) {
      throw new ShippingServiceError(400, 'VALIDATION_ERROR', 'Cutoff hour must be between 0 and 23 IST.');
    }

    if (
      patch.processingWorkingDays !== undefined &&
      (!Number.isInteger(patch.processingWorkingDays) ||
        patch.processingWorkingDays < 0 ||
        patch.processingWorkingDays > 10)
    ) {
      throw new ShippingServiceError(
        400,
        'VALIDATION_ERROR',
        'Processing working days must be between 0 and 10.',
      );
    }

    this.dispatchConfig = {
      ...this.dispatchConfig,
      originPinCode: nextOriginPin,
      originCity: patch.originCity?.trim() || this.dispatchConfig.originCity,
      originStateCode:
        patch.originStateCode?.trim().toUpperCase() || this.dispatchConfig.originStateCode,
      cutoffHourIst: patch.cutoffHourIst ?? this.dispatchConfig.cutoffHourIst,
      processingWorkingDays:
        patch.processingWorkingDays ?? this.dispatchConfig.processingWorkingDays,
      updatedAt: new Date().toISOString(),
    };

    return this.getDispatchConfig();
  }

  public addHoliday(input: {
    dateIst: string;
    name: string;
    scope: HolidayScope;
  }): DispatchHolidayDto {
    // Validates YYYY-MM-DD and real calendar date
    try {
      parseIstDateIso(input.dateIst);
    } catch {
      throw new ShippingServiceError(
        400,
        'VALIDATION_ERROR',
        'Holiday date must be a valid calendar date in YYYY-MM-DD format.',
      );
    }

    for (const existing of this.holidays.values()) {
      if (existing.dateIst === input.dateIst) {
        throw new ShippingServiceError(
          409,
          'CONFLICT',
          `A holiday is already configured for ${input.dateIst} (${existing.name}).`,
        );
      }
    }

    const record: DispatchHolidayDto = {
      id: crypto.randomUUID(),
      dateIst: input.dateIst,
      name: input.name.trim(),
      scope: input.scope,
      active: true,
      createdAt: new Date().toISOString(),
    };
    this.holidays.set(record.id, record);
    return { ...record };
  }

  public toggleHoliday(id: string, active: boolean): DispatchHolidayDto {
    const existing = this.holidays.get(id);
    if (!existing) {
      throw new ShippingServiceError(404, 'NOT_FOUND', 'Holiday entry not found.');
    }
    const updated: DispatchHolidayDto = { ...existing, active };
    this.holidays.set(id, updated);
    return { ...updated };
  }

  public deleteHoliday(id: string): DispatchHolidayDto {
    const existing = this.holidays.get(id);
    if (!existing) {
      throw new ShippingServiceError(404, 'NOT_FOUND', 'Holiday entry not found.');
    }
    this.holidays.delete(id);
    return { ...existing };
  }
}
