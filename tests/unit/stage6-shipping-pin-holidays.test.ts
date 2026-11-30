import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { CommerceStore } from '../../src/services/commerce-store.ts';
import { ShippingStore } from '../../src/services/shipping-store.ts';

async function startTestServer() {
  const authStore = new InMemoryAuthStore();
  const catalogStore = new CatalogStore();
  const commerceStore = new CommerceStore(catalogStore);
  const shippingStore = new ShippingStore();
  const app = createApp({ authStore, catalogStore, commerceStore, shippingStore });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    authStore,
    shippingStore,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    },
  };
}

test('Stage 6: India Post PIN lookup resolves exact cities, circle fallbacks, and rejects invalid PINs', () => {
  const store = new ShippingStore();

  const mumbai = store.lookupPin('400001');
  assert.equal(mumbai.city, 'Mumbai');
  assert.equal(mumbai.stateCode, 'MH');
  assert.equal(mumbai.regionZone, 'metro');
  assert.equal(mumbai.serviceable, true);
  assert.equal(mumbai.codAvailable, true);
  assert.equal(mumbai.exactMatch, true);

  const varanasi = store.lookupPin('221001');
  assert.equal(varanasi.city, 'Varanasi');
  assert.equal(varanasi.stateCode, 'UP');
  assert.equal(varanasi.regionZone, 'national');

  const leh = store.lookupPin('194101');
  assert.equal(leh.city, 'Leh');
  assert.equal(leh.stateCode, 'LA');
  assert.equal(leh.serviceable, true);
  assert.equal(leh.codAvailable, false);

  // Unlisted valid 6-digit PIN resolves via Department of Posts circle fallback
  const fallback = store.lookupPin('411045');
  assert.equal(fallback.stateName, 'Maharashtra');
  assert.equal(fallback.stateCode, 'MH');
  assert.equal(fallback.exactMatch, false);
  assert.equal(fallback.source, 'india_post_circle_fallback');

  // Invalid PINs rejected
  assert.throws(() => store.lookupPin('012345'), /valid 6-digit Indian PIN/i);
  assert.throws(() => store.lookupPin('40001'), /valid 6-digit Indian PIN/i);
});

test('Stage 6: Serviceability evaluates post-discount free shipping and strict COD prepaid-only guards', () => {
  const store = new ShippingStore();
  // Monday 2026-08-10 at 10:00 IST (04:30 UTC) — before 14:00 IST cutoff
  const mondayBeforeCutoffIso = '2026-08-10T04:30:00.000Z';

  // Post-discount ₹1,300 (below ₹1,499 metro threshold) pays ₹99 shipping
  const belowFree = store.checkServiceability({
    pinCode: '400001',
    postDiscountSubtotalMinor: 130000,
    referenceTimestampIso: mondayBeforeCutoffIso,
  });
  assert.equal(belowFree.serviceable, true);
  assert.equal(belowFree.qualifiesForFreeShipping, false);
  assert.equal(belowFree.shippingFeeMinor, 9900);
  assert.equal(belowFree.remainingForFreeShippingMinor, 19900);
  assert.equal(belowFree.codAvailable, true);
  assert.equal(belowFree.codFeeMinor, 5000);

  // Post-discount ₹1,499 qualifies for complimentary shipping
  const freeEligible = store.checkServiceability({
    pinCode: '400001',
    postDiscountSubtotalMinor: 149900,
    referenceTimestampIso: mondayBeforeCutoffIso,
  });
  assert.equal(freeEligible.qualifiesForFreeShipping, true);
  assert.equal(freeEligible.shippingFeeMinor, 0);

  // Gift orders are strictly prepaid-only
  const giftRes = store.checkServiceability({
    pinCode: '400001',
    postDiscountSubtotalMinor: 250000,
    isGiftOrder: true,
    referenceTimestampIso: mondayBeforeCutoffIso,
  });
  assert.equal(giftRes.prepaidAvailable, true);
  assert.equal(giftRes.codAvailable, false);
  assert.equal(giftRes.codBlockedReason, 'GIFT_ORDERS_PREPAID_ONLY');

  // Backorder items are strictly prepaid-only and hold whole-order dispatch until restock date
  const backorderRes = store.checkServiceability({
    pinCode: '400001',
    postDiscountSubtotalMinor: 250000,
    hasBackorderItem: true,
    latestBackorderRestockDateIst: '2026-08-18',
    referenceTimestampIso: mondayBeforeCutoffIso,
  });
  assert.equal(backorderRes.codAvailable, false);
  assert.equal(backorderRes.codBlockedReason, 'BACKORDER_PREPAID_ONLY');
  assert.equal(backorderRes.dispatch.heldForBackorder, true);
  assert.equal(backorderRes.dispatch.effectiveProcessingStartIst, '2026-08-18');
  assert.equal(backorderRes.dispatch.estimatedDispatchDateIst, '2026-08-20');

  // Remote Leh PIN is serviceable prepaid-only
  const lehRes = store.checkServiceability({
    pinCode: '194101',
    postDiscountSubtotalMinor: 260000,
    referenceTimestampIso: mondayBeforeCutoffIso,
  });
  assert.equal(lehRes.serviceable, true);
  assert.equal(lehRes.prepaidAvailable, true);
  assert.equal(lehRes.codAvailable, false);
  assert.equal(lehRes.codBlockedReason, 'PIN_COD_UNAVAILABLE');

  // Restricted PIN is unserviceable
  const blockedRes = store.checkServiceability({
    pinCode: '792110',
    postDiscountSubtotalMinor: 200000,
    referenceTimestampIso: mondayBeforeCutoffIso,
  });
  assert.equal(blockedRes.serviceable, false);
  assert.equal(blockedRes.prepaidAvailable, false);
  assert.equal(blockedRes.codAvailable, false);
  assert.equal(blockedRes.estimatedDeliveryStartIst, null);
});

