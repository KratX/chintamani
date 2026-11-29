import { assertNonNegativePaise } from './money-gst.ts';

/**
 * Deterministic One-Best-Offer Promotion Engine + India Shipping & COD Policy Guard
 * (Master Blueprint v3.3 Stages 5, 6 & 7).
 *
 * Strict invariants:
 * - At most ONE offer applies to an order (zero uncontrolled discount stacking).
 * - Free shipping threshold evaluates on POST-DISCOUNT merchandise subtotal.
 * - Gift orders are strictly prepaid-only; backorders are prepaid-only by default.
 * - Repeat-RTO phone numbers automatically suppress COD eligibility.
 */

export type PromotionKind = 'percentage' | 'flat_minor';

export interface PromotionRule {
  id: string;
  name: string;
  /** Optional uppercase coupon code; undefined means automatic storewide/scoped offer */
  code?: string;
  kind: PromotionKind;
  /** Basis points for percentage (e.g., 1000 = 10%), or integer paise for flat_minor */
  value: number;
  /** Optional integer paise cap on percentage discounts */
  maxDiscountMinor?: number;
  minSubtotalMinor: number;
  startsAtIso: string;
  endsAtIso: string;
  active: boolean;
  /** Lower number breaks exact discount ties first */
  priority: number;
  /** Optional category slug allowlist; empty/undefined applies to all active categories */
  eligibleCategorySlugs?: readonly string[];
  /** Optional per-customer lifetime usage limit */
  perCustomerLimit?: number;
}

export interface PricedCartItem {
  categorySlug: string;
  lineTotalMinor: number;
}

export type CouponRejectionReason =
  | 'COUPON_NOT_FOUND'
  | 'COUPON_INACTIVE'
  | 'COUPON_EXPIRED'
  | 'MIN_SUBTOTAL_NOT_MET'
  | 'REDEMPTION_LIMIT_REACHED'
  | 'NOT_APPLICABLE_TO_ITEMS'
  | 'OUTRANKED_BY_BETTER_OFFER';

export interface PromotionEvaluationInput {
  items: readonly PricedCartItem[];
  rules: readonly PromotionRule[];
  nowIso: string;
  enteredCouponCode?: string;
  /** Map of promotionId -> prior confirmed redemptions by this customer */
  customerRedemptions?: Readonly<Record<string, number>>;
}

export interface PromotionEvaluationResult {
  merchandiseSubtotalMinor: number;
  appliedOffer: {
    id: string;
    name: string;
    code?: string;
    discountMinor: number;
  } | null;
  postDiscountSubtotalMinor: number;
  couponRejectionReason: CouponRejectionReason | null;
}

function computeRuleDiscount(rule: PromotionRule, eligibleSubtotalMinor: number): number {
  if (eligibleSubtotalMinor <= 0) return 0;

  if (rule.kind === 'flat_minor') {
    assertNonNegativePaise(rule.value, `rule(${rule.id}).value`);
    return Math.min(rule.value, eligibleSubtotalMinor);
  }

  if (!Number.isInteger(rule.value) || rule.value < 0 || rule.value > 10_000) {
    throw new RangeError(`Percentage promotion ${rule.id} must use integer basis points 0..10000`);
  }

  let discount = Math.floor((eligibleSubtotalMinor * rule.value) / 10_000);
  if (rule.maxDiscountMinor !== undefined) {
    assertNonNegativePaise(rule.maxDiscountMinor, `rule(${rule.id}).maxDiscountMinor`);
    discount = Math.min(discount, rule.maxDiscountMinor);
  }
  return Math.min(discount, eligibleSubtotalMinor);
}

