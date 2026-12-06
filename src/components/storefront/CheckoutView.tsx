import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Gift,
  Lock,
  MapPin,
  Package,
  ShieldCheck,
  Smartphone,
  Truck,
} from 'lucide-react';
import {
  ApiClientError,
  authApi,
  type AuthSessionUser,
  type CustomerAddressDto,
} from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { downloadOrderPdfDocument, orderApi } from '../../lib/order-client.ts';
import { formatIstShortDate, shippingApi } from '../../lib/shipping-client.ts';
import type { CartSummaryDto } from '../../services/commerce-store.ts';
import type { CheckoutQuoteDto, OrderDto } from '../../services/order-store.ts';
import type { PinDirectoryRecord } from '../../services/shipping-store.ts';
import { AnimatedGliderTabs } from '../gallery/AnimatedGliderTabs.tsx';
import { SlidingCount, SlidingInrPrice } from '../gallery/SlidingNumber.tsx';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { ChintamaniWordmark, LuxButton } from './StorefrontMotifs.tsx';

export interface CheckoutViewProps {
  cart: CartSummaryDto | null;
  authToken: string | null;
  authUser: AuthSessionUser | null;
  guestCartToken: string | null;
  onOpenAuthModal: () => void;
  onOrderCompleted: () => void;
  onNavigate: (path: string) => void;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

const INPUT_CLASS =
  'w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--action)] focus:bg-[var(--card)] focus:outline-none';

export function CheckoutView({
  cart,
  authToken,
  authUser,
  guestCartToken,
  onOpenAuthModal,
  onOrderCompleted,
  onNavigate,
}: CheckoutViewProps) {
  const reduced = usePrefersReducedMotion();
  const confirmationCardRef = useRef<HTMLElement | null>(null);

  // Saved addresses for signed-in customer
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddressDto[]>([]);

  // Delivery address fields
  const [recipientName, setRecipientName] = useState(authUser?.name ?? '');
  const [phone, setPhone] = useState(authUser?.phoneE164 ?? '');
  const [email, setEmail] = useState(authUser?.email ?? '');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('MH');
  const [pinLookup, setPinLookup] = useState<PinDirectoryRecord | null>(null);
  const [pinLookupError, setPinLookupError] = useState<string | null>(null);

  // Gift checkout + Live Gift Note Preview
  const [isGiftOrder, setIsGiftOrder] = useState(false);
  const [giftRecipientName, setGiftRecipientName] = useState('');
  const [giftSenderName, setGiftSenderName] = useState(authUser?.name ?? '');
  const [giftMessage, setGiftMessage] = useState('');

  // Payment method
  const [paymentMethod, setPaymentMethod] = useState<'prepaid_upi_card' | 'cod'>('prepaid_upi_card');

  // Hashed quote state
  const [quote, setQuote] = useState<CheckoutQuoteDto | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // COD per-order OTP verification state
  const [codOtpSent, setCodOtpSent] = useState<{
    phoneMasked: string;
    expiresInSeconds: number;
    devPreviewOtp?: string;
  } | null>(null);
  const [codOtpInput, setCodOtpInput] = useState('');
  const [codOtpVerified, setCodOtpVerified] = useState(false);
  const [codOtpBusy, setCodOtpBusy] = useState(false);

  // Finality acknowledgement + idempotent placement
  const [finalityAccepted, setFinalityAccepted] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);

  // Placed order + sandbox capture state
  const [placedOrder, setPlacedOrder] = useState<OrderDto | null>(null);
  const [guestOrderToken, setGuestOrderToken] = useState<string | null>(null);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const hasBackorderInCart = useMemo(
    () => Boolean(cart?.items.some((i) => i.stockState === 'backorder')),
    [cart],
  );

