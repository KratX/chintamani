import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../../server.ts';
import { InMemoryRateLimiter } from '../../src/adapters/rate-limiter.ts';
import { MockSmsProvider } from '../../src/adapters/sms-provider.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { CommerceStore } from '../../src/services/commerce-store.ts';

async function startTestServer() {
  const authStore = new InMemoryAuthStore();
  const catalogStore = new CatalogStore();
  const commerceStore = new CommerceStore(catalogStore);
  const rateLimiter = new InMemoryRateLimiter();
  const smsProvider = new MockSmsProvider(true);

  const app = createApp({ authStore, catalogStore, commerceStore, rateLimiter, smsProvider });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    authStore,
    catalogStore,
    commerceStore,
    smsProvider,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

async function apiJson(
  baseUrl: string,
  method: string,
  path: string,
  options: {
    token?: string;
    guestToken?: string;
    body?: unknown;
  } = {},
) {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.guestToken) headers['X-Guest-Cart-Token'] = options.guestToken;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

test('Sorted checkout reservations expand bundles atomically, reject oversells cleanly, and expire after 15 minutes', () => {
  const catalog = new CatalogStore();
  const commerce = new CommerceStore(catalog);

  const bundles = catalog.listPublicBundles();
  assert.ok(bundles.length >= 1);
  const sandhyaBundle = bundles[0];
  const compUnitIds = sandhyaBundle.components.map((c) => c.sellableUnitId);
  const firstUnit = compUnitIds[0];

  const beforeOverview = commerce.getInventoryOverview();
  const beforeAvail = beforeOverview.units.find((u) => u.sellableUnitId === firstUnit)!.availableToSell;

  const t0 = new Date('2026-11-29T10:00:00.000Z');
  const reservation = commerce.createCheckoutReservation({
    cartId: 'cart-test-1',
    items: [
      {
        bundleComponents: sandhyaBundle.components.map((c) => ({
          sellableUnitId: c.sellableUnitId,
          qtyPerBundle: c.quantity,
        })),
        quantity: 1,
      },
      { sellableUnitId: firstUnit, quantity: 2 },
    ],
    ttlMinutes: 15,
    now: t0,
  });

  // Units must be sorted strictly ascending by sellableUnitId (deadlock prevention)
  const lockedIds = reservation.units.map((u) => u.sellableUnitId);
  const sortedCopy = [...lockedIds].sort();
  assert.deepEqual(lockedIds, sortedCopy);

  // Overlapping unit quantity is merged cleanly (bundle qty + 2)
  const mergedUnit = reservation.units.find((u) => u.sellableUnitId === firstUnit)!;
  const bundleQtyForFirst = sandhyaBundle.components.find((c) => c.sellableUnitId === firstUnit)!.quantity;
  assert.equal(mergedUnit.quantity, bundleQtyForFirst + 2);

  const duringOverview = commerce.getInventoryOverview(new Date('2026-11-29T10:05:00.000Z'));
  const duringAvail = duringOverview.units.find((u) => u.sellableUnitId === firstUnit)!.availableToSell;
  assert.equal(duringAvail, beforeAvail - (bundleQtyForFirst + 2));

  // Oversell attempt fails atomically without deducting any other unit
  assert.throws(
    () =>
      commerce.createCheckoutReservation({
        cartId: 'cart-oversell',
        items: [
          { sellableUnitId: compUnitIds[1], quantity: 1 },
          { sellableUnitId: firstUnit, quantity: 99_999 },
        ],
        now: new Date('2026-11-29T10:06:00.000Z'),
      }),
    /INSUFFICIENT_STOCK/,
  );

  const afterFailedOversell = commerce.getInventoryOverview(new Date('2026-11-29T10:06:00.000Z'));
  assert.equal(
    afterFailedOversell.units.find((u) => u.sellableUnitId === compUnitIds[1])!.reserved,
    duringOverview.units.find((u) => u.sellableUnitId === compUnitIds[1])!.reserved,
  );

  // Advancing past 15-min TTL automatically releases the hold back to sellable stock
  const tAfterExpiry = new Date('2026-11-29T10:16:00.000Z');
  const expiredCount = commerce.expireStaleReservations(tAfterExpiry);
  assert.equal(expiredCount, 1);

  const afterOverview = commerce.getInventoryOverview(tAfterExpiry);
  assert.equal(
    afterOverview.units.find((u) => u.sellableUnitId === firstUnit)!.availableToSell,
    beforeAvail,
  );
});

test('Receive Restock Batch allocates strictly FIFO to oldest backorders first and flags overdue alerts', () => {
  const catalog = new CatalogStore();
  const commerce = new CommerceStore(catalog);

  const units = catalog.listAllSellableUnits();
  const targetUnit = units[0];

  // Queue two backorders: ORD-OLDER (overdue) and ORD-NEWER (future date)
  const boNewer = commerce.placeBackorder({
    orderRef: 'ORD-NEWER',
    sellableUnitId: targetUnit.id,
    customerLabel: 'Customer Newer',
    requestedQty: 3,
    promisedRestockDateIst: '2026-12-20',
    confirmedAtIso: '2026-11-25T10:00:00.000Z',
  });
  const boOlder = commerce.placeBackorder({
    orderRef: 'ORD-OLDER',
    sellableUnitId: targetUnit.id,
    customerLabel: 'Customer Older',
    requestedQty: 4,
    promisedRestockDateIst: '2026-11-20', // overdue relative to 2026-11-29
    confirmedAtIso: '2026-11-18T08:00:00.000Z',
  });

  const beforeRestock = commerce.getInventoryOverview(new Date('2026-11-29T06:00:00.000Z'));
  assert.equal(beforeRestock.delayedBackorders.length, 1);
  assert.equal(beforeRestock.delayedBackorders[0].orderRef, 'ORD-OLDER');
  assert.ok(boOlder.id && boNewer.id);

  // Receive 5 units: 4 must go strictly to ORD-OLDER (completing it), 1 to ORD-NEWER (2 remaining), 0 surplus
  const restock1 = commerce.receiveRestockBatch({
    sellableUnitId: targetUnit.id,
    receivedQty: 5,
    reason: 'Artisan Batch #01',
    actorId: 'owner-1',
    now: new Date('2026-11-29T07:00:00.000Z'),
  });

  assert.equal(restock1.fifoSummary.totalAllocatedToBackorders, 5);
  assert.equal(restock1.fifoSummary.surplusForPublicSale, 0);
  const olderDecision = restock1.fifoSummary.decisions.find((d) => d.orderId === 'ORD-OLDER')!;
  const newerDecision = restock1.fifoSummary.decisions.find((d) => d.orderId === 'ORD-NEWER')!;
  assert.equal(olderDecision.newlyAllocatedQty, 4);
  assert.equal(olderDecision.fullyAllocated, true);
  assert.equal(newerDecision.newlyAllocatedQty, 1);
  assert.equal(newerDecision.remainingNeededQty, 2);

  // Receive 5 more units: 2 finish ORD-NEWER, 3 become public sellable surplus
  const restock2 = commerce.receiveRestockBatch({
    sellableUnitId: targetUnit.id,
    receivedQty: 5,
    reason: 'Artisan Batch #02',
    actorId: 'owner-1',
    now: new Date('2026-11-29T08:00:00.000Z'),
  });
  assert.equal(restock2.fifoSummary.totalAllocatedToBackorders, 2);
  assert.equal(restock2.fifoSummary.surplusForPublicSale, 3);
});

test('Guest cart hashes token with SHA-256, evaluates One-Best-Offer coupons & post-discount free shipping, and merges once on login', async () => {
  const srv = await startTestServer();
  try {
    const publicProducts = srv.catalogStore.searchPublicProducts();
    const firstVariant = publicProducts[0].variants[0]; // ₹1,499 or similar

    // 1. Guest adds item -> receives opaque guestToken; server stores ONLY SHA-256 hash
    const addRes = await apiJson(srv.baseUrl, 'POST', '/api/v1/cart/items', {
      body: { itemType: 'variant', variantId: firstVariant.id, quantity: 1 },
    });
    assert.equal(addRes.status, 200);
    const guestToken = addRes.json.data.guestToken as string;
    assert.ok(guestToken.startsWith('cg_'));

    const storedHashes = srv.commerceStore.debugInspectCartHashes();
    assert.equal(storedHashes.length, 1);
    assert.notEqual(storedHashes[0].guestTokenHash, guestToken);
    assert.equal(storedHashes[0].guestTokenHash?.length, 64);

    // 2. Apply WELCOME10 coupon (10% off) -> verify One-Best-Offer & post-discount shipping check
    const promoRes = await apiJson(srv.baseUrl, 'POST', '/api/v1/cart/coupon', {
      guestToken,
      body: { code: 'welcome10' },
    });
    assert.equal(promoRes.status, 200);
    const pricing = promoRes.json.data.pricing;
    assert.equal(pricing.appliedOffer.code, 'WELCOME10');
    assert.ok(pricing.appliedOffer.discountMinor > 0);
    assert.equal(
      pricing.postDiscountSubtotalMinor,
      pricing.merchandiseSubtotalMinor - pricing.appliedOffer.discountMinor,
    );
    // If post-discount subtotal dropped below ₹1,499 (149,900 paise), shipping fee must be ₹99 (9,900 paise)
    if (pricing.postDiscountSubtotalMinor < 149_900) {
      assert.equal(pricing.qualifiesForFreeShipping, false);
      assert.equal(pricing.shippingFeeMinor, 9_900);
    }

    // 3. Sign in Customer via Phone OTP
    const otpReq = await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/otp/request', {
      body: { phone: '9876543210' },
    });
    assert.equal(otpReq.status, 200);
    const sentCode = srv.smsProvider.getLastOtpForPhone('+919876543210');
    assert.ok(sentCode);

    const otpVerify = await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/otp/verify', {
      body: { phone: '9876543210', code: sentCode, name: 'Aarav Sharma' },
    });
    assert.equal(otpVerify.status, 200);
    const customerToken = otpVerify.json.data.token as string;

    // 4. Merge guest cart into customer persistent cart
    const merge1 = await apiJson(srv.baseUrl, 'POST', '/api/v1/cart/merge', {
      token: customerToken,
      body: { guestToken },
    });
    assert.equal(merge1.status, 200);
    assert.equal(merge1.json.data.mergedItemCount, 1);
    assert.equal(merge1.json.data.cart.itemCount, 1);
    assert.equal(merge1.json.data.cart.appliedCouponCode, 'WELCOME10');

    // 5. Replaying merge with same guest token is a safe no-op (prevents double-counting)
    const merge2 = await apiJson(srv.baseUrl, 'POST', '/api/v1/cart/merge', {
      token: customerToken,
      body: { guestToken },
    });
    assert.equal(merge2.status, 200);
    assert.equal(merge2.json.data.mergedItemCount, 0);
    assert.equal(merge2.json.data.cart.itemCount, 1);
  } finally {
    await srv.close();
  }
});