function evaluateRuleEligibility(
  rule: PromotionRule,
  items: readonly PricedCartItem[],
  nowMs: number,
  customerRedemptions: Readonly<Record<string, number>>,
): { eligible: true; discountMinor: number } | { eligible: false; reason: CouponRejectionReason } {
  if (!rule.active) {
    return { eligible: false, reason: 'COUPON_INACTIVE' };
  }

  const startsMs = Date.parse(rule.startsAtIso);
  const endsMs = Date.parse(rule.endsAtIso);
  if (Number.isNaN(startsMs) || Number.isNaN(endsMs) || nowMs < startsMs || nowMs > endsMs) {
    return { eligible: false, reason: 'COUPON_EXPIRED' };
  }

  if (rule.perCustomerLimit !== undefined) {
    const used = customerRedemptions[rule.id] ?? 0;
    if (used >= rule.perCustomerLimit) {
      return { eligible: false, reason: 'REDEMPTION_LIMIT_REACHED' };
    }
  }

  const scopedItems =
    rule.eligibleCategorySlugs && rule.eligibleCategorySlugs.length > 0
      ? items.filter((item) => rule.eligibleCategorySlugs!.includes(item.categorySlug))
      : items;

  const eligibleSubtotalMinor = scopedItems.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  if (eligibleSubtotalMinor === 0) {
    return { eligible: false, reason: 'NOT_APPLICABLE_TO_ITEMS' };
  }

  const totalMerchandiseMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  if (totalMerchandiseMinor < rule.minSubtotalMinor) {
    return { eligible: false, reason: 'MIN_SUBTOTAL_NOT_MET' };
  }

  const discountMinor = computeRuleDiscount(rule, eligibleSubtotalMinor);
  if (discountMinor <= 0) {
    return { eligible: false, reason: 'NOT_APPLICABLE_TO_ITEMS' };
  }

  return { eligible: true, discountMinor };
}

export function evaluateBestPromotion(input: PromotionEvaluationInput): PromotionEvaluationResult {
  const nowMs = Date.parse(input.nowIso);
  if (Number.isNaN(nowMs)) {
    throw new RangeError(`Invalid ISO timestamp: ${input.nowIso}`);
  }

  const merchandiseSubtotalMinor = input.items.reduce((sum, item, idx) => {
    assertNonNegativePaise(item.lineTotalMinor, `items[${idx}].lineTotalMinor`);
    return sum + item.lineTotalMinor;
  }, 0);

  const normalizedCode = input.enteredCouponCode?.trim().toUpperCase() || undefined;
  const redemptions = input.customerRedemptions ?? {};

  const candidates: Array<{ rule: PromotionRule; discountMinor: number }> = [];
  let couponRejectionReason: CouponRejectionReason | null = null;
  let matchingCouponRule: PromotionRule | undefined;

  for (const rule of input.rules) {
    if (!rule.code) {
      // Automatic offer
      const check = evaluateRuleEligibility(rule, input.items, nowMs, redemptions);
      if (check.eligible) {
        candidates.push({ rule, discountMinor: check.discountMinor });
      }
    } else if (normalizedCode && rule.code.trim().toUpperCase() === normalizedCode) {
      matchingCouponRule = rule;
      const check = evaluateRuleEligibility(rule, input.items, nowMs, redemptions);
      if (check.eligible) {
        candidates.push({ rule, discountMinor: check.discountMinor });
      } else {
        couponRejectionReason = check.reason;
      }
    }
  }

  if (normalizedCode && !matchingCouponRule) {
    couponRejectionReason = 'COUPON_NOT_FOUND';
  }

  if (candidates.length === 0) {
    return {
      merchandiseSubtotalMinor,
      appliedOffer: null,
      postDiscountSubtotalMinor: merchandiseSubtotalMinor,
      couponRejectionReason,
    };
  }

  // Deterministic One-Best-Offer selection:
  // 1. Highest integer paise discount
  // 2. Explicit customer coupon wins tie against automatic offer
  // 3. Lower priority number
  // 4. Ascending rule id
  candidates.sort((a, b) => {
    if (b.discountMinor !== a.discountMinor) return b.discountMinor - a.discountMinor;
    const aIsCoupon = a.rule.code ? 1 : 0;
    const bIsCoupon = b.rule.code ? 1 : 0;
    if (bIsCoupon !== aIsCoupon) return bIsCoupon - aIsCoupon;
    if (a.rule.priority !== b.rule.priority) return a.rule.priority - b.rule.priority;
    return a.rule.id < b.rule.id ? -1 : a.rule.id > b.rule.id ? 1 : 0;
  });

  const winner = candidates[0];

  // If user entered a valid coupon that lost to a strictly better automatic offer, explain clearly
  if (matchingCouponRule && !couponRejectionReason && winner.rule.id !== matchingCouponRule.id) {
    couponRejectionReason = 'OUTRANKED_BY_BETTER_OFFER';
  }

  return {
    merchandiseSubtotalMinor,
    appliedOffer: {
      id: winner.rule.id,
      name: winner.rule.name,
      code: winner.rule.code,
      discountMinor: winner.discountMinor,
    },
    postDiscountSubtotalMinor: merchandiseSubtotalMinor - winner.discountMinor,
    couponRejectionReason,
  };
}

