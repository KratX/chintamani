import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import {
  QStashReconciliationScheduler,
  SandboxPaymentGateway,
} from '../../src/adapters/payment-gateway.ts';
import { MockSmsProvider } from '../../src/adapters/sms-provider.ts';
import {
  computeReviewAggregate,
  MAX_SUPPORT_PHOTO_BYTES,
  validateUploadedImageBytes,
} from '../../src/domain/support-reviews.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { CommerceStore } from '../../src/services/commerce-store.ts';
import { OrderStore } from '../../src/services/order-store.ts';
import { ShippingStore } from '../../src/services/shipping-store.ts';

// Minimal valid 1x1 PNG binary
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function startTestServer() {
  const authStore = new InMemoryAuthStore();
  const catalogStore = new CatalogStore();
  const commerceStore = new CommerceStore(catalogStore);
  const shippingStore = new ShippingStore();
  const paymentGateway = new SandboxPaymentGateway({
    provider: 'sandbox',
    webhookSecret: 'stage9-test-webhook-secret',
  });
  const smsProvider = new MockSmsProvider(true);
  const qstashScheduler = new QStashReconciliationScheduler();
  const orderStore = new OrderStore({
    catalogStore,
    commerceStore,
    shippingStore,
    paymentGateway,
    qstashScheduler,
    smsProvider,
    quoteSigningSecret: 'stage9-quote-secret-123456',
  });

  const app = createApp({
    authStore,
    catalogStore,
    commerceStore,
    shippingStore,
    orderStore,
    paymentGateway,
    smsProvider,
  });

  return new Promise<{
    baseUrl: string;
    close: () => Promise<void>;
  }>((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

async function registerCustomer(
  baseUrl: string,
  input: { name: string; email: string; password: string },
): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
    body: JSON.stringify(input),
  });
  assert.equal(res.status, 201);
  const json = (await res.json()) as {
    data: { token: string; user: { id: string } };
  };
  return { token: json.data.token, userId: json.data.user.id };
}

async function bootstrapAdminWithMfa(baseUrl: string): Promise<{
  token: string;
  unverifiedToken: string;
}> {
  const bootRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
    body: JSON.stringify({
      email: 'owner@chintamani.in',
      password: 'SacredOwnerPassword#2026!',
      name: 'Chintamani Custodian',
    }),
  });
  assert.equal(bootRes.status, 201);
  const bootJson = (await bootRes.json()) as {
    data: { token: string; mfaSetup: { secretBase32: string } };
  };

  // Second login session that has NOT yet completed MFA for negative-test coverage
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
    body: JSON.stringify({
      email: 'owner@chintamani.in',
      password: 'SacredOwnerPassword#2026!',
    }),
  });
  assert.equal(loginRes.status, 200);
  const loginJson = (await loginRes.json()) as { data: { token: string } };

  const totpCode = generateTotpCode(bootJson.data.mfaSetup.secretBase32);
  const verifyRes = await fetch(`${baseUrl}/api/v1/auth/admin/mfa/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CHINTAMANI-SPA',
      Authorization: `Bearer ${bootJson.data.token}`,
    },
    body: JSON.stringify({ totpCode }),
  });
  assert.equal(verifyRes.status, 200);

  return { token: bootJson.data.token, unverifiedToken: loginJson.data.token };
}

async function placeConfirmedPrepaidOrder(
  baseUrl: string,
  customerToken: string,
  sku = 'CHIN-DIYA-BR-11',
): Promise<string> {
  const addRes = await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CHINTAMANI-SPA',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({ itemType: 'variant', sku, quantity: 1 }),
  });
  assert.equal(addRes.status, 200);

  const shippingAddress = {
    recipientName: 'Meera Kulkarni',
    phone: '+919820112233',
    email: 'meera@example.com',
    line1: '14 Lotus Courtyard, Dadar West',
    city: 'Mumbai',
    stateCode: 'MH',
    pinCode: '400001',
  };

  const quoteRes = await fetch(`${baseUrl}/api/v1/checkout/quote`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CHINTAMANI-SPA',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({
      shippingAddress,
      paymentMethod: 'prepaid_upi_card',
      isGiftOrder: false,
    }),
  });
  assert.equal(quoteRes.status, 200);
  const quoteJson = (await quoteRes.json()) as {
    data: { quote: { quoteId: string; quoteHash: string } };
  };

  const orderRes = await fetch(`${baseUrl}/api/v1/checkout/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CHINTAMANI-SPA',
      'Idempotency-Key': `stage9-ord-${Date.now()}-${Math.random()}`,
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({
      quoteId: quoteJson.data.quote.quoteId,
      quoteHash: quoteJson.data.quote.quoteHash,
      finalityAcknowledged: true,
    }),
  });
  assert.equal(orderRes.status, 201);
  const orderJson = (await orderRes.json()) as {
    data: { order: { orderNumber: string } };
  };

  const captureRes = await fetch(
    `${baseUrl}/api/v1/checkout/orders/${encodeURIComponent(orderJson.data.order.orderNumber)}/sandbox-capture`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({}),
    },
  );
  assert.equal(captureRes.status, 200);
  return orderJson.data.order.orderNumber;
}

