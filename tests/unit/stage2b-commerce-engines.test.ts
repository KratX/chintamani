import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateLargestRemainder,
  calculateGstOrderSummary,
} from '../../src/domain/money-gst.ts';
import {
  allocateIncomingStockFifo,
  applyStockTransition,
  expandAndSortLockUnits,
  getAvailableToSell,
  type StockBalance,
} from '../../src/domain/inventory-ledger.ts';
import {
  evaluateBestPromotion,
  evaluateShippingAndCod,
  type PromotionRule,
} from '../../src/domain/promotions.ts';
import {
  estimateDispatchDate,
  toIstParts,
} from '../../src/domain/dispatch-calendar.ts';

// -----------------------------------------------------------------------------
// 1. Tax-Inclusive INR Paise & GST Engine Tests
// -----------------------------------------------------------------------------

test('allocateLargestRemainder splits ₹100 evenly across 3 equal lines with zero paise drift', () => {
  const shares = allocateLargestRemainder(10_000, [100_000, 100_000, 100_000]);
  assert.deepEqual(shares, [3334, 3333, 3333]);
  assert.equal(shares.reduce((a, b) => a + b, 0), 10_000);
});

test('calculateGstOrderSummary keeps tax at zero when GST is disabled pre-signoff', () => {
  const summary = calculateGstOrderSummary({
    gstEnabled: false,
    sellerStateCode: '',
    buyerStateCode: '',
    lines: [
      { lineId: 'l1', unitMrpMinor: 129_000, quantity: 1, gstRateBps: 1200 },
      { lineId: 'l2', unitMrpMinor: 165_000, quantity: 1, gstRateBps: 500 },
    ],
    orderDiscountMinor: 20_000,
    shippingFeeMinor: 0,
    codFeeMinor: 0,
  });

  assert.equal(summary.supplyType, 'none');
  assert.equal(summary.totalTaxMinor, 0);
  assert.equal(summary.totalCgstMinor, 0);
  assert.equal(summary.totalSgstMinor, 0);
  assert.equal(summary.totalIgstMinor, 0);
  assert.equal(summary.netMerchandiseMinor, 274_000);
  assert.equal(summary.totalTaxableValueMinor, 274_000);
  assert.equal(summary.grandTotalMinor, 274_000);
});

test('calculateGstOrderSummary back-calculates intra-state CGST+SGST with zero rounding drift', () => {
  const summary = calculateGstOrderSummary({
    gstEnabled: true,
    sellerStateCode: '27', // Maharashtra
    buyerStateCode: '27', // Maharashtra -> Intra-state
    lines: [
      { lineId: 'diya', unitMrpMinor: 129_000, quantity: 1, gstRateBps: 1200 },
      { lineId: 'mala', unitMrpMinor: 165_000, quantity: 2, gstRateBps: 500 },
    ],
    orderDiscountMinor: 10_000,
    shippingFeeMinor: 0,
    codFeeMinor: 4900,
  });

  assert.equal(summary.supplyType, 'intra_state');
  assert.equal(summary.totalIgstMinor, 0);
  assert.equal(summary.totalCgstMinor + summary.totalSgstMinor, summary.totalTaxMinor);
  assert.equal(summary.totalTaxableValueMinor + summary.totalTaxMinor, summary.netMerchandiseMinor);

  for (const line of summary.lines) {
    assert.equal(line.taxableValueMinor + line.cgstMinor + line.sgstMinor, line.netPayableMinor);
    assert.equal(line.igstMinor, 0);
  }
  assert.equal(summary.grandTotalMinor, summary.netMerchandiseMinor + 4900);
});

test('calculateGstOrderSummary back-calculates inter-state IGST accurately', () => {
  const summary = calculateGstOrderSummary({
    gstEnabled: true,
    sellerStateCode: '27', // Maharashtra
    buyerStateCode: '07', // Delhi -> Inter-state
    lines: [{ lineId: 'thali', unitMrpMinor: 389_000, quantity: 1, gstRateBps: 1800 }],
    orderDiscountMinor: 0,
    shippingFeeMinor: 0,
    codFeeMinor: 0,
  });

  assert.equal(summary.supplyType, 'inter_state');
  assert.equal(summary.totalCgstMinor, 0);
  assert.equal(summary.totalSgstMinor, 0);
  assert.equal(summary.totalIgstMinor, summary.totalTaxMinor);
  assert.equal(summary.totalTaxableValueMinor + summary.totalIgstMinor, 389_000);
});

