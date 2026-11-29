/**
 * Pure Tax-Inclusive INR Paise & Configurable Indian GST Engine (Blueprint v3.3).
 *
 * Invariants:
 * 1. All money values are integer minor units (paise: 100 paise = ₹1).
 * 2. Order-level discounts allocate across lines via Largest-Remainder method
 *    so allocated line discounts always sum to the exact order discount.
 * 3. GST stays disabled (0 tax) until owner confirms GSTIN & accountant sign-off.
 * 4. When enabled, tax-inclusive MRP back-calculates taxable value + GST so
 *    taxableMinor + cgstMinor + sgstMinor + igstMinor === grossNetMinor exactly.
 */

export function assertIntegerPaise(value: number, label: string): void {
  if (!Number.isInteger(value)) {
    throw new RangeError(`${label} must be an integer paise value (received ${value})`);
  }
}

export function assertNonNegativePaise(value: number, label: string): void {
  assertIntegerPaise(value, label);
  if (value < 0) {
    throw new RangeError(`${label} cannot be negative (received ${value})`);
  }
}

/**
 * Splits `totalMinor` proportionally across positive integer `weights` using the
 * Largest-Remainder (Hamilton) method so the sum of allocations === totalMinor
 * down to the single paise, with deterministic tie-breaking by index.
 */
export function allocateLargestRemainder(totalMinor: number, weights: readonly number[]): number[] {
  assertNonNegativePaise(totalMinor, 'totalMinor');
  if (weights.length === 0) {
    if (totalMinor !== 0) {
      throw new RangeError('Cannot allocate non-zero amount across zero weights');
    }
    return [];
  }

  for (let i = 0; i < weights.length; i++) {
    assertNonNegativePaise(weights[i], `weights[${i}]`);
  }

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalMinor === 0) {
    return weights.map(() => 0);
  }
  if (totalWeight === 0) {
    throw new RangeError('Cannot allocate non-zero amount when all weights are zero');
  }

  const shares = weights.map((weight, index) => {
    const exactNumerator = totalMinor * weight;
    const floorShare = Math.floor(exactNumerator / totalWeight);
    const remainder = exactNumerator % totalWeight;
    return { index, floorShare, remainder };
  });

  const allocatedSoFar = shares.reduce((sum, s) => sum + s.floorShare, 0);
  let remainingPaise = totalMinor - allocatedSoFar;

  const sortedByRemainder = [...shares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.index - b.index; // deterministic tie-breaker
  });

  const result = shares.map((s) => s.floorShare);
  for (let i = 0; i < remainingPaise; i++) {
    result[sortedByRemainder[i].index] += 1;
  }

  return result;
}

export interface GstLineInput {
  lineId: string;
  unitMrpMinor: number;
  quantity: number;
  /** GST rate in basis points (e.g., 500 = 5%, 1200 = 12%, 1800 = 18%, 0 = exempt) */
  gstRateBps: number;
}

export interface GstOrderInput {
  gstEnabled: boolean;
  sellerStateCode: string; // e.g., '27' (Maharashtra) or '09' (Uttar Pradesh)
  buyerStateCode: string;
  lines: readonly GstLineInput[];
  orderDiscountMinor: number;
  shippingFeeMinor: number;
  codFeeMinor: number;
}

export interface GstLineBreakdown {
  lineId: string;
  grossBeforeDiscountMinor: number;
  allocatedDiscountMinor: number;
  netPayableMinor: number;
  taxableValueMinor: number;
  gstRateBps: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalTaxMinor: number;
}

export interface GstOrderSummary {
  gstEnabled: boolean;
  supplyType: 'none' | 'intra_state' | 'inter_state';
  lines: GstLineBreakdown[];
  grossMerchandiseMinor: number;
  totalDiscountMinor: number;
  netMerchandiseMinor: number;
  totalTaxableValueMinor: number;
  totalCgstMinor: number;
  totalSgstMinor: number;
  totalIgstMinor: number;
  totalTaxMinor: number;
  shippingFeeMinor: number;
  codFeeMinor: number;
  grandTotalMinor: number;
}

const STATE_CODE_REGEX = /^[0-9]{2}$/;

