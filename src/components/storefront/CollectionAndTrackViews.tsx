import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  FileDown,
  Gift,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import { CURATED_COLLECTIONS_SEED } from '../../data/editorial-collections-journal.ts';
import {
  matchesCollectionProductSlug,
  type SeedProduct,
  type SeedVariant,
} from '../../data/seed-catalog-preview.ts';
import { ApiClientError, type AuthSessionUser } from '../../lib/auth-client.ts';
import { catalogApi } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { downloadOrderPdfDocument, orderApi } from '../../lib/order-client.ts';
import { formatIstShortDate } from '../../lib/shipping-client.ts';
import type { CatalogCollection } from '../../services/catalog-store.ts';
import type { OrderDto, OrderLifecycleStatus } from '../../services/order-store.ts';
import { useSeoHead } from './JournalAndPolicyViews.tsx';
import { LuxButton, StorefrontProductCard } from './StorefrontMotifs.tsx';

function formatOrderStatusLabel(status: OrderLifecycleStatus): string {
  switch (status) {
    case 'payment_pending':
      return 'Payment pending';
    case 'confirmed':
      return 'Confirmed';
    case 'packed':
      return 'Packed for dispatch';
    case 'dispatched':
      return 'Dispatched';
    case 'delivered':
      return 'Delivered';
    case 'expired':
      return 'Expired';
    case 'requires_reconciliation':
      return 'Under reconciliation';
    case 'rto_initiated':
      return 'RTO initiated';
    case 'rto_received_qc_pending':
      return 'RTO QC pending';
    case 'rto_restocked':
      return 'RTO restocked';
    case 'rto_damaged_writeoff':
      return 'RTO closed';
    case 'refunded':
      return 'Refunded';
  }
}

function getOrderStatusTextClass(status: OrderLifecycleStatus): string {
  if (
    status === 'confirmed' ||
    status === 'packed' ||
    status === 'dispatched' ||
    status === 'delivered'
  ) {
    return 'text-[#2D523A]';
  }
  if (status === 'payment_pending' || status === 'requires_reconciliation') {
    return 'text-[#8B5E2A]';
  }
  if (status === 'expired' || status === 'rto_initiated' || status === 'rto_damaged_writeoff') {
    return 'text-[#8F3426]';
  }
  return 'text-[var(--muted)]';
}

