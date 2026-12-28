/**
 * Populates realistic, cohesive Chintamani portfolio showcase data across Orders,
 * Promotions, Support Tickets, and Verified Reviews using the live store APIs and
 * real products from the 64-item catalogue.
 *
 * Strictly invoked ONLY by standalone `startServer()` in non-production environments
 * (`seedPortfolioDemo: true`) so unit/integration tests always receive clean stores.
 */

import type { CatalogStore } from '../services/catalog-store.ts';
import type { CommerceStore } from '../services/commerce-store.ts';
import type { OrderStore } from '../services/order-store.ts';
import type { SupportReviewStore } from '../services/support-review-store.ts';
import { logger } from '../lib/logger.ts';

export async function seedPortfolioShowcaseData(deps: {
  catalogStore: CatalogStore;
  commerceStore: CommerceStore;
  orderStore: OrderStore;
  supportReviewStore: SupportReviewStore;
}): Promise<void> {
  const { catalogStore, commerceStore, orderStore, supportReviewStore } = deps;
  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);
  const daysAhead = (d: number) => new Date(now + d * 24 * 60 * 60 * 1000);

  // 1. Additional realistic promotions (existing 2 + 4 new = 6 active rules)
  const promoDefs = [
    {
      name: 'Elephant Diya Collector Saving (₹250 off)',
      code: 'ELEPHANT250',
      kind: 'flat_minor' as const,
      value: 25_000,
      minSubtotalMinor: 200_000,
      eligibleCategorySlugs: ['brass-diya'],
      priority: 15,
      perCustomerLimit: 1,
    },
    {
      name: 'Festive Lighting Edit (15% off above ₹3,000)',
      code: 'DEEPAVALI15',
      kind: 'percentage' as const,
      value: 1500,
      maxDiscountMinor: 75_000,
      minSubtotalMinor: 300_000,
      priority: 12,
      perCustomerLimit: 2,
    },
    {
      name: 'Daily Japa Mala Offer (10% off)',
      code: 'SANDHYA10',
      kind: 'percentage' as const,
      value: 1000,
      maxDiscountMinor: 30_000,
      minSubtotalMinor: 120_000,
      eligibleCategorySlugs: ['rudraksha-mala'],
      priority: 18,
      perCustomerLimit: 2,
    },
    {
      name: 'Puja Thali Gift Pairing (₹400 off)',
      code: 'THALIGIFT',
      kind: 'flat_minor' as const,
      value: 40_000,
      minSubtotalMinor: 350_000,
      eligibleCategorySlugs: ['puja-thali-set'],
      priority: 16,
      perCustomerLimit: 1,
    },
  ];

  for (const promo of promoDefs) {
    try {
      commerceStore.createPromotion({
        ...promo,
        startsAtIso: daysAgo(3).toISOString(),
        endsAtIso: daysAhead(120).toISOString(),
        active: true,
      });
    } catch {
      // Skip if code already exists
    }
  }

  // Helper to resolve variant IDs from live catalogue SKUs
  const units = new Map(catalogStore.listAllSellableUnits().map((u) => [u.sku, u]));

  const placedOrders: Array<{
    orderNumber: string;
    userId: string;
    customerName: string;
    status: 'delivered' | 'dispatched' | 'packed' | 'confirmed';
    skus: string[];
  }> = [];

  const orderSpecs: Array<{
    userId: string;
    customerName: string;
    phone: string;
    email: string;
    addressLine1: string;
    city: string;
    stateCode: string;
    pinCode: string;
    skus: Array<{ sku: string; qty: number }>;
    targetStatus: 'delivered' | 'dispatched' | 'packed' | 'confirmed';
    isGiftOrder?: boolean;
    giftMessage?: string;
    courierName?: string;
    awbNumber?: string;
    daysBack: number;
    couponCode?: string;
  }> = [
    {
      userId: 'demo-cust-ananya',
      customerName: 'Ananya Deshmukh',
      phone: '+919820111222',
      email: 'ananya.d@example.com',
      addressLine1: '14 Sea View Apartments, Kala Ghoda',
      city: 'Mumbai',
      stateCode: 'MH',
      pinCode: '400001',
      skus: [
        { sku: 'CHIN-DIY-ELE-12', qty: 1 },
        { sku: 'CHIN-RUD-P54-06', qty: 1 },
      ],
      targetStatus: 'delivered',
      courierName: 'Blue Dart Air',
      awbNumber: 'BD-88412091',
      daysBack: 5,
    },
    {
      userId: 'demo-cust-rohan',
      customerName: 'Rohan Kulkarni',
      phone: '+919820333444',
      email: 'rohan.k@example.com',
      addressLine1: '22 Koregaon Park Lane 6',
      city: 'Pune',
      stateCode: 'MH',
      pinCode: '411001',
      skus: [
        { sku: 'CHIN-DIYA-BR-11', qty: 1 },
        { sku: 'CHIN-RUD-5M-08', qty: 1 },
      ],
      targetStatus: 'delivered',
      courierName: 'Delhivery Express',
      awbNumber: 'DLV-55091844',
      daysBack: 4,
    },
    {
      userId: 'demo-cust-meera',
      customerName: 'Meera Nair',
      phone: '+919820555666',
      email: 'meera.n@example.com',
      addressLine1: '8 Pali Hill Residency, Bandra West',
      city: 'Mumbai',
      stateCode: 'MH',
      pinCode: '400050',
      skus: [{ sku: 'CHIN-THL-9PC-30', qty: 1 }],
      targetStatus: 'dispatched',
      isGiftOrder: true,
      giftMessage: 'Warm wishes for your new home and quiet evenings ahead.',
      courierName: 'Blue Dart Air',
      awbNumber: 'BD-88412093',
      daysBack: 2,
    },
    {
      userId: 'demo-cust-vikram',
      customerName: 'Vikram Patel',
      phone: '+919820777888',
      email: 'vikram.p@example.com',
      addressLine1: '31 Navrangpura Society',
      city: 'Ahmedabad',
      stateCode: 'GJ',
      pinCode: '380001',
      skus: [
        { sku: 'CHIN-DIY-KUT-26', qty: 1 },
        { sku: 'CHIN-VES-DST-18', qty: 1 },
      ],
      targetStatus: 'packed',
      daysBack: 1,
    },
    {
      userId: 'demo-cust-kavya',
      customerName: 'Kavya Hegde',
      phone: '+919820999000',
      email: 'kavya.h@example.com',
      addressLine1: '9 Fontainhas Heritage Lane',
      city: 'Panaji',
      stateCode: 'GA',
      pinCode: '403001',
      skus: [{ sku: 'CHIN-DIY-ELE-16', qty: 1 }],
      targetStatus: 'confirmed',
      daysBack: 0,
    },
  ];

  // Fallback check if any SKU name changed slightly in expanded items
  const fallbackSkuMap: Record<string, string> = {
    'CHIN-VES-DST-18': 'CHIN-THL-DST-18',
  };

  for (let i = 0; i < orderSpecs.length; i++) {
    const spec = orderSpecs[i];
    const orderNow = daysAgo(spec.daysBack);
    try {
      const identity = { userId: spec.userId };
      for (const line of spec.skus) {
        const resolvedSku = units.has(line.sku) ? line.sku : (fallbackSkuMap[line.sku] ?? line.sku);
        const unit = units.get(resolvedSku);
        if (!unit) continue;
        commerceStore.addCartItem(identity, {
          itemType: 'variant',
          variantId: unit.variantId,
          quantity: line.qty,
        });
      }

      const quote = orderStore.createCheckoutQuote({
        identity,
        shippingAddress: {
          recipientName: spec.customerName,
          phone: spec.phone,
          email: spec.email,
          line1: spec.addressLine1,
          city: spec.city,
          stateCode: spec.stateCode,
          pinCode: spec.pinCode,
        },
        paymentMethod: 'prepaid_upi_card',
        isGiftOrder: Boolean(spec.isGiftOrder),
        giftNote: spec.isGiftOrder
          ? {
              recipientName: 'Aarav & Priya',
              senderName: spec.customerName,
              message: spec.giftMessage ?? 'Warm wishes.',
            }
          : null,
        now: orderNow,
      });

      const placed = await orderStore.placeOrder({
        identity,
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        idempotencyKey: `portfolio-demo-order-${i + 1}-${spec.userId}`,
        finalityAcknowledged: true,
        now: orderNow,
      });

      orderStore.captureSandboxPayment({
        orderNumber: placed.order.orderNumber,
        now: new Date(orderNow.getTime() + 60_000),
      });

      if (spec.targetStatus === 'packed' || spec.targetStatus === 'dispatched' || spec.targetStatus === 'delivered') {
        orderStore.updateOrderFulfilment({
          orderNumber: placed.order.orderNumber,
          status: spec.targetStatus,
          courierName: spec.courierName ?? null,
          awbNumber: spec.awbNumber ?? null,
          shareTrackingLink: Boolean(spec.awbNumber),
        });
      }

      placedOrders.push({
        orderNumber: placed.order.orderNumber,
        userId: spec.userId,
        customerName: spec.customerName,
        status: spec.targetStatus,
        skus: spec.skus.map((s) => s.sku),
      });
    } catch (err) {
      logger.warn(
        { customer: spec.customerName, error: err instanceof Error ? err.message : String(err) },
        'Skipped portfolio demo order seed item',
      );
    }
  }

  // 2. Two Support Tickets linked to real seeded orders
  if (placedOrders[2]) {
    try {
      const t1 = supportReviewStore.createCustomerTicket({
        userId: placedOrders[2].userId,
        customerName: placedOrders[2].customerName,
        orderNumber: placedOrders[2].orderNumber,
        category: 'general_craft_care',
        subject: 'Confirming price-free gift slip before dispatch',
        message: 'Namaste — could you please make sure the gift parcel arrives without an invoice price inside the box?',
        now: daysAgo(1),
      });
      supportReviewStore.addAdminMessage({
        ticketNumber: t1.ticketNumber,
        adminUserId: 'demo-owner',
        adminName: 'Chintamani Studio',
        body: 'Confirmed price-free gift slip tucked under cotton twine before Blue Dart handover.',
        isInternal: true,
        now: new Date(daysAgo(1).getTime() + 2 * 60 * 60 * 1000),
      });
    } catch {
      // Ignore duplicate/skip
    }
  }

  if (placedOrders[0]) {
    try {
      const t2 = supportReviewStore.createCustomerTicket({
        userId: placedOrders[0].userId,
        customerName: placedOrders[0].customerName,
        orderNumber: placedOrders[0].orderNumber,
        category: 'transit_damage',
        subject: 'Small dark speck near base of Elephant Diya',
        message: 'The casting feels wonderfully heavy, just noticing a tiny matte patina spot on the back foot. Is tamarind paste safe here?',
        now: daysAgo(0),
      });
      supportReviewStore.addAdminMessage({
        ticketNumber: t2.ticketNumber,
        adminUserId: 'demo-owner',
        adminName: 'Chintamani Studio',
        body: 'Unlacquered brass patina — share care note or offer gentle polishing guidance.',
        isInternal: true,
        now: new Date(now - 30 * 60 * 1000),
      });
    } catch {
      // Ignore duplicate/skip
    }
  }

  // 3. Three Verified-Purchase Reviews (2 approved live on PDPs + 1 pending in Admin Reviews queue)
  if (placedOrders[0]) {
    try {
      const r1 = supportReviewStore.submitVerifiedReview({
        productSlug: 'royal-brass-elephant-diya',
        userId: placedOrders[0].userId,
        authorDisplayName: 'Ananya D.',
        orderNumber: placedOrders[0].orderNumber,
        rating: 5,
        title: 'Substantial weight and crisp casting',
        body: 'The raised trunk holds a generous spoon of sesame oil steadily with zero tipping. Looks calm and timeless on dark wood during evening lighting.',
        now: daysAgo(2),
      });
      supportReviewStore.moderateReview({
        reviewId: r1.id,
        decision: 'approved',
        reason: 'Verified delivered order',
        adminUserId: 'demo-owner',
        now: daysAgo(1),
      });
    } catch {
      // Ignore
    }
  }

  if (placedOrders[1]) {
    try {
      const r2 = supportReviewStore.submitVerifiedReview({
        productSlug: 'hand-cast-sandhya-brass-diya',
        userId: placedOrders[1].userId,
        authorDisplayName: 'Rohan K.',
        orderNumber: placedOrders[1].orderNumber,
        rating: 5,
        title: 'Steady flame and warm unlacquered finish',
        body: 'Packed completely plastic-free with rolled cotton wicks inside. Solid metal weight with none of that glossy yellow paint.',
        now: daysAgo(2),
      });
      supportReviewStore.moderateReview({
        reviewId: r2.id,
        decision: 'approved',
        reason: 'Verified delivered order',
        adminUserId: 'demo-owner',
        now: daysAgo(1),
      });

      // Leave one pending review inside /admin/reviews for moderation preview
      supportReviewStore.submitVerifiedReview({
        productSlug: 'panchmukhi-rudraksha-japa-mala',
        userId: placedOrders[1].userId,
        authorDisplayName: 'Rohan K.',
        orderNumber: placedOrders[1].orderNumber,
        rating: 4,
        title: 'Clean knotting, comfortable for daily japa',
        body: 'Bead spacing feels consistent and natural without artificial dye smell. The breathable cotton pouch is a thoughtful touch.',
        now: daysAgo(0),
      });
    } catch {
      // Ignore
    }
  }

  logger.info(
    { orders: placedOrders.length, promosAdded: promoDefs.length },
    'Portfolio showcase data seeded into live stores',
  );
}
