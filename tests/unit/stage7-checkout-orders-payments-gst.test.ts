import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import {
  QStashReconciliationScheduler,
  SandboxPaymentGateway,
} from '../../src/adapters/payment-gateway.ts';
import { MockSmsProvider } from '../../src/adapters/sms-provider.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { CommerceStore } from '../../src/services/commerce-store.ts';
import { OrderStore } from '../../src/services/order-store.ts';
import { ShippingStore } from '../../src/services/shipping-store.ts';

function startTestServer(options: {
  paymentGateway?: SandboxPaymentGateway;
  orderStore?: OrderStore;
  commerceStore?: CommerceStore;
  catalogStore?: CatalogStore;
  shippingStore?: ShippingStore;
} = {}) {
  const authStore = new InMemoryAuthStore();
  const catalogStore = options.catalogStore ?? new CatalogStore();
  const commerceStore = options.commerceStore ?? new CommerceStore(catalogStore);
  const shippingStore = options.shippingStore ?? new ShippingStore();
  const paymentGateway =
    options.paymentGateway ??
    new SandboxPaymentGateway({ provider: 'sandbox', webhookSecret: 'test-webhook-secret-999' });
  const smsProvider = new MockSmsProvider(true);
  const qstashScheduler = new QStashReconciliationScheduler();
  const orderStore =
    options.orderStore ??
    new OrderStore({
      catalogStore,
      commerceStore,
      shippingStore,
      paymentGateway,
      qstashScheduler,
      smsProvider,
      quoteSigningSecret: 'test-quote-signing-secret-123456',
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
    paymentGateway: SandboxPaymentGateway;
    orderStore: OrderStore;
    commerceStore: CommerceStore;
    catalogStore: CatalogStore;
  }>((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(() => done())),
        paymentGateway,
        orderStore,
        commerceStore,
        catalogStore,
      });
    });
  });
}

async function bootstrapAdminWithMfa(baseUrl: string): Promise<string> {
  const bootRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
    body: JSON.stringify({
      email: 'owner@chintamani.in',
      password: 'SacredOwnerPassword#2026!',
      name: 'Chintamani Owner',
    }),
  });
  assert.equal(bootRes.status, 201);
  const bootJson = (await bootRes.json()) as {
    data: { token: string; mfaSetup: { secretBase32: string } };
  };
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
  return bootJson.data.token;
}

