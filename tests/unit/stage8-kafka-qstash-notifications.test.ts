import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import { EventPipelineStore } from '../../src/adapters/kafka-qstash-pipeline.ts';
import {
  assertZeroPiiPayload,
  canDispatchNotification,
  DEFAULT_CUSTOMER_CONSENTS,
  PiiLeakBlockedError,
} from '../../src/domain/event-pipeline.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { CommerceStore } from '../../src/services/commerce-store.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';

async function startTestServer(eventPipeline?: EventPipelineStore) {
  const catalogStore = new CatalogStore();
  const commerceStore = new CommerceStore(catalogStore);
  const authStore = new InMemoryAuthStore();
  const pipeline = eventPipeline ?? new EventPipelineStore();
  const app = createApp({
    authStore,
    catalogStore,
    commerceStore,
    eventPipeline: pipeline,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    pipeline,
    catalogStore,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    },
  };
}

const SPA_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'CHINTAMANI-SPA',
};

test('assertZeroPiiPayload blocks PII keys and embedded Indian phone/email/GSTIN patterns', () => {
  // Strictly opaque references pass
  assert.doesNotThrow(() =>
    assertZeroPiiPayload({
      orderId: '550e8400-e29b-41d4-a716-446655440000',
      orderNumber: 'CHM-2026-01001',
      status: 'confirmed',
      paymentMethod: 'prepaid_upi_card',
      itemCount: 2,
    }),
  );

  // Blocked key names
  assert.throws(
    () => assertZeroPiiPayload({ orderNumber: 'CHM-1', email: 'a@b.com' }),
    PiiLeakBlockedError,
  );
  assert.throws(
    () => assertZeroPiiPayload({ nested: { recipientName: 'Aarav Sharma' } }),
    PiiLeakBlockedError,
  );
  assert.throws(
    () => assertZeroPiiPayload({ meta: { phoneE164: '+919820012345' } }),
    PiiLeakBlockedError,
  );

  // Blocked PII patterns inside innocent-looking keys
  assert.throws(
    () => assertZeroPiiPayload({ note: 'Contact devotee@example.com ASAP' }),
    PiiLeakBlockedError,
  );
  assert.throws(
    () => assertZeroPiiPayload({ memo: 'Call +919820012345 at gate' }),
    PiiLeakBlockedError,
  );
  assert.throws(
    () => assertZeroPiiPayload({ taxRef: '27AABCU9603R1ZM' }),
    PiiLeakBlockedError,
  );
});

test('canDispatchNotification enforces DPDP transactional vs utility vs promotional consent rules', () => {
  // Transactional always allowed even when all opt-ins are false
  assert.equal(
    canDispatchNotification({
      channel: 'resend_email',
      category: 'transactional',
      consents: DEFAULT_CUSTOMER_CONSENTS,
    }).allowed,
    true,
  );

  // WhatsApp utility blocked until whatsappUtility=true
  assert.equal(
    canDispatchNotification({
      channel: 'whatsapp_utility',
      category: 'utility',
      consents: DEFAULT_CUSTOMER_CONSENTS,
    }).allowed,
    false,
  );
  assert.equal(
    canDispatchNotification({
      channel: 'whatsapp_utility',
      category: 'utility',
      consents: { ...DEFAULT_CUSTOMER_CONSENTS, whatsappUtility: true },
    }).allowed,
    true,
  );

  // Promotional email blocked by default, allowed once opted in
  assert.equal(
    canDispatchNotification({
      channel: 'resend_email',
      category: 'promotional',
      consents: DEFAULT_CUSTOMER_CONSENTS,
    }).allowed,
    false,
  );
  assert.equal(
    canDispatchNotification({
      channel: 'resend_email',
      category: 'promotional',
      consents: { ...DEFAULT_CUSTOMER_CONSENTS, emailPromotional: true },
    }).allowed,
    true,
  );
});

