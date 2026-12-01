import { ApiClientError } from './auth-client.ts';
import type {
  CheckoutAddressInput,
  CheckoutQuoteDto,
  CodRtoRecordDto,
  CodSuppressedPhoneDto,
  GiftNoteInput,
  GstStoreProfileDto,
  LateSuccessExceptionDto,
  OrderDocumentRecord,
  OrderDto,
  PaymentAttemptDto,
  WebhookEventRecord,
} from '../services/order-store.ts';
import type {
  PaymentProviderName,
  ScheduledReconciliationJob,
} from '../adapters/payment-gateway.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: Record<string, unknown> };
}

async function requestOrderApi<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    guestCartToken?: string | null;
    guestOrderToken?: string | null;
    idempotencyKey?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.guestCartToken) {
    headers['X-Guest-Cart-Token'] = options.guestCartToken;
  }
  if (options.guestOrderToken) {
    headers['X-Order-Access-Token'] = options.guestOrderToken;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!res.ok || !payload.ok || payload.data === undefined) {
    throw new ApiClientError(
      res.status,
      payload.error?.code ?? 'ORDER_API_ERROR',
      payload.error?.message ?? 'Order request failed.',
      payload.error?.details,
    );
  }
  return payload.data;
}

export async function downloadOrderPdfDocument(params: {
  orderNumber: string;
  docType: 'invoice' | 'gift_slip' | 'credit_note';
  token?: string | null;
  guestOrderToken?: string | null;
}): Promise<void> {
  const headers: Record<string, string> = {};
  if (params.token) {
    headers.Authorization = `Bearer ${params.token}`;
  }
  if (params.guestOrderToken) {
    headers['X-Order-Access-Token'] = params.guestOrderToken;
  }

  const url = `/api/v1/orders/${encodeURIComponent(params.orderNumber)}/documents/${params.docType}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as ApiEnvelope<unknown>;
    throw new ApiClientError(
      res.status,
      errPayload.error?.code ?? 'PDF_DOWNLOAD_ERROR',
      errPayload.error?.message ?? 'Unable to download PDF document.',
    );
  }

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `${params.orderNumber}-${params.docType}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

export const orderApi = {
  createQuote(
    auth: { token?: string | null; guestCartToken?: string | null },
    payload: {
      shippingAddress: CheckoutAddressInput;
      paymentMethod: 'prepaid_upi_card' | 'cod';
      isGiftOrder: boolean;
      giftNote?: GiftNoteInput | null;
    },
  ) {
    return requestOrderApi<{ quote: CheckoutQuoteDto }>('/api/v1/checkout/quote', {
      method: 'POST',
      token: auth.token,
      guestCartToken: auth.guestCartToken,
      body: payload,
    });
  },

  requestCodOtp(
    auth: { token?: string | null; guestCartToken?: string | null },
    quoteId: string,
  ) {
    return requestOrderApi<{
      expiresInSeconds: number;
      phoneMasked: string;
      devPreviewOtp?: string;
    }>('/api/v1/checkout/cod-otp/request', {
      method: 'POST',
      token: auth.token,
      guestCartToken: auth.guestCartToken,
      body: { quoteId },
    });
  },

  verifyCodOtp(
    auth: { token?: string | null; guestCartToken?: string | null },
    quoteId: string,
    otpCode: string,
  ) {
    return requestOrderApi<{ verified: true; verifiedAt: string }>(
      '/api/v1/checkout/cod-otp/verify',
      {
        method: 'POST',
        token: auth.token,
        guestCartToken: auth.guestCartToken,
        body: { quoteId, otpCode },
      },
    );
  },

  placeOrder(
    auth: { token?: string | null; guestCartToken?: string | null },
    payload: {
      quoteId: string;
      quoteHash: string;
      idempotencyKey: string;
      finalityAcknowledged: boolean;
    },
  ) {
    return requestOrderApi<{
      order: OrderDto;
      idempotentReplay: boolean;
      guestOrderAccessToken?: string;
      gatewayCheckout?: {
        provider: PaymentProviderName;
        providerOrderId: string;
        amountMinor: number;
        checkoutMode: 'sandbox' | 'live_redirect';
      };
    }>('/api/v1/checkout/orders', {
      method: 'POST',
      token: auth.token,
      guestCartToken: auth.guestCartToken,
      idempotencyKey: payload.idempotencyKey,
      body: {
        quoteId: payload.quoteId,
        quoteHash: payload.quoteHash,
        finalityAcknowledged: payload.finalityAcknowledged,
      },
    });
  },

  captureSandboxPayment(
    auth: { token?: string | null; guestOrderToken?: string | null },
    orderNumber: string,
  ) {
    return requestOrderApi<{ order: OrderDto }>(
      `/api/v1/checkout/orders/${encodeURIComponent(orderNumber)}/sandbox-capture`,
      {
        method: 'POST',
        token: auth.token,
        guestOrderToken: auth.guestOrderToken,
      },
    );
  },

  listCustomerOrders(token: string) {
    return requestOrderApi<{ orders: OrderDto[] }>('/api/v1/account/orders', { token });
  },

  lookupOrder(
    orderNumber: string,
    auth: { token?: string | null; guestOrderToken?: string | null },
  ) {
    const clean = orderNumber.trim().toUpperCase();
    return requestOrderApi<{ order: OrderDto }>(
      `/api/v1/orders/${encodeURIComponent(clean)}`,
      {
        token: auth.token,
        guestOrderToken: auth.guestOrderToken,
      },
    );
  },

  // Owner Admin MFA Endpoints
  listAdminOrders(token: string) {
    return requestOrderApi<{ orders: OrderDto[] }>('/api/v1/admin/orders', { token });
  },

  updateAdminOrderFulfilment(
    token: string,
    orderNumber: string,
    patch: {
      status?: 'confirmed' | 'packed' | 'dispatched' | 'delivered';
      shareTrackingLink?: boolean;
      courierName?: string | null;
      awbNumber?: string | null;
      trackingUrl?: string | null;
    },
  ) {
    return requestOrderApi<{ order: OrderDto }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderNumber)}/fulfilment`,
      { method: 'PATCH', token, body: patch },
    );
  },

  createReplacementOrder(token: string, parentOrderNumber: string, reason: string) {
    return requestOrderApi<{ order: OrderDto }>(
      `/api/v1/admin/orders/${encodeURIComponent(parentOrderNumber)}/replacement`,
      { method: 'POST', token, body: { reason } },
    );
  },

  getAdminCodRtoOverview(token: string) {
    return requestOrderApi<{
      codOrders: OrderDto[];
      rtoRecords: CodRtoRecordDto[];
      suppressedPhones: CodSuppressedPhoneDto[];
    }>('/api/v1/admin/cod-rto/overview', { token });
  },

  initiateCodRto(token: string, orderNumber: string, reason: string) {
    return requestOrderApi<{ record: CodRtoRecordDto }>(
      `/api/v1/admin/cod-rto/${encodeURIComponent(orderNumber)}/initiate`,
      { method: 'POST', token, body: { reason } },
    );
  },

  markRtoReceived(token: string, orderNumber: string) {
    return requestOrderApi<{ record: CodRtoRecordDto }>(
      `/api/v1/admin/cod-rto/${encodeURIComponent(orderNumber)}/receive`,
      { method: 'POST', token },
    );
  },

  completeRtoQc(
    token: string,
    orderNumber: string,
    outcome: 'restock' | 'damaged_writeoff',
    qcNotes: string,
  ) {
    return requestOrderApi<{ record: CodRtoRecordDto }>(
      `/api/v1/admin/cod-rto/${encodeURIComponent(orderNumber)}/qc`,
      { method: 'POST', token, body: { outcome, qcNotes } },
    );
  },

  setPhoneCodSuppression(token: string, phone: string, suppressed: boolean, reason: string) {
    return requestOrderApi<{ entry: CodSuppressedPhoneDto }>('/api/v1/admin/cod-rto/suppressions', {
      method: 'PUT',
      token,
      body: { phone, suppressed, reason },
    });
  },

  getAdminPaymentsOverview(token: string) {
    return requestOrderApi<{
      provider: PaymentProviderName;
      attempts: PaymentAttemptDto[];
      exceptions: LateSuccessExceptionDto[];
      recentWebhooks: WebhookEventRecord[];
      scheduledQStashJobs: ScheduledReconciliationJob[];
    }>('/api/v1/admin/payments/overview', { token });
  },

  runAdminReconciliationSweep(token: string) {
    return requestOrderApi<{
      polledCount: number;
      capturedCount: number;
      expiredCount: number;
    }>('/api/v1/admin/payments/reconcile-sweep', { method: 'POST', token });
  },

  resolveLateSuccessException(
    token: string,
    exceptionId: string,
    action: 'fulfill_if_available' | 'refund_customer',
    notes: string,
  ) {
    return requestOrderApi<{ exception: LateSuccessExceptionDto }>(
      `/api/v1/admin/payments/exceptions/${encodeURIComponent(exceptionId)}/resolve`,
      { method: 'POST', token, body: { action, notes } },
    );
  },

  getAdminGstOverview(token: string) {
    return requestOrderApi<{
      profile: GstStoreProfileDto;
      documents: OrderDocumentRecord[];
    }>('/api/v1/admin/gst/overview', { token });
  },

  updateAdminGstProfile(
    token: string,
    payload: {
      gstEnabled: boolean;
      legalBusinessName?: string;
      gstin?: string | null;
      sellerStateCode?: string;
      registeredAddress?: string;
      accountantSignOffConfirmed?: boolean;
    },
  ) {
    return requestOrderApi<{ profile: GstStoreProfileDto }>('/api/v1/admin/gst/profile', {
      method: 'PATCH',
      token,
      body: payload,
    });
  },

  issueAdminCreditNote(token: string, orderNumber: string) {
    return requestOrderApi<{ document: OrderDocumentRecord }>(
      `/api/v1/admin/gst/orders/${encodeURIComponent(orderNumber)}/credit-note`,
      { method: 'POST', token },
    );
  },
};