test('Stage 7: Hashed quote tampering rejection, finality acknowledgement, idempotent order placement, raw-body HMAC webhook, Gift Slip PDF & ownership isolation', async () => {
  const ctx = await startTestServer();
  try {
    // 1. Add Sandhya Diya to guest cart
    const addRes = await fetch(`${ctx.baseUrl}/api/v1/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({
        itemType: 'variant',
        sku: 'CHIN-DIYA-BR-11',
        quantity: 2,
      }),
    });
    assert.equal(addRes.status, 200);
    const addJson = (await addRes.json()) as { data: { guestToken: string } };
    const guestToken = addJson.data.guestToken;
    assert.ok(guestToken);

    const shippingAddress = {
      recipientName: 'Meera Kulkarni',
      phone: '+919820112233',
      email: 'meera@example.com',
      line1: '14 Lotus Courtyard, Dadar West',
      city: 'Mumbai',
      stateCode: 'MH',
      pinCode: '400001',
    };

    // 2. Gift orders must reject COD
    const giftCodRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
      },
      body: JSON.stringify({
        shippingAddress,
        paymentMethod: 'cod',
        isGiftOrder: true,
        giftNote: {
          recipientName: 'Aarav',
          senderName: 'Meera',
          message: 'Shubh Griha Pravesh!',
        },
      }),
    });
    assert.equal(giftCodRes.status, 400);

    // 3. Create valid Prepaid Gift quote
    const quoteRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
      },
      body: JSON.stringify({
        shippingAddress,
        paymentMethod: 'prepaid_upi_card',
        isGiftOrder: true,
        giftNote: {
          recipientName: 'Aarav',
          senderName: 'Meera',
          message: 'Shubh Griha Pravesh!',
        },
      }),
    });
    assert.equal(quoteRes.status, 200);
    const quoteJson = (await quoteRes.json()) as {
      data: { quote: { quoteId: string; quoteHash: string; gstSummary: { grandTotalMinor: number } } };
    };
    const quote = quoteJson.data.quote;
    assert.ok(quote.quoteHash.length >= 64);

    // 4. Reject order without finality acknowledgement
    const noFinalityRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-order-1',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        finalityAcknowledged: false,
      }),
    });
    assert.equal(noFinalityRes.status, 400);

    // 5. Reject tampered quote hash
    const tamperedRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-order-tampered',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: '0'.repeat(64),
        finalityAcknowledged: true,
      }),
    });
    assert.equal(tamperedRes.status, 409);

    // 6. Place prepaid order with valid Idempotency-Key
    const placeRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-order-1',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        finalityAcknowledged: true,
      }),
    });
    assert.equal(placeRes.status, 201);
    const placeJson = (await placeRes.json()) as {
      data: {
        order: {
          orderNumber: string;
          status: string;
          payableMinor: number;
          paymentAttempt: { providerOrderId: string };
        };
        guestOrderAccessToken: string;
        idempotentReplay: boolean;
      };
    };
    assert.equal(placeJson.data.idempotentReplay, false);
    assert.equal(placeJson.data.order.status, 'payment_pending');
    const orderNumber = placeJson.data.order.orderNumber;
    const providerOrderId = placeJson.data.order.paymentAttempt.providerOrderId;
    const guestOrderToken = placeJson.data.guestOrderAccessToken;

    // 7. Replaying exact same Idempotency-Key returns same order without double-charging
    const replayRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-order-1',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        finalityAcknowledged: true,
      }),
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as {
      data: { order: { orderNumber: string }; idempotentReplay: boolean };
    };
    assert.equal(replayJson.data.idempotentReplay, true);
    assert.equal(replayJson.data.order.orderNumber, orderNumber);

    // 8. Raw-body HMAC webhook rejects forged signature
    const webhookPayload = JSON.stringify({
      eventId: 'evt_capture_001',
      eventType: 'payment.captured',
      providerOrderId,
      providerPaymentId: 'pay_upi_001',
      amountMinor: placeJson.data.order.payableMinor,
    });
    const badSigRes = await fetch(`${ctx.baseUrl}/api/v1/webhooks/payments/sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': 'deadbeef'.repeat(8),
      },
      body: webhookPayload,
    });
    assert.equal(badSigRes.status, 401);

    // 9. Valid raw-body HMAC webhook confirms order & issues sequential invoice
    const validSig = ctx.paymentGateway.signWebhookPayloadForDev(Buffer.from(webhookPayload, 'utf8'));
    const okSigRes = await fetch(`${ctx.baseUrl}/api/v1/webhooks/payments/sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': validSig,
      },
      body: webhookPayload,
    });
    assert.equal(okSigRes.status, 200);
    const okSigJson = (await okSigRes.json()) as { data: { outcome: string; deduplicated: boolean } };
    assert.equal(okSigJson.data.deduplicated, false);

    // Duplicate webhook eventId is idempotently ignored
    const dupSigRes = await fetch(`${ctx.baseUrl}/api/v1/webhooks/payments/sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': validSig,
      },
      body: webhookPayload,
    });
    assert.equal(dupSigRes.status, 200);
    const dupSigJson = (await dupSigRes.json()) as { data: { deduplicated: boolean } };
    assert.equal(dupSigJson.data.deduplicated, true);

    // 10. Ownership isolation: unauthenticated request without guestOrderToken cannot download PDF
    const unauthPdfRes = await fetch(
      `${ctx.baseUrl}/api/v1/orders/${orderNumber}/documents/invoice`,
    );
    assert.equal(unauthPdfRes.status, 403);

    // 11. Authorized download of Invoice PDF & Price-Free Gift Packing Slip PDF
    const invoicePdfRes = await fetch(
      `${ctx.baseUrl}/api/v1/orders/${orderNumber}/documents/invoice`,
      { headers: { 'X-Order-Access-Token': guestOrderToken } },
    );
    assert.equal(invoicePdfRes.status, 200);
    assert.equal(invoicePdfRes.headers.get('content-type'), 'application/pdf');
    const invoiceText = Buffer.from(await invoicePdfRes.arrayBuffer()).toString('latin1');
    assert.ok(invoiceText.startsWith('%PDF-1.4'));
    assert.ok(invoiceText.includes(orderNumber));

    const giftSlipRes = await fetch(
      `${ctx.baseUrl}/api/v1/orders/${orderNumber}/documents/gift_slip`,
      { headers: { 'X-Order-Access-Token': guestOrderToken } },
    );
    assert.equal(giftSlipRes.status, 200);
    const giftSlipText = Buffer.from(await giftSlipRes.arrayBuffer()).toString('latin1');
    assert.ok(giftSlipText.startsWith('%PDF-1.4'));
    assert.ok(giftSlipText.includes('Shubh Griha Pravesh!'));
    assert.ok(giftSlipText.includes('GIFT PACKING SLIP'));
    assert.ok(giftSlipText.includes('Price-Free Gift Enclosure'));
    assert.ok(!giftSlipText.includes('INR '));
  } finally {
    await ctx.close();
  }
});