test('Stage 9 Domain: validateUploadedImageBytes verifies JPEG/PNG/WebP magic bytes and blocks SVG/HTML/oversized uploads', () => {
  const validPng = Buffer.from(VALID_PNG_BASE64, 'base64');
  assert.deepEqual(
    validateUploadedImageBytes({ declaredMimeType: 'image/png', buffer: validPng }),
    { valid: true, detectedMime: 'image/png', extension: 'png' },
  );

  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.deepEqual(
    validateUploadedImageBytes({ declaredMimeType: 'image/jpeg', buffer: validJpeg }),
    { valid: true, detectedMime: 'image/jpeg', extension: 'jpg' },
  );

  const validWebp = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP', 'ascii'),
  ]);
  assert.deepEqual(
    validateUploadedImageBytes({ declaredMimeType: 'image/webp', buffer: validWebp }),
    { valid: true, detectedMime: 'image/webp', extension: 'webp' },
  );

  // SVG MIME rejected
  assert.equal(
    validateUploadedImageBytes({
      declaredMimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    }).valid,
    false,
  );

  // SVG disguised as image/png rejected
  assert.equal(
    validateUploadedImageBytes({
      declaredMimeType: 'image/png',
      buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
    }).valid,
    false,
  );

  // Mismatched header (PNG bytes declared as JPEG) rejected
  assert.equal(
    validateUploadedImageBytes({
      declaredMimeType: 'image/jpeg',
      buffer: validPng,
    }).valid,
    false,
  );

  // Empty buffer rejected
  assert.equal(
    validateUploadedImageBytes({
      declaredMimeType: 'image/png',
      buffer: Buffer.alloc(0),
    }).valid,
    false,
  );

  // Oversized buffer (> 5 MB) rejected
  const oversized = Buffer.alloc(MAX_SUPPORT_PHOTO_BYTES + 16);
  validPng.copy(oversized, 0);
  assert.equal(
    validateUploadedImageBytes({
      declaredMimeType: 'image/png',
      buffer: oversized,
    }).valid,
    false,
  );
});

