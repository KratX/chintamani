/**
 * Stage 7 — Transactional Checkout Quotes, Gift Checkout, Finality Acknowledgement,
 * Idempotent Orders, PaymentGateway + Raw-Body HMAC Webhooks, UPI Reconciliation,
 * Late-Success Exception Queue, COD Per-Order OTP + RTO QC + Repeat-RTO Suppression,
 * and Configurable GST / Sequential PDF Invoices & Price-Free Gift Packing Slips.
 */

import crypto from 'crypto';
import type { ApiErrorCode } from '../lib/api-response.ts';
import { normalizeIndianPhone } from '../lib/crypto-auth.ts';
import {
  buildPriceFreeGiftPackingSlipPdf,
  buildTaxInvoicePdf,
} from '../lib/pdf-document.ts';
import {
  calculateGstOrderSummary,
  type GstOrderSummary,
} from '../domain/money-gst.ts';
import type {
  PaymentGateway,
  PaymentProviderName,
  QStashReconciliationScheduler,
  ScheduledReconciliationJob,
} from '../adapters/payment-gateway.ts';
import type { EventPipelineStore } from '../adapters/kafka-qstash-pipeline.ts';
import type { SmsProvider } from '../adapters/sms-provider.ts';
import type { CatalogStore } from './catalog-store.ts';
import type { CommerceStore, CartSummaryDto } from './commerce-store.ts';
import type { ShippingStore, ServiceabilityResultDto } from './shipping-store.ts';

export class OrderServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'OrderServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const ORDER_FINALITY_POLICY_VERSION = '2026.1-INDIA-FINAL';
export const ORDER_FINALITY_SUMMARY =
  'Each sacred craft item is inspected, cushioned, and prepared for Mon–Sat dispatch immediately upon confirmation. Placed orders are final and cannot be self-cancelled or edited online; verified transit-damage cases receive an audited linked Replacement Order via Support.';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const STATE_ALPHA_TO_GST_NUMERIC: Record<string, string> = {
  JK: '01', HP: '02', PB: '03', CH: '04', UK: '05', HR: '06', DL: '07',
  RJ: '08', UP: '09', BR: '10', SK: '11', AR: '12', NL: '13', MN: '14',
  MZ: '15', TR: '16', ML: '17', AS: '18', WB: '19', JH: '20', OD: '21',
  CG: '22', MP: '23', GJ: '24', DD: '26', MH: '27', KA: '29', GA: '30',
  LD: '31', KL: '32', TN: '33', PY: '34', AN: '35', TS: '36', AP: '37',
  LA: '38', NE: '18',
};

