import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  ExternalLink,
  FileDown,
  Gift,
  Heart,
  Package,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { SeedProduct } from '../../data/seed-catalog-preview.ts';
import { ApiClientError, type AuthSessionUser } from '../../lib/auth-client.ts';
import { catalogApi } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { downloadOrderPdfDocument, orderApi } from '../../lib/order-client.ts';
import { formatIstShortDate } from '../../lib/shipping-client.ts';
import type { CatalogCollection } from '../../services/catalog-store.ts';
import type { OrderDto, OrderLifecycleStatus } from '../../services/order-store.ts';
import { Button, PriceDisplay, StatusIndicator } from '../ui/Primitives.tsx';
import { useSeoHead } from './JournalAndPolicyViews.tsx';

function formatOrderStatusLabel(status: OrderLifecycleStatus): string {
  switch (status) {
    case 'payment_pending':
      return 'Payment Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'packed':
      return 'Packed for Dispatch';
    case 'dispatched':
      return 'Dispatched';
    case 'delivered':
      return 'Delivered';
    case 'expired':
      return 'Expired';
    case 'requires_reconciliation':
      return 'Under Reconciliation';
    case 'rto_initiated':
      return 'RTO Initiated';
    case 'rto_received_qc_pending':
      return 'RTO QC Pending';
    case 'rto_restocked':
      return 'RTO Restocked';
    case 'rto_damaged_writeoff':
      return 'RTO Closed';
    case 'refunded':
      return 'Refunded';
  }
}

function getOrderStatusTone(status: OrderLifecycleStatus): 'nominal' | 'warning' | 'alert' | 'muted' {
  if (status === 'confirmed' || status === 'packed' || status === 'dispatched' || status === 'delivered') {
    return 'nominal';
  }
  if (status === 'payment_pending' || status === 'requires_reconciliation') {
    return 'warning';
  }
  if (status === 'expired' || status === 'rto_initiated' || status === 'rto_damaged_writeoff') {
    return 'alert';
  }
  return 'muted';
}

function isSafeHttpsUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function CollectionDetailView({
  slug,
  allProducts,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onToggleWishlist,
}: {
  slug: string;
  allProducts: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string) => void;
}) {
  const [collection, setCollection] = useState<CatalogCollection | null>(null);
  const [allCollections, setAllCollections] = useState<CatalogCollection[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    catalogApi
      .listPublicCollections()
      .then((res) => {
        if (!active) return;
        setAllCollections(res.collections);
        const match =
          res.collections.find((c) => c.slug.toLowerCase() === slug.toLowerCase()) ?? null;
        setCollection(match);
      })
      .catch(() => {
        if (active) setCollection(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useSeoHead({
    title: collection
      ? `${collection.title} | CHINTAMANI Curated Collection`
      : 'Curated Collection | CHINTAMANI',
    description:
      collection?.description ??
      'Explore active curated Indian sacred craft collections prepared by CHINTAMANI.',
    canonicalPath: `/collections/${encodeURIComponent(slug)}`,
  });

  const collectionProducts = useMemo(() => {
    if (!collection) return [];
    const slugSet = new Set(collection.productSlugs);
    return allProducts.filter((p) => slugSet.has(p.slug));
  }, [allProducts, collection]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-12">
        <div className="border border-[#DFD6C7] bg-white p-10 text-sm text-[#5A4F47]">
          Loading curated collection...
        </div>
      </div>
    );
  }

  if (!collection) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-12 space-y-6">
        <div className="border border-[#DFD6C7] bg-white p-8 sm:p-10 space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Collection Unavailable
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1714]">
            This curated edit is not published
          </h1>
          <p className="text-sm leading-relaxed text-[#5A4F47]">
            The collection <span className="font-mono text-xs text-[#1C1714]">/collections/{slug}</span>{' '}
            is either archived, in draft, or does not exist. Explore our active collections or full
            catalogue below.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button variant="primary" onClick={() => onNavigate('/shop')}>
              Explore Full Catalogue
            </Button>
            {allCollections.slice(0, 2).map((col) => (
              <Button
                key={col.id}
                variant="secondary"
                onClick={() => onNavigate(`/collections/${col.slug}`)}
              >
                {col.title}
              </Button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-10 space-y-10">
      <div className="space-y-4 border-b border-[#DFD6C7] pb-8">
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A4F47] hover:text-[#7C2D12] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Full Catalogue</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
              Curated Sacred Craft Edit
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#1C1714]">
              {collection.title}
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-[#5A4F47]">
              {collection.description}
            </p>
          </div>
          <StatusIndicator
            tone="nominal"
            label={`${collectionProducts.length} Active ${collectionProducts.length === 1 ? 'Piece' : 'Pieces'}`}
          />
        </div>

        {allCollections.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {allCollections.map((item) => {
              const active = item.slug === collection.slug;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(`/collections/${item.slug}`)}
                  className={`border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[#7C2D12] bg-[#7C2D12] text-[#FAF7F2]'
                      : 'border-[#DFD6C7] bg-white text-[#3E352F] hover:border-[#9A6B2F]'
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {collectionProducts.length === 0 ? (
        <div className="border border-dashed border-[#C6B9A6] bg-white p-12 text-center space-y-3">
          <p className="font-display text-2xl text-[#1C1714]">No active pieces in this edit yet</p>
          <p className="text-sm text-[#5A4F47]">
            Explore our complete catalogue of hand-cast brass diyas, Rudraksha malas, and puja thalis.
          </p>
          <Button variant="secondary" onClick={() => onNavigate('/shop')}>
            Browse Shop All
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7">
          {collectionProducts.map((product) => {
            const defaultVariant = product.variants[0];
            const isBackorder = defaultVariant.stockState === 'backorderable';
            const isWishlisted = wishlistKeys.has(product.id) || wishlistKeys.has(product.slug);

            return (
              <article
                key={product.id}
                className="group relative flex flex-col border border-[#DFD6C7] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#9A6B2F]"
              >
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/product/${product.slug}`)}
                    className="block w-full aspect-[4/3] bg-[#F3ECE1] overflow-hidden cursor-pointer"
                  >
                    <img
                      src={product.image}
                      alt={product.imageAlt}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      isWishlisted
                        ? `Remove ${product.title} from wishlist`
                        : `Save ${product.title} to wishlist`
                    }
                    onClick={() => onToggleWishlist(product.slug)}
                    className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center border bg-white/95 transition-colors cursor-pointer ${
                      isWishlisted
                        ? 'border-[#7C2D12] text-[#7C2D12]'
                        : 'border-[#DFD6C7] text-[#5A4F47] hover:border-[#7C2D12] hover:text-[#7C2D12]'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isWishlisted ? 'fill-[#7C2D12]' : ''}`} />
                  </button>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                      {product.categoryName}
                    </span>
                    <StatusIndicator
                      tone={isBackorder ? 'warning' : 'nominal'}
                      label={isBackorder ? 'Backorder' : 'In Stock'}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(`/product/${product.slug}`)}
                    className="mt-2 text-left font-sans text-base font-semibold leading-snug text-[#1C1714] group-hover:text-[#7C2D12] transition-colors cursor-pointer"
                  >
                    {product.title}
                  </button>

                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A4F47] line-clamp-2">
                    {product.materialSummary}
                  </p>

                  <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#E6DDD0]">
                    <PriceDisplay minorPaise={defaultVariant.mrpMinor} />
                    <button
                      type="button"
                      onClick={() => onQuickAdd(product)}
                      className="text-xs font-semibold uppercase tracking-[0.12em] text-[#7C2D12] hover:underline cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TrackOrderView({
  initialOrderNumber,
  authToken,
  currentUser,
  onOpenAuthModal,
  onNavigate,
}: {
  initialOrderNumber?: string;
  authToken: string | null;
  currentUser: AuthSessionUser | null;
  onOpenAuthModal: () => void;
  onNavigate: (path: string) => void;
}) {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber ?? '');
  const [guestAccessToken, setGuestAccessToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderDto | null>(null);

  useSeoHead({
    title: 'Track Order & Download Invoice | CHINTAMANI',
    description:
      'Check live dispatch status, Mon–Sat IST delivery estimates, courier tracking, and download your sequential CHINTAMANI invoice PDF.',
    canonicalPath: '/track',
  });

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedOrder = orderNumber.trim().toUpperCase();
    if (!trimmedOrder) {
      setError('Please enter your CHINTAMANI Order Number (e.g., CHM-2026-0001).');
      return;
    }
    if (!authToken && !guestAccessToken.trim()) {
      setError(
        'Enter the Guest Access Token from your order confirmation, or sign in to your account to view your orders.',
      );
      return;
    }

    setBusy(true);
    setError(null);
    setPdfError(null);
    try {
      const res = await orderApi.lookupOrder(trimmedOrder, {
        token: authToken,
        guestOrderToken: guestAccessToken.trim() || undefined,
      });
      setOrder(res.order);
    } catch (err) {
      setOrder(null);
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to locate this order. Please verify the order number and access token.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async (docType: 'invoice' | 'gift_slip' | 'credit_note') => {
    if (!order) return;
    setPdfError(null);
    try {
      await downloadOrderPdfDocument({
        orderNumber: order.orderNumber,
        docType,
        token: authToken,
        guestOrderToken: guestAccessToken.trim() || undefined,
      });
    } catch (err) {
      setPdfError(
        err instanceof ApiClientError ? err.message : 'Unable to download PDF document.',
      );
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-10 space-y-8">
      <div className="border-b border-[#DFD6C7] pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Order Status &amp; Documents
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-[#1C1714]">
            Track Your Order
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5A4F47]">
            Inspect live Mon–Sat dispatch timelines, courier updates, and download your sequential
            tax invoice or price-free gift packing slip.
          </p>
        </div>
        {currentUser ? (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('/account')}>
            View All Orders in Account
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onClick={onOpenAuthModal}>
            Sign In to View History
          </Button>
        )}
      </div>

      {/* Lookup Form */}
      <form
        onSubmit={handleLookup}
        className="border border-[#DFD6C7] bg-white p-6 sm:p-8 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="track-order-number"
              className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#3E352F]"
            >
              Order Number
            </label>
            <input
              id="track-order-number"
              type="text"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
              placeholder="e.g. CHM-2026-0001"
              className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3.5 py-2.5 font-mono text-sm uppercase text-[#1C1714] placeholder:normal-case placeholder:font-sans placeholder:text-[#786B60] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="track-guest-token"
              className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#3E352F]"
            >
              Guest Access Token{' '}
              {currentUser && (
                <span className="font-normal normal-case text-[#2D5A3D]">(Optional — signed in)</span>
              )}
            </label>
            <input
              id="track-guest-token"
              type="password"
              value={guestAccessToken}
              onChange={(e) => setGuestAccessToken(e.target.value)}
              placeholder={
                currentUser
                  ? 'Leave blank for orders on your account'
                  : 'Paste guest token from checkout confirmation'
              }
              className="w-full rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3.5 py-2.5 font-mono text-sm text-[#1C1714] placeholder:font-sans placeholder:text-[#786B60] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <p className="inline-flex items-center gap-1.5 text-xs text-[#5A4F47]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#2D5A3D] shrink-0" />
            <span>Order details and invoices are strictly scoped to the verified owner or token holder.</span>
          </p>
          <Button type="submit" variant="primary" disabled={busy}>
            <Search className="h-4 w-4" />
            <span>{busy ? 'Checking Order...' : 'Lookup Order'}</span>
          </Button>
        </div>

        {error && (
          <div className="border border-[#DC2626] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
            {error}
          </div>
        )}
      </form>

      {/* Verified Order Summary */}
      {order && (
        <section className="border border-[#DFD6C7] bg-white p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#E6DDD0] pb-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
                {order.isGiftOrder ? 'Gift Order · Price-Free Packing Slip' : 'Verified CHINTAMANI Order'}
              </p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-[#1C1714]">
                {order.orderNumber}
              </h2>
              <p className="mt-1 text-xs text-[#5A4F47]">
                Delivering to {order.shippingAddress.recipientName} &middot;{' '}
                {order.shippingAddress.city}, {order.shippingAddress.stateCode}{' '}
                {order.shippingAddress.pinCode}
              </p>
            </div>
            <StatusIndicator
              tone={getOrderStatusTone(order.status)}
              label={formatOrderStatusLabel(order.status)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border border-[#E6DDD0] bg-[#FAF7F2] p-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Promised Dispatch (IST)
              </p>
              <p className="font-mono text-sm font-medium text-[#1C1714]">
                {formatIstShortDate(order.estimatedDispatchDateIst)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Est. Delivery Window
              </p>
              <p className="font-mono text-sm font-medium text-[#1C1714]">
                {order.estimatedDeliveryStartIst && order.estimatedDeliveryEndIst
                  ? `${formatIstShortDate(order.estimatedDeliveryStartIst)} – ${formatIstShortDate(order.estimatedDeliveryEndIst)}`
                  : 'Mon–Sat Pan-India Courier'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Order Total (INR)
              </p>
              <p className="font-mono tabular-nums text-sm font-semibold text-[#1C1714]">
                {formatInrMinor(order.payableMinor)}
              </p>
            </div>
          </div>

          {/* Conditional Courier / AWB Tracking Section */}
          {order.shareTrackingLink && (order.courierName || order.awbNumber || order.trackingUrl) ? (
            <div className="border border-[#2D5A3D]/30 bg-[#F4F8F5] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <Truck className="h-4 w-4 text-[#2D5A3D] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#1C1714]">
                    Courier Dispatched{order.courierName ? ` via ${order.courierName}` : ''}
                  </p>
                  {order.awbNumber && (
                    <p className="text-[#3E352F]">
                      AWB Reference:{' '}
                      <span className="font-mono font-semibold text-[#1C1714]">
                        {order.awbNumber}
                      </span>
                    </p>
                  )}
                </div>
              </div>
              {isSafeHttpsUrl(order.trackingUrl) && (
                <a
                  href={order.trackingUrl!}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 border border-[#2D5A3D] bg-white px-3.5 py-2 text-xs font-medium text-[#2D5A3D] hover:bg-[#2D5A3D] hover:text-white transition-colors"
                >
                  <span>Open Courier Tracking</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          ) : (
            <div className="border border-[#E6DDD0] bg-[#FAF7F2] px-4 py-3 text-xs text-[#5A4F47] flex items-center gap-2">
              <Package className="h-4 w-4 text-[#9A6B2F] shrink-0" />
              <span>
                Whole-order protective packing in progress. Courier AWB tracking appears here once
                handover is verified.
              </span>
            </div>
          )}

          {/* Items Table */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5A4F47]">
              Items in Parcel ({order.items.length})
            </h3>
            <div className="divide-y divide-[#E6DDD0] border border-[#DFD6C7]">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1C1714]">{item.title}</p>
                    <p className="text-[#5A4F47]">
                      {item.variantLabel} &middot; SKU{' '}
                      <span className="font-mono">{item.sku}</span> &middot; Qty{' '}
                      <span className="font-mono">{item.quantity}</span>
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-medium text-[#1C1714] shrink-0">
                    {formatInrMinor(item.lineNetMinor)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Private PDF Downloads */}
          <div className="border-t border-[#E6DDD0] pt-5 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {order.invoiceNumber && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('invoice')}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Download Invoice ({order.invoiceNumber})</span>
                </Button>
              )}
              {order.isGiftOrder && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('gift_slip')}
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>Download Price-Free Gift Slip</span>
                </Button>
              )}
              {order.creditNoteNumber && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownloadPdf('credit_note')}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Download Credit Note ({order.creditNoteNumber})</span>
                </Button>
              )}
            </div>
            {pdfError && <p className="text-xs text-[#991B1B]">{pdfError}</p>}
          </div>
        </section>
      )}
    </div>
  );
}

export function NotFoundView({
  path,
  onNavigate,
}: {
  path: string;
  onNavigate: (path: string) => void;
}) {
  useSeoHead({
    title: 'Page Not Found (404) | CHINTAMANI',
    description: 'The requested page could not be found on CHINTAMANI.',
    canonicalPath: path,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 pt-16 pb-8">
      <div className="border border-[#DFD6C7] bg-white p-8 sm:p-12 text-center space-y-6">
        <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#DFD6C7] bg-[#FAF7F2] text-[#9A6B2F]">
          <Compass className="h-5 w-5" />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-[#9A6B2F]">
            404 &middot; Page Not Found
          </p>
          <h1 className="font-display text-4xl font-semibold text-[#1C1714]">
            This sanctuary path could not be found
          </h1>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-[#5A4F47]">
            The address <span className="font-mono text-xs text-[#1C1714]">{path}</span> does not
            correspond to an active CHINTAMANI page, product, or published journal edition.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button variant="primary" onClick={() => onNavigate('/shop')}>
            <span>Explore Sacred Craft</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
          <Button variant="secondary" onClick={() => onNavigate('/track')}>
            Track an Order
          </Button>
          <Button variant="secondary" onClick={() => onNavigate('/journal')}>
            Read Journal
          </Button>
          <Button variant="ghost" onClick={() => onNavigate('/')}>
            Return Home
          </Button>
        </div>
      </div>
    </div>
  );
}