test('Stage 9 Domain: computeReviewAggregate returns null average on zero approved reviews and excludes pending/rejected', () => {
  const empty = computeReviewAggregate([]);
  assert.equal(empty.totalApproved, 0);
  assert.equal(empty.averageRating, null);
  assert.deepEqual(empty.distribution, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

  const mixed = computeReviewAggregate([
    { rating: 5, status: 'approved' },
    { rating: 4, status: 'approved' },
    { rating: 1, status: 'pending_moderation' },
    { rating: 1, status: 'rejected' },
  ]);
  assert.equal(mixed.totalApproved, 2);
  assert.equal(mixed.averageRating, 4.5);
  assert.deepEqual(mixed.distribution, { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 });
});

test('Stage 9 HTTP: Support ticket anti-IDOR, magic-byte private photo vault, zero internal-note leakage & 1-click ₹0 replacement order', async () => {
  const ctx = await startTestServer();
  try {
    const customerA = await registerCustomer(ctx.baseUrl, {
      name: 'Meera Kulkarni',
      email: 'meera.stage9@example.com',
      password: 'MeeraPassword#2026',
    });
    const customerB = await registerCustomer(ctx.baseUrl, {
      name: 'Rohan Deshmukh',
      email: 'rohan.stage9@example.com',
      password: 'RohanPassword#2026',
    });
    const admin = await bootstrapAdminWithMfa(ctx.baseUrl);

    const orderNumber = await placeConfirmedPrepaidOrder(ctx.baseUrl, customerA.token);

    // 1. Customer B cannot open a ticket linked to Customer A's order
    const spoofedTicketRes = await fetch(`${ctx.baseUrl}/api/v1/account/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${customerB.token}`,
      },
      body: JSON.stringify({
        orderNumber,
        category: 'transit_damage',
        subject: 'Trying to reference another customer order',
        message: 'Should be rejected by ownership check.',
      }),
    });
    assert.equal(spoofedTicketRes.status, 403);

    // 2. Customer A opens valid transit_damage ticket linked to their order
    const createTicketRes = await fetch(`${ctx.baseUrl}/api/v1/account/support/tickets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${customerA.token}`,
      },
      body: JSON.stringify({
        orderNumber,
        category: 'transit_damage',
        subject: 'Sandhya diya base arrived dented',
        message: 'Outer box was crushed on arrival. Attaching photo of the dented base.',
      }),
    });
    assert.equal(createTicketRes.status, 201);
    const createdTicket = (
      (await createTicketRes.json()) as {
        data: { ticket: { ticketNumber: string; priority: string } };
      }
    ).data.ticket;
    assert.equal(createdTicket.priority, 'high');

    // 3. Disguised SVG photo upload is rejected (400)
    const badPhotoRes = await fetch(
      `${ctx.baseUrl}/api/v1/account/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}/attachments`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${customerA.token}`,
        },
        body: JSON.stringify({
          filename: 'evil.png',
          mimeType: 'image/png',
          base64Data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString(
            'base64',
          ),
        }),
      },
    );
    assert.equal(badPhotoRes.status, 400);

    // 4. Valid 1x1 PNG photo upload succeeds (201)
    const goodPhotoRes = await fetch(
      `${ctx.baseUrl}/api/v1/account/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}/attachments`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${customerA.token}`,
        },
        body: JSON.stringify({
          filename: 'damage-photo.png',
          mimeType: 'image/png',
          base64Data: VALID_PNG_BASE64,
        }),
      },
    );
    assert.equal(goodPhotoRes.status, 201);
    const uploadedAtt = (
      (await goodPhotoRes.json()) as {
        data: { attachment: { id: string; contentPath: string; storageObjectKey: string } };
      }
    ).data.attachment;
    assert.ok(uploadedAtt.storageObjectKey.startsWith(`support/${createdTicket.ticketNumber}/`));

    // 5. Anti-IDOR: Customer B cannot read Customer A's ticket or private photo bytes
    const idorTicketRes = await fetch(
      `${ctx.baseUrl}/api/v1/account/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}`,
      {
        headers: {
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${customerB.token}`,
        },
      },
    );
    assert.equal(idorTicketRes.status, 403);

    const idorPhotoRes = await fetch(`${ctx.baseUrl}${uploadedAtt.contentPath}`, {
      headers: {
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${customerB.token}`,
      },
    });
    assert.equal(idorPhotoRes.status, 403);

    // 6. Admin routes enforce MFA verification
    const unverifiedAdminRes = await fetch(`${ctx.baseUrl}/api/v1/admin/support/tickets`, {
      headers: {
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.unverifiedToken}`,
      },
    });
    assert.equal(unverifiedAdminRes.status, 403);

    // 7. MFA-verified Owner Admin can read private photo with nosniff & private no-store headers
    const adminPhotoRes = await fetch(`${ctx.baseUrl}${uploadedAtt.contentPath}`, {
      headers: {
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.token}`,
      },
    });
    assert.equal(adminPhotoRes.status, 200);
    assert.equal(adminPhotoRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(adminPhotoRes.headers.get('cache-control') ?? '', /private.*no-store/i);

    // 8. Owner Admin adds an Internal-Only Note + a Public Reply
    const secretInternalPhrase = 'INTERNAL-COURIER-CLAIM-9941-DO-NOT-DISCLOSE';
    const internalRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          body: `${secretInternalPhrase}: file courier insurance claim.`,
          isInternal: true,
        }),
      },
    );
    assert.equal(internalRes.status, 200);

    const publicReplyRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          body: 'Namaste Meera ji, we have reviewed your photo and are preparing a replacement.',
          isInternal: false,
        }),
      },
    );
    assert.equal(publicReplyRes.status, 200);

    // 9. ZERO INTERNAL-NOTE LEAKAGE: Customer A sees public reply and NEVER sees internal note
    const custTicketRes = await fetch(
      `${ctx.baseUrl}/api/v1/account/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}`,
      {
        headers: {
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${customerA.token}`,
        },
      },
    );
    assert.equal(custTicketRes.status, 200);
    const custTicketRaw = await custTicketRes.text();
    assert.equal(custTicketRaw.includes(secretInternalPhrase), false);
    assert.equal(custTicketRaw.includes('preparing a replacement'), true);

    // 10. 1-Click Linked ₹0 Replacement Order from support ticket
    const replaceRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/support/tickets/${encodeURIComponent(createdTicket.ticketNumber)}/replacement-order`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          reason: 'Confirmed transit dent from evidence photo — shipping complimentary replacement.',
        }),
      },
    );
    assert.equal(replaceRes.status, 201);
    const replaceJson = (await replaceRes.json()) as {
      data: {
        ticket: { status: string; replacementOrderNumber: string };
        replacementOrder: { orderNumber: string; payableMinor: number; parentOrderNumber: string };
      };
    };
    assert.equal(replaceJson.data.replacementOrder.payableMinor, 0);
    assert.equal(replaceJson.data.replacementOrder.parentOrderNumber, orderNumber);
    assert.equal(replaceJson.data.ticket.status, 'resolved');
    assert.equal(
      replaceJson.data.ticket.replacementOrderNumber,
      replaceJson.data.replacementOrder.orderNumber,
    );
  } finally {
    await ctx.close();
  }
});