test('calculateGstOrderSummary rejects float paise values and invalid state codes', () => {
  assert.throws(
    () =>
      calculateGstOrderSummary({
        gstEnabled: true,
        sellerStateCode: 'MH',
        buyerStateCode: '27',
        lines: [{ lineId: 'x', unitMrpMinor: 10_000, quantity: 1, gstRateBps: 1200 }],
        orderDiscountMinor: 0,
        shippingFeeMinor: 0,
        codFeeMinor: 0,
      }),
    /2-digit numeric codes/,
  );

  assert.throws(
    () => allocateLargestRemainder(100.5, [100]),
    /must be an integer paise value/,
  );
});

// -----------------------------------------------------------------------------
// 2. Double-Entry Inventory, Sorted Locks & FIFO Backorders Tests
// -----------------------------------------------------------------------------

test('applyStockTransition enforces reserve -> commit -> dispatch and blocks oversells', () => {
  let balance: StockBalance = {
    sellableUnitId: 'CHM-DIY-SND-MED',
    onHand: 5,
    reserved: 0,
    committed: 0,
    backordered: 0,
    incoming: 0,
  };

  const reserved = applyStockTransition(balance, 'RESERVE_CHECKOUT', 3, 'quote-1', 'Checkout hold');
  balance = reserved.balance;
  assert.equal(balance.reserved, 3);
  assert.equal(getAvailableToSell(balance), 2);
  assert.equal(reserved.ledgerEntry.deltaReserved, 3);

  // Attempting to reserve 3 more when only 2 remain must throw INSUFFICIENT_STOCK
  assert.throws(
    () => applyStockTransition(balance, 'RESERVE_CHECKOUT', 3, 'quote-2', 'Concurrent hold'),
    /INSUFFICIENT_STOCK/,
  );

  const committed = applyStockTransition(balance, 'COMMIT_ORDER', 3, 'ord-1', 'UPI captured');
  balance = committed.balance;
  assert.equal(balance.reserved, 0);
  assert.equal(balance.committed, 3);

  const shipped = applyStockTransition(balance, 'DISPATCH_SHIPPED', 3, 'ord-1', 'Courier pickup');
  balance = shipped.balance;
  assert.equal(balance.onHand, 2);
  assert.equal(balance.committed, 0);
  assert.equal(getAvailableToSell(balance), 2);
});

test('RTO QC pass restocks on_hand while RTO damaged writeoff never restores sellable stock', () => {
  const base: StockBalance = {
    sellableUnitId: 'CHM-RUD-108-7MM',
    onHand: 4,
    reserved: 0,
    committed: 0,
    backordered: 0,
    incoming: 0,
  };

  const restocked = applyStockTransition(base, 'RTO_RESTOCK_QC_PASSED', 1, 'rto-1', 'Sealed intact');
  assert.equal(restocked.balance.onHand, 5);
  assert.equal(restocked.ledgerEntry.deltaOnHand, 1);

  const damaged = applyStockTransition(base, 'RTO_DAMAGED_WRITEOFF', 1, 'rto-2', 'Cracked in transit');
  assert.equal(damaged.balance.onHand, 4);
  assert.equal(damaged.ledgerEntry.deltaOnHand, 0);
  assert.equal(damaged.ledgerEntry.kind, 'RTO_DAMAGED_WRITEOFF');
});

test('expandAndSortLockUnits expands bundles, merges duplicate SKUs, and sorts ascending for deadlock prevention', () => {
  const demands = expandAndSortLockUnits([
    { sellableUnitId: 'CHM-RUD-108-7MM', quantity: 1 },
    {
      quantity: 2,
      bundleComponents: [
        { sellableUnitId: 'CHM-DIY-SND-MED', qtyPerBundle: 2 },
        { sellableUnitId: 'CHM-RUD-108-7MM', qtyPerBundle: 1 },
        { sellableUnitId: 'CHM-AMU-GEO-01', qtyPerBundle: 1 },
      ],
    },
  ]);

  assert.deepEqual(demands, [
    { sellableUnitId: 'CHM-AMU-GEO-01', totalQuantity: 2 },
    { sellableUnitId: 'CHM-DIY-SND-MED', totalQuantity: 4 },
    { sellableUnitId: 'CHM-RUD-108-7MM', totalQuantity: 3 },
  ]);
});