test('Stage 6: Mon–Sat IST dispatch calendar skips Sundays, cutoff rollovers, and configured India holidays', () => {
  const store = new ShippingStore();

  // Friday 2026-08-14 at 15:00 IST (09:30 UTC) — after 14:00 IST cutoff!
  // Next day Sat 2026-08-15 is Independence Day (holiday), Sun 2026-08-16 is closed.
  // So processing starts Monday 2026-08-17 + 2 working days -> Wednesday 2026-08-19!
  const result = store.checkServiceability({
    pinCode: '400001',
    postDiscountSubtotalMinor: 150000,
    referenceTimestampIso: '2026-08-14T09:30:00.000Z',
  });
  assert.equal(result.dispatch.placedDateIst, '2026-08-14');
  assert.equal(result.dispatch.afterCutoff, true);
  assert.equal(result.dispatch.effectiveProcessingStartIst, '2026-08-17');
  assert.equal(result.dispatch.estimatedDispatchDateIst, '2026-08-19');

  // Adding a store closure on Tuesday 2026-08-18 pushes dispatch to Thursday 2026-08-20
  store.addHoliday({
    dateIst: '2026-08-18',
    name: 'Sanctuary Annual Inventory Audit',
    scope: 'store_closure',
  });
  const shifted = store.checkServiceability({
    pinCode: '400001',
    postDiscountSubtotalMinor: 150000,
    referenceTimestampIso: '2026-08-14T09:30:00.000Z',
  });
  assert.equal(shifted.dispatch.estimatedDispatchDateIst, '2026-08-20');
});