test('Stage 9 HTTP: Verified-purchase reviews enforce delivered-order gating, moderation approval, helpful voting, and zero synthetic ratings', async () => {
  const ctx = await startTestServer();
  try {
    const productSlug = 'hand-cast-sandhya-brass-diya';
    const buyer = await registerCustomer(ctx.baseUrl, {
      name: 'Ananya Joshi',
      email: 'ananya.reviews@example.com',
      password: 'AnanyaPassword#2026',
    });
    const nonBuyer = await registerCustomer(ctx.baseUrl, {
      name: 'Vikram Rao',
      email: 'vikram.reviews@example.com',
      password: 'VikramPassword#2026',
    });
    const admin = await bootstrapAdminWithMfa(ctx.baseUrl);

    // 1. Honest zero-review empty state on fresh product
    const initialRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      headers: { 'X-Requested-With': 'CHINTAMANI-SPA' },
    });
    assert.equal(initialRes.status, 200);
    const initialJson = (await initialRes.json()) as {
      data: { summary: { totalApproved: number; averageRating: number | null }; reviews: unknown[] };
    };
    assert.equal(initialJson.data.summary.totalApproved, 0);
    assert.equal(initialJson.data.summary.averageRating, null);
    assert.equal(initialJson.data.reviews.length, 0);

    // 2. Non-buyer rejected (403)
    const nonBuyerReviewRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${nonBuyer.token}`,
      },
      body: JSON.stringify({
        rating: 5,
        title: 'Fake review attempt',
        body: 'Attempting to post a review without buying the product.',
      }),
    });
    assert.equal(nonBuyerReviewRes.status, 403);

    // 3. Buyer places confirmed order (NOT yet delivered) -> review still rejected (403)
    const orderNumber = await placeConfirmedPrepaidOrder(ctx.baseUrl, buyer.token);
    const preDeliveryReviewRes = await fetch(
      `${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${buyer.token}`,
        },
        body: JSON.stringify({
          orderNumber,
          rating: 5,
          title: 'Too early before delivery',
          body: 'Order has not been delivered yet so this must be rejected.',
        }),
      },
    );
    assert.equal(preDeliveryReviewRes.status, 403);

    // 4. Owner Admin marks order as delivered
    const deliverRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/orders/${encodeURIComponent(orderNumber)}/fulfilment`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          status: 'delivered',
          reason: 'Delivered by courier partner.',
        }),
      },
    );
    assert.equal(deliverRes.status, 200);

    // 5. Buyer now sees eligibleOrder and submits 5-star review (lands in pending_moderation)
    const submitRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${buyer.token}`,
      },
      body: JSON.stringify({
        orderNumber,
        rating: 5,
        title: 'Heirloom weight and warm antique finish',
        body: 'Arrived in thoughtful cloth-lined packaging. Holds oil cleanly for evening aarti.',
      }),
    });
    assert.equal(submitRes.status, 201);
    const createdReview = (
      (await submitRes.json()) as {
        data: { review: { id: string; status: string; verifiedPurchase: boolean } };
      }
    ).data.review;
    assert.equal(createdReview.status, 'pending_moderation');
    assert.equal(createdReview.verifiedPurchase, true);

    // 6. Duplicate review for same order/product rejected (409)
    const dupRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${buyer.token}`,
      },
      body: JSON.stringify({
        orderNumber,
        rating: 4,
        title: 'Duplicate review',
        body: 'Should be blocked by unique (userId, productId, orderId) rule.',
      }),
    });
    assert.equal(dupRes.status, 409);

    // 7. Pending review stays hidden from public PDP until approved
    const pendingPublicRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      headers: { 'X-Requested-With': 'CHINTAMANI-SPA' },
    });
    const pendingPublicJson = (await pendingPublicRes.json()) as {
      data: { summary: { totalApproved: number; averageRating: number | null } };
    };
    assert.equal(pendingPublicJson.data.summary.totalApproved, 0);
    assert.equal(pendingPublicJson.data.summary.averageRating, null);

    // 8. Owner Admin approves review -> appears publicly with 5.0 average
    const approveRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/reviews/${encodeURIComponent(createdReview.id)}/moderate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          decision: 'approved',
          reason: 'Verified delivered order and genuine craft review.',
        }),
      },
    );
    assert.equal(approveRes.status, 200);

    const livePublicRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      headers: { 'X-Requested-With': 'CHINTAMANI-SPA' },
    });
    const livePublicJson = (await livePublicRes.json()) as {
      data: {
        summary: { totalApproved: number; averageRating: number | null; distribution: Record<number, number> };
        reviews: Array<{ id: string; helpfulCount: number; orderNumber: string }>;
      };
    };
    assert.equal(livePublicJson.data.summary.totalApproved, 1);
    assert.equal(livePublicJson.data.summary.averageRating, 5);
    assert.equal(livePublicJson.data.summary.distribution[5], 1);
    assert.equal(livePublicJson.data.reviews[0]?.orderNumber, orderNumber);

    // 9. Helpful vote toggle increments and decrements cleanly
    const voteOnRes = await fetch(
      `${ctx.baseUrl}/api/v1/reviews/${encodeURIComponent(createdReview.id)}/helpful`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${nonBuyer.token}`,
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(voteOnRes.status, 200);
    const voteOnJson = (await voteOnRes.json()) as {
      data: { review: { helpfulCount: number; viewerVotedHelpful: boolean } };
    };
    assert.equal(voteOnJson.data.review.helpfulCount, 1);
    assert.equal(voteOnJson.data.review.viewerVotedHelpful, true);

    const voteOffRes = await fetch(
      `${ctx.baseUrl}/api/v1/reviews/${encodeURIComponent(createdReview.id)}/helpful`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${nonBuyer.token}`,
        },
        body: JSON.stringify({}),
      },
    );
    assert.equal(voteOffRes.status, 200);
    const voteOffJson = (await voteOffRes.json()) as {
      data: { review: { helpfulCount: number; viewerVotedHelpful: boolean } };
    };
    assert.equal(voteOffJson.data.review.helpfulCount, 0);
    assert.equal(voteOffJson.data.review.viewerVotedHelpful, false);

    // 10. Rejecting review hides it again from public PDP
    const rejectRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/reviews/${encodeURIComponent(createdReview.id)}/moderate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          decision: 'rejected',
          reason: 'Re-moderated and withheld for audit test.',
        }),
      },
    );
    assert.equal(rejectRes.status, 200);

    const afterRejectRes = await fetch(`${ctx.baseUrl}/api/v1/products/${productSlug}/reviews`, {
      headers: { 'X-Requested-With': 'CHINTAMANI-SPA' },
    });
    const afterRejectJson = (await afterRejectRes.json()) as {
      data: { summary: { totalApproved: number; averageRating: number | null } };
    };
    assert.equal(afterRejectJson.data.summary.totalApproved, 0);
    assert.equal(afterRejectJson.data.summary.averageRating, null);
  } finally {
    await ctx.close();
  }
});
