import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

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

export function CheckoutView({
  cart,
  authToken,
  authUser,
  guestCartToken,
  onOpenAuthModal,
  onOrderCompleted,
  onNavigate,
}: CheckoutViewProps) {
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
                  'May peace, light, and daily serenity bless your home.',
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

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1714]">
      <header className="border-b border-[#DFD6C7] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#5A4F47] hover:text-[#7C2D12] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Collection</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-display text-xl font-semibold tracking-[0.16em] text-[#7C2D12] cursor-pointer"
          >
            CHINTAMANI
          </button>

          <div className="flex items-center gap-2 text-xs text-[#5A4F47]">
            <Lock className="h-3.5 w-3.5 text-[#2D5A3D]" />
            <span className="hidden sm:inline">Hashed Checkout &middot; INR</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-9">
        {placedOrder ? (
          <section className="mx-auto max-w-3xl border border-[#DFD6C7] bg-white p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#E6DDD0] pb-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
                  {placedOrder.status === 'payment_pending'
                    ? 'Awaiting Payment Capture · 15-Min Stock Hold Active'
                    : 'Order Confirmed · Single-Parcel Mon–Sat Dispatch'}
                </p>
                <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
                  {placedOrder.orderNumber}
                </h1>
                <p className="mt-1 text-xs text-[#5A4F47]">
                  Delivering to {placedOrder.shippingAddress.recipientName} &middot;{' '}
                  {placedOrder.shippingAddress.city}, {placedOrder.shippingAddress.stateCode}{' '}
                  {placedOrder.shippingAddress.pinCode}
                </p>
              </div>
              <StatusIndicator
                tone={placedOrder.status === 'payment_pending' ? 'warning' : 'nominal'}
                label={
                  placedOrder.status === 'payment_pending'
                    ? 'Payment Pending'
                    : placedOrder.paymentMethod === 'cod'
                      ? 'COD Confirmed (OTP Verified)'
                      : 'Prepaid Confirmed'
                }
              />
            </div>

            {placeError && (
              <div className="border border-[#DC2626] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
                {placeError}
              </div>
            )}

            {placedOrder.status === 'payment_pending' && (
              <div className="border border-[#B45309]/40 bg-[#FFFBEB] p-5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs text-[#3E352F]">
                    <p className="font-semibold text-[#1C1714]">
                      Sandbox Payment Gateway Checkout ({placedOrder.paymentAttempt?.provider ?? 'sandbox'})
                    </p>
                    <p>
                      Stock is atomically reserved for 15 minutes and QStash UPI reconciliation polls
                      are scheduled at T+2m, T+5m, and T+14m. Click below to simulate a signed
                      raw-body HMAC <span className="font-mono">payment.captured</span> webhook:
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    variant="primary"
                    size="md"
                    disabled={captureBusy}
                    onClick={() => void handleSandboxCapture()}
                  >
                    {captureBusy
                      ? 'Verifying HMAC Webhook...'
                      : `Complete Sandbox Payment (${formatInrMinor(placedOrder.payableMinor)})`}
                  </Button>
                  <span className="font-mono text-[11px] text-[#5A4F47]">
                    Provider Order: {placedOrder.paymentAttempt?.providerOrderId}
                  </span>
                </div>
              </div>
            )}

            {placedOrder.status !== 'payment_pending' && (
              <div className="border border-[#2D5A3D]/30 bg-[#F4F8F5] p-5 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-[#2D5A3D] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-[#3E352F]">
                  <p className="font-semibold text-[#1C1714]">
                    Thank you for inviting CHINTAMANI into your sacred space.
                  </p>
                  <p>
                    Estimated Dispatch:{' '}
                    <strong className="font-mono text-[#1C1714]">
                      {formatIstShortDate(placedOrder.estimatedDispatchDateIst)}
                    </strong>{' '}
                    (Mon–Sat working schedule, 2:00 PM IST cutoff)
                    {placedOrder.estimatedDeliveryStartIst && placedOrder.estimatedDeliveryEndIst && (
                      <>
                        {' '}
                        &middot; Est. Delivery:{' '}
                        <strong className="font-mono text-[#1C1714]">
                          {formatIstShortDate(placedOrder.estimatedDeliveryStartIst)} –{' '}
                          {formatIstShortDate(placedOrder.estimatedDeliveryEndIst)}
                        </strong>
                      </>
                    )}
                    .
                  </p>
                  <p className="text-[#5A4F47]">
                    Order Finality Policy ({placedOrder.finalityPolicyVersion}) acknowledged at{' '}
                    {placedOrder.finalityAcknowledgedAt.slice(0, 19).replace('T', ' ')} UTC.
                  </p>
                </div>
              </div>
            )}

            {/* Order Items & Totals */}
            <div className="border border-[#E6DDD0] divide-y divide-[#E6DDD0]">
              {placedOrder.items.map((item) => (
                <div key={item.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#1C1714]">{item.title}</p>
                    <p className="text-[#5A4F47]">
                      {item.variantLabel} &middot; Qty {item.quantity} &middot; HSN {item.hsnCode}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-medium text-[#1C1714]">
                    {formatInrMinor(item.lineNetMinor)}
                  </span>
                </div>
              ))}
              <div className="px-4 py-3 bg-[#FAF7F2] space-y-1 text-xs">
                <div className="flex justify-between text-[#5A4F47]">
                  <span>Shipping</span>
                  <span className="font-mono tabular-nums">
                    {placedOrder.shippingFeeMinor === 0
                      ? 'Complimentary'
                      : formatInrMinor(placedOrder.shippingFeeMinor)}
                  </span>
                </div>
                {placedOrder.codFeeMinor > 0 && (
                  <div className="flex justify-between text-[#5A4F47]">
                    <span>COD Handling Fee</span>
                    <span className="font-mono tabular-nums">
                      {formatInrMinor(placedOrder.codFeeMinor)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-semibold text-sm text-[#1C1714] pt-1.5 border-t border-[#DFD6C7]">
                  <span>Total Payable (Tax-Inclusive)</span>
                  <span className="font-mono tabular-nums">
                    {formatInrMinor(placedOrder.payableMinor)}
                  </span>
                </div>
              </div>
            </div>

            {placedOrder.isGiftOrder && placedOrder.giftNote && (
              <div className="border border-[#9A6B2F]/40 bg-[#FAF7F2] p-4 space-y-1.5 text-xs">
                <p className="font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                  Enclosed Price-Free Gift Note
                </p>
                <p className="text-[#1C1714]">
                  <strong>To:</strong> {placedOrder.giftNote.recipientName} &middot;{' '}
                  <strong>From:</strong> {placedOrder.giftNote.senderName}
                </p>
                <p className="italic text-[#3E352F]">&ldquo;{placedOrder.giftNote.message}&rdquo;</p>
              </div>
            )}

            {pdfError && (
              <p className="text-xs text-[#991B1B]">{pdfError}</p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {placedOrder.invoiceNumber && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('invoice')}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    Download {placedOrder.gstSummary.gstEnabled ? 'Tax Invoice' : 'Bill of Supply'} (
                    {placedOrder.invoiceNumber})
                  </span>
                </Button>
              )}
              {placedOrder.isGiftOrder && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('gift_slip')}
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>Download Price-Free Gift Slip PDF</span>
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={() => onNavigate('/shop')}>
                Continue Exploring
              </Button>
              {authUser && (
                <Button variant="secondary" size="sm" onClick={() => onNavigate('/account')}>
                  View Account Orders
                </Button>
              )}
            </div>
          </section>
        ) : cartItems.length === 0 ? (
          <section className="mx-auto max-w-xl border border-[#DFD6C7] bg-white p-10 text-center space-y-4">
            <Package className="mx-auto h-8 w-8 text-[#9A6B2F]" />
            <h1 className="font-display text-3xl font-semibold text-[#1C1714]">
              Your Shopping Bag is Empty
            </h1>
            <p className="text-sm text-[#5A4F47]">
              Select sacred brass, Rudraksha, or ceremonial Puja sets before proceeding to checkout.
            </p>
            <Button variant="primary" size="md" onClick={() => onNavigate('/shop')}>
              Browse Sacred Collection
            </Button>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Address, Gift Note, Payment, Finality & Place Order */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 border-b border-[#DFD6C7] pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
                    Pan-India Checkout &middot; Single-Parcel Mon–Sat Dispatch
                  </p>
                  <h1 className="mt-1 font-display text-3xl font-semibold text-[#1C1714]">
                    Delivery, Gifting &amp; Payment
                  </h1>
                </div>
                {!authUser && (
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="text-xs font-medium text-[#7C2D12] hover:underline cursor-pointer text-left sm:text-right"
                  >
                    Sign in for saved addresses &amp; order history
                  </button>
                )}
              </div>

              <form onSubmit={handleGenerateQuote} className="space-y-6">
                {/* 1. Delivery Address */}
                <section className="border border-[#DFD6C7] bg-white p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#E6DDD0] pb-3">
                    <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#3E352F]">
                      <MapPin className="h-4 w-4 text-[#9A6B2F]" />
                      <span>1. Indian Delivery Address</span>
                    </h2>
                    <span className="font-mono text-[10px] text-[#5A4F47]">
                      6-Digit PIN Auto-Fill
                    </span>
                  </div>

                  {savedAddresses.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-medium text-[#5A4F47]">
                        Select a saved address:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {savedAddresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => handleSelectSavedAddress(addr)}
                            className={`text-left border p-3 text-xs transition-colors cursor-pointer ${
                              pinCode === addr.pinCode && line1 === addr.line1
                                ? 'border-[#7C2D12] bg-[#F9F0EC]'
                                : 'border-[#DFD6C7] bg-[#FAF7F2] hover:border-[#9A6B2F]'
                            }`}
                          >
                            <p className="font-semibold text-[#1C1714]">
                              {addr.label} &middot; {addr.recipientName}
                            </p>
                            <p className="text-[#5A4F47] truncate">{addr.line1}</p>
                            <p className="font-mono text-[11px] text-[#3E352F]">
                              {addr.city}, {addr.stateCode} {addr.pinCode}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                    <label className="space-y-1">
                      <span className="font-medium text-[#3E352F]">Recipient Full Name *</span>
                      <input
                        type="text"
                        required
                        value={recipientName}
                        onChange={(e) => {
                          setRecipientName(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="e.g. Ananya Deshmukh"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#3E352F]">Indian Mobile (+91) *</span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="+919876543210"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="sm:col-span-2 space-y-1">
                      <span className="font-medium text-[#3E352F]">
                        Email (for Invoice &amp; Dispatch Updates)
                      </span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="name@example.com"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="sm:col-span-2 space-y-1">
                      <span className="font-medium text-[#3E352F]">Flat / House / Street Address *</span>
                      <input
                        type="text"
                        required
                        value={line1}
                        onChange={(e) => {
                          setLine1(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="Flat 402, Shanti Residency, Linking Road"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#3E352F]">Landmark (Optional)</span>
                      <input
                        type="text"
                        value={landmark}
                        onChange={(e) => {
                          setLandmark(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="Near Ganpati Mandir"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#3E352F]">6-Digit India PIN Code *</span>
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
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#3E352F]">City (Auto-filled) *</span>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => {
                          setCity(e.target.value);
                          invalidateQuote();
                        }}
                        placeholder="Mumbai"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-[#3E352F]">State Code (2-Letter) *</span>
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
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono uppercase text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                      />
                    </label>
                  </div>

                  {pinLookup && (
                    <p className="text-[11px] text-[#2D5A3D] flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        India Post verified: {pinLookup.officeName}, {pinLookup.city},{' '}
                        {pinLookup.stateName} ({pinLookup.regionZone.replace(/_/g, ' ')})
                      </span>
                    </p>
                  )}
                  {pinLookupError && (
                    <p className="text-[11px] text-[#991B1B]">{pinLookupError}</p>
                  )}
                </section>

                {/* 2. Sacred Gifting & Live Price-Free Gift Note Preview */}
                <section className="border border-[#DFD6C7] bg-white p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isGiftOrder}
                        onChange={(e) => {
                          setIsGiftOrder(e.target.checked);
                          invalidateQuote();
                        }}
                        className="mt-1 h-4 w-4 accent-[#7C2D12]"
                      />
                      <div>
                        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#1C1714]">
                          <Gift className="h-3.5 w-3.5 text-[#9A6B2F]" />
                          <span>Send as a Sacred Gift (Price-Free Packing Slip)</span>
                        </span>
                        <p className="mt-0.5 text-xs text-[#5A4F47]">
                          Omits all INR prices from the printed parcel slip and encloses a keepsake
                          note card. Gift orders are Prepaid only.
                        </p>
                      </div>
                    </label>
                  </div>

                  {isGiftOrder && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 border-t border-[#E6DDD0] pt-4">
                      <div className="space-y-3 text-xs">
                        <label className="block space-y-1">
                          <span className="font-medium text-[#3E352F]">Recipient Name on Card</span>
                          <input
                            type="text"
                            maxLength={100}
                            value={giftRecipientName}
                            onChange={(e) => {
                              setGiftRecipientName(e.target.value);
                              invalidateQuote();
                            }}
                            placeholder={recipientName || 'Dear Family'}
                            className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-medium text-[#3E352F]">Your Name (From)</span>
                          <input
                            type="text"
                            maxLength={100}
                            value={giftSenderName}
                            onChange={(e) => {
                              setGiftSenderName(e.target.value);
                              invalidateQuote();
                            }}
                            placeholder="With love, ..."
                            className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-medium text-[#3E352F]">
                            Personal Blessing / Message ({giftMessage.length}/260)
                          </span>
                          <textarea
                            rows={3}
                            maxLength={260}
                            value={giftMessage}
                            onChange={(e) => {
                              setGiftMessage(e.target.value);
                              invalidateQuote();
                            }}
                            placeholder="May peace, warmth, and daily serenity illuminate your home."
                            className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                          />
                        </label>
                      </div>

                      {/* Live Letterpress Gift Card Preview */}
                      <div className="border border-[#9A6B2F]/50 bg-[#FAF7F2] p-5 flex flex-col justify-between">
                        <div className="space-y-3">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#9A6B2F]">
                            Live Gift Card Preview · Price-Free Slip
                          </p>
                          <div className="border-t border-[#DFD6C7] pt-3 space-y-2">
                            <p className="font-display text-base font-semibold text-[#1C1714]">
                              Dear {giftRecipientName.trim() || recipientName.trim() || 'Recipient'},
                            </p>
                            <p className="text-xs leading-relaxed italic text-[#3E352F]">
                              &ldquo;
                              {giftMessage.trim() ||
                                'May peace, light, and daily serenity bless your home.'}
                              &rdquo;
                            </p>
                            <p className="pt-1 text-xs font-medium text-[#7C2D12]">
                              &mdash; {giftSenderName.trim() || authUser?.name || 'A Well-Wisher'}
                            </p>
                          </div>
                        </div>
                        <p className="mt-4 border-t border-[#E6DDD0] pt-2.5 text-[10px] text-[#5A4F47]">
                          CHINTAMANI &middot; Prices hidden inside box; tax invoice stays private in
                          your account.
                        </p>
                      </div>
                    </div>
                  )}
                </section>

                {/* 3. Payment Method */}
                <section className="border border-[#DFD6C7] bg-white p-5 sm:p-6 space-y-4">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#3E352F] border-b border-[#E6DDD0] pb-3">
                    2. Payment Method
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('prepaid_upi_card');
                        invalidateQuote();
                      }}
                      className={`border p-4 text-left transition-colors cursor-pointer ${
                        paymentMethod === 'prepaid_upi_card'
                          ? 'border-[#7C2D12] bg-[#F9F0EC]'
                          : 'border-[#DFD6C7] bg-[#FAF7F2] hover:border-[#9A6B2F]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#1C1714]">
                        Prepaid (UPI / Cards / Netbanking)
                      </p>
                      <p className="mt-1 text-[11px] text-[#5A4F47]">
                        Zero COD handling fee · Fastest Mon–Sat priority dispatch.
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={isGiftOrder || hasBackorderInCart}
                      onClick={() => {
                        setPaymentMethod('cod');
                        invalidateQuote();
                      }}
                      className={`border p-4 text-left transition-colors ${
                        isGiftOrder || hasBackorderInCart
                          ? 'border-[#E6DDD0] bg-[#FAF7F2]/60 opacity-60 cursor-not-allowed'
                          : paymentMethod === 'cod'
                            ? 'border-[#7C2D12] bg-[#F9F0EC] cursor-pointer'
                            : 'border-[#DFD6C7] bg-[#FAF7F2] hover:border-[#9A6B2F] cursor-pointer'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[#1C1714]">
                        Cash on Delivery (COD)
                      </p>
                      <p className="mt-1 text-[11px] text-[#5A4F47]">
                        {isGiftOrder
                          ? 'Unavailable for Gift Orders (Prepaid only).'
                          : hasBackorderInCart
                            ? 'Unavailable for Backorder items (Prepaid only).'
                            : 'Requires per-order +91 SMS OTP confirmation.'}
                      </p>
                    </button>
                  </div>

                  {quoteError && (
                    <div className="border border-[#DC2626] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                      {quoteError}
                    </div>
                  )}

                  <Button type="submit" variant="secondary" size="md" disabled={quoteBusy}>
                    {quoteBusy
                      ? 'Computing Hashed Quote & Serviceability...'
                      : quote
                        ? 'Refresh Hashed Checkout Quote'
                        : 'Verify PIN & Calculate Final Quote'}
                  </Button>
                </section>
              </form>

              {/* 4. Locked Hashed Quote, Per-Order COD OTP, Order Finality & Place Order */}
              {quote && (
                <section className="border border-[#7C2D12]/40 bg-white p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#E6DDD0] pb-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7C2D12]">
                        3. Signed Checkout Quote Ready
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#5A4F47]">
                        Quote Hash: {quote.quoteHash.slice(0, 18)}&hellip;
                      </p>
                    </div>
                    <StatusIndicator tone="nominal" label="PIN Serviceable" />
                  </div>

                  <div className="bg-[#FAF7F2] border border-[#E6DDD0] p-3.5 text-xs space-y-1.5 text-[#3E352F]">
                    <p className="flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5 text-[#7C2D12] shrink-0" />
                      <span>
                        Promised Dispatch:{' '}
                        <strong className="font-mono text-[#1C1714]">
                          {formatIstShortDate(quote.serviceability.dispatch.estimatedDispatchDateIst)}
                        </strong>{' '}
                        &middot; Delivery Window:{' '}
                        <strong className="font-mono text-[#1C1714]">
                          {formatIstShortDate(quote.serviceability.estimatedDeliveryStartIst)} –{' '}
                          {formatIstShortDate(quote.serviceability.estimatedDeliveryEndIst)}
                        </strong>
                      </span>
                    </p>
                    <p className="text-[11px] text-[#5A4F47]">
                      Single-parcel dispatch from Mumbai Craft Sanctuary (Mon–Sat, 2:00 PM IST
                      cutoff).
                    </p>
                  </div>

                  {/* Per-Order COD OTP Verification Step */}
                  {quote.paymentMethod === 'cod' && (
                    <div className="border border-[#DFD6C7] bg-[#FAF7F2] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1714]">
                          <Smartphone className="h-4 w-4 text-[#9A6B2F]" />
                          <span>Per-Order COD SMS OTP Confirmation</span>
                        </p>
                        {codOtpVerified && (
                          <StatusIndicator tone="nominal" label="COD OTP Verified" />
                        )}
                      </div>

                      {!codOtpVerified && (
                        <div className="space-y-2.5 text-xs">
                          <p className="text-[#5A4F47]">
                            Every COD order requires a fresh 6-digit SMS OTP sent to{' '}
                            <span className="font-mono text-[#1C1714]">
                              {quote.shippingAddress.phoneE164}
                            </span>{' '}
                            to prevent failed deliveries.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={codOtpBusy}
                              onClick={() => void handleRequestCodOtp()}
                            >
                              {codOtpSent ? 'Resend COD OTP' : 'Send COD OTP'}
                            </Button>
                            {codOtpSent?.devPreviewOtp && (
                              <span className="font-mono text-[11px] text-[#2D5A3D]">
                                Sandbox SMS OTP: <strong>{codOtpSent.devPreviewOtp}</strong>
                              </span>
                            )}
                          </div>

                          {codOtpSent && (
                            <div className="flex gap-2 pt-1">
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
                                className="w-40 rounded-[2px] border border-[#DFD6C7] bg-white px-3 py-1.5 font-mono text-xs text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                              />
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                disabled={codOtpBusy || codOtpInput.length !== 6}
                                onClick={() => void handleVerifyCodOtp()}
                              >
                                Verify OTP
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mandatory Order Finality Acknowledgement */}
                  <label className="flex items-start gap-2.5 border border-[#DFD6C7] bg-[#FAF7F2] p-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={finalityAccepted}
                      onChange={(e) => setFinalityAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#7C2D12]"
                    />
                    <span className="text-xs leading-relaxed text-[#3E352F]">
                      <strong className="text-[#1C1714]">
                        Order Finality Acknowledgement ({quote.finalityPolicyVersion}):
                      </strong>{' '}
                      {quote.finalityPolicySummary}
                    </span>
                  </label>

                  {placeError && (
                    <div className="border border-[#DC2626] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                      {placeError}
                    </div>
                  )}

                  <Button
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
                      ? 'Reserving Stock & Placing Order...'
                      : quote.paymentMethod === 'cod'
                        ? `Confirm COD Order · ${formatInrMinor(quote.gstSummary.grandTotalMinor)}`
                        : `Place Prepaid Order · ${formatInrMinor(quote.gstSummary.grandTotalMinor)}`}
                  </Button>
                </section>
              )}
            </div>

            {/* Right Column: Order Summary */}
            <aside className="lg:col-span-5 border border-[#DFD6C7] bg-white p-5 sm:p-6 space-y-4 lg:sticky lg:top-6">
              <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-3">
                <h2 className="font-display text-xl font-semibold text-[#1C1714]">
                  Order Summary ({cartItems.reduce((s, i) => s + i.quantity, 0)})
                </h2>
                <span className="font-mono text-[11px] text-[#5A4F47]">INR · Tax-Inclusive</span>
              </div>

              <ul className="divide-y divide-[#E6DDD0]">
                {cartItems.map((item) => (
                  <li key={item.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1C1714]">{item.title}</p>
                      <p className="text-[#5A4F47]">
                        {item.variantLabel} &times; {item.quantity}
                      </p>
                      {item.stockState === 'backorder' && (
                        <p className="mt-0.5 text-[11px] font-medium text-[#B45309]">
                          Prepaid Backorder Item
                        </p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-medium text-[#1C1714] shrink-0">
                      {formatInrMinor(item.unitPriceMinor * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="border-t border-[#E6DDD0] pt-3.5 space-y-2 text-xs">
                <div className="flex justify-between text-[#5A4F47]">
                  <span>Merchandise Subtotal (MRP)</span>
                  <span className="font-mono tabular-nums text-[#1C1714]">
                    {formatInrMinor(
                      quote
                        ? quote.gstSummary.grossMerchandiseMinor
                        : (cart?.pricing.merchandiseSubtotalMinor ?? 0),
                    )}
                  </span>
                </div>

                {(quote?.appliedOffer || cart?.pricing.appliedOffer) && (
                  <div className="flex justify-between text-[#2D5A3D] font-medium">
                    <span>
                      Best Offer:{' '}
                      {(quote?.appliedOffer ?? cart?.pricing.appliedOffer)?.code ??
                        (quote?.appliedOffer ?? cart?.pricing.appliedOffer)?.name}
                    </span>
                    <span className="font-mono tabular-nums">
                      &minus;
                      {formatInrMinor(
                        (quote?.appliedOffer ?? cart?.pricing.appliedOffer)?.discountMinor ?? 0,
                      )}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-[#5A4F47]">
                  <span>Pan-India Shipping</span>
                  <span className="font-mono tabular-nums text-[#1C1714]">
                    {quote
                      ? quote.serviceability.shippingFeeMinor === 0
                        ? 'Complimentary'
                        : formatInrMinor(quote.serviceability.shippingFeeMinor)
                      : 'Calculated by PIN'}
                  </span>
                </div>

                {quote && quote.gstSummary.codFeeMinor > 0 && (
                  <div className="flex justify-between text-[#5A4F47]">
                    <span>COD Handling Fee</span>
                    <span className="font-mono tabular-nums text-[#1C1714]">
                      {formatInrMinor(quote.gstSummary.codFeeMinor)}
                    </span>
                  </div>
                )}

                {quote?.gstSummary.gstEnabled && (
                  <div className="flex justify-between text-[11px] text-[#5A4F47] pt-1">
                    <span>
                      Included GST ({quote.gstSummary.supplyType === 'intra_state' ? 'CGST+SGST' : 'IGST'})
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatInrMinor(quote.gstSummary.totalTaxMinor)}
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-between border-t border-[#DFD6C7] pt-3">
                  <span className="text-sm font-semibold text-[#1C1714]">
                    {quote ? 'Locked Payable Total' : 'Estimated Total'}
                  </span>
                  <span className="font-mono tabular-nums text-xl font-semibold text-[#1C1714]">
                    {formatInrMinor(
                      quote
                        ? quote.gstSummary.grandTotalMinor
                        : (cart?.pricing.estimatedTotalMinor ?? 0),
                    )}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