test('Wishlist & Buy Again enforce strict customer ownership and Admin Inventory/Promotions enforce MFA + audit logs', async () => {
  const srv = await startTestServer();
  try {
    const publicProduct = srv.catalogStore.searchPublicProducts()[0];

    // Unauthenticated wishlist rejected
    const anonWish = await apiJson(srv.baseUrl, 'GET', '/api/v1/account/wishlist');
    assert.equal(anonWish.status, 401);

    // Sign in Customer A & Customer B
    await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/otp/request', {
      body: { phone: '9811111111' },
    });
    const codeA = srv.smsProvider.getLastOtpForPhone('+919811111111');
    assert.ok(codeA);
    const custA = await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/otp/verify', {
      body: { phone: '9811111111', code: codeA, name: 'Customer A' },
    });
    const tokenA = custA.json.data.token as string;
    const userIdA = custA.json.data.user.id as string;

    await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/otp/request', {
      body: { phone: '9822222222' },
    });
    const codeB = srv.smsProvider.getLastOtpForPhone('+919822222222');
    assert.ok(codeB);
    const custB = await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/otp/verify', {
      body: { phone: '9822222222', code: codeB, name: 'Customer B' },
    });
    const tokenB = custB.json.data.token as string;

    // Customer A saves product to wishlist
    const saveA = await apiJson(
      srv.baseUrl,
      'POST',
      `/api/v1/account/wishlist/${publicProduct.slug}`,
      { token: tokenA },
    );
    assert.equal(saveA.status, 200);
    assert.equal(saveA.json.data.saved, true);
    assert.equal(saveA.json.data.items.length, 1);

    // Customer B sees empty wishlist & cannot delete Customer A's item
    const listB = await apiJson(srv.baseUrl, 'GET', '/api/v1/account/wishlist', {
      token: tokenB,
    });
    assert.equal(listB.status, 200);
    assert.equal(listB.json.data.items.length, 0);

    const deleteByB = await apiJson(
      srv.baseUrl,
      'DELETE',
      `/api/v1/account/wishlist/${publicProduct.id}`,
      { token: tokenB },
    );
    assert.equal(deleteByB.status, 404);

    // Record a completed purchase for Customer A -> Buy Again shows only to Customer A
    srv.commerceStore.recordCustomerPurchase({
      userId: userIdA,
      variantId: publicProduct.variants[0].id,
      quantity: 2,
    });
    const buyAgainA = await apiJson(srv.baseUrl, 'GET', '/api/v1/account/buy-again', {
      token: tokenA,
    });
    assert.equal(buyAgainA.status, 200);
    assert.equal(buyAgainA.json.data.items.length, 1);
    assert.equal(buyAgainA.json.data.items[0].timesPurchased, 2);

    const buyAgainB = await apiJson(srv.baseUrl, 'GET', '/api/v1/account/buy-again', {
      token: tokenB,
    });
    assert.equal(buyAgainB.status, 200);
    assert.equal(buyAgainB.json.data.items.length, 0);

    // Customer A cannot access Admin Inventory or Admin Promotions
    const custAdminInv = await apiJson(srv.baseUrl, 'GET', '/api/v1/admin/inventory/overview', {
      token: tokenA,
    });
    assert.equal(custAdminInv.status, 403);

    // Bootstrap Owner Admin + verify MFA
    const boot = await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/admin/bootstrap', {
      body: {
        name: 'Store Owner',
        email: 'owner@chintamani.in',
        password: 'StrongOwnerPassword!2026',
      },
    });
    assert.equal(boot.status, 201);
    const ownerToken = boot.json.data.token as string;
    const secretBase32 = boot.json.data.mfaSetup.secretBase32 as string;

    // Before MFA verification, Admin Inventory must fail with 403 MFA_REQUIRED
    const preMfa = await apiJson(srv.baseUrl, 'GET', '/api/v1/admin/inventory/overview', {
      token: ownerToken,
    });
    assert.equal(preMfa.status, 403);
    assert.equal(preMfa.json.error.code, 'MFA_REQUIRED');

    // Verify TOTP MFA
    const mfaRes = await apiJson(srv.baseUrl, 'POST', '/api/v1/auth/admin/mfa/verify', {
      token: ownerToken,
      body: { totpCode: generateTotpCode(secretBase32) },
    });
    assert.equal(mfaRes.status, 200);

    // Owner adjusts stock + creates promotion + pauses it
    const invOverview = await apiJson(srv.baseUrl, 'GET', '/api/v1/admin/inventory/overview', {
      token: ownerToken,
    });
    assert.equal(invOverview.status, 200);
    const unitId = invOverview.json.data.units[0].sellableUnitId as string;

    const adjRes = await apiJson(srv.baseUrl, 'POST', '/api/v1/admin/inventory/adjust', {
      token: ownerToken,
      body: { sellableUnitId: unitId, deltaQty: 5, reason: 'Physical shelf recount' },
    });
    assert.equal(adjRes.status, 200);

    const promoCreate = await apiJson(srv.baseUrl, 'POST', '/api/v1/admin/promotions', {
      token: ownerToken,
      body: {
        name: 'Kartik Purnima Blessing Offer',
        code: 'KARTIK200',
        kind: 'flat_minor',
        value: 20_000,
        minSubtotalMinor: 150_000,
        startsAtIso: '2026-11-01T00:00:00.000Z',
        endsAtIso: '2026-12-31T23:59:59.000Z',
        active: true,
        priority: 15,
      },
    });
    assert.equal(promoCreate.status, 201);
    const promoId = promoCreate.json.data.id as string;

    const promoPause = await apiJson(
      srv.baseUrl,
      'PATCH',
      `/api/v1/admin/promotions/${promoId}/toggle`,
      { token: ownerToken, body: { active: false } },
    );
    assert.equal(promoPause.status, 200);
    assert.equal(promoPause.json.data.active, false);

    // Verify immutable audit trail captured all sensitive owner mutations
    const audits = await srv.authStore.listRecentAuditEvents(20);
    const actions = audits.map((a) => a.action);
    assert.ok(actions.includes('inventory.stock_adjusted'));
    assert.ok(actions.includes('promotion.created'));
    assert.ok(actions.includes('promotion.paused'));
  } finally {
    await srv.close();
  }
});