function mapAlphaStateToGstCode(stateCode: string): string {
  const clean = stateCode.trim().toUpperCase();
  if (/^[0-9]{2}$/.test(clean)) return clean;
  return STATE_ALPHA_TO_GST_NUMERIC[clean] ?? '27';
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeEqualsHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'utf8');
  const b = Buffer.from(bHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export type PaymentMethod = 'prepaid_upi_card' | 'cod' | 'replacement_free';

export type OrderLifecycleStatus =
  | 'payment_pending'
  | 'confirmed'
  | 'packed'
  | 'dispatched'
  | 'delivered'
  | 'expired'
  | 'requires_reconciliation'
  | 'rto_initiated'
  | 'rto_received_qc_pending'
  | 'rto_restocked'
  | 'rto_damaged_writeoff'
  | 'refunded';

export type PaymentStatus =
  | 'pending'
  | 'captured'
  | 'cod_pending_collection'
  | 'cod_collected'
  | 'expired'
  | 'late_captured_exception'
  | 'refunded'
  | 'waived_replacement';

export interface CheckoutAddressInput {
  recipientName: string;
  phone: string;
  email?: string;
  line1: string;
  landmark?: string;
  city: string;
  stateCode: string;
  pinCode: string;
}

export interface GiftNoteInput {
  recipientName: string;
  senderName: string;
  message: string;
}

export interface CheckoutQuoteLineDto {
  cartItemId: string;
  itemType: 'variant' | 'bundle';
  variantId: string | null;
  bundleId: string | null;
  sellableUnitRefs: Array<{ sellableUnitId: string; quantity: number }>;
  sku: string;
  title: string;
  variantLabel: string;
  hsnCode: string;
  gstRateBps: number;
  quantity: number;
  unitMrpMinor: number;
  stockState: 'in_stock' | 'backorder' | 'out_of_stock';
}

export interface CheckoutQuoteDto {
  quoteId: string;
  quoteHash: string;
  cartId: string;
  expiresAt: string;
  paymentMethod: 'prepaid_upi_card' | 'cod';
  isGiftOrder: boolean;
  hasBackorderItem: boolean;
  shippingAddress: CheckoutAddressInput & { phoneE164: string };
  giftNote: GiftNoteInput | null;
  lines: CheckoutQuoteLineDto[];
  serviceability: ServiceabilityResultDto;
  codEligible: boolean;
  codBlockedReason: string | null;
  codBlockedMessage: string | null;
  repeatRtoSuppressed: boolean;
  appliedOffer: { name: string; code: string | null; discountMinor: number } | null;
  gstSummary: GstOrderSummary;
  finalityPolicyVersion: string;
  finalityPolicySummary: string;
}

export interface OrderItemDto {
  id: string;
  itemType: 'variant' | 'bundle';
  variantId: string | null;
  sku: string;
  title: string;
  variantLabel: string;
  hsnCode: string;
  gstRateBps: number;
  quantity: number;
  unitMrpMinor: number;
  allocatedDiscountMinor: number;
  lineNetMinor: number;
  taxableValueMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  sellableUnitRefs: Array<{ sellableUnitId: string; quantity: number }>;
}

export interface OrderDocumentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  documentType: 'invoice' | 'credit_note';
  documentNumber: string;
  originalInvoiceNumber?: string;
  gstEnabledAtIssue: boolean;
  supplyType: 'none' | 'intra_state' | 'inter_state';
  totalMinor: number;
  totalTaxMinor: number;
  storageObjectKey: string;
  issuedAt: string;
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  parentOrderId: string | null;
  parentOrderNumber: string | null;
  userId: string | null;
  status: OrderLifecycleStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  isGiftOrder: boolean;
  giftNote: GiftNoteInput | null;
  finalityPolicyVersion: string;
  finalityAcknowledgedAt: string;
  shippingAddress: CheckoutAddressInput & { phoneE164: string };
  items: OrderItemDto[];
  merchandiseSubtotalMinor: number;
  discountMinor: number;
  shippingFeeMinor: number;
  codFeeMinor: number;
  payableMinor: number;
  gstSummary: GstOrderSummary;
  estimatedDispatchDateIst: string;
  estimatedDeliveryStartIst: string | null;
  estimatedDeliveryEndIst: string | null;
  shareTrackingLink: boolean;
  courierName: string | null;
  awbNumber: string | null;
  trackingUrl: string | null;
  invoiceNumber: string | null;
  creditNoteNumber: string | null;
  paymentAttempt: PaymentAttemptDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentAttemptDto {
  id: string;
  orderId: string;
  orderNumber: string;
  provider: PaymentProviderName;
  providerOrderId: string;
  providerPaymentId: string | null;
  amountMinor: number;
  status: 'created' | 'captured' | 'failed' | 'expired' | 'late_captured' | 'refunded';
  reservationId: string | null;
  qstashPollStages: string[];
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEventRecord {
  id: string;
  provider: PaymentProviderName;
  eventId: string;
  eventType: string;
  signatureVerified: boolean;
  outcome: string;
  receivedAt: string;
}

export interface LateSuccessExceptionDto {
  id: string;
  orderId: string;
  orderNumber: string;
  provider: PaymentProviderName;
  providerPaymentId: string;
  amountMinor: number;
  status: 'open' | 'fulfilled' | 'refunded';
  resolutionNotes: string | null;
  detectedAt: string;
  resolvedAt: string | null;
}

export interface CodRtoRecordDto {
  id: string;
  orderId: string;
  orderNumber: string;
  phoneE164: string;
  recipientName: string;
  payableMinor: number;
  status: 'RTO_INITIATED' | 'RTO_RECEIVED_QC_PENDING' | 'RESTOCKED' | 'DAMAGED_WRITEOFF';
  reason: string;
  qcNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CodSuppressedPhoneDto {
  phoneE164: string;
  rtoCount: number;
  suppressed: boolean;
  reason: string;
  updatedAt: string;
}

export interface GstStoreProfileDto {
  gstEnabled: boolean;
  legalBusinessName: string;
  gstin: string | null;
  sellerStateCode: string;
  registeredAddress: string;
  accountantSignedOffAt: string | null;
  invoicePrefix: string;
  creditNotePrefix: string;
  updatedAt: string;
}

interface InternalQuote extends CheckoutQuoteDto {
  userId: string | null;
  status: 'active' | 'consumed' | 'expired';
  appliedOfferId: string | null;
}

interface InternalCodOtp {
  quoteId: string;
  phoneE164: string;
  codeHash: string;
  attempts: number;
  verifiedAt: string | null;
  expiresAt: string;
}

interface InternalOrder extends Omit<OrderDto, 'paymentAttempt'> {
  guestAccessTokenHash: string | null;
  idempotencyKey: string;
  quoteHash: string;
  reservationId: string | null;
}

export class OrderStore {
  private readonly quoteSigningSecret: string;
  private readonly quotes = new Map<string, InternalQuote>();
  private readonly codOtps = new Map<string, InternalCodOtp>(); // key: quoteId
  private readonly orders = new Map<string, InternalOrder>(); // key: id
  private readonly ordersByNumber = new Map<string, string>(); // orderNumber -> id
  private readonly ordersByIdempotency = new Map<string, { orderId: string; quoteHash: string }>();
  private readonly paymentAttempts = new Map<string, PaymentAttemptDto>(); // id -> attempt
  private readonly webhookEvents = new Map<string, WebhookEventRecord>(); // `${provider}:${eventId}`
  private readonly lateSuccessExceptions = new Map<string, LateSuccessExceptionDto>();
  private readonly rtoRecords = new Map<string, CodRtoRecordDto>(); // orderId -> record
  private readonly suppressedPhones = new Map<string, CodSuppressedPhoneDto>();
  private readonly documents: OrderDocumentRecord[] = [];

  private orderSeq = 1000;
  private invoiceSeq = 0;
  private creditNoteSeq = 0;
  private gstProfile: GstStoreProfileDto;

  private readonly deps: {
    catalogStore: CatalogStore;
    commerceStore: CommerceStore;
    shippingStore: ShippingStore;
    paymentGateway: PaymentGateway;
    qstashScheduler: QStashReconciliationScheduler;
    smsProvider: SmsProvider;
    eventPipeline?: EventPipelineStore;
    quoteSigningSecret?: string;
  };

  constructor(deps: {
    catalogStore: CatalogStore;
    commerceStore: CommerceStore;
    shippingStore: ShippingStore;
    paymentGateway: PaymentGateway;
    qstashScheduler: QStashReconciliationScheduler;
    smsProvider: SmsProvider;
    eventPipeline?: EventPipelineStore;
    quoteSigningSecret?: string;
  }) {
    this.deps = deps;
    this.quoteSigningSecret =
      deps.quoteSigningSecret && deps.quoteSigningSecret.trim().length >= 16
        ? deps.quoteSigningSecret.trim()
        : crypto.randomBytes(32).toString('hex');

    this.gstProfile = {
      gstEnabled: false, // Strictly locked OFF until Owner enters GSTIN & accountant sign-off
      legalBusinessName: 'CHINTAMANI Sacred Craft',
      gstin: null,
      sellerStateCode: '27', // Maharashtra
      registeredAddress: 'CHINTAMANI Craft Sanctuary, Fort, Mumbai, Maharashtra 400001, India',
      accountantSignedOffAt: null,
      invoicePrefix: 'CHM-26-27',
      creditNotePrefix: 'CHM-CN-26-27',
      updatedAt: new Date().toISOString(),
    };
  }

  private signQuotePayload(payload: Record<string, unknown>): string {
    return crypto
      .createHmac('sha256', this.quoteSigningSecret)
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  private nextOrderNumber(): string {
    this.orderSeq += 1;
    return `CHM-2026-${String(this.orderSeq).padStart(5, '0')}`;
  }

  private nextInvoiceNumber(): string {
    this.invoiceSeq += 1;
    return `${this.gstProfile.invoicePrefix}-${String(this.invoiceSeq).padStart(5, '0')}`;
  }

  private nextCreditNoteNumber(): string {
    this.creditNoteSeq += 1;
    return `${this.gstProfile.creditNotePrefix}-${String(this.creditNoteSeq).padStart(5, '0')}`;
  }

  private isPhoneCodSuppressed(phoneE164: string): boolean {
    const rec = this.suppressedPhones.get(phoneE164);
    return Boolean(rec && rec.suppressed);
  }

  private resolveCartLinesWithUnits(cart: CartSummaryDto): CheckoutQuoteLineDto[] {
    const publicProducts = this.deps.catalogStore.searchPublicProducts();
    const publicBundles = this.deps.catalogStore.listPublicBundles();
    const lines: CheckoutQuoteLineDto[] = [];

    for (const item of cart.items) {
      if (item.itemType === 'variant' && item.variantId) {
        const product = publicProducts.find((p) => p.variants.some((v) => v.id === item.variantId));
        const variant = product?.variants.find((v) => v.id === item.variantId);
        if (!product || !variant) continue;
        const defaultGstBps = product.categorySlug === 'brass-diya' || product.categorySlug === 'puja-thali-set' ? 1200 : 500;
        const defaultHsn = product.categorySlug === 'rudraksha-mala' ? '7117' : '8306';
        lines.push({
          cartItemId: item.id,
          itemType: 'variant',
          variantId: variant.id,
          bundleId: null,
          sellableUnitRefs: [{ sellableUnitId: variant.sellableUnitId, quantity: item.quantity }],
          sku: variant.sku,
          title: product.title,
          variantLabel: variant.label,
          hsnCode: defaultHsn,
          gstRateBps: defaultGstBps,
          quantity: item.quantity,
          unitMrpMinor: variant.mrpMinor,
          stockState: item.stockState,
        });
      } else if (item.itemType === 'bundle' && item.bundleId) {
        const bundle = publicBundles.find((b) => b.id === item.bundleId);
        if (!bundle) continue;
        lines.push({
          cartItemId: item.id,
          itemType: 'bundle',
          variantId: null,
          bundleId: bundle.id,
          sellableUnitRefs: bundle.components.map((c) => ({
            sellableUnitId: c.sellableUnitId,
            quantity: c.quantity * item.quantity,
          })),
          sku: `BND-${bundle.slug.slice(0, 12).toUpperCase()}`,
          title: bundle.title,
          variantLabel: `${bundle.components.length} curated items`,
          hsnCode: '8306',
          gstRateBps: 1200,
          quantity: item.quantity,
          unitMrpMinor: bundle.priceMinor,
          stockState: item.stockState,
        });
      }
    }
    return lines;
  }

  private toOrderDto(order: InternalOrder, includePrivateTracking = true): OrderDto {
    const attempt = Array.from(this.paymentAttempts.values())
      .filter((a) => a.orderId === order.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;

    const showTracking = includePrivateTracking || order.shareTrackingLink;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      parentOrderId: order.parentOrderId,
      parentOrderNumber: order.parentOrderNumber,
      userId: order.userId,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      isGiftOrder: order.isGiftOrder,
      giftNote: order.giftNote ? { ...order.giftNote } : null,
      finalityPolicyVersion: order.finalityPolicyVersion,
      finalityAcknowledgedAt: order.finalityAcknowledgedAt,
      shippingAddress: { ...order.shippingAddress },
      items: order.items.map((i) => ({ ...i })),
      merchandiseSubtotalMinor: order.merchandiseSubtotalMinor,
      discountMinor: order.discountMinor,
      shippingFeeMinor: order.shippingFeeMinor,
      codFeeMinor: order.codFeeMinor,
      payableMinor: order.payableMinor,
      gstSummary: order.gstSummary,
      estimatedDispatchDateIst: order.estimatedDispatchDateIst,
      estimatedDeliveryStartIst: order.estimatedDeliveryStartIst,
      estimatedDeliveryEndIst: order.estimatedDeliveryEndIst,
      shareTrackingLink: order.shareTrackingLink,
      courierName: showTracking ? order.courierName : null,
      awbNumber: showTracking ? order.awbNumber : null,
      trackingUrl: showTracking ? order.trackingUrl : null,
      invoiceNumber: order.invoiceNumber,
      creditNoteNumber: order.creditNoteNumber,
      paymentAttempt: attempt ? { ...attempt } : null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }

  // ==========================================================================
  // 1. Hashed Checkout Quote Generation (15-min TTL)
  // ==========================================================================

  public createCheckoutQuote(input: {
    identity: { userId?: string; guestToken?: string };
    shippingAddress: CheckoutAddressInput;
    paymentMethod: 'prepaid_upi_card' | 'cod';
    isGiftOrder?: boolean;
    giftNote?: GiftNoteInput | null;
    now?: Date;
  }): CheckoutQuoteDto {
    const now = input.now ?? new Date();
    const cart = this.deps.commerceStore.getCart(input.identity, now);
    if (cart.items.length === 0) {
      throw new OrderServiceError(400, 'VALIDATION_ERROR', 'Your shopping bag is empty.');
    }

    let phoneE164: string;
    try {
      phoneE164 = normalizeIndianPhone(input.shippingAddress.phone);
    } catch {
      throw new OrderServiceError(
        400,
        'VALIDATION_ERROR',
        'Please enter a valid 10-digit Indian mobile number (+91).',
      );
    }

    const lines = this.resolveCartLinesWithUnits(cart);
    if (lines.length === 0) {
      throw new OrderServiceError(400, 'ITEM_UNAVAILABLE', 'No active items found in your bag.');
    }

    const outOfStockLine = lines.find((l) => l.stockState === 'out_of_stock');
    if (outOfStockLine) {
      throw new OrderServiceError(
        409,
        'ITEM_UNAVAILABLE',
        `${outOfStockLine.title} is currently out of stock. Please remove it before checkout.`,
      );
    }

    const isGiftOrder = Boolean(input.isGiftOrder);
    const hasBackorderItem = lines.some((l) => l.stockState === 'backorder');
    const postDiscountSubtotalMinor = cart.pricing.postDiscountSubtotalMinor;

    const serviceability = this.deps.shippingStore.checkServiceability({
      pinCode: input.shippingAddress.pinCode,
      postDiscountSubtotalMinor,
      isGiftOrder,
      hasBackorderItem,
      referenceTimestampIso: now.toISOString(),
    });

    if (!serviceability.serviceable) {
      throw new OrderServiceError(
        400,
        'PIN_UNSERVICEABLE',
        serviceability.unserviceableReason ?? 'Delivery is unavailable to this PIN code.',
      );
    }

    const repeatRtoSuppressed = this.isPhoneCodSuppressed(phoneE164);
    let codEligible = serviceability.codAvailable;
    let codBlockedReason: string | null = serviceability.codBlockedReason;
    let codBlockedMessage: string | null = serviceability.codBlockedMessage;

    if (codEligible && repeatRtoSuppressed) {
      codEligible = false;
      codBlockedReason = 'COD_SUPPRESSED_REPEAT_RTO';
      codBlockedMessage =
        'Cash on Delivery is unavailable for this mobile number due to prior undelivered COD returns. Please complete your order via Prepaid UPI or Cards.';
    }

    // If user selected COD when ineligible (e.g., Gift Order or Repeat RTO), reject explicitly
    if (input.paymentMethod === 'cod' && !codEligible) {
      throw new OrderServiceError(
        400,
        'COD_NOT_ELIGIBLE',
        codBlockedMessage ?? 'Cash on Delivery is unavailable for this order. Please choose Prepaid UPI / Cards.',
        { codBlockedReason },
      );
    }

    const codFeeMinor = input.paymentMethod === 'cod' ? serviceability.codFeeMinor : 0;
    const buyerGstStateCode = mapAlphaStateToGstCode(
      input.shippingAddress.stateCode || serviceability.pin.stateCode,
    );

    const gstSummary = calculateGstOrderSummary({
      gstEnabled: this.gstProfile.gstEnabled,
      sellerStateCode: this.gstProfile.sellerStateCode,
      buyerStateCode: buyerGstStateCode,
      lines: lines.map((l) => ({
        lineId: l.cartItemId,
        unitMrpMinor: l.unitMrpMinor,
        quantity: l.quantity,
        gstRateBps: l.gstRateBps,
      })),
      orderDiscountMinor: cart.pricing.appliedOffer?.discountMinor ?? 0,
      shippingFeeMinor: serviceability.shippingFeeMinor,
      codFeeMinor,
    });

    const quoteId = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

    const normalizedAddress = {
      recipientName: input.shippingAddress.recipientName.trim(),
      phone: input.shippingAddress.phone.trim(),
      phoneE164,
      email: input.shippingAddress.email?.trim().toLowerCase() || undefined,
      line1: input.shippingAddress.line1.trim(),
      landmark: input.shippingAddress.landmark?.trim() || undefined,
      city: input.shippingAddress.city.trim() || serviceability.pin.city,
      stateCode: (input.shippingAddress.stateCode || serviceability.pin.stateCode).trim().toUpperCase(),
      pinCode: serviceability.pin.pinCode,
    };

    const sanitizedGiftNote: GiftNoteInput | null = isGiftOrder
      ? {
          recipientName:
            input.giftNote?.recipientName?.trim() || normalizedAddress.recipientName,
          senderName: input.giftNote?.senderName?.trim() || 'A Well-Wisher',
          message:
            input.giftNote?.message?.trim().slice(0, 260) ||
            'Wishing peace, light, and auspicious beginnings.',
        }
      : null;

    const hashPayload = {
      quoteId,
      cartId: cart.id,
      pinCode: normalizedAddress.pinCode,
      paymentMethod: input.paymentMethod,
      isGiftOrder,
      grandTotalMinor: gstSummary.grandTotalMinor,
      discountMinor: gstSummary.totalDiscountMinor,
      shippingFeeMinor: gstSummary.shippingFeeMinor,
      codFeeMinor,
      lines: lines.map((l) => ({ sku: l.sku, qty: l.quantity, mrp: l.unitMrpMinor })),
      expiresAt,
    };
    const quoteHash = this.signQuotePayload(hashPayload);

    const record: InternalQuote = {
      quoteId,
      quoteHash,
      cartId: cart.id,
      userId: input.identity.userId ?? null,
      status: 'active',
      appliedOfferId: cart.pricing.appliedOffer?.id ?? null,
      expiresAt,
      paymentMethod: input.paymentMethod,
      isGiftOrder,
      hasBackorderItem,
      shippingAddress: normalizedAddress,
      giftNote: sanitizedGiftNote,
      lines,
      serviceability,
      codEligible,
      codBlockedReason,
      codBlockedMessage,
      repeatRtoSuppressed,
      appliedOffer: cart.pricing.appliedOffer
        ? {
            name: cart.pricing.appliedOffer.name,
            code: cart.pricing.appliedOffer.code ?? null,
            discountMinor: cart.pricing.appliedOffer.discountMinor,
          }
        : null,
      gstSummary,
      finalityPolicyVersion: ORDER_FINALITY_POLICY_VERSION,
      finalityPolicySummary: ORDER_FINALITY_SUMMARY,
    };

    this.quotes.set(quoteId, record);
    return { ...record };
  }

  // ==========================================================================
  // 2. Per-Order COD OTP Verification
  // ==========================================================================

  public async requestCodOrderOtp(input: {
    quoteId: string;
    now?: Date;
  }): Promise<{ expiresInSeconds: number; phoneMasked: string; devPreviewOtp?: string }> {
    const now = input.now ?? new Date();
    const quote = this.quotes.get(input.quoteId);
    if (!quote || quote.status !== 'active') {
      throw new OrderServiceError(404, 'NOT_FOUND', 'Checkout quote not found or already used.');
    }
    if (Date.parse(quote.expiresAt) < now.getTime()) {
      quote.status = 'expired';
      throw new OrderServiceError(409, 'QUOTE_EXPIRED', 'Checkout quote expired. Please refresh quote.');
    }
    if (quote.paymentMethod !== 'cod' || !quote.codEligible) {
      throw new OrderServiceError(400, 'COD_NOT_ELIGIBLE', 'This quote is not eligible for COD verification.');
    }

    const code = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
    this.codOtps.set(quote.quoteId, {
      quoteId: quote.quoteId,
      phoneE164: quote.shippingAddress.phoneE164,
      codeHash: sha256Hex(`${quote.quoteId}:${quote.shippingAddress.phoneE164}:${code}`),
      attempts: 0,
      verifiedAt: null,
      expiresAt,
    });

    const smsResult = await this.deps.smsProvider.sendOtp({
      phoneE164: quote.shippingAddress.phoneE164,
      otpCode: code,
      purpose: 'cod_confirm',
      expiresInMinutes: 5,
    });

    const p = quote.shippingAddress.phoneE164;
    return {
      expiresInSeconds: 300,
      phoneMasked: `${p.slice(0, 5)}••••${p.slice(-2)}`,
      ...(smsResult.devMockOtp ? { devPreviewOtp: smsResult.devMockOtp } : {}),
    };
  }

  public verifyCodOrderOtp(input: {
    quoteId: string;
    otpCode: string;
    now?: Date;
  }): { verified: true; verifiedAt: string } {
    const now = input.now ?? new Date();
    const rec = this.codOtps.get(input.quoteId);
    if (!rec) {
      throw new OrderServiceError(404, 'OTP_NOT_FOUND', 'Request a COD verification OTP first.');
    }
    if (Date.parse(rec.expiresAt) < now.getTime()) {
      throw new OrderServiceError(400, 'OTP_EXPIRED', 'COD OTP expired. Please request a fresh code.');
    }
    if (rec.attempts >= 5) {
      throw new OrderServiceError(429, 'OTP_MAX_ATTEMPTS_EXCEEDED', 'Too many wrong OTP attempts. Request a new OTP.');
    }

    const candidateHash = sha256Hex(`${rec.quoteId}:${rec.phoneE164}:${input.otpCode.trim()}`);
    if (!timingSafeEqualsHex(rec.codeHash, candidateHash)) {
      rec.attempts += 1;
      throw new OrderServiceError(400, 'OTP_INVALID', 'Invalid 6-digit COD verification code.');
    }

    rec.verifiedAt = now.toISOString();
    return { verified: true, verifiedAt: rec.verifiedAt };
  }

  // ==========================================================================
  // 3. Idempotent Order Placement (Prepaid & Verified COD)
  // ==========================================================================

  public async placeOrder(input: {
    identity: { userId?: string; guestToken?: string };
    quoteId: string;
    quoteHash: string;
    idempotencyKey: string;
    finalityAcknowledged: boolean;
    now?: Date;
  }): Promise<{
    order: OrderDto;
    idempotentReplay: boolean;
    guestOrderAccessToken?: string;
    gatewayCheckout?: {
      provider: PaymentProviderName;
      providerOrderId: string;
      amountMinor: number;
      checkoutMode: 'sandbox' | 'live_redirect';
    };
  }> {
    const now = input.now ?? new Date();
    const idempotencyKey = input.idempotencyKey.trim();
    if (idempotencyKey.length < 8) {
      throw new OrderServiceError(
        400,
        'VALIDATION_ERROR',
        'A valid Idempotency-Key header (min 8 characters) is required to place an order.',
      );
    }

    // Strict Idempotency-Key check
    const existingIdem = this.ordersByIdempotency.get(idempotencyKey);
    if (existingIdem) {
      if (!timingSafeEqualsHex(existingIdem.quoteHash, input.quoteHash.trim())) {
        throw new OrderServiceError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This Idempotency-Key was already used with a different checkout quote.',
        );
      }
      const existingOrder = this.orders.get(existingIdem.orderId)!;
      return {
        order: this.toOrderDto(existingOrder, false),
        idempotentReplay: true,
      };
    }

    if (!input.finalityAcknowledged) {
      throw new OrderServiceError(
        400,
        'VALIDATION_ERROR',
        'Please acknowledge the CHINTAMANI Order Finality Policy before placing your order.',
      );
    }

    const quote = this.quotes.get(input.quoteId);
    if (!quote) {
      throw new OrderServiceError(404, 'NOT_FOUND', 'Checkout quote not found. Please calculate your order again.');
    }
    if (quote.status !== 'active') {
      throw new OrderServiceError(409, 'QUOTE_EXPIRED', 'This checkout quote has already been used or expired.');
    }
    if (Date.parse(quote.expiresAt) < now.getTime()) {
      quote.status = 'expired';
      throw new OrderServiceError(409, 'QUOTE_EXPIRED', 'Checkout quote expired after 15 minutes. Please refresh.');
    }
    if (!timingSafeEqualsHex(quote.quoteHash, input.quoteHash.trim())) {
      throw new OrderServiceError(
        409,
        'PRICE_CHANGED',
        'Checkout quote signature mismatch. Refreshing your bag totals is required.',
      );
    }

    // COD orders MUST pass per-order OTP verification
    if (quote.paymentMethod === 'cod') {
      const otp = this.codOtps.get(quote.quoteId);
      if (!otp || !otp.verifiedAt) {
        throw new OrderServiceError(
          400,
          'COD_NOT_ELIGIBLE',
          'Complete 6-digit SMS OTP verification for this COD order before placing it.',
        );
      }
    }

    // Atomically reserve inventory in ascending sellableUnitId order (Stage 5 lock engine)
    const reservationItems = quote.lines.map((l) =>
      l.itemType === 'bundle'
        ? {
            bundleComponents: l.sellableUnitRefs.map((ref) => ({
              sellableUnitId: ref.sellableUnitId,
              qtyPerBundle: Math.max(1, Math.round(ref.quantity / l.quantity)),
            })),
            quantity: l.quantity,
          }
        : {
            sellableUnitId: l.sellableUnitRefs[0].sellableUnitId,
            quantity: l.quantity,
          },
    );

    const reservation = this.deps.commerceStore.createCheckoutReservation({
      cartId: quote.cartId,
      items: reservationItems,
      ttlMinutes: 15,
      actorId: input.identity.userId ?? 'guest',
      now,
    });

    const orderId = crypto.randomUUID();
    const orderNumber = this.nextOrderNumber();
    const guestOrderAccessToken = !input.identity.userId
      ? `co_${crypto.randomBytes(24).toString('hex')}`
      : undefined;

    const orderItems: OrderItemDto[] = quote.lines.map((line, idx) => {
      const gstLine = quote.gstSummary.lines[idx];
      return {
        id: crypto.randomUUID(),
        itemType: line.itemType,
        variantId: line.variantId,
        sku: line.sku,
        title: line.title,
        variantLabel: line.variantLabel,
        hsnCode: line.hsnCode,
        gstRateBps: gstLine?.gstRateBps ?? 0,
        quantity: line.quantity,
        unitMrpMinor: line.unitMrpMinor,
        allocatedDiscountMinor: gstLine?.allocatedDiscountMinor ?? 0,
        lineNetMinor: gstLine?.netPayableMinor ?? line.unitMrpMinor * line.quantity,
        taxableValueMinor: gstLine?.taxableValueMinor ?? line.unitMrpMinor * line.quantity,
        cgstMinor: gstLine?.cgstMinor ?? 0,
        sgstMinor: gstLine?.sgstMinor ?? 0,
        igstMinor: gstLine?.igstMinor ?? 0,
        sellableUnitRefs: line.sellableUnitRefs,
      };
    });

    const isCod = quote.paymentMethod === 'cod';
    const createdOrder: InternalOrder = {
      id: orderId,
      orderNumber,
      parentOrderId: null,
      parentOrderNumber: null,
      userId: input.identity.userId ?? null,
      guestAccessTokenHash: guestOrderAccessToken ? sha256Hex(guestOrderAccessToken) : null,
      idempotencyKey,
      quoteHash: quote.quoteHash,
      reservationId: reservation.id,
      status: isCod ? 'confirmed' : 'payment_pending',
      paymentMethod: quote.paymentMethod,
      paymentStatus: isCod ? 'cod_pending_collection' : 'pending',
      isGiftOrder: quote.isGiftOrder,
      giftNote: quote.giftNote,
      finalityPolicyVersion: quote.finalityPolicyVersion,
      finalityAcknowledgedAt: now.toISOString(),
      shippingAddress: quote.shippingAddress,
      items: orderItems,
      merchandiseSubtotalMinor: quote.gstSummary.grossMerchandiseMinor,
      discountMinor: quote.gstSummary.totalDiscountMinor,
      shippingFeeMinor: quote.gstSummary.shippingFeeMinor,
      codFeeMinor: quote.gstSummary.codFeeMinor,
      payableMinor: quote.gstSummary.grandTotalMinor,
      gstSummary: quote.gstSummary,
      estimatedDispatchDateIst: quote.serviceability.dispatch.estimatedDispatchDateIst,
      estimatedDeliveryStartIst: quote.serviceability.estimatedDeliveryStartIst,
      estimatedDeliveryEndIst: quote.serviceability.estimatedDeliveryEndIst,
      shareTrackingLink: false,
      courierName: null,
      awbNumber: null,
      trackingUrl: null,
      invoiceNumber: null,
      creditNoteNumber: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.orders.set(orderId, createdOrder);
    this.ordersByNumber.set(orderNumber, orderId);
    this.ordersByIdempotency.set(idempotencyKey, { orderId, quoteHash: quote.quoteHash });
    quote.status = 'consumed';

    if (isCod) {
      // Verified COD commits inventory immediately & issues sequential invoice
      this.deps.commerceStore.commitReservation(reservation.id, orderNumber, now);
      this.finalizeConfirmedOrderSideEffects(createdOrder, quote.appliedOfferId, input.identity, now);
      return {
        order: this.toOrderDto(createdOrder, false),
        idempotentReplay: false,
        ...(guestOrderAccessToken ? { guestOrderAccessToken } : {}),
      };
    }

    // Prepaid UPI / Card flow: create gateway payment order + schedule QStash T+2m/5m/14m polls
    const gwOrder = await this.deps.paymentGateway.createPaymentOrder({
      orderNumber,
      amountMinor: createdOrder.payableMinor,
      currency: 'INR',
      customerEmail: createdOrder.shippingAddress.email ?? null,
      customerPhone: createdOrder.shippingAddress.phoneE164,
    });

    const scheduledJobs = this.deps.qstashScheduler.scheduleUpiReconciliation(
      orderNumber,
      gwOrder.providerOrderId,
      now,
    );

    const attempt: PaymentAttemptDto = {
      id: crypto.randomUUID(),
      orderId,
      orderNumber,
      provider: gwOrder.provider,
      providerOrderId: gwOrder.providerOrderId,
      providerPaymentId: null,
      amountMinor: gwOrder.amountMinor,
      status: 'created',
      reservationId: reservation.id,
      qstashPollStages: scheduledJobs.map((j) => j.stage),
      expiresAt: reservation.expiresAt,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.paymentAttempts.set(attempt.id, attempt);

    return {
      order: this.toOrderDto(createdOrder, false),
      idempotentReplay: false,
      ...(guestOrderAccessToken ? { guestOrderAccessToken } : {}),
      gatewayCheckout: {
        provider: gwOrder.provider,
        providerOrderId: gwOrder.providerOrderId,
        amountMinor: gwOrder.amountMinor,
        checkoutMode: gwOrder.checkoutMode,
      },
    };
  }

  private finalizeConfirmedOrderSideEffects(
    order: InternalOrder,
    appliedOfferId: string | null,
    identity: { userId?: string; guestToken?: string },
    now: Date,
  ): void {
    // 1. Issue sequential Invoice / Bill of Supply record
    if (!order.invoiceNumber) {
      const invNumber = this.nextInvoiceNumber();
      order.invoiceNumber = invNumber;
      this.documents.unshift({
        id: crypto.randomUUID(),
        orderId: order.id,
        orderNumber: order.orderNumber,
        documentType: 'invoice',
        documentNumber: invNumber,
        gstEnabledAtIssue: order.gstSummary.gstEnabled,
        supplyType: order.gstSummary.supplyType,
        totalMinor: order.payableMinor,
        totalTaxMinor: order.gstSummary.totalTaxMinor,
        storageObjectKey: `private/invoices/${order.orderNumber}/${invNumber}.pdf`,
        issuedAt: now.toISOString(),
      });
    }

    // 2. Record promotion redemption & Buy Again history for signed-in customers
    if (order.userId && appliedOfferId && order.discountMinor > 0) {
      this.deps.commerceStore.recordPromotionRedemption({
        promotionId: appliedOfferId,
        userId: order.userId,
        orderRef: order.orderNumber,
        discountMinor: order.discountMinor,
      });
    }
    if (order.userId) {
      for (const item of order.items) {
        if (item.variantId) {
          this.deps.commerceStore.recordCustomerPurchase({
            userId: order.userId,
            variantId: item.variantId,
            quantity: item.quantity,
          });
        }
      }
    }

    // 3. Clear bag after confirmed order
    this.deps.commerceStore.clearCartAfterOrder(identity, now);

    // 4. Stage 8 — Emit zero-PII Kafka outbox event & consent-gated notifications
    void this.deps.eventPipeline?.onOrderConfirmed({
      orderId: order.id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      paymentMethod: order.paymentMethod,
      recipientEmail: order.shippingAddress.email ?? null,
      recipientPhoneE164: order.shippingAddress.phoneE164,
      estimatedDispatchDateIst: order.estimatedDispatchDateIst,
      now,
    });
  }

  // ==========================================================================
  // 4. Raw-Body HMAC Payment Webhooks, UPI Reconciliation & Late-Success Queue
  // ==========================================================================

  public processPaymentWebhook(input: {
    provider: PaymentProviderName;
    rawBody: Buffer;
    signatureHeader: string | undefined;
    eventId: string;
    eventType: 'payment.captured' | 'payment.failed';
    providerOrderId: string;
    providerPaymentId: string;
    amountMinor: number;
    now?: Date;
  }): { deduplicated: boolean; outcome: string; orderNumber: string | null } {
    const now = input.now ?? new Date();
    const verified = this.deps.paymentGateway.verifyWebhookSignature(
      input.rawBody,
      input.signatureHeader,
    );

    if (!verified) {
      this.webhookEvents.set(`${input.provider}:invalid:${crypto.randomUUID()}`, {
        id: crypto.randomUUID(),
        provider: input.provider,
        eventId: input.eventId || 'unknown',
        eventType: input.eventType,
        signatureVerified: false,
        outcome: 'rejected_invalid_hmac',
        receivedAt: now.toISOString(),
      });
      throw new OrderServiceError(401, 'FORBIDDEN', 'Invalid webhook HMAC signature.');
    }

    const dedupeKey = `${input.provider}:${input.eventId}`;
    const already = this.webhookEvents.get(dedupeKey);
    if (already) {
      return { deduplicated: true, outcome: already.outcome, orderNumber: null };
    }

    const attempt = Array.from(this.paymentAttempts.values()).find(
      (a) => a.providerOrderId === input.providerOrderId,
    );
    if (!attempt) {
      this.webhookEvents.set(dedupeKey, {
        id: crypto.randomUUID(),
        provider: input.provider,
        eventId: input.eventId,
        eventType: input.eventType,
        signatureVerified: true,
        outcome: 'ignored_unknown_provider_order',
        receivedAt: now.toISOString(),
      });
      return { deduplicated: false, outcome: 'ignored_unknown_provider_order', orderNumber: null };
    }

    const order = this.orders.get(attempt.orderId)!;
    const outcome = this.applyPaymentCaptureOrFailure({
      order,
      attempt,
      eventType: input.eventType,
      providerPaymentId: input.providerPaymentId,
      amountMinor: input.amountMinor,
      now,
    });

    this.webhookEvents.set(dedupeKey, {
      id: crypto.randomUUID(),
      provider: input.provider,
      eventId: input.eventId,
      eventType: input.eventType,
      signatureVerified: true,
      outcome,
      receivedAt: now.toISOString(),
    });

    return { deduplicated: false, outcome, orderNumber: order.orderNumber };
  }

  /**
   * Sandbox convenience helper for live dev UI checkout: constructs and signs a real
   * raw-body HMAC webhook using the server's PaymentGateway and runs it through the
   * exact same verification & capture path as production Razorpay/Cashfree webhooks.
   */
  public captureSandboxPayment(input: {
    orderNumber: string;
    now?: Date;
  }): OrderDto {
    const order = this.getInternalOrderByNumberOrThrow(input.orderNumber);
    const attempt = Array.from(this.paymentAttempts.values()).find(
      (a) => a.orderId === order.id,
    );
    if (!attempt) {
      throw new OrderServiceError(404, 'NOT_FOUND', 'No prepaid payment attempt found for this order.');
    }
    if (attempt.provider !== 'sandbox') {
      throw new OrderServiceError(
        400,
        'VALIDATION_ERROR',
        'Sandbox capture is only enabled when PAYMENT_PROVIDER is sandbox.',
      );
    }

    const providerPaymentId = `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
    const eventPayload = {
      eventId: `evt_sbx_${crypto.randomBytes(6).toString('hex')}`,
      eventType: 'payment.captured' as const,
      providerOrderId: attempt.providerOrderId,
      providerPaymentId,
      amountMinor: attempt.amountMinor,
    };
    const rawBody = Buffer.from(JSON.stringify(eventPayload), 'utf8');
    const signature = this.deps.paymentGateway.signWebhookPayloadForDev(rawBody);

    this.processPaymentWebhook({
      provider: attempt.provider,
      rawBody,
      signatureHeader: signature,
      ...eventPayload,
      now: input.now,
    });

    return this.toOrderDto(order, false);
  }

  private applyPaymentCaptureOrFailure(input: {
    order: InternalOrder;
    attempt: PaymentAttemptDto;
    eventType: 'payment.captured' | 'payment.failed';
    providerPaymentId: string;
    amountMinor: number;
    now: Date;
  }): string {
    const { order, attempt, now } = input;

    if (input.eventType === 'payment.failed') {
      if (attempt.status === 'created') {
        attempt.status = 'failed';
        attempt.updatedAt = now.toISOString();
      }
      return 'payment_failed_recorded';
    }

    if (attempt.status === 'captured') {
      return 'already_captured';
    }

    // Check if the 15-minute reservation/order already expired before payment captured!
    const isExpired =
      attempt.status === 'expired' ||
      order.status === 'expired' ||
      Date.parse(attempt.expiresAt) < now.getTime();

    if (isExpired) {
      // NEVER silently oversell an expired hold -> route to Late-Success Reconciliation Exception Queue
      attempt.status = 'late_captured';
      attempt.providerPaymentId = input.providerPaymentId;
      attempt.updatedAt = now.toISOString();
      order.status = 'requires_reconciliation';
      order.paymentStatus = 'late_captured_exception';
      order.updatedAt = now.toISOString();

      const exc: LateSuccessExceptionDto = {
        id: crypto.randomUUID(),
        orderId: order.id,
        orderNumber: order.orderNumber,
        provider: attempt.provider,
        providerPaymentId: input.providerPaymentId,
        amountMinor: input.amountMinor,
        status: 'open',
        resolutionNotes: null,
        detectedAt: now.toISOString(),
        resolvedAt: null,
      };
      this.lateSuccessExceptions.set(exc.id, exc);
      return 'routed_to_late_success_exception_queue';
    }

    // Normal in-window capture: commit stock reservation & confirm order!
    if (attempt.reservationId) {
      this.deps.commerceStore.commitReservation(attempt.reservationId, order.orderNumber, now);
    }
    attempt.status = 'captured';
    attempt.providerPaymentId = input.providerPaymentId;
    attempt.updatedAt = now.toISOString();

    order.status = 'confirmed';
    order.paymentStatus = 'captured';
    order.updatedAt = now.toISOString();
    this.finalizeConfirmedOrderSideEffects(
      order,
      null,
      { userId: order.userId ?? undefined },
      now,
    );
    return 'order_confirmed';
  }

  /**
   * Executes T+2m / T+5m / T+14m UPI status polling & T+15m auto-expiry sweep.
   */
  public async runUpiReconciliationAndExpirySweep(now: Date = new Date()): Promise<{
    polledCount: number;
    capturedCount: number;
    expiredCount: number;
  }> {
    let polledCount = 0;
    let capturedCount = 0;
    let expiredCount = 0;

    for (const attempt of this.paymentAttempts.values()) {
      if (attempt.status !== 'created') continue;
      const order = this.orders.get(attempt.orderId);
      if (!order) continue;

      polledCount += 1;
      const gwStatus = await this.deps.paymentGateway.fetchPaymentStatus(attempt.providerOrderId);

      if (gwStatus.status === 'captured' && gwStatus.providerPaymentId) {
        const outcome = this.applyPaymentCaptureOrFailure({
          order,
          attempt,
          eventType: 'payment.captured',
          providerPaymentId: gwStatus.providerPaymentId,
          amountMinor: attempt.amountMinor,
          now,
        });
        if (outcome === 'order_confirmed') capturedCount += 1;
        continue;
      }

      if (Date.parse(attempt.expiresAt) <= now.getTime()) {
        attempt.status = 'expired';
        attempt.updatedAt = now.toISOString();
        order.status = 'expired';
        order.paymentStatus = 'expired';
        order.updatedAt = now.toISOString();
        if (attempt.reservationId) {
          this.deps.commerceStore.releaseReservation(
            attempt.reservationId,
            `Prepaid UPI attempt expired at T+15m for ${order.orderNumber}`,
            'expired',
            now,
          );
        }
        expiredCount += 1;
      }
    }

    return { polledCount, capturedCount, expiredCount };
  }

  // ==========================================================================
  // 5. Customer Ownership-Enforced Reads & PDF Document Rendering
  // ==========================================================================

  private getInternalOrderByNumberOrThrow(orderNumber: string): InternalOrder {
    const id = this.ordersByNumber.get(orderNumber.trim());
    if (!id) {
      throw new OrderServiceError(404, 'NOT_FOUND', `Order ${orderNumber} not found.`);
    }
    return this.orders.get(id)!;
  }

  private assertCanReadOrder(
    order: InternalOrder,
    actor: { userId?: string; role?: string; guestOrderAccessToken?: string },
  ): void {
    if (actor.role === 'owner_admin') return;
    if (actor.userId && order.userId && actor.userId === order.userId) return;
    if (
      actor.guestOrderAccessToken &&
      order.guestAccessTokenHash &&
      timingSafeEqualsHex(order.guestAccessTokenHash, sha256Hex(actor.guestOrderAccessToken.trim()))
    ) {
      return;
    }
    throw new OrderServiceError(403, 'FORBIDDEN', 'You do not have permission to access this order.');
  }

  public listCustomerOrders(userId: string): OrderDto[] {
    return Array.from(this.orders.values())
      .filter((o) => o.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => this.toOrderDto(o, false));
  }

  public getOrderForActor(
    orderNumber: string,
    actor: { userId?: string; role?: string; guestOrderAccessToken?: string },
  ): OrderDto {
    const order = this.getInternalOrderByNumberOrThrow(orderNumber);
    this.assertCanReadOrder(order, actor);
    return this.toOrderDto(order, actor.role === 'owner_admin');
  }

  public renderOrderDocumentPdf(
    orderNumber: string,
    docType: 'invoice' | 'gift_slip' | 'credit_note',
    actor: { userId?: string; role?: string; guestOrderAccessToken?: string },
  ): { buffer: Buffer; filename: string } {
    const order = this.getInternalOrderByNumberOrThrow(orderNumber);
    this.assertCanReadOrder(order, actor);

    if (docType === 'gift_slip') {
      const buffer = buildPriceFreeGiftPackingSlipPdf({
        orderNumber: order.orderNumber,
        recipientName: order.giftNote?.recipientName || order.shippingAddress.recipientName,
        senderName: order.giftNote?.senderName || 'CHINTAMANI Devotee',
        giftMessage:
          order.giftNote?.message || 'Wishing peace, light, and auspicious beginnings.',
        shippingCityStatePin: `${order.shippingAddress.city}, ${order.shippingAddress.stateCode} ${order.shippingAddress.pinCode}`,
        estimatedDispatchDateIst: order.estimatedDispatchDateIst,
        items: order.items.map((i) => ({
          title: i.title,
          variantLabel: i.variantLabel,
          quantity: i.quantity,
          sku: i.sku,
        })),
      });
      return {
        buffer,
        filename: `${order.orderNumber}-gift-packing-slip.pdf`,
      };
    }

    if (docType === 'credit_note' && !order.creditNoteNumber) {
      throw new OrderServiceError(404, 'NOT_FOUND', 'No Credit Note has been issued for this order.');
    }

    const docNumber =
      docType === 'credit_note'
        ? order.creditNoteNumber!
        : order.invoiceNumber ?? `${this.gstProfile.invoicePrefix}-DRAFT`;

    const buffer = buildTaxInvoicePdf({
      documentType: docType,
      documentNumber: docNumber,
      originalInvoiceNumber: docType === 'credit_note' ? order.invoiceNumber ?? undefined : undefined,
      orderNumber: order.orderNumber,
      issuedAtIso: order.createdAt,
      legalBusinessName: this.gstProfile.legalBusinessName,
      gstEnabled: order.gstSummary.gstEnabled,
      gstin: this.gstProfile.gstin,
      sellerStateCode: this.gstProfile.sellerStateCode,
      registeredAddress: this.gstProfile.registeredAddress,
      supplyType: order.gstSummary.supplyType,
      buyerName: order.shippingAddress.recipientName,
      buyerAddressLine: [order.shippingAddress.line1, order.shippingAddress.landmark]
        .filter(Boolean)
        .join(', '),
      buyerCityStatePin: `${order.shippingAddress.city}, ${order.shippingAddress.stateCode} - ${order.shippingAddress.pinCode}`,
      buyerPhone: order.shippingAddress.phoneE164,
      paymentMethodLabel:
        order.paymentMethod === 'cod'
          ? 'Cash on Delivery (INR)'
          : order.paymentMethod === 'replacement_free'
            ? 'Linked Replacement (Rs. 0.00)'
            : 'Prepaid UPI / Card (INR)',
      lines: order.items.map((i) => ({
        sku: i.sku,
        title: i.title,
        hsnCode: i.hsnCode,
        quantity: i.quantity,
        unitMrpMinor: i.unitMrpMinor,
        allocatedDiscountMinor: i.allocatedDiscountMinor,
        taxableValueMinor: i.taxableValueMinor,
        gstRateBps: i.gstRateBps,
        cgstMinor: i.cgstMinor,
        sgstMinor: i.sgstMinor,
        igstMinor: i.igstMinor,
        lineNetMinor: i.lineNetMinor,
      })),
      grossMerchandiseMinor: order.merchandiseSubtotalMinor,
      discountMinor: order.discountMinor,
      shippingFeeMinor: order.shippingFeeMinor,
      codFeeMinor: order.codFeeMinor,
      totalTaxableValueMinor: order.gstSummary.totalTaxableValueMinor,
      totalCgstMinor: order.gstSummary.totalCgstMinor,
      totalSgstMinor: order.gstSummary.totalSgstMinor,
      totalIgstMinor: order.gstSummary.totalIgstMinor,
      grandTotalMinor: order.payableMinor,
    });

    return {
      buffer,
      filename: `${docNumber}.pdf`,
    };
  }

  // ==========================================================================
  // 6. Owner Admin: Orders, Linked Replacement, COD/RTO, Payments Recon & GST
  // ==========================================================================

  public listAdminOrders(): OrderDto[] {
    return Array.from(this.orders.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => this.toOrderDto(o, true));
  }

  public updateOrderFulfilment(input: {
    orderNumber: string;
    status?: 'confirmed' | 'packed' | 'dispatched' | 'delivered';
    shareTrackingLink?: boolean;
    courierName?: string | null;
    awbNumber?: string | null;
    trackingUrl?: string | null;
  }): OrderDto {
    const order = this.getInternalOrderByNumberOrThrow(input.orderNumber);

    if (input.trackingUrl) {
      let parsed: URL;
      try {
        parsed = new URL(input.trackingUrl);
      } catch {
        throw new OrderServiceError(400, 'VALIDATION_ERROR', 'Tracking URL must be a valid http(s) URL.');
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new OrderServiceError(400, 'VALIDATION_ERROR', 'Tracking URL must use https:// or http://.');
      }
    }

    if (input.status) {
      order.status = input.status;
      if (input.status === 'delivered' && order.paymentMethod === 'cod') {
        order.paymentStatus = 'cod_collected';
      }
    }
    if (input.shareTrackingLink !== undefined) {
      order.shareTrackingLink = input.shareTrackingLink;
    }
    if (input.courierName !== undefined) {
      order.courierName = input.courierName?.trim() || null;
    }
    if (input.awbNumber !== undefined) {
      order.awbNumber = input.awbNumber?.trim() || null;
    }
    if (input.trackingUrl !== undefined) {
      order.trackingUrl = input.trackingUrl?.trim() || null;
    }

    order.updatedAt = new Date().toISOString();

    if (input.status) {
      void this.deps.eventPipeline?.onOrderStatusProgressed({
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId: order.userId,
        status: input.status,
        recipientEmail: order.shippingAddress.email ?? null,
        recipientPhoneE164: order.shippingAddress.phoneE164,
        shareTrackingLink: order.shareTrackingLink,
      });
    }

    return this.toOrderDto(order, true);
  }

  /**
   * Creates an audited Linked Replacement Order with strictly payableMinor === 0
   * and parentOrderId pointing to the original delivered/damaged order.
   */
  public createLinkedReplacementOrder(input: {
    parentOrderNumber: string;
    reason: string;
    actorId: string;
    now?: Date;
  }): OrderDto {
    const now = input.now ?? new Date();
    const parent = this.getInternalOrderByNumberOrThrow(input.parentOrderNumber);

    // Reserve & commit replacement stock from canonical sellable units
    const reservationItems = parent.items.flatMap((i) =>
      i.sellableUnitRefs.map((ref) => ({
        sellableUnitId: ref.sellableUnitId,
        quantity: ref.quantity,
      })),
    );
    const replacementNumber = this.nextOrderNumber();
    if (reservationItems.length > 0) {
      const res = this.deps.commerceStore.createCheckoutReservation({
        cartId: `repl-${parent.orderNumber}`,
        items: reservationItems,
        ttlMinutes: 15,
        actorId: input.actorId,
        now,
      });
      this.deps.commerceStore.commitReservation(res.id, replacementNumber, now);
    }

    const zeroGst = calculateGstOrderSummary({
      gstEnabled: false,
      sellerStateCode: this.gstProfile.sellerStateCode,
      buyerStateCode: mapAlphaStateToGstCode(parent.shippingAddress.stateCode),
      lines: parent.items.map((i) => ({
        lineId: i.id,
        unitMrpMinor: 0,
        quantity: i.quantity,
        gstRateBps: 0,
      })),
      orderDiscountMinor: 0,
      shippingFeeMinor: 0,
      codFeeMinor: 0,
    });

    const serviceability = this.deps.shippingStore.checkServiceability({
      pinCode: parent.shippingAddress.pinCode,
      postDiscountSubtotalMinor: 0,
      referenceTimestampIso: now.toISOString(),
    });

    const replId = crypto.randomUUID();
    const replacement: InternalOrder = {
      id: replId,
      orderNumber: replacementNumber,
      parentOrderId: parent.id,
      parentOrderNumber: parent.orderNumber,
      userId: parent.userId,
      guestAccessTokenHash: parent.guestAccessTokenHash,
      idempotencyKey: `repl:${parent.id}:${crypto.randomUUID()}`,
      quoteHash: sha256Hex(`replacement:${parent.id}:${now.toISOString()}`),
      reservationId: null,
      status: 'confirmed',
      paymentMethod: 'replacement_free',
      paymentStatus: 'waived_replacement',
      isGiftOrder: parent.isGiftOrder,
      giftNote: parent.giftNote,
      finalityPolicyVersion: ORDER_FINALITY_POLICY_VERSION,
      finalityAcknowledgedAt: now.toISOString(),
      shippingAddress: { ...parent.shippingAddress },
      items: parent.items.map((i) => ({
        ...i,
        id: crypto.randomUUID(),
        unitMrpMinor: 0,
        allocatedDiscountMinor: 0,
        lineNetMinor: 0,
        taxableValueMinor: 0,
        cgstMinor: 0,
        sgstMinor: 0,
        igstMinor: 0,
      })),
      merchandiseSubtotalMinor: 0,
      discountMinor: 0,
      shippingFeeMinor: 0,
      codFeeMinor: 0,
      payableMinor: 0, // Strict Blueprint v3.3 invariant!
      gstSummary: zeroGst,
      estimatedDispatchDateIst: serviceability.dispatch.estimatedDispatchDateIst,
      estimatedDeliveryStartIst: serviceability.estimatedDeliveryStartIst,
      estimatedDeliveryEndIst: serviceability.estimatedDeliveryEndIst,
      shareTrackingLink: false,
      courierName: null,
      awbNumber: null,
      trackingUrl: null,
      invoiceNumber: null,
      creditNoteNumber: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.orders.set(replId, replacement);
    this.ordersByNumber.set(replacementNumber, replId);
    return this.toOrderDto(replacement, true);
  }

  // --------------------------------------------------------------------------
  // COD & RTO QC Workflow + Repeat-RTO Suppression
  // --------------------------------------------------------------------------

  public getCodRtoOverview(): {
    codOrders: OrderDto[];
    rtoRecords: CodRtoRecordDto[];
    suppressedPhones: CodSuppressedPhoneDto[];
  } {
    const codOrders = Array.from(this.orders.values())
      .filter((o) => o.paymentMethod === 'cod')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => this.toOrderDto(o, true));

    return {
      codOrders,
      rtoRecords: Array.from(this.rtoRecords.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
      suppressedPhones: Array.from(this.suppressedPhones.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    };
  }

  public initiateCodRto(input: {
    orderNumber: string;
    reason: string;
    now?: Date;
  }): CodRtoRecordDto {
    const now = input.now ?? new Date();
    const order = this.getInternalOrderByNumberOrThrow(input.orderNumber);
    if (order.paymentMethod !== 'cod') {
      throw new OrderServiceError(400, 'VALIDATION_ERROR', 'RTO workflow applies to COD orders.');
    }

    order.status = 'rto_initiated';
    order.updatedAt = now.toISOString();

    const record: CodRtoRecordDto = {
      id: crypto.randomUUID(),
      orderId: order.id,
      orderNumber: order.orderNumber,
      phoneE164: order.shippingAddress.phoneE164,
      recipientName: order.shippingAddress.recipientName,
      payableMinor: order.payableMinor,
      status: 'RTO_INITIATED',
      reason: input.reason.trim(),
      qcNotes: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.rtoRecords.set(order.id, record);

    // Track repeat-RTO count for phone number (auto-suppresses COD at >= 2 RTOs)
    const phone = order.shippingAddress.phoneE164;
    const prev = this.suppressedPhones.get(phone);
    const nextCount = (prev?.rtoCount ?? 0) + 1;
    const autoSuppress = nextCount >= 2;
    this.suppressedPhones.set(phone, {
      phoneE164: phone,
      rtoCount: nextCount,
      suppressed: prev?.suppressed || autoSuppress,
      reason: autoSuppress
        ? `Auto-suppressed after ${nextCount} undelivered COD RTO incidents`
        : `${nextCount} COD RTO incident recorded`,
      updatedAt: now.toISOString(),
    });

    return { ...record };
  }

  public markRtoReceivedQcPending(orderNumber: string, now: Date = new Date()): CodRtoRecordDto {
    const order = this.getInternalOrderByNumberOrThrow(orderNumber);
    const rec = this.rtoRecords.get(order.id);
    if (!rec) {
      throw new OrderServiceError(404, 'NOT_FOUND', 'No active RTO record found for this order.');
    }
    rec.status = 'RTO_RECEIVED_QC_PENDING';
    rec.updatedAt = now.toISOString();
    order.status = 'rto_received_qc_pending';
    order.updatedAt = now.toISOString();
    return { ...rec };
  }

  public completeRtoQc(input: {
    orderNumber: string;
    outcome: 'restock' | 'damaged_writeoff';
    qcNotes: string;
    actorId: string;
    now?: Date;
  }): CodRtoRecordDto {
    const now = input.now ?? new Date();
    const order = this.getInternalOrderByNumberOrThrow(input.orderNumber);
    const rec = this.rtoRecords.get(order.id);
    if (!rec) {
      throw new OrderServiceError(404, 'NOT_FOUND', 'No RTO record found for this order.');
    }
    if (rec.status === 'RESTOCKED' || rec.status === 'DAMAGED_WRITEOFF') {
      throw new OrderServiceError(409, 'CONFLICT', 'RTO quality inspection was already completed.');
    }

    if (input.outcome === 'restock') {
      for (const item of order.items) {
        for (const ref of item.sellableUnitRefs) {
          this.deps.commerceStore.restockFromRtoQc({
            sellableUnitId: ref.sellableUnitId,
            quantity: ref.quantity,
            orderNumber: order.orderNumber,
            actorId: input.actorId,
            qcNotes: input.qcNotes,
            now,
          });
        }
      }
      rec.status = 'RESTOCKED';
      order.status = 'rto_restocked';
    } else {
      // Damaged write-off does NOT increment sellable onHand stock
      rec.status = 'DAMAGED_WRITEOFF';
      order.status = 'rto_damaged_writeoff';
    }

    rec.qcNotes = input.qcNotes.trim();
    rec.updatedAt = now.toISOString();
    order.updatedAt = now.toISOString();
    return { ...rec };
  }

  public setPhoneCodSuppression(input: {
    phone: string;
    suppressed: boolean;
    reason: string;
  }): CodSuppressedPhoneDto {
    let phoneE164: string;
    try {
      phoneE164 = normalizeIndianPhone(input.phone);
    } catch {
      throw new OrderServiceError(400, 'VALIDATION_ERROR', 'Invalid Indian +91 mobile number.');
    }
    const existing = this.suppressedPhones.get(phoneE164);
    const updated: CodSuppressedPhoneDto = {
      phoneE164,
      rtoCount: existing?.rtoCount ?? 0,
      suppressed: input.suppressed,
      reason: input.reason.trim(),
      updatedAt: new Date().toISOString(),
    };
    this.suppressedPhones.set(phoneE164, updated);
    return { ...updated };
  }

  // --------------------------------------------------------------------------
  // Payments Reconciliation & Late-Success Exception Queue
  // --------------------------------------------------------------------------

  public getPaymentsReconOverview(): {
    provider: PaymentProviderName;
    attempts: PaymentAttemptDto[];
    exceptions: LateSuccessExceptionDto[];
    recentWebhooks: WebhookEventRecord[];
    scheduledQStashJobs: ScheduledReconciliationJob[];
  } {
    return {
      provider: this.deps.paymentGateway.provider,
      attempts: Array.from(this.paymentAttempts.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      exceptions: Array.from(this.lateSuccessExceptions.values()).sort((a, b) =>
        b.detectedAt.localeCompare(a.detectedAt),
      ),
      recentWebhooks: Array.from(this.webhookEvents.values())
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
        .slice(0, 40),
      scheduledQStashJobs: this.deps.qstashScheduler.listRecentJobs(30),
    };
  }

  public async resolveLateSuccessException(input: {
    exceptionId: string;
    action: 'fulfill_if_available' | 'refund_customer';
    notes: string;
    actorId: string;
    now?: Date;
  }): Promise<LateSuccessExceptionDto> {
    const now = input.now ?? new Date();
    const exc = this.lateSuccessExceptions.get(input.exceptionId);
    if (!exc) {
      throw new OrderServiceError(404, 'NOT_FOUND', 'Late-success exception not found.');
    }
    if (exc.status !== 'open') {
      throw new OrderServiceError(409, 'CONFLICT', 'This exception has already been resolved.');
    }

    const order = this.orders.get(exc.orderId)!;
    const attempt = Array.from(this.paymentAttempts.values()).find(
      (a) => a.orderId === order.id,
    );

    if (input.action === 'fulfill_if_available') {
      const reservationItems = order.items.flatMap((i) =>
        i.sellableUnitRefs.map((ref) => ({
          sellableUnitId: ref.sellableUnitId,
          quantity: ref.quantity,
        })),
      );
      const freshHold = this.deps.commerceStore.createCheckoutReservation({
        cartId: `late-recon-${order.orderNumber}`,
        items: reservationItems,
        ttlMinutes: 15,
        actorId: input.actorId,
        now,
      });
      this.deps.commerceStore.commitReservation(freshHold.id, order.orderNumber, now);
      order.status = 'confirmed';
      order.paymentStatus = 'captured';
      order.updatedAt = now.toISOString();
      if (attempt) {
        attempt.status = 'captured';
        attempt.updatedAt = now.toISOString();
      }
      this.finalizeConfirmedOrderSideEffects(
        order,
        null,
        { userId: order.userId ?? undefined },
        now,
      );
      exc.status = 'fulfilled';
    } else {
      await this.deps.paymentGateway.initiateRefund(
        exc.providerPaymentId,
        exc.amountMinor,
        input.notes,
      );
      order.status = 'refunded';
      order.paymentStatus = 'refunded';
      order.updatedAt = now.toISOString();
      if (attempt) {
        attempt.status = 'refunded';
        attempt.updatedAt = now.toISOString();
      }
      exc.status = 'refunded';
    }

    exc.resolutionNotes = input.notes.trim();
    exc.resolvedAt = now.toISOString();
    return { ...exc };
  }

  // --------------------------------------------------------------------------
  // GST Profile & Sequential Invoices / Credit Notes
  // --------------------------------------------------------------------------

  public getGstOverview(): {
    profile: GstStoreProfileDto;
    documents: OrderDocumentRecord[];
  } {
    return {
      profile: { ...this.gstProfile },
      documents: this.documents.map((d) => ({ ...d })),
    };
  }

  public updateGstProfile(input: {
    gstEnabled: boolean;
    legalBusinessName?: string;
    gstin?: string | null;
    sellerStateCode?: string;
    registeredAddress?: string;
    accountantSignOffConfirmed?: boolean;
  }): GstStoreProfileDto {
    const nextGstin = input.gstin?.trim().toUpperCase() || null;

    if (input.gstEnabled) {
      if (!nextGstin || !GSTIN_REGEX.test(nextGstin)) {
        throw new OrderServiceError(
          400,
          'VALIDATION_ERROR',
          'A valid 15-character Indian GSTIN is required before enabling GST tax invoicing.',
        );
      }
      if (!input.accountantSignOffConfirmed && !this.gstProfile.accountantSignedOffAt) {
        throw new OrderServiceError(
          400,
          'VALIDATION_ERROR',
          'Confirm accountant sign-off before enabling live GST invoicing.',
        );
      }
    }

    const nowIso = new Date().toISOString();
    this.gstProfile = {
      ...this.gstProfile,
      gstEnabled: input.gstEnabled,
      legalBusinessName: input.legalBusinessName?.trim() || this.gstProfile.legalBusinessName,
      gstin: nextGstin,
      sellerStateCode: input.sellerStateCode
        ? mapAlphaStateToGstCode(input.sellerStateCode)
        : nextGstin
          ? nextGstin.slice(0, 2)
          : this.gstProfile.sellerStateCode,
      registeredAddress: input.registeredAddress?.trim() || this.gstProfile.registeredAddress,
      accountantSignedOffAt:
        input.gstEnabled && input.accountantSignOffConfirmed
          ? nowIso
          : this.gstProfile.accountantSignedOffAt,
      updatedAt: nowIso,
    };

    return { ...this.gstProfile };
  }

  public issueCreditNote(orderNumber: string, now: Date = new Date()): OrderDocumentRecord {
    const order = this.getInternalOrderByNumberOrThrow(orderNumber);
    if (!order.invoiceNumber) {
      throw new OrderServiceError(
        409,
        'CONFLICT',
        'Cannot issue a Credit Note before an Invoice exists for this order.',
      );
    }
    if (order.creditNoteNumber) {
      throw new OrderServiceError(
        409,
        'CONFLICT',
        `Credit Note ${order.creditNoteNumber} already issued for ${order.orderNumber}.`,
      );
    }

    const cnNumber = this.nextCreditNoteNumber();
    order.creditNoteNumber = cnNumber;
    order.updatedAt = now.toISOString();

    const doc: OrderDocumentRecord = {
      id: crypto.randomUUID(),
      orderId: order.id,
      orderNumber: order.orderNumber,
      documentType: 'credit_note',
      documentNumber: cnNumber,
      originalInvoiceNumber: order.invoiceNumber,
      gstEnabledAtIssue: order.gstSummary.gstEnabled,
      supplyType: order.gstSummary.supplyType,
      totalMinor: order.payableMinor,
      totalTaxMinor: order.gstSummary.totalTaxMinor,
      storageObjectKey: `private/credit-notes/${order.orderNumber}/${cnNumber}.pdf`,
      issuedAt: now.toISOString(),
    };
    this.documents.unshift(doc);
    return { ...doc };
  }
}