export type CodIneligibilityCode =
  | 'COD_DISABLED'
  | 'COD_BLOCKED_PIN'
  | 'COD_BLOCKED_GIFT_ORDER'
  | 'COD_BLOCKED_BACKORDER'
  | 'COD_BLOCKED_REPEAT_RTO';

export interface ShippingAndCodInput {
  postDiscountSubtotalMinor: number;
  freeShippingThresholdMinor: number;
  flatShippingFeeMinor: number;
  codEnabled: boolean;
  codFeeMinor: number;
  pinCodServiceable: boolean;
  isGiftOrder: boolean;
  containsBackorder: boolean;
  allowCodOnBackorders: boolean;
  customerRtoCount: number;
  rtoCodSuppressionThreshold: number;
  requestedPaymentMethod: 'prepaid' | 'cod';
}

export interface ShippingAndCodResult {
  shippingFeeMinor: number;
  qualifiesForFreeShipping: boolean;
  amountNeededForFreeShippingMinor: number;
  codEligible: boolean;
  codIneligibilityReasons: CodIneligibilityCode[];
  appliedCodFeeMinor: number;
}

export function evaluateShippingAndCod(input: ShippingAndCodInput): ShippingAndCodResult {
  assertNonNegativePaise(input.postDiscountSubtotalMinor, 'postDiscountSubtotalMinor');
  assertNonNegativePaise(input.freeShippingThresholdMinor, 'freeShippingThresholdMinor');
  assertNonNegativePaise(input.flatShippingFeeMinor, 'flatShippingFeeMinor');
  assertNonNegativePaise(input.codFeeMinor, 'codFeeMinor');

  const qualifiesForFreeShipping =
    input.postDiscountSubtotalMinor >= input.freeShippingThresholdMinor;
  const shippingFeeMinor =
    input.postDiscountSubtotalMinor === 0 || qualifiesForFreeShipping
      ? 0
      : input.flatShippingFeeMinor;
  const amountNeededForFreeShippingMinor = qualifiesForFreeShipping
    ? 0
    : input.freeShippingThresholdMinor - input.postDiscountSubtotalMinor;

  const codIneligibilityReasons: CodIneligibilityCode[] = [];
  if (!input.codEnabled) codIneligibilityReasons.push('COD_DISABLED');
  if (!input.pinCodServiceable) codIneligibilityReasons.push('COD_BLOCKED_PIN');
  if (input.isGiftOrder) codIneligibilityReasons.push('COD_BLOCKED_GIFT_ORDER');
  if (input.containsBackorder && !input.allowCodOnBackorders) {
    codIneligibilityReasons.push('COD_BLOCKED_BACKORDER');
  }
  if (input.customerRtoCount >= input.rtoCodSuppressionThreshold) {
    codIneligibilityReasons.push('COD_BLOCKED_REPEAT_RTO');
  }

  const codEligible = codIneligibilityReasons.length === 0;
  const appliedCodFeeMinor =
    input.requestedPaymentMethod === 'cod' && codEligible ? input.codFeeMinor : 0;

  return {
    shippingFeeMinor,
    qualifiesForFreeShipping,
    amountNeededForFreeShippingMinor,
    codEligible,
    codIneligibilityReasons,
    appliedCodFeeMinor,
  };
}