test('Stage 7: COD Per-Order OTP, Admin RTO QC Restock, Repeat-RTO Suppression, Linked ₹0 Replacement & Gated GST Tax Invoice + Credit Note', async () => {
  const ctx = await startTestServer();
  try {
    const adminToken = await bootstrapAdminWithMfa(ctx.baseUrl);

    // 1. Add item to guest cart and create COD quote
    const addRes = await fetch(`${ctx.baseUrl}/api/v1/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({ itemType: 'variant', sku: 'CHIN-DIYA-BR-11', quantity: 1 }),
    });
    const guestToken = ((await addRes.json()) as { data: { guestToken: string } }).data.guestToken;

    const codPhone = '+919811223344';
    const quoteRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
      },
      body: JSON.stringify({
        shippingAddress: {
          recipientName: 'Rohan Sharma',
          phone: codPhone,
          line1: '21 Civil Lines',
          city: 'Varanasi',
          stateCode: 'UP',
          pinCode: '221001',
        },
        paymentMethod: 'cod',
        isGiftOrder: false,
      }),
    });
    assert.equal(quoteRes.status, 200);
    const quote = ((await quoteRes.json()) as {
      data: { quote: { quoteId: string; quoteHash: string } };
    }).data.quote;

    // 2. Placing COD without per-order OTP must fail
    const noOtpRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-cod-no-otp',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        finalityAcknowledged: true,
      }),
    });
    assert.equal(noOtpRes.status, 400);

    // 3. Request & Verify COD OTP, then place COD order
    const reqOtpRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/cod-otp/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
      },
      body: JSON.stringify({ quoteId: quote.quoteId }),
    });
    assert.equal(reqOtpRes.status, 200);
    const otpCode = ((await reqOtpRes.json()) as { data: { devPreviewOtp: string } }).data
      .devPreviewOtp;
    assert.match(otpCode, /^\d{6}$/);

    const verOtpRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/cod-otp/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
      },
      body: JSON.stringify({ quoteId: quote.quoteId, otpCode }),
    });
    assert.equal(verOtpRes.status, 200);

    const placeCodRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-cod-verified-1',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        finalityAcknowledged: true,
      }),
    });
    assert.equal(placeCodRes.status, 201);
    const codOrderNumber = ((await placeCodRes.json()) as {
      data: { order: { orderNumber: string; status: string } };
    }).data.order.orderNumber;

    // 4. Linked ₹0 Replacement Order
    const replRes = await fetch(`${ctx.baseUrl}/api/v1/admin/orders/${codOrderNumber}/replacement`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'Transit dent verified via support photos' }),
    });
    assert.equal(replRes.status, 201);
    const replJson = (await replRes.json()) as {
      data: { order: { parentOrderNumber: string; payableMinor: number } };
    };
    assert.equal(replJson.data.order.parentOrderNumber, codOrderNumber);
    assert.equal(replJson.data.order.payableMinor, 0);

    // 5. RTO lifecycle: Initiate -> Receive QC Pending -> QC Restock
    const unitBeforeRto = ctx.commerceStore
      .getInventoryOverview()
      .units.find((b) => b.sku === 'CHIN-DIYA-BR-11');
    assert.ok(unitBeforeRto);
    const onHandBeforeRto = unitBeforeRto.onHand;

    const initRtoRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cod-rto/${codOrderNumber}/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'Refused at doorstep' }),
    });
    assert.equal(initRtoRes.status, 200);

    const recvRtoRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cod-rto/${codOrderNumber}/receive`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
    });
    assert.equal(recvRtoRes.status, 200);

    const qcRtoRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cod-rto/${codOrderNumber}/qc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ outcome: 'restock', qcNotes: 'Intact seal verified' }),
    });
    assert.equal(qcRtoRes.status, 200);

    const unitAfterRto = ctx.commerceStore
      .getInventoryOverview()
      .units.find((b) => b.sku === 'CHIN-DIYA-BR-11');
    assert.equal(unitAfterRto?.onHand, onHandBeforeRto + 1);

    // 6. Suppress phone COD and verify COD quote is blocked
    const supRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cod-rto/suppressions`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        phone: codPhone,
        suppressed: true,
        reason: 'Repeat RTO block',
      }),
    });
    assert.equal(supRes.status, 200);

    const addRes2 = await fetch(`${ctx.baseUrl}/api/v1/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({ itemType: 'variant', sku: 'CHIN-DIYA-BR-11', quantity: 1 }),
    });
    const guestToken2 = ((await addRes2.json()) as { data: { guestToken: string } }).data.guestToken;
    const blockedCodRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken2,
      },
      body: JSON.stringify({
        shippingAddress: {
          recipientName: 'Rohan Sharma',
          phone: codPhone,
          line1: '21 Civil Lines',
          city: 'Varanasi',
          stateCode: 'UP',
          pinCode: '221001',
        },
        paymentMethod: 'cod',
        isGiftOrder: false,
      }),
    });
    assert.equal(blockedCodRes.status, 400);

    // 7. GST Gating: cannot enable GST without GSTIN + accountant sign-off
    const badGstRes = await fetch(`${ctx.baseUrl}/api/v1/admin/gst/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ gstEnabled: true, accountantSignOffConfirmed: false }),
    });
    assert.equal(badGstRes.status, 400);

    // Enable GST with valid GSTIN + accountant sign-off
    const okGstRes = await fetch(`${ctx.baseUrl}/api/v1/admin/gst/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        gstEnabled: true,
        gstin: '27ABCDE1234F1Z5',
        sellerStateCode: '27',
        accountantSignOffConfirmed: true,
      }),
    });
    assert.equal(okGstRes.status, 200);

    // Issue sequential Credit Note for the COD order and download PDF
    const cnRes = await fetch(`${ctx.baseUrl}/api/v1/admin/gst/orders/${codOrderNumber}/credit-note`, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${adminToken}`,
      },
    });
    assert.equal(cnRes.status, 201);
    const cnPdfRes = await fetch(
      `${ctx.baseUrl}/api/v1/orders/${codOrderNumber}/documents/credit_note`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.equal(cnPdfRes.status, 200);
    const cnPdfText = Buffer.from(await cnPdfRes.arrayBuffer()).toString('latin1');
    assert.ok(cnPdfText.startsWith('%PDF-1.4'));
  } finally {
    await ctx.close();
  }
});

test('Stage 7: Expired prepaid quote receiving late UPI capture routes to Late-Success Reconciliation Exception Queue and resolves cleanly', async () => {
  const ctx = await startTestServer();
  try {
    const adminToken = await bootstrapAdminWithMfa(ctx.baseUrl);

    // Create a prepaid order
    const addRes = await fetch(`${ctx.baseUrl}/api/v1/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
      body: JSON.stringify({ itemType: 'variant', sku: 'CHIN-DIYA-BR-11', quantity: 1 }),
    });
    const guestToken = ((await addRes.json()) as { data: { guestToken: string } }).data.guestToken;

    const quoteRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
      },
      body: JSON.stringify({
        shippingAddress: {
          recipientName: 'Vikram Iyer',
          phone: '+919900112233',
          line1: '88 Indiranagar 100ft Rd',
          city: 'Bengaluru',
          stateCode: 'KA',
          pinCode: '560001',
        },
        paymentMethod: 'prepaid_upi_card',
        isGiftOrder: false,
      }),
    });
    const quote = ((await quoteRes.json()) as {
      data: { quote: { quoteId: string; quoteHash: string } };
    }).data.quote;

    const placeRes = await fetch(`${ctx.baseUrl}/api/v1/checkout/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        'X-Guest-Cart-Token': guestToken,
        'Idempotency-Key': 'idem-late-upi-1',
      },
      body: JSON.stringify({
        quoteId: quote.quoteId,
        quoteHash: quote.quoteHash,
        finalityAcknowledged: true,
      }),
    });
    const placed = ((await placeRes.json()) as {
      data: {
        order: {
          orderNumber: string;
          payableMinor: number;
          paymentAttempt: { providerOrderId: string };
        };
      };
    }).data.order;

    // Advance time past 15-minute reservation expiry and run UPI reconciliation sweep
    const futureNow = new Date(Date.now() + 16 * 60 * 1000);
    const sweep = await ctx.orderStore.runUpiReconciliationAndExpirySweep(futureNow);
    assert.equal(sweep.expiredCount, 1);

    // Late UPI capture arrives via signed webhook AFTER expiry
    const latePayload = JSON.stringify({
      eventId: 'evt_late_upi_999',
      eventType: 'payment.captured',
      providerOrderId: placed.paymentAttempt.providerOrderId,
      providerPaymentId: 'pay_upi_late_999',
      amountMinor: placed.payableMinor,
    });
    const lateSig = ctx.paymentGateway.signWebhookPayloadForDev(Buffer.from(latePayload, 'utf8'));
    const lateRes = await fetch(`${ctx.baseUrl}/api/v1/webhooks/payments/sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': lateSig,
      },
      body: latePayload,
    });
    assert.equal(lateRes.status, 200);
    const lateJson = (await lateRes.json()) as { data: { outcome: string } };
    assert.equal(lateJson.data.outcome, 'routed_to_late_success_exception_queue');

    // Admin inspects payments overview & resolves exception via refund_customer
    const overviewRes = await fetch(`${ctx.baseUrl}/api/v1/admin/payments/overview`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.status, 200);
    const overview = ((await overviewRes.json()) as {
      data: { exceptions: Array<{ id: string; status: string; orderNumber: string }> };
    }).data;
    assert.equal(overview.exceptions.length, 1);
    assert.equal(overview.exceptions[0].status, 'open');

    const resolveRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/payments/exceptions/${overview.exceptions[0].id}/resolve`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          action: 'refund_customer',
          notes: 'Refunded late UPI capture after hold expiry',
        }),
      },
    );
    assert.equal(resolveRes.status, 200);
    const resolved = ((await resolveRes.json()) as {
      data: { exception: { status: string } };
    }).data.exception;
    assert.equal(resolved.status, 'refunded');
  } finally {
    await ctx.close();
  }
});