  // Load saved addresses if signed in
  useEffect(() => {
    if (!authToken) {
      setSavedAddresses([]);
      return;
    }
    let active = true;
    authApi
      .listAddresses(authToken)
      .then((res) => {
        if (!active) return;
        setSavedAddresses(res.addresses);
        if (res.addresses.length > 0 && !line1 && !pinCode) {
          const def = res.addresses.find((a) => a.isDefault) ?? res.addresses[0];
          setRecipientName(def.recipientName);
          setPhone(def.phoneE164);
          setLine1(def.line1);
          setLandmark(def.landmark ?? '');
          setCity(def.city);
          setStateCode(def.stateCode);
          setPinCode(def.pinCode);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authToken]);

  // India Post 6-digit PIN auto-fill for City & State
  useEffect(() => {
    if (pinCode.length !== 6) {
      setPinLookup(null);
      setPinLookupError(null);
      return;
    }
    let active = true;
    setPinLookupError(null);
    shippingApi
      .lookupPin(pinCode)
      .then(({ pin }) => {
        if (!active) return;
        setPinLookup(pin);
        setCity(pin.city);
        setStateCode(pin.stateCode);
      })
      .catch((err) => {
        if (!active) return;
        setPinLookup(null);
        setPinLookupError(
          err instanceof ApiClientError ? err.message : 'Enter a valid 6-digit Indian PIN code.',
        );
      });
    return () => {
      active = false;
    };
  }, [pinCode]);

  // Gift orders & backorders force Prepaid
  useEffect(() => {
    if ((isGiftOrder || hasBackorderInCart) && paymentMethod === 'cod') {
      setPaymentMethod('prepaid_upi_card');
    }
  }, [isGiftOrder, hasBackorderInCart, paymentMethod]);

  const invalidateQuote = () => {
    if (quote) {
      setQuote(null);
      setCodOtpSent(null);
      setCodOtpVerified(false);
      setCodOtpInput('');
      setIdempotencyKey(generateIdempotencyKey());
    }
  };

  const handleSelectSavedAddress = (addr: CustomerAddressDto) => {
    setRecipientName(addr.recipientName);
    setPhone(addr.phoneE164);
    setLine1(addr.line1);
    setLandmark(addr.landmark ?? '');
    setCity(addr.city);
    setStateCode(addr.stateCode);
    setPinCode(addr.pinCode);
    invalidateQuote();
  };

  const handleGenerateQuote = async (e: FormEvent) => {
    e.preventDefault();
    setQuoteError(null);
    setPlaceError(null);
    setQuoteBusy(true);
    try {
      const { quote: createdQuote } = await orderApi.createQuote(
        { token: authToken, guestCartToken },
        {
          shippingAddress: {
            recipientName: recipientName.trim(),
            phone: phone.trim(),
            email: email.trim() || undefined,
            line1: line1.trim(),
            landmark: landmark.trim() || undefined,
            city: city.trim(),
            stateCode: stateCode.trim().toUpperCase(),
            pinCode: pinCode.trim(),
          },
          paymentMethod,
          isGiftOrder,
          giftNote: isGiftOrder
            ? {
                recipientName: giftRecipientName.trim() || recipientName.trim(),
                senderName: giftSenderName.trim() || authUser?.name || 'A Well-Wisher',
                message:
                  giftMessage.trim() ||
                  'Wishing warmth, light, and daily blessing to your home.',
              }
            : null,
        },
      );
      setQuote(createdQuote);
      setCodOtpSent(null);
      setCodOtpVerified(false);
      setCodOtpInput('');
      setIdempotencyKey(generateIdempotencyKey());
    } catch (err) {
      setQuote(null);
      setQuoteError(
        err instanceof ApiClientError ? err.message : 'Unable to calculate checkout quote.',
      );
    } finally {
      setQuoteBusy(false);
    }
  };

  const handleRequestCodOtp = async () => {
    if (!quote) return;
    setPlaceError(null);
    setCodOtpBusy(true);
    try {
      const res = await orderApi.requestCodOtp(
        { token: authToken, guestCartToken },
        quote.quoteId,
      );
      setCodOtpSent(res);
      if (res.devPreviewOtp) {
        setCodOtpInput(res.devPreviewOtp);
      }
    } catch (err) {
      setPlaceError(err instanceof ApiClientError ? err.message : 'Failed to send COD OTP.');
    } finally {
      setCodOtpBusy(false);
    }
  };

  const handleVerifyCodOtp = async () => {
    if (!quote) return;
    setPlaceError(null);
    setCodOtpBusy(true);
    try {
      await orderApi.verifyCodOtp(
        { token: authToken, guestCartToken },
        quote.quoteId,
        codOtpInput.trim(),
      );
      setCodOtpVerified(true);
    } catch (err) {
      setPlaceError(err instanceof ApiClientError ? err.message : 'Invalid COD OTP code.');
    } finally {
      setCodOtpBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!quote) return;
    setPlaceError(null);
    setPlaceBusy(true);
    try {
      const res = await orderApi.placeOrder(
        { token: authToken, guestCartToken },
        {
          quoteId: quote.quoteId,
          quoteHash: quote.quoteHash,
          idempotencyKey,
          finalityAcknowledged: finalityAccepted,
        },
      );
      setPlacedOrder(res.order);
      if (res.guestOrderAccessToken) {
        setGuestOrderToken(res.guestOrderAccessToken);
      }
      onOrderCompleted();
    } catch (err) {
      setPlaceError(err instanceof ApiClientError ? err.message : 'Could not place order.');
    } finally {
      setPlaceBusy(false);
    }
  };

  const handleSandboxCapture = async () => {
    if (!placedOrder) return;
    setPlaceError(null);
    setCaptureBusy(true);
    try {
      const { order } = await orderApi.captureSandboxPayment(
        { token: authToken, guestOrderToken },
        placedOrder.orderNumber,
      );
      setPlacedOrder(order);
    } catch (err) {
      setPlaceError(err instanceof ApiClientError ? err.message : 'Sandbox payment capture failed.');
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleDownloadPdf = async (docType: 'invoice' | 'gift_slip' | 'credit_note') => {
    if (!placedOrder) return;
    setPdfError(null);
    try {
      await downloadOrderPdfDocument({
        orderNumber: placedOrder.orderNumber,
        docType,
        token: authToken,
        guestOrderToken,
      });
    } catch (err) {
      setPdfError(err instanceof ApiClientError ? err.message : 'Failed to download PDF.');
    }
  };

  const cartItems = cart?.items ?? [];
  const totalUnitCount = cartItems.reduce((s, i) => s + i.quantity, 0);
  const codBlocked = isGiftOrder || hasBackorderInCart;

  return (
    <div className="min-h-screen bg-[var(--g-main)] text-[var(--ink)]">
      {/* Fixed Quiet Single-Row Checkout Navigation */}
      <header className="unslop-nav">
        <div className="wrap h-full flex items-center justify-between gap-4">
          <a href="#top" className="skip-link">
            Skip to checkout
          </a>

          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="ts-link text-[14px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            <span>Back to catalogue</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="Chintamani home"
            className="cursor-pointer"
          >
            <ChintamaniWordmark />
          </button>

          <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
            <Lock className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
            <span className="hidden sm:inline font-mono">Hashed checkout · INR</span>
          </div>
        </div>
      </header>

      <main id="top" className="wrap pt-[calc(var(--nav)+40px)] pb-20">
        {placedOrder ? (
          <motion.section
            ref={confirmationCardRef}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-3xl ts-card p-6 sm:p-10 space-y-7"
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[var(--line)] pb-6">
              <div>
                <p className="text-[13px] font-medium text-[var(--action)]">
                  {placedOrder.status === 'payment_pending'
                    ? 'Awaiting payment capture · 15-minute stock hold active'
                    : 'Order confirmed · Single-parcel Mon–Sat dispatch'}
                </p>
                <h1 className="mt-1.5 font-display text-[clamp(30px,4vw,42px)] font-normal leading-[1.08] tracking-[-0.02em] text-[var(--ink)]">
                  {placedOrder.orderNumber}
                </h1>
                <p className="mt-2 text-[14px] text-[var(--muted)]">
                  Delivering to {placedOrder.shippingAddress.recipientName} &middot;{' '}
                  {placedOrder.shippingAddress.city}, {placedOrder.shippingAddress.stateCode}{' '}
                  {placedOrder.shippingAddress.pinCode}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-[var(--r-btn)] border px-3.5 py-2 font-mono text-[13px] shrink-0 ${
                  placedOrder.status === 'payment_pending'
                    ? 'border-[#8a5a12]/35 bg-[#f7efe0] text-[#8a5a12]'
                    : 'border-[var(--action)]/30 bg-[#e5ede8] text-[var(--action)]'
                }`}
              >
                {placedOrder.status === 'payment_pending'
                  ? 'Payment pending'
                  : placedOrder.paymentMethod === 'cod'
                    ? 'COD confirmed'
                    : 'Prepaid confirmed'}
              </span>
            </div>

            {placeError && (
              <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c]">
                {placeError}
              </div>
            )}

            {placedOrder.status === 'payment_pending' && (
              <div className="rounded-[var(--r-md)] border border-[#8a5a12]/35 bg-[#f7efe0] p-5 sm:p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-5 w-5 text-[#8a5a12] shrink-0 mt-0.5" />
                  <div className="space-y-1.5 text-[14px] leading-[1.6] text-[var(--ink-soft)]">
                    <p className="font-semibold text-[var(--ink)]">
                      Sandbox payment gateway checkout ({placedOrder.paymentAttempt?.provider ?? 'sandbox'})
                    </p>
                    <p>
                      Stock is reserved for 15 minutes and UPI reconciliation polls are scheduled at
                      T+2m, T+5m, and T+14m. Complete the signed raw-body HMAC{' '}
                      <span className="font-mono">payment.captured</span> webhook below:
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <LuxButton
                    variant="primary"
                    size="md"
                    disabled={captureBusy}
                    onClick={() => void handleSandboxCapture()}
                  >
                    {captureBusy
                      ? 'Verifying HMAC webhook...'
                      : `Complete sandbox payment (${formatInrMinor(placedOrder.payableMinor)})`}
                  </LuxButton>
                  <span className="font-mono text-[13px] text-[var(--muted)]">
                    Provider order: {placedOrder.paymentAttempt?.providerOrderId}
                  </span>
                </div>
              </div>
            )}

            {placedOrder.status !== 'payment_pending' && (
              <div className="rounded-[var(--r-md)] border border-[var(--action)]/30 bg-[#e5ede8] p-5 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-[var(--action)] shrink-0 mt-0.5" />
                <div className="space-y-1.5 text-[14px] leading-[1.6] text-[var(--ink-soft)]">
                  <p className="font-semibold text-[var(--ink)]">
                    Thank you for your CHINTAMANI order.
                  </p>
                  <p>
                    Estimated dispatch:{' '}
                    <strong className="font-mono text-[var(--ink)]">
                      {formatIstShortDate(placedOrder.estimatedDispatchDateIst)}
                    </strong>{' '}
                    (Mon–Sat schedule, 2:00 PM IST cutoff)
                    {placedOrder.estimatedDeliveryStartIst && placedOrder.estimatedDeliveryEndIst && (
                      <>
                        {' '}
                        &middot; Est. delivery:{' '}
                        <strong className="font-mono text-[var(--ink)]">
                          {formatIstShortDate(placedOrder.estimatedDeliveryStartIst)} –{' '}
                          {formatIstShortDate(placedOrder.estimatedDeliveryEndIst)}
                        </strong>
                      </>
                    )}
                    .
                  </p>
                  <p className="text-[var(--muted)]">
                    Order Finality Policy ({placedOrder.finalityPolicyVersion}) acknowledged at{' '}
                    {placedOrder.finalityAcknowledgedAt.slice(0, 19).replace('T', ' ')} UTC.
                  </p>
                </div>
              </div>
            )}

            {/* Order Items & Totals */}
            <div className="rounded-[var(--r-md)] border border-[var(--line)] overflow-hidden divide-y divide-[var(--line)]">
              {placedOrder.items.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 text-[14px]"
                >
                  <div>
                    <p className="font-medium text-[var(--ink)]">{item.title}</p>
                    <p className="mt-0.5 text-[13px] text-[var(--muted)]">
                      {item.variantLabel} &middot; Qty {item.quantity} &middot; HSN {item.hsnCode}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-medium text-[var(--ink)]">
                    {formatInrMinor(item.lineNetMinor)}
                  </span>
                </div>
              ))}
              <div className="px-4 py-4 bg-[var(--g-main)] space-y-2 text-[14px]">
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Pan-India shipping</span>
                  <span className="font-mono tabular-nums">
                    {placedOrder.shippingFeeMinor === 0
                      ? 'Complimentary'
                      : formatInrMinor(placedOrder.shippingFeeMinor)}
                  </span>
                </div>
                {placedOrder.codFeeMinor > 0 && (
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>COD handling fee</span>
                    <span className="font-mono tabular-nums">
                      {formatInrMinor(placedOrder.codFeeMinor)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-medium text-[16px] text-[var(--ink)] pt-2.5 border-t border-[var(--line)]">
                  <span>Total payable (Tax-inclusive)</span>
                  <SlidingInrPrice minorPaise={placedOrder.payableMinor} className="font-semibold" />
                </div>
              </div>
            </div>

            {placedOrder.isGiftOrder && placedOrder.giftNote && (
              <div className="rounded-[var(--r-md)] border border-[var(--line-strong)] bg-[var(--g-main)] p-6 space-y-2">
                <p className="text-[13px] font-medium text-[var(--action)]">
                  Enclosed price-free keepsake card
                </p>
                <p className="font-display text-[20px] text-[var(--ink)]">
                  Dear {placedOrder.giftNote.recipientName},
                </p>
                <p className="text-[15px] leading-6 text-[var(--ink-soft)]">
                  &ldquo;{placedOrder.giftNote.message}&rdquo;
                </p>
                <p className="pt-1 text-[14px] font-medium text-[var(--muted)]">
                  &mdash; {placedOrder.giftNote.senderName}
                </p>
              </div>
            )}

            {pdfError && (
              <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c]">
                {pdfError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {placedOrder.invoiceNumber && (
                <LuxButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('invoice')}
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {placedOrder.gstSummary.gstEnabled ? 'Tax invoice' : 'Bill of supply'} (
                    {placedOrder.invoiceNumber})
                  </span>
                </LuxButton>
              )}
              {placedOrder.isGiftOrder && (
                <LuxButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('gift_slip')}
                >
                  <Gift className="h-4 w-4" />
                  <span>Price-free gift slip PDF</span>
                </LuxButton>
              )}
              <LuxButton variant="primary" size="sm" onClick={() => onNavigate('/shop')}>
                Continue browsing
              </LuxButton>
              {authUser && (
                <LuxButton variant="secondary" size="sm" onClick={() => onNavigate('/account')}>
                  View account orders
                </LuxButton>
              )}
            </div>
          </motion.section>
        ) : cartItems.length === 0 ? (
          <section className="mx-auto max-w-xl ts-card p-12 text-center space-y-5">
            <Package className="mx-auto h-7 w-7 text-[var(--action)]" />
            <h1 className="font-display text-[32px] font-normal tracking-[-0.02em] text-[var(--ink)]">
              Your bag is empty
            </h1>
            <p className="text-[16px] leading-[1.6] text-[var(--ink-soft)]">
              Browse sand-cast brass diyas, Nepal Rudraksha malas, and ceremonial thalis before
              proceeding to checkout.
            </p>
            <LuxButton variant="primary" size="md" onClick={() => onNavigate('/shop')}>
              Browse catalogue
            </LuxButton>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Column: Address, Gift Note, Payment, Finality & Place Order */}
            <div className="lg:col-span-7 space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[var(--line)] pb-6">
                <div>
                  <p className="text-[13px] font-medium text-[var(--muted)]">
                    Pan-India dispatch · Mumbai foundry
                  </p>
                  <h1 className="mt-1.5 font-display text-[clamp(32px,4vw,44px)] font-normal leading-[1.08] tracking-[-0.025em] text-[var(--ink)]">
                    Delivery, gifting &amp; payment
                  </h1>
                </div>
                {!authUser && (
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="ts-link text-[14px] font-medium text-[var(--action)] text-left sm:text-right"
                  >
                    Sign in for saved addresses
                  </button>
                )}
              </div>

              <form onSubmit={handleGenerateQuote} className="space-y-7">
                {/* Delivery Address */}
                <section className="ts-card p-6 sm:p-7 space-y-5">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-4">
                    <h2 className="flex items-center gap-2 text-[15px] font-medium text-[var(--ink)]">
                      <MapPin className="h-4 w-4 text-[var(--action)]" />
                      <span>Indian delivery address</span>
                    </h2>
                    <span className="font-mono text-[13px] text-[var(--muted)]">
                      India Post PIN lookup
                    </span>
                  </div>

                  {savedAddresses.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[13px] font-medium text-[var(--muted)]">
                        Choose a saved address
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {savedAddresses.map((addr) => {
                          const selected = pinCode === addr.pinCode && line1 === addr.line1;
                          return (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => handleSelectSavedAddress(addr)}
                              className={`text-left rounded-[var(--r-md)] border p-4 text-[14px] transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[var(--ink)] bg-[var(--g-main)]'
                                  : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--line-strong)]'
                              }`}
                            >
                              <p className="font-medium text-[var(--ink)]">
                                {addr.label} &middot; {addr.recipientName}
                              </p>
                              <p className="mt-0.5 text-[13px] text-[var(--muted)] truncate">
                                {addr.line1}
                              </p>
                              <p className="mt-1 font-mono text-[13px] text-[var(--ink-soft)]">
                                {addr.city}, {addr.stateCode} {addr.pinCode}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        Recipient full name *
                      </span>
                      <input
                        type="text"
                        required
                        value={recipientName}
                        onChange={(e) => {
                          setRecipientName(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="e.g. Ananya Deshmukh"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        Indian mobile (+91) *
                      </span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="+919876543210"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </label>
                    <label className="sm:col-span-2 space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        Email (invoice &amp; dispatch updates)
                      </span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="name@example.com"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="sm:col-span-2 space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        Flat / house / street address *
                      </span>
                      <input
                        type="text"
                        required
                        value={line1}
                        onChange={(e) => {
                          setLine1(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="Flat 402, Shanti Residency, Linking Road"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        Landmark (optional)
                      </span>
                      <input
                        type="text"
                        value={landmark}
                        onChange={(e) => {
                          setLandmark(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="Near Ganpati Mandir"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        6-digit India PIN code *
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={pinCode}
                        onChange={(e) => {
                          setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                          invalidateQuote();
                        }}
                        placeholder="400001"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        City (auto-filled) *
                      </span>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => {
                          setCity(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="Mumbai"
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[13px] font-medium text-[var(--muted)]">
                        State code (2-letter) *
                      </span>
                      <input
                        type="text"
                        maxLength={2}
                        required
                        value={stateCode}
                        onChange={(e) => {
                          setStateCode(e.target.value.toUpperCase());
                          invalidateQuote();
                        }}
                        placeholder="MH"
                        className={`${INPUT_CLASS} font-mono uppercase`}
                      />
                    </label>
                  </div>

                  {pinLookup && (
                    <p className="rounded-[var(--r-btn)] text-[14px] text-[var(--action)] flex items-center gap-2 border border-[var(--action)]/25 bg-[#e5ede8] px-4 py-3">
                      <Check className="h-4 w-4 shrink-0" />
                      <span>
                        India Post verified: {pinLookup.officeName}, {pinLookup.city},{' '}
                        {pinLookup.stateName} ({pinLookup.regionZone.replace(/_/g, ' ')})
                      </span>
                    </p>
                  )}
                  {pinLookupError && (
                    <p className="rounded-[var(--r-btn)] text-[14px] text-[#9b2c2c] border border-[#9b2c2c]/30 bg-[#fef2f2] px-4 py-3">
                      {pinLookupError}
                    </p>
                  )}
                </section>

                {/* Gift Parcel & Live Cotton Card Preview */}
                <section className="ts-card p-6 sm:p-7 space-y-5">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isGiftOrder}
                      onChange={(e) => {
                        setIsGiftOrder(e.target.checked);
                        invalidateQuote();
                      }}
                      className="mt-1 h-4 w-4 accent-[var(--action)] cursor-pointer"
                    />
                    <div>
                      <span className="flex items-center gap-2 text-[15px] font-medium text-[var(--ink)]">
                        <Gift className="h-4 w-4 text-[var(--action)]" />
                        <span>Send as a gift (price-free slip &amp; cotton note card)</span>
                      </span>
                      <p className="mt-1 text-[14px] leading-[1.55] text-[var(--muted)]">
                        Omits all INR prices from the printed parcel slip and encloses a 300gsm
                        cotton-paper greeting card. Gift orders are Prepaid only.
                      </p>
                    </div>
                  </label>

                  <AnimatePresence initial={false}>
                    {isGiftOrder && (
                      <motion.div
                        key="gift-stationery-panel"
                        initial={reduced ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={reduced ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t border-[var(--line)] pt-5">
                          <div className="space-y-4">
                            <label className="block space-y-1.5">
                              <span className="block text-[13px] font-medium text-[var(--muted)]">
                                Recipient name on card
                              </span>
                              <input
                                type="text"
                                maxLength={100}
                                value={giftRecipientName}
                                onChange={(e) => {
                                  setGiftRecipientName(e.target.value);
                                  invalidateQuote();
                                }}
                                placeholder={recipientName || 'Dear Family'}
                                className={INPUT_CLASS}
                              />
                            </label>
                            <label className="block space-y-1.5">
                              <span className="block text-[13px] font-medium text-[var(--muted)]">
                                Signed from
                              </span>
                              <input
                                type="text"
                                maxLength={100}
                                value={giftSenderName}
                                onChange={(e) => {
                                  setGiftSenderName(e.target.value);
                                  invalidateQuote();
                                }}
                                placeholder="With warmth, ..."
                                className={INPUT_CLASS}
                              />
                            </label>
                            <label className="block space-y-1.5">
                              <span className="flex items-center justify-between text-[13px] font-medium text-[var(--muted)]">
                                <span>Personal note</span>
                                <span className="font-mono text-[13px]">
                                  {giftMessage.length}/260
                                </span>
                              </span>
                              <textarea
                                rows={3}
                                maxLength={260}
                                value={giftMessage}
                                onChange={(e) => {
                                  setGiftMessage(e.target.value);
                                  invalidateQuote();
                                }}
                                placeholder="Wishing warmth, light, and daily blessing to your home."
                                className={INPUT_CLASS}
                              />
                            </label>
                          </div>

                          {/* Live Letterpress Cotton Stationery Preview */}
                          <div className="rounded-[var(--r-md)] border border-[var(--line-strong)] bg-[var(--g-main)] p-2.5 flex flex-col">
                            <div className="flex-1 rounded-[var(--r-btn)] border border-[var(--line)] bg-[var(--card)] px-5 py-6 flex flex-col justify-between">
                              <div className="space-y-4">
                                <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                                  <span className="font-display text-[16px] text-[var(--ink)]">
                                    Chintamani
                                  </span>
                                  <span className="font-mono text-[13px] text-[var(--action)]">
                                    Price-free slip
                                  </span>
                                </div>
                                <div className="space-y-2.5 pt-1">
                                  <p className="font-display text-[20px] text-[var(--ink)]">
                                    Dear{' '}
                                    {giftRecipientName.trim() || recipientName.trim() || 'Recipient'},
                                  </p>
                                  <p className="text-[15px] leading-6 text-[var(--ink-soft)]">
                                    &ldquo;
                                    {giftMessage.trim() ||
                                      'Wishing warmth, light, and daily blessing to your home.'}
                                    &rdquo;
                                  </p>
                                  <p className="pt-2 text-[14px] font-medium text-[var(--action)]">
                                    &mdash; {giftSenderName.trim() || authUser?.name || 'A Well-Wisher'}
                                  </p>
                                </div>
                              </div>
                              <p className="mt-5 border-t border-[var(--line)] pt-3 text-[13px] leading-[1.45] text-[var(--muted)]">
                                Printed on 300gsm unbleached cotton card. Tax invoice stays private
                                in your account.
                              </p>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>

                {/* Payment Method */}
                <section className="ts-card p-6 sm:p-7 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--line)] pb-4">
                    <h2 className="text-[15px] font-medium text-[var(--ink)]">Payment method</h2>
                    <AnimatedGliderTabs
                      ariaLabel="Select payment method"
                      layoutGroupId="checkout-payment-method-glider"
                      variant="segmented"
                      value={paymentMethod}
                      onChange={(next) => {
                        if (next === 'cod' && codBlocked) return;
                        setPaymentMethod(next);
                        invalidateQuote();
                      }}
                      options={[
                        { id: 'prepaid_upi_card', label: 'Prepaid · UPI & Cards' },
                        {
                          id: 'cod',
                          label: codBlocked ? 'COD (Unavailable)' : 'Cash on Delivery',
                        },
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('prepaid_upi_card');
                        invalidateQuote();
                      }}
                      className={`rounded-[var(--r-md)] border p-4 text-left transition-colors cursor-pointer ${
                        paymentMethod === 'prepaid_upi_card'
                          ? 'border-[var(--ink)] bg-[var(--g-main)]'
                          : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      <p className="text-[15px] font-medium text-[var(--ink)]">
                        Prepaid (UPI / Cards / Netbanking)
                      </p>
                      <p className="mt-1.5 text-[14px] leading-[1.5] text-[var(--muted)]">
                        Zero COD handling fee · Fastest Mon–Sat dispatch from Mumbai.
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={codBlocked}
                      onClick={() => {
                        setPaymentMethod('cod');
                        invalidateQuote();
                      }}
                      className={`rounded-[var(--r-md)] border p-4 text-left transition-colors ${
                        codBlocked
                          ? 'border-[var(--line)] bg-[var(--g-main)]/60 opacity-55 cursor-not-allowed'
                          : paymentMethod === 'cod'
                            ? 'border-[var(--ink)] bg-[var(--g-main)] cursor-pointer'
                            : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--line-strong)] cursor-pointer'
                      }`}
                    >
                      <p className="text-[15px] font-medium text-[var(--ink)]">
                        Cash on Delivery (COD)
                      </p>
                      <p className="mt-1.5 text-[14px] leading-[1.5] text-[var(--muted)]">
                        {isGiftOrder
                          ? 'Unavailable for gift orders (Prepaid only).'
                          : hasBackorderInCart
                            ? 'Unavailable for backorder items (Prepaid only).'
                            : 'Requires per-order +91 SMS OTP confirmation before dispatch.'}
                      </p>
                    </button>
                  </div>

                  {quoteError && (
                    <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c]">
                      {quoteError}
                    </div>
                  )}

                  <LuxButton type="submit" variant="secondary" size="md" disabled={quoteBusy}>
                    {quoteBusy
                      ? 'Computing hashed quote & serviceability...'
                      : quote
                        ? 'Refresh hashed checkout quote'
                        : 'Verify PIN & calculate final quote'}
                  </LuxButton>
                </section>
              </form>

              {/* Locked Hashed Quote, Per-Order COD OTP, Order Finality & Place Order */}
              <AnimatePresence>
                {quote && (
                  <motion.section
                    key={quote.quoteId}
                    initial={reduced ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="rounded-[var(--r-lg)] border-2 border-[var(--ink)] bg-[var(--card)] p-6 sm:p-7 space-y-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[var(--line)] pb-4">
                      <div>
                        <p className="text-[14px] font-medium text-[var(--action)]">
                          Signed checkout quote ready
                        </p>
                        <p className="mt-1 font-mono text-[13px] text-[var(--muted)]">
                          Quote hash: {quote.quoteHash.slice(0, 18)}&hellip;
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-[var(--r-btn)] border border-[var(--action)]/30 bg-[#e5ede8] px-3 py-1.5 font-mono text-[13px] text-[var(--action)]">
                        <Check className="h-3.5 w-3.5" />
                        PIN serviceable
                      </span>
                    </div>

                    <div className="rounded-[var(--r-md)] bg-[var(--g-main)] border border-[var(--line)] p-4 text-[14px] space-y-1.5 text-[var(--ink-soft)]">
                      <p className="flex items-center gap-2">
                        <Truck className="h-4 w-4 text-[var(--action)] shrink-0" />
                        <span>
                          Promised dispatch:{' '}
                          <strong className="font-mono text-[var(--ink)]">
                            {formatIstShortDate(
                              quote.serviceability.dispatch.estimatedDispatchDateIst,
                            )}
                          </strong>{' '}
                          &middot; Delivery window:{' '}
                          <strong className="font-mono text-[var(--ink)]">
                            {formatIstShortDate(quote.serviceability.estimatedDeliveryStartIst)} –{' '}
                            {formatIstShortDate(quote.serviceability.estimatedDeliveryEndIst)}
                          </strong>
                        </span>
                      </p>
                      <p className="text-[13px] text-[var(--muted)]">
                        Single-parcel dispatch from Mumbai foundry (Mon–Sat, 2:00 PM IST cutoff).
                      </p>
                    </div>

                    {/* Per-Order COD OTP Verification Step */}
                    {quote.paymentMethod === 'cod' && (
                      <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)]">
                            <Smartphone className="h-4 w-4 text-[var(--action)]" />
                            <span>Per-order COD SMS OTP confirmation</span>
                          </p>
                          {codOtpVerified && (
                            <span className="font-mono text-[13px] font-medium text-[var(--action)]">
                              Verified
                            </span>
                          )}
                        </div>

                        {!codOtpVerified && (
                          <div className="space-y-3 text-[14px]">
                            <p className="text-[var(--muted)]">
                              Every COD order requires a fresh 6-digit SMS OTP sent to{' '}
                              <span className="font-mono text-[var(--ink)]">
                                {quote.shippingAddress.phoneE164}
                              </span>{' '}
                              to confirm doorstep delivery.
                            </p>
                            <div className="flex flex-wrap items-center gap-3">
                              <LuxButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={codOtpBusy}
                                onClick={() => void handleRequestCodOtp()}
                              >
                                {codOtpSent ? 'Resend COD OTP' : 'Send COD OTP'}
                              </LuxButton>
                              {codOtpSent?.devPreviewOtp && (
                                <span className="font-mono text-[13px] text-[var(--action)]">
                                  Sandbox SMS OTP: <strong>{codOtpSent.devPreviewOtp}</strong>
                                </span>
                              )}
                            </div>

                            {codOtpSent && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={6}
                                  value={codOtpInput}
                                  onChange={(e) =>
                                    setCodOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                                  }
                                  placeholder="Enter 6-digit OTP"
                                  aria-label="COD OTP code"
                                  className="w-48 min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2 font-mono text-[14px] text-[var(--ink)] focus:border-[var(--action)] focus:outline-none"
                                />
                                <LuxButton
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  disabled={codOtpBusy || codOtpInput.length !== 6}
                                  onClick={() => void handleVerifyCodOtp()}
                                >
                                  Verify OTP
                                </LuxButton>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Mandatory Order Finality Acknowledgement */}
                    <label className="flex items-start gap-3 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={finalityAccepted}
                        onChange={(e) => setFinalityAccepted(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[var(--action)] cursor-pointer"
                      />
                      <span className="text-[14px] leading-[1.55] text-[var(--ink-soft)]">
                        <strong className="text-[var(--ink)]">
                          Order Finality Acknowledgement ({quote.finalityPolicyVersion}):
                        </strong>{' '}
                        {quote.finalityPolicySummary}
                      </span>
                    </label>

                    {placeError && (
                      <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c]">
                        {placeError}
                      </div>
                    )}

                    <LuxButton
                      type="button"
                      variant="primary"
                      size="lg"
                      className="w-full"
                      disabled={
                        placeBusy ||
                        !finalityAccepted ||
                        (quote.paymentMethod === 'cod' && !codOtpVerified)
                      }
                      onClick={() => void handlePlaceOrder()}
                    >
                      {placeBusy
                        ? 'Reserving stock & placing order...'
                        : quote.paymentMethod === 'cod'
                          ? `Confirm COD order · ${formatInrMinor(quote.gstSummary.grandTotalMinor)}`
                          : `Place prepaid order · ${formatInrMinor(quote.gstSummary.grandTotalMinor)}`}
                    </LuxButton>
                  </motion.section>
                )}
              </AnimatePresence>
            </div>

            {/* Right Column: Sticky Order Summary */}
            <aside className="lg:col-span-5 ts-card p-6 sm:p-7 space-y-5 lg:sticky lg:top-[calc(var(--nav)+24px)]">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
                <h2 className="font-display text-[24px] font-normal text-[var(--ink)] flex items-baseline gap-2">
                  <span>Order summary</span>
                  <span className="font-mono text-[14px] text-[var(--muted)]">
                    (<SlidingCount value={totalUnitCount} />)
                  </span>
                </h2>
                <span className="font-mono text-[13px] text-[var(--muted)]">
                  INR · Tax-inclusive
                </span>
              </div>

              <ul className="divide-y divide-[var(--line)]">
                {cartItems.map((item) => (
                  <li
                    key={item.id}
                    className="py-3.5 flex items-start justify-between gap-3 text-[14px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink)]">{item.title}</p>
                      <p className="mt-0.5 text-[13px] text-[var(--muted)]">
                        {item.variantLabel} &times; {item.quantity}
                      </p>
                      {item.stockState === 'backorder' && (
                        <p className="mt-1 font-mono text-[13px] text-[#8a5a12]">
                          Prepaid backorder item
                        </p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-medium text-[var(--ink)] shrink-0">
                      {formatInrMinor(item.unitPriceMinor * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="border-t border-[var(--line)] pt-4 space-y-2.5 text-[14px]">
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Merchandise subtotal (MRP)</span>
                  <SlidingInrPrice
                    minorPaise={
                      quote
                        ? quote.gstSummary.grossMerchandiseMinor
                        : (cart?.pricing.merchandiseSubtotalMinor ?? 0)
                    }
                    className="text-[var(--ink)]"
                  />
                </div>

                {(quote?.appliedOffer || cart?.pricing.appliedOffer) && (
                  <div className="flex items-start justify-between gap-3 text-[var(--action)] font-medium">
                    <span>
                      Offer applied:{' '}
                      {(quote?.appliedOffer ?? cart?.pricing.appliedOffer)?.code ??
                        (quote?.appliedOffer ?? cart?.pricing.appliedOffer)?.name}
                    </span>
                    <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                      &minus;
                      {formatInrMinor(
                        (quote?.appliedOffer ?? cart?.pricing.appliedOffer)?.discountMinor ?? 0,
                      )}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-[var(--muted)]">
                  <span>Pan-India shipping</span>
                  <span className="font-mono tabular-nums text-[var(--ink)]">
                    {quote
                      ? quote.serviceability.shippingFeeMinor === 0
                        ? 'Complimentary'
                        : formatInrMinor(quote.serviceability.shippingFeeMinor)
                      : 'Calculated by PIN'}
                  </span>
                </div>

                {quote && quote.gstSummary.codFeeMinor > 0 && (
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>COD handling fee</span>
                    <SlidingInrPrice
                      minorPaise={quote.gstSummary.codFeeMinor}
                      className="text-[var(--ink)]"
                    />
                  </div>
                )}

                {quote?.gstSummary.gstEnabled && (
                  <div className="flex justify-between text-[13px] text-[var(--muted)] pt-1">
                    <span>
                      Included GST (
                      {quote.gstSummary.supplyType === 'intra_state' ? 'CGST + SGST' : 'IGST'})
                    </span>
                    <SlidingInrPrice minorPaise={quote.gstSummary.totalTaxMinor} />
                  </div>
                )}

                <div className="flex items-baseline justify-between border-t border-[var(--line)] pt-4">
                  <span className="text-[15px] font-medium text-[var(--ink)]">
                    {quote ? 'Locked payable total' : 'Estimated total'}
                  </span>
                  <SlidingInrPrice
                    minorPaise={
                      quote
                        ? quote.gstSummary.grandTotalMinor
                        : (cart?.pricing.estimatedTotalMinor ?? 0)
                    }
                    className="text-[22px] font-medium text-[var(--ink)]"
                  />
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