test('EventPipelineStore enforces zero-PII outbox, idempotent inbox deduplication, and DLQ replay', async () => {
  const store = new EventPipelineStore();

  // Reject PII on outbox enqueue
  assert.throws(() =>
    store.enqueueOutboxEvent({
      topic: 'commerce.orders',
      eventType: 'order.confirmed',
      partitionKey: 'CHM-1',
      payload: { orderNumber: 'CHM-1', customerEmail: 'leak@example.com' },
    }),
  );

  let executions = 0;
  let shouldFail = true;
  store.registerConsumer('test-billing-worker', 'commerce.payments', async () => {
    executions += 1;
    if (shouldFail) {
      throw new Error('Transient downstream 503');
    }
  });

  const evt = store.enqueueOutboxEvent({
    topic: 'commerce.payments',
    eventType: 'payment.captured',
    partitionKey: 'CHM-2026-01001',
    payload: {
      orderId: '11111111-1111-4111-8111-111111111111',
      orderNumber: 'CHM-2026-01001',
      amountMinor: 145000,
    },
  });

  const pubResult = await store.publishPendingOutbox();
  assert.equal(pubResult.publishedCount, 1);
  assert.equal(pubResult.dlqCount, 1);
  assert.equal(executions, 1);

  const overviewAfterFail = store.getPipelineOverview();
  assert.equal(overviewAfterFail.counts.dlqOpen, 1);
  const dlqMsg = overviewAfterFail.dlqMessages[0];
  assert.equal(dlqMsg.sourceEventId, evt.id);

  // Fix consumer & replay DLQ message
  shouldFail = false;
  const replayed = await store.replayDlqMessage(dlqMsg.id);
  assert.equal(replayed.status, 'replayed');
  assert.equal(replayed.replayCount, 1);
  assert.equal(executions, 2);

  // Re-consuming the same eventId in the same consumerGroup is deduplicated cleanly
  const dup = await store.consumeEventIdempotently({
    consumerGroup: 'test-billing-worker',
    event: evt,
    handler: async () => {
      executions += 1;
    },
  });
  assert.equal(dup.status, 'duplicate_skipped');
  assert.equal(executions, 2);
});