test('allocateIncomingStockFifo allocates strictly oldest-first and flags overdue unfulfilled backorders', () => {
  const result = allocateIncomingStockFifo(
    5,
    [
      {
        orderId: 'ord-3',
        sellableUnitId: 'CHM-THL-6PC-260',
        requestedQty: 2,
        alreadyAllocatedQty: 0,
        confirmedAtIso: '2026-11-03T06:00:00Z',
        promisedRestockDateIst: '2026-11-15', // overdue relative to 2026-11-20
      },
      {
        orderId: 'ord-1',
        sellableUnitId: 'CHM-THL-6PC-260',
        requestedQty: 3,
        alreadyAllocatedQty: 0,
        confirmedAtIso: '2026-11-01T09:00:00Z',
        promisedRestockDateIst: '2026-11-12',
      },
      {
        orderId: 'ord-2',
        sellableUnitId: 'CHM-THL-6PC-260',
        requestedQty: 3,
        alreadyAllocatedQty: 0,
        confirmedAtIso: '2026-11-02T09:00:00Z',
        promisedRestockDateIst: '2026-11-25', // not overdue yet
      },
    ],
    '2026-11-20',
  );

  // ord-1 gets full 3, ord-2 gets partial 2 (needs 1 more), ord-3 gets 0 (overdue!)
  assert.deepEqual(
    result.decisions.map((d) => ({
      orderId: d.orderId,
      alloc: d.newlyAllocatedQty,
      rem: d.remainingNeededQty,
      full: d.fullyAllocated,
      overdue: d.isOverdue,
    })),
    [
      { orderId: 'ord-1', alloc: 3, rem: 0, full: true, overdue: false },
      { orderId: 'ord-2', alloc: 2, rem: 1, full: false, overdue: false },
      { orderId: 'ord-3', alloc: 0, rem: 2, full: false, overdue: true },
    ],
  );
  assert.equal(result.totalAllocatedToBackorders, 5);
  assert.equal(result.surplusForPublicSale, 0);
  assert.deepEqual(result.overdueOrderIds, ['ord-3']);
});

// -----------------------------------------------------------------------------
// 3. One-Best-Offer Promotions & India Shipping/COD Policy Tests
// -----------------------------------------------------------------------------

const SAMPLE_PROMOS: PromotionRule[] = [
  {
    id: 'auto-festive-10',
    name: 'Festive 10% Automatic',
    kind: 'percentage',
    value: 1000, // 10%
    maxDiscountMinor: 50_000,
    minSubtotalMinor: 100_000,
    startsAtIso: '2026-11-01T00:00:00Z',
    endsAtIso: '2026-11-30T23:59:59Z',
    active: true,
    priority: 10,
  },
  {
    id: 'coupon-welcome-150',
    name: 'Welcome ₹150 Off',
    code: 'WELCOME150',
    kind: 'flat_minor',
    value: 15_000,
    minSubtotalMinor: 100_000,
    startsAtIso: '2026-11-01T00:00:00Z',
    endsAtIso: '2026-11-30T23:59:59Z',
    active: true,
    priority: 5,
    perCustomerLimit: 1,
  },
];

test('evaluateBestPromotion applies strictly one best offer without stacking and explains outranked coupons', () => {
  // Cart ₹2,000 -> auto 10% = ₹200 beats WELCOME150 (₹150)
  const res = evaluateBestPromotion({
    items: [{ categorySlug: 'brass-diya', lineTotalMinor: 200_000 }],
    rules: SAMPLE_PROMOS,
    nowIso: '2026-11-15T10:00:00Z',
    enteredCouponCode: 'welcome150',
  });

  assert.equal(res.appliedOffer?.id, 'auto-festive-10');
  assert.equal(res.appliedOffer?.discountMinor, 20_000);
  assert.equal(res.postDiscountSubtotalMinor, 180_000);
  assert.equal(res.couponRejectionReason, 'OUTRANKED_BY_BETTER_OFFER');
});

test('evaluateBestPromotion rejects exhausted per-customer coupon redemption limits', () => {
  const res = evaluateBestPromotion({
    items: [{ categorySlug: 'brass-diya', lineTotalMinor: 120_000 }],
    rules: [SAMPLE_PROMOS[1]],
    nowIso: '2026-11-15T10:00:00Z',
    enteredCouponCode: 'WELCOME150',
    customerRedemptions: { 'coupon-welcome-150': 1 },
  });

  assert.equal(res.appliedOffer, null);
  assert.equal(res.couponRejectionReason, 'REDEMPTION_LIMIT_REACHED');
});

