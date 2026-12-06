import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Heart,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  findPublicProductBySlug,
  type SeedProduct,
  type SeedVariant,
} from '../../data/seed-catalog-preview.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { catalogApi, resolveCatalogImage } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { formatIstShortDate, shippingApi } from '../../lib/shipping-client.ts';
import type { CatalogProduct } from '../../services/catalog-store.ts';
import type { ServiceabilityResultDto } from '../../services/shipping-store.ts';
import { AnimatedGliderTabs } from '../gallery/AnimatedGliderTabs.tsx';
import { MacroZoomLens } from '../gallery/MacroZoomLens.tsx';
import { SlidingInrPrice } from '../gallery/SlidingNumber.tsx';
import { useSeoHead } from './JournalAndPolicyViews.tsx';
import { ProductReviewsSection } from './ProductReviewsSection.tsx';
import { LuxButton } from './StorefrontMotifs.tsx';

export function mapCatalogProductToSeed(p: CatalogProduct): SeedProduct {
  const lowestMrp = p.variants.reduce(
    (min, v) => (v.mrpMinor < min ? v.mrpMinor : min),
    p.variants[0]?.mrpMinor ?? 0,
  );
  const budgetBand =
    lowestMrp < 100000
      ? 'Under ₹1,000'
      : lowestMrp <= 250000
        ? '₹1,000 – ₹2,500'
        : 'Above ₹2,500';
  const hasBackorder = p.variants.some((v) => v.stockState === 'backorder');
  return {
    id: p.id,
    slug: p.slug,
    categorySlug: p.categorySlug,
    categoryName: p.categoryName,
    title: p.title,
    subtitle: p.subtitle,
    image: resolveCatalogImage(p.imageKey, p.imageUrl),
    imageAlt: p.imageAlt || p.title,
    status: p.status === 'active' ? 'active' : 'draft',
    isConceptualPlaceholder: true,
    occasionTags: p.occasionTags,
    budgetBand,
    materialSummary: p.materialSummary,
    dispatchNote: hasBackorder
      ? 'Ships Mon–Sat from Mumbai (backorder variants hold full order until restock).'
      : 'Dispatches Mon–Sat before 2:00 PM IST from Mumbai.',
    whatsInTheBox: p.whatsInBox,
    packagingAndCare: [
      p.packagingNotes,
      p.careInstructions,
      p.truthfulnessNotice,
    ].filter(Boolean),
    legalMetrology: {
      netQuantity: `${Math.max(1, p.whatsInBox.length)} unit(s)`,
      countryOfOrigin: p.countryOfOrigin,
      packerNote: p.packerDetails,
    },
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      label: v.label,
      mrpMinor: v.mrpMinor,
      stockState:
        v.stockState === 'backorder'
          ? 'backorderable'
          : v.stockState === 'out_of_stock'
            ? 'out_of_stock'
            : 'in_stock',
      availableQty: v.availableQty,
      weightGrams: p.weightGrams,
      dimensionsMm: p.dimensionsSummary,
    })),
  };
}

type MonographTab = 'specifications' | 'reviews';