test('Stage 6 HTTP API: Public PIN/serviceability + MFA-protected Admin overrides & audit trail', async () => {
  const { baseUrl, authStore, close } = await startTestServer();
  try {
    // 1. Public PIN auto-fill lookup
    const pinRes = await fetch(`${baseUrl}/api/v1/shipping/pin/221001`);
    assert.equal(pinRes.status, 200);
    const pinJson = (await pinRes.json()) as {
      ok: boolean;
      data: { pin: { city: string; stateCode: string; serviceable: boolean } };
    };
    assert.equal(pinJson.ok, true);
    assert.equal(pinJson.data.pin.city, 'Varanasi');
    assert.equal(pinJson.data.pin.stateCode, 'UP');

    // 2. Public serviceability check
    const svcRes = await fetch(`${baseUrl}/api/v1/shipping/serviceability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({
        pinCode: '400001',
        postDiscountSubtotalMinor: 120000,
        referenceTimestampIso: '2026-08-10T04:30:00.000Z',
      }),
    });
    assert.equal(svcRes.status, 200);
    const svcJson = (await svcRes.json()) as {
      ok: boolean;
      data: { shippingFeeMinor: number; codAvailable: boolean };
    };
    assert.equal(svcJson.data.shippingFeeMinor, 9900);
    assert.equal(svcJson.data.codAvailable, true);

    // 3. Unauthenticated admin overview is rejected (401)
    const unauthAdmin = await fetch(`${baseUrl}/api/v1/admin/shipping/overview`);
    assert.equal(unauthAdmin.status, 401);

    // 4. Bootstrap Owner Admin + verify TOTP MFA
    const bootstrapRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({
        name: 'Chintamani Owner',
        email: 'owner@chintamani.in',
        password: 'SanctuaryStrongPassword!2026',
      }),
    });
    assert.equal(bootstrapRes.status, 201);
    const bootJson = (await bootstrapRes.json()) as {
      data: { token: string; mfaSetup: { secretBase32: string } };
    };
    const preMfaRes = await fetch(`${baseUrl}/api/v1/admin/shipping/overview`, {
      headers: { Authorization: `Bearer ${bootJson.data.token}` },
    });
    assert.equal(preMfaRes.status, 403);

    const mfaCode = generateTotpCode(bootJson.data.mfaSetup.secretBase32);
    const verifyRes = await fetch(`${baseUrl}/api/v1/auth/admin/mfa/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${bootJson.data.token}`,
      },
      body: JSON.stringify({ totpCode: mfaCode }),
    });
    assert.equal(verifyRes.status, 200);
    const adminToken = bootJson.data.token;

    // 5. Admin blocks COD on Mumbai 400001 and lowers metro free shipping threshold to ₹1,000
    const pinOverrideRes = await fetch(`${baseUrl}/api/v1/admin/shipping/pins/400001`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        city: 'Mumbai',
        stateName: 'Maharashtra',
        stateCode: 'MH',
        regionZone: 'metro',
        serviceable: true,
        codAvailable: false,
        transitDaysMin: 2,
        transitDaysMax: 3,
      }),
    });
    assert.equal(pinOverrideRes.status, 200);

    const zonePatchRes = await fetch(`${baseUrl}/api/v1/admin/shipping/zones/metro`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ freeShippingThresholdMinor: 100000 }),
    });
    assert.equal(zonePatchRes.status, 200);

    // 6. Admin adds holiday 2026-08-11
    const holidayRes = await fetch(`${baseUrl}/api/v1/admin/shipping/holidays`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        dateIst: '2026-08-11',
        name: 'Regional Temple Festival',
        scope: 'regional',
      }),
    });
    assert.equal(holidayRes.status, 201);

    // 7. Public serviceability immediately reflects all 3 admin changes
    const svcAfter = await fetch(`${baseUrl}/api/v1/shipping/serviceability`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({
        pinCode: '400001',
        postDiscountSubtotalMinor: 120000,
        referenceTimestampIso: '2026-08-10T04:30:00.000Z',
      }),
    });
    const svcAfterJson = (await svcAfter.json()) as {
      data: {
        shippingFeeMinor: number;
        codAvailable: boolean;
        codBlockedReason: string;
        dispatch: { estimatedDispatchDateIst: string };
      };
    };
    assert.equal(svcAfterJson.data.shippingFeeMinor, 0); // Free above ₹1,000 now!
    assert.equal(svcAfterJson.data.codAvailable, false); // COD blocked by admin override!
    assert.equal(svcAfterJson.data.codBlockedReason, 'PIN_COD_UNAVAILABLE');
    // Mon Aug 10 + 2 working days skipping Tue Aug 11 holiday -> Thu Aug 13
    assert.equal(svcAfterJson.data.dispatch.estimatedDispatchDateIst, '2026-08-13');

    // 8. Verify immutable audit events were written for all 3 mutations
    const audits = await authStore.listRecentAuditEvents(20);
    const actions = audits.map((a) => a.action);
    assert.ok(actions.includes('shipping.pin.upserted'));
    assert.ok(actions.includes('shipping.zone.updated'));
    assert.ok(actions.includes('shipping.holiday.added'));
  } finally {
    await close();
  }
});