export function calculateGstOrderSummary(input: GstOrderInput): GstOrderSummary {
  assertNonNegativePaise(input.orderDiscountMinor, 'orderDiscountMinor');
  assertNonNegativePaise(input.shippingFeeMinor, 'shippingFeeMinor');
  assertNonNegativePaise(input.codFeeMinor, 'codFeeMinor');

  if (input.gstEnabled) {
    if (!STATE_CODE_REGEX.test(input.sellerStateCode) || !STATE_CODE_REGEX.test(input.buyerStateCode)) {
      throw new RangeError('Seller and buyer GST state codes must be 2-digit numeric codes when GST is enabled');
    }
  }

  const lineGrossValues = input.lines.map((line, i) => {
    assertNonNegativePaise(line.unitMrpMinor, `lines[${i}].unitMrpMinor`);
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new RangeError(`lines[${i}].quantity must be a positive integer`);
    }
    if (!Number.isInteger(line.gstRateBps) || line.gstRateBps < 0 || line.gstRateBps > 2800) {
      throw new RangeError(`lines[${i}].gstRateBps must be between 0 and 2800 basis points`);
    }
    return line.unitMrpMinor * line.quantity;
  });

  const grossMerchandiseMinor = lineGrossValues.reduce((sum, v) => sum + v, 0);
  const effectiveDiscountMinor = Math.min(input.orderDiscountMinor, grossMerchandiseMinor);

  const lineDiscounts =
    input.lines.length > 0 && effectiveDiscountMinor > 0
      ? allocateLargestRemainder(effectiveDiscountMinor, lineGrossValues)
      : input.lines.map(() => 0);

  const isIntraState = input.gstEnabled && input.sellerStateCode === input.buyerStateCode;
  const supplyType: GstOrderSummary['supplyType'] = !input.gstEnabled
    ? 'none'
    : isIntraState
      ? 'intra_state'
      : 'inter_state';

  const lines: GstLineBreakdown[] = input.lines.map((line, idx) => {
    const grossBeforeDiscountMinor = lineGrossValues[idx];
    const allocatedDiscountMinor = lineDiscounts[idx];
    const netPayableMinor = grossBeforeDiscountMinor - allocatedDiscountMinor;

    if (!input.gstEnabled || line.gstRateBps === 0 || netPayableMinor === 0) {
      return {
        lineId: line.lineId,
        grossBeforeDiscountMinor,
        allocatedDiscountMinor,
        netPayableMinor,
        taxableValueMinor: netPayableMinor,
        gstRateBps: input.gstEnabled ? line.gstRateBps : 0,
        cgstMinor: 0,
        sgstMinor: 0,
        igstMinor: 0,
        totalTaxMinor: 0,
      };
    }

    // Back-calculate tax-inclusive MRP: taxable = round(net * 10000 / (10000 + rateBps))
    const taxableValueMinor = Math.round((netPayableMinor * 10_000) / (10_000 + line.gstRateBps));
    const totalTaxMinor = netPayableMinor - taxableValueMinor;

    let cgstMinor = 0;
    let sgstMinor = 0;
    let igstMinor = 0;

    if (isIntraState) {
      cgstMinor = Math.floor(totalTaxMinor / 2);
      sgstMinor = totalTaxMinor - cgstMinor;
    } else {
      igstMinor = totalTaxMinor;
    }

    return {
      lineId: line.lineId,
      grossBeforeDiscountMinor,
      allocatedDiscountMinor,
      netPayableMinor,
      taxableValueMinor,
      gstRateBps: line.gstRateBps,
      cgstMinor,
      sgstMinor,
      igstMinor,
      totalTaxMinor,
    };
  });

  const netMerchandiseMinor = grossMerchandiseMinor - effectiveDiscountMinor;
  const totalTaxableValueMinor = lines.reduce((sum, l) => sum + l.taxableValueMinor, 0);
  const totalCgstMinor = lines.reduce((sum, l) => sum + l.cgstMinor, 0);
  const totalSgstMinor = lines.reduce((sum, l) => sum + l.sgstMinor, 0);
  const totalIgstMinor = lines.reduce((sum, l) => sum + l.igstMinor, 0);
  const totalTaxMinor = totalCgstMinor + totalSgstMinor + totalIgstMinor;
  const grandTotalMinor = netMerchandiseMinor + input.shippingFeeMinor + input.codFeeMinor;

  return {
    gstEnabled: input.gstEnabled,
    supplyType,
    lines,
    grossMerchandiseMinor,
    totalDiscountMinor: effectiveDiscountMinor,
    netMerchandiseMinor,
    totalTaxableValueMinor,
    totalCgstMinor,
    totalSgstMinor,
    totalIgstMinor,
    totalTaxMinor,
    shippingFeeMinor: input.shippingFeeMinor,
    codFeeMinor: input.codFeeMinor,
    grandTotalMinor,
  };
}