export function ProductDetailView({
  slug,
  authToken,
  wishlistKeys,
  onOpenAuthModal,
  onOpenCraftGuide,
  onNavigate,
  onAddToBag,
  onToggleWishlist,
}: {
  slug: string;
  authToken: string | null;
  wishlistKeys: Set<string>;
  onOpenAuthModal: () => void;
  onOpenCraftGuide: () => void;
  onNavigate: (path: string) => void;
  onAddToBag: (product: SeedProduct, variant: SeedVariant, quantity: number) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
}) {
  const staticProduct = useMemo(() => findPublicProductBySlug(slug), [slug]);
  const [liveProduct, setLiveProduct] = useState<SeedProduct | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingLive(!staticProduct);
    catalogApi
      .getPublicProductBySlug(slug)
      .then((res) => {
        if (active) setLiveProduct(mapCatalogProductToSeed(res));
      })
      .catch(() => {
        if (active) setLiveProduct(null);
      })
      .finally(() => {
        if (active) setLoadingLive(false);
      });
    return () => {
      active = false;
    };
  }, [slug, staticProduct]);

  const product = liveProduct ?? staticProduct;
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<MonographTab>('specifications');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [pinCheckBusy, setPinCheckBusy] = useState(false);
  const [pinCheckError, setPinCheckError] = useState<string | null>(null);
  const [pinResult, setPinResult] = useState<ServiceabilityResultDto | null>(null);

  useEffect(() => {
    if (product?.variants[0]) {
      setSelectedVariantId(product.variants[0].id);
      setQuantity(1);
    }
  }, [product?.id]);

  useSeoHead({
    title: product ? `${product.title} | CHINTAMANI` : 'Object Monograph | CHINTAMANI',
    description:
      product?.subtitle ??
      'Hand-cast Indian brass, natural Rudraksha, and engraved copper ritual objects.',
    canonicalPath: `/product/${slug}`,
  });

  if (loadingLive && !product) {
    return (
      <div className="wrap py-24 text-center text-[16px] text-[var(--muted)]">
        Loading product specifications...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="wrap py-24 text-center space-y-5">
        <h1 className="font-display text-[36px] text-[var(--ink)]">Object not found</h1>
        <p className="text-[16px] text-[var(--muted)]">
          This edition is no longer active or remains in workshop review.
        </p>
        <LuxButton variant="primary" onClick={() => onNavigate('/shop')}>
          Return to catalogue
        </LuxButton>
      </div>
    );
  }

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];
  const isBackorder = activeVariant.stockState === 'backorderable';
  const isOut = activeVariant.stockState === 'out_of_stock';
  const isWishlisted = wishlistKeys.has(product.id) || wishlistKeys.has(product.slug);

  return (
    <div className="bg-[var(--g-main)] pt-8 pb-28 lg:pb-24">
      <div className="wrap space-y-8">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-[14px] text-[var(--muted)]"
        >
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="ts-link text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Catalogue</span>
          </button>
          <span aria-hidden="true">/</span>
          <button
            type="button"
            onClick={() => onNavigate(`/shop?category=${product.categorySlug}`)}
            className="ts-link text-[var(--muted)] hover:text-[var(--ink)]"
          >
            {product.categoryName}
          </button>
          <span aria-hidden="true">/</span>
          <span className="text-[var(--ink)] truncate">{product.title}</span>
        </nav>

        {/* Main Split: Large Photograph + Spec Strip Left, Contiguous Purchase Card Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Visual Column (Zero Captions) */}
          <div className="lg:col-span-7 space-y-5">
            <div className="relative">
              <MacroZoomLens
                src={product.image}
                alt={product.imageAlt}
                zoomFactor={2.35}
              />

              <button
                type="button"
                onClick={() => {
                  setLightboxZoomed(false);
                  setLightboxOpen(true);
                }}
                aria-label="Open full-screen photograph"
                className="absolute top-4 right-4 z-20 min-h-[40px] px-3.5 rounded-[var(--r-btn)] inline-flex items-center gap-2 bg-[var(--card)] border border-[var(--line)] text-[13px] font-medium text-[var(--ink)] hover:border-[var(--ink)] transition-colors cursor-pointer"
              >
                <Maximize2 className="h-4 w-4" />
                <span>Full view</span>
              </button>
            </div>

            {/* Net Weight & Dimension Ledger */}
            <dl className="grid grid-cols-1 sm:grid-cols-3 rounded-[var(--r-lg)] bg-[var(--card)] border border-[var(--line)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--line)]">
              <div className="p-5">
                <dt className="text-[13px] font-medium text-[var(--muted)]">Net weight</dt>
                <dd className="mt-1 font-mono tabular-nums text-[16px] font-medium text-[var(--ink)]">
                  {activeVariant.weightGrams} g
                </dd>
              </div>
              <div className="p-5">
                <dt className="text-[13px] font-medium text-[var(--muted)]">Dimensions</dt>
                <dd className="mt-1 font-mono text-[14px] text-[var(--ink)]">
                  {activeVariant.dimensionsMm}
                </dd>
              </div>
              <div className="p-5">
                <dt className="text-[13px] font-medium text-[var(--muted)]">SKU</dt>
                <dd className="mt-1 font-mono text-[14px] text-[var(--ink)]">
                  {activeVariant.sku}
                </dd>
              </div>
            </dl>
          </div>

          {/* Right Purchase Card */}
          <div className="lg:col-span-5 ts-card p-6 sm:p-8 space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[var(--muted)]">
                <span>{product.categoryName}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    isOut
                      ? 'text-[#9b2c2c]'
                      : isBackorder
                        ? 'text-[#8a5a12]'
                        : 'text-[var(--action)]'
                  }
                >
                  {isOut
                    ? 'Out of stock'
                    : isBackorder
                      ? 'Prepaid backorder open'
                      : `In stock (${activeVariant.availableQty} ready)`}
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-[32px] sm:text-[38px] font-normal leading-[1.1] tracking-[-0.022em] text-[var(--ink)]">
                  {product.title}
                </h1>
                <p className="text-[16px] leading-[1.55] text-[var(--ink-soft)]">
                  {product.subtitle}
                </p>
              </div>

              <div className="border-y border-[var(--line)] py-4 space-y-1.5">
                <div className="flex items-baseline gap-3">
                  <SlidingInrPrice
                    minorPaise={activeVariant.mrpMinor * quantity}
                    className="text-[26px] font-medium text-[var(--ink)]"
                  />
                  <span className="text-[13px] text-[var(--muted)]">
                    MRP inclusive of all taxes
                    {quantity > 1 ? ` (${formatInrMinor(activeVariant.mrpMinor)} each)` : ''}
                  </span>
                </div>
                <p className="text-[14px] text-[var(--muted)]">{product.dispatchNote}</p>
              </div>

              {/* Variant Selector */}
              <div className="space-y-2.5">
                <p className="text-[13px] font-medium text-[var(--muted)]">Size and finish</p>
                <div className="grid grid-cols-1 gap-2">
                  {product.variants.map((variant) => {
                    const selected = variant.id === activeVariant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        aria-pressed={selected}
                        className={`min-h-[48px] flex items-center justify-between rounded-[var(--r-btn)] border px-4 py-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--ink)] bg-[var(--g-main)] text-[var(--ink)]'
                            : 'border-[var(--line)] bg-[var(--card)] text-[var(--ink-soft)] hover:border-[var(--line-strong)]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 text-[14px] font-medium">
                          {selected && <Check className="h-4 w-4 text-[var(--action)]" />}
                          {variant.label}
                        </span>
                        <span className="font-mono tabular-nums text-[14px] text-[var(--ink)]">
                          {formatInrMinor(variant.mrpMinor)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity + Add to Bag + Wishlist */}
              <div className="flex items-stretch gap-2.5 pt-1">
                <div className="inline-flex items-center rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)]">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="h-12 w-11 inline-flex items-center justify-center text-[var(--ink)] cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center font-mono tabular-nums text-[15px] text-[var(--ink)]">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                    className="h-12 w-11 inline-flex items-center justify-center text-[var(--ink)] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <LuxButton
                  variant="primary"
                  size="lg"
                  disabled={isOut}
                  className="flex-1"
                  onClick={() => onAddToBag(product, activeVariant, quantity)}
                >
                  {isOut
                    ? 'Out of stock'
                    : isBackorder
                      ? 'Reserve backorder'
                      : 'Add to bag'}
                </LuxButton>

                <button
                  type="button"
                  aria-label={
                    isWishlisted
                      ? `Remove ${product.title} from saved objects`
                      : `Save ${product.title}`
                  }
                  aria-pressed={isWishlisted}
                  onClick={() => onToggleWishlist(product.slug, product.title)}
                  className={`h-12 w-12 rounded-[var(--r-btn)] inline-flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                    isWishlisted
                      ? 'border-[var(--action)] bg-[var(--action)] text-white'
                      : 'border-[var(--line-strong)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--ink)]'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-[var(--muted)]">
                <span>Occasions: {product.occasionTags.join(' · ')}</span>
                <button
                  type="button"
                  onClick={onOpenCraftGuide}
                  className="ts-link font-medium text-[var(--ink)]"
                >
                  Ask craft guide
                </button>
              </div>

              {/* Live 6-Digit PIN Serviceability Check */}
              <div className="border-t border-[var(--line)] pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-[14px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                    <MapPin className="h-4 w-4 text-[var(--action)]" />
                    <span>Delivery PIN check</span>
                  </span>
                  <span className="font-mono text-[13px] text-[var(--muted)]">
                    Mon–Sat · 2 PM IST
                  </span>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setPinCheckError(null);
                    setPinCheckBusy(true);
                    try {
                      const result = await shippingApi.checkServiceability({
                        pinCode: pinInput,
                        postDiscountSubtotalMinor: activeVariant.mrpMinor * quantity,
                        hasBackorderItem: isBackorder,
                      });
                      setPinResult(result);
                    } catch (err) {
                      setPinResult(null);
                      setPinCheckError(
                        err instanceof ApiClientError
                          ? err.message
                          : 'Enter a valid 6-digit Indian PIN code.',
                      );
                    } finally {
                      setPinCheckBusy(false);
                    }
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit PIN (e.g. 400001)"
                    aria-label="Delivery PIN code"
                    className="flex-1 min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 font-mono text-[14px] text-[var(--ink)] placeholder:font-sans placeholder:text-[var(--muted)]"
                  />
                  <LuxButton type="submit" variant="secondary" size="sm" disabled={pinCheckBusy}>
                    {pinCheckBusy ? 'Checking...' : 'Check PIN'}
                  </LuxButton>
                </form>

                {pinCheckError && (
                  <p className="text-[14px] text-[#9b2c2c]">{pinCheckError}</p>
                )}

                {pinResult && (
                  <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-4 space-y-2 text-[14px]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-[var(--ink)]">
                          {pinResult.pin.city}, {pinResult.pin.stateName} ({pinResult.pin.pinCode})
                        </p>
                        <p className="text-[13px] text-[var(--muted)]">
                          {pinResult.pin.officeName} ·{' '}
                          {pinResult.shippingFeeMinor === 0
                            ? 'Free pan-India shipping'
                            : `Shipping ${formatInrMinor(pinResult.shippingFeeMinor)} (free above ${formatInrMinor(pinResult.freeShippingThresholdMinor)})`}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[13px] font-medium ${
                          pinResult.serviceable ? 'text-[var(--action)]' : 'text-[#9b2c2c]'
                        }`}
                      >
                        {pinResult.serviceable ? 'Serviceable' : 'Unavailable'}
                      </span>
                    </div>

                    {pinResult.serviceable ? (
                      <div className="border-t border-[var(--line)] pt-2.5 space-y-1.5 text-[var(--ink-soft)]">
                        <p className="flex items-center gap-2">
                          <Truck className="h-4 w-4 text-[var(--action)] shrink-0" />
                          <span>
                            Dispatch{' '}
                            <strong className="font-mono text-[var(--ink)]">
                              {formatIstShortDate(pinResult.dispatch.estimatedDispatchDateIst)}
                            </strong>{' '}
                            · Delivery{' '}
                            <strong className="font-mono text-[var(--ink)]">
                              {formatIstShortDate(pinResult.estimatedDeliveryStartIst)} –{' '}
                              {formatIstShortDate(pinResult.estimatedDeliveryEndIst)}
                            </strong>
                          </span>
                        </p>
                        <p className="text-[13px] text-[var(--muted)]">
                          Prepaid UPI and cards: <strong className="text-[var(--action)]">Available</strong> ·
                          COD:{' '}
                          {pinResult.codAvailable ? (
                            <strong className="text-[var(--action)]">
                              Available (+{formatInrMinor(pinResult.codFeeMinor)})
                            </strong>
                          ) : (
                            <strong className="text-[#8a5a12]">Prepaid only</strong>
                          )}
                        </p>
                        {pinResult.codBlockedMessage && (
                          <p className="text-[13px] text-[#8a5a12]">{pinResult.codBlockedMessage}</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[13px] text-[#9b2c2c]">{pinResult.unserviceableReason}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Open Specifications & Verified Buyer Reviews */}
        <section className="pt-10 border-t border-[var(--line)] space-y-8">
          <AnimatedGliderTabs
            options={[
              { id: 'specifications', label: 'Specifications and care' },
              { id: 'reviews', label: 'Verified buyer reviews' },
            ]}
            value={activeTab}
            onChange={(next) => setActiveTab(next as MonographTab)}
            layoutGroupId="pdp-monograph-tabs"
            variant="underline"
            ariaLabel="Product details and reviews"
          />

          {activeTab === 'specifications' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              <div className="lg:col-span-7 space-y-6">
                <div className="space-y-3">
                  <h2 className="font-display text-[28px] font-normal text-[var(--ink)]">
                    Materials, box contents and care
                  </h2>
                  <p className="text-[16px] leading-[1.65] text-[var(--ink-soft)]">
                    {product.materialSummary}
                  </p>
                </div>

                <div className="ts-rows">
                  <div className="ts-row space-y-2">
                    <h3 className="text-[14px] font-medium text-[var(--muted)]">
                      In the carton ({product.whatsInTheBox.length} items)
                    </h3>
                    <ul className="space-y-1.5 text-[16px] text-[var(--ink)]">
                      {product.whatsInTheBox.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="ts-row space-y-2">
                    <h3 className="text-[14px] font-medium text-[var(--muted)]">
                      Packaging and surface care
                    </h3>
                    <ul className="space-y-1.5 text-[16px] leading-[1.6] text-[var(--ink-soft)]">
                      {product.packagingAndCare.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 ts-card p-6 sm:p-8 space-y-4">
                <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
                  Legal Metrology declaration
                </h2>
                <dl className="divide-y divide-[var(--line)] text-[15px]">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[var(--muted)]">SKU</dt>
                    <dd className="font-mono text-[var(--ink)]">{activeVariant.sku}</dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[var(--muted)]">Net weight</dt>
                    <dd className="font-mono tabular-nums text-[var(--ink)]">
                      {activeVariant.weightGrams} g
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[var(--muted)]">Dimensions</dt>
                    <dd className="font-mono text-right text-[var(--ink)]">
                      {activeVariant.dimensionsMm}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[var(--muted)]">Net quantity</dt>
                    <dd className="text-[var(--ink)]">{product.legalMetrology.netQuantity}</dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[var(--muted)]">Country of origin</dt>
                    <dd className="text-[var(--ink)]">{product.legalMetrology.countryOfOrigin}</dd>
                  </div>
                  <div className="py-3 space-y-1">
                    <dt className="text-[var(--muted)]">Packer and marketer</dt>
                    <dd className="text-[14px] leading-[1.5] text-[var(--ink-soft)]">
                      {product.legalMetrology.packerNote}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          ) : (
            <ProductReviewsSection
              productSlug={product.slug}
              productTitle={product.title}
              authToken={authToken}
              onOpenAuthModal={onOpenAuthModal}
            />
          )}
        </section>
      </div>

      {/* Opaque Mobile Bottom Action Bar (zero blur) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--g-main)] px-6 py-3 lg:hidden">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-[var(--muted)] truncate">{product.title}</p>
            <SlidingInrPrice
              minorPaise={activeVariant.mrpMinor * quantity}
              className="text-[16px] font-medium text-[var(--ink)]"
            />
          </div>
          <LuxButton
            variant="primary"
            size="sm"
            disabled={isOut}
            onClick={() => onAddToBag(product, activeVariant, quantity)}
          >
            {isOut ? 'Out of stock' : isBackorder ? 'Reserve' : 'Add to bag'}
          </LuxButton>
        </div>
      </div>

      {/* Fullscreen Photograph Viewer */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[var(--g-main)] p-6 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${product.title}`}
        >
          <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] pb-4 text-[var(--ink)]">
            <div>
              <p className="font-display text-[22px]">{product.title}</p>
              <p className="font-mono text-[13px] text-[var(--muted)]">
                {activeVariant.dimensionsMm} · {activeVariant.weightGrams} g
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                className="btn btn--secondary btn--sm"
              >
                {lightboxZoomed ? (
                  <ZoomOut className="h-4 w-4" />
                ) : (
                  <ZoomIn className="h-4 w-4" />
                )}
                <span>{lightboxZoomed ? 'Fit view' : 'Zoom 1.5×'}</span>
              </button>
              <button
                type="button"
                aria-label="Close photograph viewer"
                onClick={() => setLightboxOpen(false)}
                className="h-11 w-11 rounded-[var(--r-btn)] inline-flex items-center justify-center text-[var(--ink)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-auto py-6">
            <img
              src={product.image}
              alt={product.imageAlt}
              referrerPolicy="no-referrer"
              onClick={() => setLightboxZoomed((z) => !z)}
              className={`max-h-[78vh] rounded-[var(--r-lg)] object-contain transition-transform duration-300 ${
                lightboxZoomed ? 'scale-150 cursor-zoom-out' : 'scale-100 cursor-zoom-in'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