test('evaluateShippingAndCod checks free shipping on POST-DISCOUNT subtotal and enforces India COD guards', () => {
  // Post-discount ₹1,400 (< ₹1,499) -> charges ₹99 shipping; gift + backorder + repeat RTO all block COD
  const blocked = evaluateShippingAndCod({
    postDiscountSubtotalMinor: 140_000,
    freeShippingThresholdMinor: 149_900,
    flatShippingFeeMinor: 9900,
    codEnabled: true,
    codFeeMinor: 4900,
    pinCodServiceable: true,
    isGiftOrder: true,
    containsBackorder: true,
    allowCodOnBackorders: false,
    customerRtoCount: 2,
    rtoCodSuppressionThreshold: 2,
    requestedPaymentMethod: 'cod',
  });

  assert.equal(blocked.qualifiesForFreeShipping, false);
  assert.equal(blocked.shippingFeeMinor, 9900);
  assert.equal(blocked.amountNeededForFreeShippingMinor, 9900);
  assert.equal(blocked.codEligible, false);
  assert.deepEqual(blocked.codIneligibilityReasons, [
    'COD_BLOCKED_GIFT_ORDER',
    'COD_BLOCKED_BACKORDER',
    'COD_BLOCKED_REPEAT_RTO',
  ]);
  assert.equal(blocked.appliedCodFeeMinor, 0);

  // Eligible COD order above ₹1,499 -> ₹0 shipping + ₹49 COD fee
  const eligible = evaluateShippingAndCod({
    postDiscountSubtotalMinor: 165_000,
    freeShippingThresholdMinor: 149_900,
    flatShippingFeeMinor: 9900,
    codEnabled: true,
    codFeeMinor: 4900,
    pinCodServiceable: true,
    isGiftOrder: false,
    containsBackorder: false,
    allowCodOnBackorders: false,
    customerRtoCount: 0,
    rtoCodSuppressionThreshold: 2,
    requestedPaymentMethod: 'cod',
  });

  assert.equal(eligible.qualifiesForFreeShipping, true);
  assert.equal(eligible.shippingFeeMinor, 0);
  assert.equal(eligible.codEligible, true);
  assert.equal(eligible.appliedCodFeeMinor, 4900);
});

// -----------------------------------------------------------------------------
// 4. Mon–Sat IST Dispatch Calendar & Holiday Tests
// -----------------------------------------------------------------------------

test('toIstParts converts UTC timestamps accurately to Asia/Kolkata (+05:30)', () => {
  // 2026-11-23T08:15:00Z = Monday 13:45 IST (before 14:00 cutoff)
  const parts = toIstParts('2026-11-23T08:15:00Z');
  assert.equal(parts.dateIso, '2026-11-23');
  assert.equal(parts.hour, 13);
  assert.equal(parts.minute, 45);
  assert.equal(parts.dayOfWeek, 1); // Monday
});

test('estimateDispatchDate respects 2:00 PM IST cutoff, skips Sundays and Indian holidays', () => {
  // Friday 2026-11-27 10:00 IST (04:30 UTC) -> before 14:00 cutoff, +2 working days:
  // Sat 28 (Day 1), Sun 29 (skipped), Mon 30 (holiday -> skipped), Tue Dec 1 (Day 2)
  const beforeCutoff = estimateDispatchDate({
    orderPlacedAtIso: '2026-11-27T04:30:00Z',
    processingWorkingDays: 2,
    cutoffHourIst: 14,
    holidayDatesIst: ['2026-11-30'],
  });

  assert.equal(beforeCutoff.placedDateIst, '2026-11-27');
  assert.equal(beforeCutoff.afterCutoff, false);
  assert.equal(beforeCutoff.effectiveProcessingStartIst, '2026-11-27');
  assert.equal(beforeCutoff.estimatedDispatchDateIst, '2026-12-01');

  // Same Friday at 15:00 IST (09:30 UTC) -> after 14:00 cutoff -> rolls start to Sat 28:
  // Sun 29 skipped, Mon 30 holiday skipped, Tue Dec 1 (Day 1), Wed Dec 2 (Day 2)
  const afterCutoff = estimateDispatchDate({
    orderPlacedAtIso: '2026-11-27T09:30:00Z',
    processingWorkingDays: 2,
    cutoffHourIst: 14,
    holidayDatesIst: ['2026-11-30'],
  });

  assert.equal(afterCutoff.afterCutoff, true);
  assert.equal(afterCutoff.effectiveProcessingStartIst, '2026-11-28');
  assert.equal(afterCutoff.estimatedDispatchDateIst, '2026-12-02');
});

test('estimateDispatchDate holds whole-order single parcel until latest backorder restock date', () => {
  // Placed Mon 2026-11-23 before cutoff, but cart includes a backorder restocking on Sun 2026-12-06
  // Restock working day rolls to Mon 2026-12-07 + 2 packing working days -> Wed 2026-12-09
  const backorderEstimate = estimateDispatchDate({
    orderPlacedAtIso: '2026-11-23T05:00:00Z',
    processingWorkingDays: 2,
    cutoffHourIst: 14,
    holidayDatesIst: [],
    latestBackorderRestockDateIst: '2026-12-06',
  });

  assert.equal(backorderEstimate.heldForBackorder, true);
  assert.equal(backorderEstimate.effectiveProcessingStartIst, '2026-12-07');
  assert.equal(backorderEstimate.estimatedDispatchDateIst, '2026-12-09');
});