test('Stage 8 HTTP integration: order lifecycle Kafka + QStash signed callback + DPDP consents & admin MFA', async () => {
  const srv = await startTestServer();
  try {
    // 1. Register customer account
    const regRes = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: SPA_HEADERS,
      body: JSON.stringify({
        name: 'Meera Iyer',
        email: 'meera.stage8@chintamani.in',
        password: 'SacredPassword123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as {
      data: { token: string; user: { id: string; email: string } };
    };
    const customerToken = regJson.data.token;
    const customerId = regJson.data.user.id;

    // 2. Customer checks baseline DPDP consents (promotional OFF by default)
    const getConsentsRes = await fetch(`${srv.baseUrl}/api/v1/account/consents`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(getConsentsRes.status, 200);
    const consentsBaseline = (await getConsentsRes.json()) as {
      data: {
        consent: {
          emailTransactional: boolean;
          whatsappUtility: boolean;
          emailPromotional: boolean;
        };
      };
    };
    assert.equal(consentsBaseline.data.consent.emailTransactional, true);
    assert.equal(consentsBaseline.data.consent.whatsappUtility, false);
    assert.equal(consentsBaseline.data.consent.emailPromotional, false);

    // 3. Customer cannot access Owner Admin pipeline routes
    const unauthAdminRes = await fetch(`${srv.baseUrl}/api/v1/admin/pipeline/overview`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(unauthAdminRes.status, 403);

    // 4. Bootstrap Owner Admin + verify TOTP MFA
    const bootRes = await fetch(`${srv.baseUrl}/api/v1/auth/admin/bootstrap`, {
      method: 'POST',
      headers: SPA_HEADERS,
      body: JSON.stringify({
        name: 'Owner Custodian',
        email: 'owner.stage8@chintamani.in',
        password: 'OwnerVaultPassword99!',
      }),
    });
    assert.equal(bootRes.status, 201);
    const bootJson = (await bootRes.json()) as {
      data: { token: string; mfaSetup: { secretBase32: string } };
    };
    const ownerToken = bootJson.data.token;
    const totpCode = generateTotpCode(bootJson.data.mfaSetup.secretBase32);

    const mfaRes = await fetch(`${srv.baseUrl}/api/v1/auth/admin/mfa/verify`, {
      method: 'POST',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ totpCode }),
    });
    assert.equal(mfaRes.status, 200);

    // 5. Promotional email dispatch is suppressed BEFORE opt-in
    const suppressedRes = await fetch(`${srv.baseUrl}/api/v1/admin/marketing/dispatch-test`, {
      method: 'POST',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        templateKey: 'FESTIVAL_COLLECTION_RELEASE',
        userId: customerId,
        recipientEmail: 'meera.stage8@chintamani.in',
        entityRef: 'DIWALI-2026',
      }),
    });
    assert.equal(suppressedRes.status, 200);
    const suppressedJson = (await suppressedRes.json()) as {
      data: { dispatch: { status: string; recipientMasked: string } };
    };
    assert.equal(suppressedJson.data.dispatch.status, 'suppressed_no_consent');
    assert.ok(!suppressedJson.data.dispatch.recipientMasked.includes('meera.stage8'));

    // 6. Customer opts into emailPromotional + whatsappUtility -> audit trail created
    const patchConsentRes = await fetch(`${srv.baseUrl}/api/v1/account/consents`, {
      method: 'PATCH',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        emailPromotional: true,
        whatsappUtility: true,
        source: 'account_settings',
      }),
    });
    assert.equal(patchConsentRes.status, 200);
    const patchConsentJson = (await patchConsentRes.json()) as {
      data: {
        consent: { emailPromotional: boolean; whatsappUtility: boolean };
        auditEntries: Array<{ channelKey: string; newValue: boolean }>;
      };
    };
    assert.equal(patchConsentJson.data.consent.emailPromotional, true);
    assert.equal(patchConsentJson.data.consent.whatsappUtility, true);
    assert.equal(patchConsentJson.data.auditEntries.length, 2);

    // 7. Same promotional email now dispatches cleanly
    const sentPromoRes = await fetch(`${srv.baseUrl}/api/v1/admin/marketing/dispatch-test`, {
      method: 'POST',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        templateKey: 'FESTIVAL_COLLECTION_RELEASE',
        userId: customerId,
        recipientEmail: 'meera.stage8@chintamani.in',
        entityRef: 'DIWALI-2026',
      }),
    });
    assert.equal(sentPromoRes.status, 200);
    const sentPromoJson = (await sentPromoRes.json()) as {
      data: { dispatch: { status: string } };
    };
    assert.equal(sentPromoJson.data.dispatch.status, 'sent');

    // 8. Customer adds Sandhya Diya to cart, checks out Prepaid, and captures sandbox payment
    const sandhya = srv.catalogStore
      .searchPublicProducts()
      .find((p) => p.variants.some((v) => v.sku === 'CHIN-DIYA-BR-11'))!;
    const variant = sandhya.variants.find((v) => v.sku === 'CHIN-DIYA-BR-11')!;

    const addCartRes = await fetch(`${srv.baseUrl}/api/v1/cart/items`, {
      method: 'POST',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ itemType: 'variant', variantId: variant.id, quantity: 1 }),
    });
    assert.equal(addCartRes.status, 200);

    const quoteRes = await fetch(`${srv.baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        paymentMethod: 'prepaid_upi_card',
        isGiftOrder: false,
        shippingAddress: {
          recipientName: 'Meera Iyer',
          phone: '+919820012345',
          email: 'meera.stage8@chintamani.in',
          line1: '12 Temple Road, Dadar',
          city: 'Mumbai',
          stateCode: 'MH',
          pinCode: '400001',
        },
      }),
    });
    assert.equal(quoteRes.status, 200);
    const quoteJson = (await quoteRes.json()) as {
      data: { quote: { quoteId: string; quoteHash: string } };
    };

    const placeRes = await fetch(`${srv.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        ...SPA_HEADERS,
        Authorization: `Bearer ${customerToken}`,
        'Idempotency-Key': 'stage8-prepaid-order-0001',
      },
      body: JSON.stringify({
        quoteId: quoteJson.data.quote.quoteId,
        quoteHash: quoteJson.data.quote.quoteHash,
        finalityAcknowledged: true,
      }),
    });
    assert.equal(placeRes.status, 201);
    const placeJson = (await placeRes.json()) as {
      data: { order: { orderNumber: string } };
    };
    const orderNumber = placeJson.data.order.orderNumber;

    const captureRes = await fetch(
      `${srv.baseUrl}/api/v1/checkout/orders/${encodeURIComponent(orderNumber)}/sandbox-capture`,
      {
        method: 'POST',
        headers: { ...SPA_HEADERS, Authorization: `Bearer ${customerToken}` },
        body: JSON.stringify({}),
      },
    );
    assert.equal(captureRes.status, 200);

    // 9. Owner Admin marks order Delivered -> schedules Upstash QStash post_delivery_review_invite
    const deliverRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/orders/${encodeURIComponent(orderNumber)}/fulfilment`,
      {
        method: 'PATCH',
        headers: { ...SPA_HEADERS, Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ status: 'delivered' }),
      },
    );
    assert.equal(deliverRes.status, 200);

    const pipeOverviewRes = await fetch(`${srv.baseUrl}/api/v1/admin/pipeline/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(pipeOverviewRes.status, 200);
    const pipeJson = (await pipeOverviewRes.json()) as {
      data: {
        counts: { outboxPublished: number; qstashScheduled: number };
        recentOutbox: Array<{ eventType: string; payloadJson: Record<string, unknown> }>;
        delayedJobs: Array<{ id: string; jobType: string; targetEntityId: string }>;
      };
    };
    assert.ok(pipeJson.data.counts.outboxPublished >= 2);
    assert.ok(pipeJson.data.recentOutbox.some((e) => e.eventType === 'order.confirmed'));
    // Confirm strictly zero-PII in outbox payloads
    assert.ok(!JSON.stringify(pipeJson.data.recentOutbox).includes('meera.stage8@chintamani.in'));

    const reviewJob = pipeJson.data.delayedJobs.find(
      (j) => j.jobType === 'post_delivery_review_invite' && j.targetEntityId === orderNumber,
    );
    assert.ok(reviewJob, 'Expected QStash post_delivery_review_invite job on delivery');

    // 10. QStash callback webhook rejects bad signature (401) and executes valid HMAC signature (200)
    const callbackBodyStr = JSON.stringify({ jobId: reviewJob.id });
    const badSigRes = await fetch(`${srv.baseUrl}/api/v1/webhooks/qstash/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Upstash-Signature': 'deadbeef-invalid-signature',
      },
      body: callbackBodyStr,
    });
    assert.equal(badSigRes.status, 401);

    const validSig = srv.pipeline.signQStashCallbackForDev(Buffer.from(callbackBodyStr, 'utf8'));
    const goodSigRes = await fetch(`${srv.baseUrl}/api/v1/webhooks/qstash/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Upstash-Signature': validSig,
      },
      body: callbackBodyStr,
    });
    assert.equal(goodSigRes.status, 200);
    const goodSigJson = (await goodSigRes.json()) as {
      data: { job: { status: string } };
    };
    assert.equal(goodSigJson.data.job.status, 'dispatched');

    // 11. Owner Admin runs zero-PII DLQ ops drill & replays it
    const drillRes = await fetch(`${srv.baseUrl}/api/v1/admin/pipeline/simulate-dlq`, {
      method: 'POST',
      headers: { ...SPA_HEADERS, Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(drillRes.status, 201);
    const drillJson = (await drillRes.json()) as { data: { message: { id: string } } };

    const replayRes = await fetch(
      `${srv.baseUrl}/api/v1/admin/pipeline/dlq/${encodeURIComponent(drillJson.data.message.id)}/replay`,
      {
        method: 'POST',
        headers: { ...SPA_HEADERS, Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({}),
      },
    );
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as {
      data: { message: { status: string; replayCount: number } };
    };
    assert.equal(replayJson.data.message.status, 'replayed');
    assert.equal(replayJson.data.message.replayCount, 1);
  } finally {
    await srv.close();
  }
});