function getMilestoneStepIndex(status: OrderLifecycleStatus): number {
  switch (status) {
    case 'confirmed':
      return 0;
    case 'packed':
      return 1;
    case 'dispatched':
      return 2;
    case 'delivered':
      return 3;
    default:
      return -1;
  }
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
  onQuickView,
  onToggleWishlist,
}: {
  slug: string;
  allProducts: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct, variant?: SeedVariant) => void;
  onQuickView?: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
}) {
  const [collection, setCollection] = useState<CatalogCollection | null>(null);
  const [allCollections, setAllCollections] = useState<CatalogCollection[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const applyCollections = (list: CatalogCollection[]) => {
      setAllCollections(list);
      const match =
        list.find((c) => c.slug.toLowerCase() === slug.toLowerCase()) ?? list[0] ?? null;
      setCollection(
        list.find((c) => c.slug.toLowerCase() === slug.toLowerCase()) ?? null,
      );
      return match;
    };
    catalogApi
      .listPublicCollections()
      .then((res) => {
        if (!active) return;
        const list = res.collections.length > 0 ? res.collections : CURATED_COLLECTIONS_SEED;
        applyCollections(list);
      })
      .catch(() => {
        if (!active) return;
        applyCollections(CURATED_COLLECTIONS_SEED);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useSeoHead({
    title: collection ? `${collection.title} | CHINTAMANI` : 'Collection | CHINTAMANI',
    description:
      collection?.description ??
      'Explore active Indian brass and ritual object collections from CHINTAMANI.',
    canonicalPath: `/collections/${encodeURIComponent(slug)}`,
  });

  const collectionProducts = useMemo(() => {
    if (!collection) return [];
    return allProducts.filter((p) =>
      collection.productSlugs.some((target) => matchesCollectionProductSlug(p.slug, target)),
    );
  }, [allProducts, collection]);

  if (loading) {
    return (
      <div className="wrap py-20 text-[16px] text-[var(--muted)]">
        Loading collection...
      </div>
    );
  }

  if (!collection) {
    return (
      <div className="wrap py-20 max-w-3xl space-y-5">
        <h1 className="font-display text-[36px] text-[var(--ink)]">Collection not published</h1>
        <p className="text-[16px] text-[var(--muted)]">
          The collection <span className="font-mono text-[var(--ink)]">/collections/{slug}</span> is
          archived or does not exist.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <LuxButton variant="primary" onClick={() => onNavigate('/shop')}>
            Browse catalogue
          </LuxButton>
          {allCollections.slice(0, 2).map((col) => (
            <LuxButton
              key={col.id}
              variant="secondary"
              onClick={() => onNavigate(`/collections/${col.slug}`)}
            >
              {col.title}
            </LuxButton>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[var(--g-main)] py-[var(--padt)]">
      <div className="wrap space-y-10">
        <header className="space-y-5">
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="ts-link text-[14px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Catalogue</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-[13px] font-medium text-[var(--muted)]">Curated collection</p>
              <h1 className="font-display text-[36px] sm:text-[46px] font-normal leading-[1.08] tracking-[-0.025em] text-[var(--ink)]">
                {collection.title}
              </h1>
              <p className="text-[16px] leading-[1.6] text-[var(--ink-soft)]">
                {collection.description}
              </p>
            </div>
            <p className="font-mono tabular-nums text-[14px] text-[var(--muted)] whitespace-nowrap">
              {collectionProducts.length}{' '}
              {collectionProducts.length === 1 ? 'edition' : 'editions'}
            </p>
          </div>

          {allCollections.length > 1 && (
            <nav
              aria-label="Switch collection"
              className="flex flex-wrap gap-2.5 pt-1"
            >
              {allCollections.map((item) => {
                const active = item.slug === collection.slug;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate(`/collections/${item.slug}`)}
                    className={`h-9 px-4 rounded-full text-[13px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#211811] border-[#211811] text-[#F6EEE2]'
                        : 'bg-[#FFFDF9] border-[rgba(33,24,17,0.14)] text-[#524334] hover:border-[#211811] hover:text-[#211811]'
                    }`}
                  >
                    {item.title}
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {collectionProducts.length === 0 ? (
          <div className="ts-card p-12 text-center space-y-4">
            <p className="font-display text-[26px] text-[var(--ink)]">
              No active objects in this edit
            </p>
            <p className="text-[16px] text-[var(--muted)]">
              Browse cast brass diyas, Rudraksha malas, and hammered puja thalis.
            </p>
            <LuxButton variant="secondary" onClick={() => onNavigate('/shop')}>
              Browse catalogue
            </LuxButton>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
            {collectionProducts.map((product) => (
              <StorefrontProductCard
                key={product.id}
                product={product}
                isWishlisted={wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)}
                onOpen={() => onNavigate(`/product/${product.slug}`)}
                onQuickAdd={(variant) => onQuickAdd(product, variant)}
                onQuickView={onQuickView ? () => onQuickView(product) : undefined}
                onToggleWishlist={() => onToggleWishlist(product.slug, product.title)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const MILESTONE_LABELS = ['Order confirmed', 'Packed in kraft', 'Courier dispatched', 'Delivered'];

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
      'Check dispatch status, Mon–Sat IST delivery windows, courier tracking, and download your CHINTAMANI invoice PDF.',
    canonicalPath: '/track',
  });

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedOrder = orderNumber.trim().toUpperCase();
    if (!trimmedOrder) {
      setError('Enter your CHINTAMANI Order Number (e.g., CHM-2026-0001).');
      return;
    }
    if (!authToken && !guestAccessToken.trim()) {
      setError(
        'Enter the guest access token from your order confirmation, or sign in to view your orders.',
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
          : 'Unable to locate this order. Verify the order number and access token.',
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

  const milestoneIdx = order ? getMilestoneStepIndex(order.status) : -1;

  return (
    <div className="bg-[var(--g-main)] py-[var(--padt)]">
      <div className="wrap max-w-4xl space-y-8">
        <header className="border-b border-[var(--line)] pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-[13px] font-medium text-[var(--muted)]">
              Dispatch and tax invoice lookup
            </p>
            <h1 className="font-display text-[36px] sm:text-[44px] font-normal leading-[1.08] tracking-[-0.025em] text-[var(--ink)]">
              Track order and invoice
            </h1>
            <p className="text-[16px] leading-[1.6] text-[var(--ink-soft)]">
              Check Mon–Sat Mumbai dispatch dates, courier handover, and download your GST tax
              invoice or price-free gift slip.
            </p>
          </div>
          {currentUser ? (
            <LuxButton variant="secondary" size="sm" onClick={() => onNavigate('/account')}>
              View account orders
            </LuxButton>
          ) : (
            <LuxButton variant="secondary" size="sm" onClick={onOpenAuthModal}>
              Sign in for order history
            </LuxButton>
          )}
        </header>

        <form onSubmit={handleLookup} className="ts-card p-6 sm:p-8 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="track-order-number"
                className="block text-[14px] font-medium text-[var(--ink)]"
              >
                Order number
              </label>
              <input
                id="track-order-number"
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                placeholder="e.g. CHM-2026-0001"
                className="w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 font-mono text-[15px] uppercase text-[var(--ink)] placeholder:normal-case placeholder:font-sans placeholder:text-[var(--muted)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="track-guest-token"
                className="block text-[14px] font-medium text-[var(--ink)]"
              >
                Guest access token{' '}
                {currentUser && (
                  <span className="font-normal text-[var(--action)]">(optional)</span>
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
                className="w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 font-mono text-[15px] text-[var(--ink)] placeholder:font-sans placeholder:text-[var(--muted)]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <p className="text-[14px] text-[var(--muted)]">
              Order records and PDFs are scoped to the verified account or guest token.
            </p>
            <LuxButton type="submit" variant="primary" disabled={busy}>
              <Search className="h-4 w-4" />
              <span>{busy ? 'Checking...' : 'Look up order'}</span>
            </LuxButton>
          </div>

          {error && (
            <div className="rounded-[12px] border border-[#8F3426]/25 bg-[#FBF1EE] px-4 py-3 text-[14px] text-[#8F3426]">
              {error}
            </div>
          )}
        </form>

        {order && (
          <section className="ts-card p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[var(--line)] pb-5">
              <div>
                <h2 className="font-display text-[32px] font-normal text-[var(--ink)]">
                  {order.orderNumber}
                </h2>
                <p className="mt-1 text-[14px] text-[var(--muted)]">
                  Delivering to {order.shippingAddress.recipientName} · {order.shippingAddress.city},{' '}
                  {order.shippingAddress.stateCode} {order.shippingAddress.pinCode}
                  {order.isGiftOrder ? ' · Gift order' : ''}
                </p>
              </div>
              <span
                className={`font-mono text-[14px] font-medium ${getOrderStatusTextClass(order.status)}`}
              >
                {formatOrderStatusLabel(order.status)}
              </span>
            </div>

            {milestoneIdx >= 0 && (
              <div className="space-y-3 py-2">
                <div className="relative h-[2px] w-full bg-[var(--line)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-300"
                    style={{ width: `${(milestoneIdx / (MILESTONE_LABELS.length - 1)) * 100}%` }}
                  />
                </div>
                <div className="grid grid-cols-4 gap-2 text-[13px]">
                  {MILESTONE_LABELS.map((label, idx) => {
                    const done = idx <= milestoneIdx;
                    return (
                      <div key={label} className="space-y-1.5">
                        <span
                          className={`inline-flex h-6 w-6 rounded-[6px] items-center justify-center border font-mono text-[12px] ${
                            done
                              ? 'border-[var(--action)] bg-[var(--action)] text-white'
                              : 'border-[var(--line-strong)] bg-[var(--card)] text-[var(--muted)]'
                          }`}
                        >
                          {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                        </span>
                        <p className={done ? 'font-medium text-[var(--ink)]' : 'text-[var(--muted)]'}>
                          {label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-4 text-[14px]">
              <div className="space-y-1">
                <dt className="text-[var(--muted)]">Promised dispatch (IST)</dt>
                <dd className="font-mono text-[15px] font-medium text-[var(--ink)]">
                  {formatIstShortDate(order.estimatedDispatchDateIst)}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-[var(--muted)]">Delivery window</dt>
                <dd className="font-mono text-[15px] font-medium text-[var(--ink)]">
                  {order.estimatedDeliveryStartIst && order.estimatedDeliveryEndIst
                    ? `${formatIstShortDate(order.estimatedDeliveryStartIst)} – ${formatIstShortDate(order.estimatedDeliveryEndIst)}`
                    : 'Mon–Sat pan-India courier'}
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-[var(--muted)]">Order total (INR)</dt>
                <dd className="font-mono tabular-nums text-[15px] font-medium text-[var(--ink)]">
                  {formatInrMinor(order.payableMinor)}
                </dd>
              </div>
            </dl>

            {order.shareTrackingLink && (order.courierName || order.awbNumber || order.trackingUrl) ? (
              <div className="rounded-[12px] border border-[#2D523A]/25 bg-[#EEF4EF] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-2.5 text-[14px]">
                  <Truck className="h-4 w-4 text-[#2D523A] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--ink)]">
                      Dispatched{order.courierName ? ` via ${order.courierName}` : ''}
                    </p>
                    {order.awbNumber && (
                      <p className="text-[var(--ink-soft)]">
                        AWB:{' '}
                        <span className="font-mono font-medium text-[var(--ink)]">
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
                    className="btn btn--secondary btn--sm"
                  >
                    <span>Open courier tracking</span>
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>
            ) : (
              <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] px-4 py-3.5 text-[14px] text-[var(--muted)] flex items-center gap-2.5">
                <Package className="h-4 w-4 text-[var(--action)] shrink-0" />
                <span>
                  Protective kraft packing in progress. Courier tracking appears once handover is
                  recorded.
                </span>
              </div>
            )}

            <div className="space-y-2.5">
              <h3 className="text-[13px] font-medium text-[var(--muted)]">
                Items in parcel ({order.items.length})
              </h3>
              <div className="divide-y divide-[var(--line)] rounded-[var(--r-md)] border border-[var(--line)]">
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 px-4 py-3.5 text-[14px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink)]">{item.title}</p>
                      <p className="text-[var(--muted)]">
                        {item.variantLabel} · SKU <span className="font-mono">{item.sku}</span> ·
                        Qty <span className="font-mono">{item.quantity}</span>
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-medium text-[var(--ink)] shrink-0">
                      {formatInrMinor(item.lineNetMinor)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--line)] pt-5 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                {order.invoiceNumber && (
                  <LuxButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadPdf('invoice')}
                  >
                    <FileDown className="h-4 w-4" />
                    <span>Invoice ({order.invoiceNumber})</span>
                  </LuxButton>
                )}
                {order.isGiftOrder && (
                  <LuxButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadPdf('gift_slip')}
                  >
                    <Gift className="h-4 w-4" />
                    <span>Price-free gift slip</span>
                  </LuxButton>
                )}
                {order.creditNoteNumber && (
                  <LuxButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadPdf('credit_note')}
                  >
                    <FileDown className="h-4 w-4" />
                    <span>Credit note ({order.creditNoteNumber})</span>
                  </LuxButton>
                )}
              </div>
              {pdfError && <p className="text-[14px] text-[#8F3426]">{pdfError}</p>}
            </div>
          </section>
        )}
      </div>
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
    <div className="bg-[var(--g-main)] py-24">
      <div className="wrap max-w-2xl ts-card p-8 sm:p-12 text-center space-y-6">
        <p className="font-mono text-[14px] text-[var(--muted)]">404</p>
        <div className="space-y-2">
          <h1 className="font-display text-[36px] font-normal text-[var(--ink)]">Page not found</h1>
          <p className="mx-auto max-w-md text-[16px] leading-[1.6] text-[var(--muted)]">
            The address <span className="font-mono text-[var(--ink)]">{path}</span> does not match
            an active object, collection, or journal note.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <LuxButton variant="primary" onClick={() => onNavigate('/shop')}>
            <span>Browse catalogue</span>
            <ArrowRight className="h-4 w-4" />
          </LuxButton>
          <LuxButton variant="secondary" onClick={() => onNavigate('/track')}>
            Track order
          </LuxButton>
          <LuxButton variant="ghost" onClick={() => onNavigate('/')}>
            Home
          </LuxButton>
        </div>
      </div>
    </div>
  );
}
