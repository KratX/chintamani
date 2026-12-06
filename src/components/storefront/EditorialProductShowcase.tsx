import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { ArrowRight, ArrowUpRight, Eye, Heart, Plus } from 'lucide-react';
import type { SeedProduct, SeedVariant } from '../../data/seed-catalog-preview.ts';
import { selectShowcaseEditions } from '../../lib/editorial-choreography.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { formatWeightGrams } from './StorefrontMotifs.tsx';

gsap.registerPlugin(ScrollTrigger, Flip);

export interface EditorialProductShowcaseProps {
  categories: Array<{ id: string; slug: string; name: string; description: string }>;
  products: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct, variant?: SeedVariant) => void;
  onQuickView: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
  onOpenSearch: () => void;
}

/**
 * GSAP Split-Stage Editorial Product Showcase (`section#editions-table`).
 * Inspired by gsap.com flagship luxury boutiques:
 * - Masked Cormorant Garamond ScrollTrigger entrance + drawn antique-gold hairline
 * - GSAP Flip-animated category filter underline indicator + smooth list reflow
 * - Sticky left borderless 4:3 photography stage with GSAP clip-path curtain wipe transitions
 *   and scrubbed depth parallax — zero badges or chrome overlaid on the photography
 * - Right-hand ruled architectural edition index synced bidirectionally with ScrollTrigger
 *   and pointer/keyboard hover so scrolling or hovering smoothly transitions the stage
 */
export function EditorialProductShowcase({
  categories,
  products,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onQuickView,
  onToggleWishlist,
}: EditorialProductShowcaseProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const tabIndicatorRef = useRef<HTMLSpanElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const flipStateRef = useRef<Flip.FlipState | null>(null);
  const incomingLayerRef = useRef<HTMLDivElement | null>(null);
  const incomingImgRef = useRef<HTMLImageElement | null>(null);
  const activeCaptionRef = useRef<HTMLDivElement | null>(null);
  const manualLockUntilRef = useRef<number>(0);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [previousProduct, setPreviousProduct] = useState<SeedProduct | null>(null);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, number>>({});

  const visibleProducts = useMemo(
    () => selectShowcaseEditions(products, selectedCategory, 8, 6),
    [products, selectedCategory],
  );

  const safeActiveIdx = Math.min(activeIndex, Math.max(0, visibleProducts.length - 1));
  const activeProduct = visibleProducts[safeActiveIdx] ?? visibleProducts[0] ?? null;

  const activeVariantIdx = activeProduct ? (selectedVariants[activeProduct.id] ?? 0) : 0;
  const activeVariant = activeProduct
    ? (activeProduct.variants[activeVariantIdx] ?? activeProduct.variants[0])
    : null;

  const activateEdition = useCallback(
    (nextIndex: number, lockMs = 0) => {
      if (nextIndex < 0 || nextIndex >= visibleProducts.length) return;
      if (lockMs > 0) {
        manualLockUntilRef.current = performance.now() + lockMs;
      }
      setActiveIndex((curr) => {
        if (curr === nextIndex) return curr;
        const prevItem = visibleProducts[curr] ?? null;
        if (prevItem) setPreviousProduct(prevItem);
        return nextIndex;
      });
    },
    [visibleProducts],
  );

  // Sync Flip category indicator position smoothly whenever category changes
  const handleSelectCategory = (slug: string) => {
    if (slug === selectedCategory) return;
    const indicatorEl = tabIndicatorRef.current;
    if (indicatorEl) {
      flipStateRef.current = Flip.getState(indicatorEl);
    }
    if (activeProduct) {
      setPreviousProduct(activeProduct);
    }
    setSelectedCategory(slug);
    setActiveIndex(0);
    manualLockUntilRef.current = performance.now() + 650;
  };

  useLayoutEffect(() => {
    const indicatorEl = tabIndicatorRef.current;
    const targetBtn = tabRefs.current[selectedCategory];
    if (!indicatorEl || !targetBtn) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    targetBtn.appendChild(indicatorEl);

    if (flipStateRef.current && !prefersReduced) {
      Flip.from(flipStateRef.current, {
        duration: 0.48,
        ease: 'power3.inOut',
        absolute: false,
      });
      flipStateRef.current = null;
    }
  }, [selectedCategory, categories.length]);

  // 1. GSAP Curtain Wipe + Scale Reveal whenever the active edition changes on the left stage
  useEffect(() => {
    const layer = incomingLayerRef.current;
    const img = incomingImgRef.current;
    const caption = activeCaptionRef.current;
    if (!layer || !img) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      gsap.set(layer, { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 });
      gsap.set(img, { scale: 1 });
      if (caption) gsap.set(caption, { y: 0, opacity: 1 });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        layer,
        { clipPath: 'inset(100% 0% 0% 0%)' },
        {
          clipPath: 'inset(0% 0% 0% 0%)',
          duration: 0.72,
          ease: 'power3.out',
          overwrite: 'auto',
        },
      );
      gsap.fromTo(
        img,
        { scale: 1.09 },
        {
          scale: 1.0,
          duration: 0.9,
          ease: 'power3.out',
          overwrite: 'auto',
        },
      );
      if (caption) {
        gsap.fromTo(
          caption,
          { y: 10, opacity: 0.25 },
          {
            y: 0,
            opacity: 1,
            duration: 0.45,
            ease: 'power2.out',
            overwrite: 'auto',
          },
        );
      }
    }, sectionRef);

    return () => ctx.revert();
  }, [activeProduct?.id]);

  // 2A. One-time GSAP ScrollTrigger choreography: masked header reveal & scrubbed stage parallax.
  //     Kept independent of category/catalog updates so the header never re-hides when async products load.
  useGSAP(
    () => {
      const section = sectionRef.current;
      if (!section) return;

      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        let headerRevealed = false;

        const playHeaderReveal = () => {
          if (headerRevealed) return;
          headerRevealed = true;

          const tl = gsap.timeline({ defaults: { overwrite: 'auto' } });
          tl.fromTo(
            '.ed-atelier__eyebrow',
            { y: 12, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.55, ease: 'power3.out', clearProps: 'transform,opacity' },
          )
            .fromTo(
              '.ed-atelier__title-inner',
              { yPercent: 105 },
              {
                yPercent: 0,
                duration: 0.82,
                stagger: 0.08,
                ease: 'power4.out',
                clearProps: 'transform',
              },
              '-=0.36',
            )
            .fromTo(
              '.ed-atelier__rule',
              { scaleX: 0 },
              {
                scaleX: 1,
                duration: 0.8,
                ease: 'power3.inOut',
                clearProps: 'transform',
              },
              '-=0.52',
            );
        };

        const alreadyInView = section.getBoundingClientRect().top < window.innerHeight * 0.94;
        if (alreadyInView) {
          playHeaderReveal();
        } else {
          gsap.set('.ed-atelier__eyebrow', { y: 12, opacity: 0 });
          gsap.set('.ed-atelier__title-inner', { yPercent: 105 });
          gsap.set('.ed-atelier__rule', { scaleX: 0 });

          ScrollTrigger.create({
            trigger: section,
            start: 'top 92%',
            end: 'bottom top',
            once: true,
            invalidateOnRefresh: true,
            onEnter: playHeaderReveal,
            onEnterBack: playHeaderReveal,
          });
        }

        // Gentle scrubbed vertical depth parallax on the sticky stage media frame
        gsap.fromTo(
          '.ed-atelier__stage-parallax',
          { yPercent: -3.5 },
          {
            yPercent: 3.5,
            ease: 'none',
            scrollTrigger: {
              trigger: '.ed-atelier__grid',
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.7,
              invalidateOnRefresh: true,
            },
          },
        );
      });

      const rafId = requestAnimationFrame(() => {
        ScrollTrigger.refresh();
      });

      return () => {
        cancelAnimationFrame(rafId);
        mm.revert();
      };
    },
    { scope: sectionRef, dependencies: [] },
  );

  // 2B. Desktop ScrollTrigger edition row syncing & gentle list cadence on category/catalog updates
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '.ed-atelier__row',
          { y: 14, opacity: 0.35 },
          {
            y: 0,
            opacity: 1,
            duration: 0.5,
            stagger: 0.04,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
        );
      });

      // Desktop-only scroll-driven active edition syncing: scrolling naturally down through
      // the ruled index transitions the sticky left photograph through 01 -> 08.
      mm.add('(min-width: 1024px)', () => {
        const rows = gsap.utils.toArray<HTMLElement>('.ed-atelier__row');
        rows.forEach((row, idx) => {
          ScrollTrigger.create({
            trigger: row,
            start: 'top 56%',
            end: 'bottom 44%',
            invalidateOnRefresh: true,
            onEnter: () => {
              if (performance.now() >= manualLockUntilRef.current) {
                activateEdition(idx);
              }
            },
            onEnterBack: () => {
              if (performance.now() >= manualLockUntilRef.current) {
                activateEdition(idx);
              }
            },
          });
        });
      });

      const rafId = requestAnimationFrame(() => {
        ScrollTrigger.refresh();
      });

      return () => {
        cancelAnimationFrame(rafId);
        mm.revert();
      };
    },
    { scope: sectionRef, dependencies: [selectedCategory, visibleProducts.length] },
  );

  const categoryTabs = useMemo(
    () => [
      { slug: 'all', label: 'All' },
      ...categories.map((cat) => ({
        slug: cat.slug,
        label: cat.name.replace(' Set', ''),
      })),
    ],
    [categories],
  );

  const isActiveWishlisted = activeProduct
    ? wishlistKeys.has(activeProduct.id) || wishlistKeys.has(activeProduct.slug)
    : false;
  const isActiveOut = activeVariant?.stockState === 'out_of_stock';
  const isActiveBackorder = activeVariant?.stockState === 'backorderable';

  return (
    <section
      ref={sectionRef}
      id="editions-table"
      aria-labelledby="editions-heading"
      data-testid="editions-showcase"
      className="ed-atelier"
    >
      <div className="wrap">
        {/* Top Architectural Header + GSAP Flip Category Filter Bar */}
        <header className="ed-atelier__header">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <p className="ed-atelier__eyebrow ed-furniture text-[var(--gold-antique)]">
                CURATED ARCHIVE — {products.length} WEIGHED EDITIONS
              </p>

              <h2
                id="editions-heading"
                className="font-display text-[clamp(2.25rem,4vw,3.55rem)] font-medium leading-[1.03] tracking-[-0.028em] text-[var(--ink)]"
              >
                <span className="ed-atelier__title-mask">
                  <span className="ed-atelier__title-inner">Objects for the</span>
                </span>{' '}
                <span className="ed-atelier__title-mask">
                  <span className="ed-atelier__title-inner italic font-normal text-[var(--gold-antique)]">
                    daily altar
                  </span>
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-5">
              {/* Minimalist Underline Filter Tabs with GSAP Flip Active Indicator */}
              <div
                role="tablist"
                aria-label="Filter showcased editions by category"
                className="flex items-center gap-5 sm:gap-6 overflow-x-auto max-w-full pb-1"
              >
                {categoryTabs.map((tab) => {
                  const selected = selectedCategory === tab.slug;
                  return (
                    <button
                      key={tab.slug}
                      ref={(el) => {
                        tabRefs.current[tab.slug] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => handleSelectCategory(tab.slug)}
                      className={`relative pb-2.5 font-sans text-[11px] font-medium uppercase tracking-[0.15em] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selected
                          ? 'text-[var(--ink)]'
                          : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {selected && (
                        <span
                          ref={tabIndicatorRef}
                          data-flip-id="atelier-tab-indicator"
                          aria-hidden="true"
                          className="ed-atelier__tab-indicator"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Single Rationed Luminous Gold Primary Archive CTA */}
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="btn btn--gold btn--sm shrink-0"
              >
                <span>View All {products.length}</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <div className="ed-atelier__rule" aria-hidden="true" />
        </header>

        {/* Split-Stage Composition: Sticky Studio Photo Stage (Left) + Ruled Edition Index (Right) */}
        <div className="ed-atelier__grid grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Desktop Sticky Photo Stage (Left 6 cols) */}
          {activeProduct && activeVariant && (
            <div className="hidden lg:block lg:col-span-6 lg:sticky lg:top-[82px]">
              <div className="ed-atelier__stage">
                {/* Clean Borderless 4:3 Photography Window — Zero Overlays */}
                <button
                  type="button"
                  onClick={() => onNavigate(`/product/${activeProduct.slug}`)}
                  aria-label={`Inspect ${activeProduct.title}`}
                  className="ed-atelier__stage-frame block w-full cursor-pointer group"
                >
                  <div className="ed-atelier__stage-parallax">
                    {/* Underlying previous photograph keeps curtain wipe completely seamless */}
                    {previousProduct && previousProduct.id !== activeProduct.id && (
                      <img
                        src={previousProduct.image}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="ed-atelier__stage-img ed-atelier__stage-img--under"
                      />
                    )}
                    {/* Incoming GSAP clip-path curtain layer */}
                    <div ref={incomingLayerRef} className="ed-atelier__stage-curtain">
                      <img
                        ref={incomingImgRef}
                        src={activeProduct.image}
                        alt={activeProduct.imageAlt}
                        loading="eager"
                        referrerPolicy="no-referrer"
                        className="ed-atelier__stage-img transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                  </div>
                </button>

                {/* Quiet Architectural Purchase Bar Directly Below the Photograph */}
                <div ref={activeCaptionRef} className="ed-atelier__stage-caption">
                  <div className="flex items-baseline justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-[11px] tabular-nums tracking-[0.14em] text-[var(--gold-antique)]">
                        {String(safeActiveIdx + 1).padStart(2, '0')} /{' '}
                        {String(visibleProducts.length).padStart(2, '0')}
                      </span>
                      <span className="ed-furniture text-[var(--muted)] truncate">
                        {activeProduct.categoryName}
                      </span>
                    </div>

                    <span className="font-mono text-[11px] tracking-[0.06em] text-[var(--muted)] shrink-0">
                      {formatWeightGrams(activeVariant.weightGrams)} ·{' '}
                      {activeVariant.dimensionsMm.split('(')[0].trim()}
                    </span>
                  </div>

                  {/* Subtle Inline Variant Selector (Only when product has >1 variant) */}
                  {activeProduct.variants.length > 1 && (
                    <div
                      className="flex flex-wrap items-center gap-2 pt-1"
                      role="group"
                      aria-label={`Select edition size for ${activeProduct.title}`}
                    >
                      {activeProduct.variants.map((variant, vIdx) => {
                        const isSelected = vIdx === activeVariantIdx;
                        const shortLabel = variant.label.split('·')[0].trim();
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() =>
                              setSelectedVariants((prev) => ({
                                ...prev,
                                [activeProduct.id]: vIdx,
                              }))
                            }
                            className={`h-7 px-2.5 font-mono text-[10.5px] uppercase tracking-[0.05em] border transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--plaster)]'
                                : 'border-[var(--line-strong)] bg-transparent text-[var(--ink-soft)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Price & Contiguous Purchase Actions */}
                  <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--line)]">
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono tabular-nums text-[22px] font-medium leading-none text-[var(--gold-antique)]">
                        {formatInrMinor(activeVariant.mrpMinor)}
                      </span>
                      <span className="ed-furniture text-[var(--muted)]">INCL. GST</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onQuickView(activeProduct)}
                        aria-label={`Quick view ${activeProduct.title}`}
                        className="h-10 w-10 inline-flex items-center justify-center border border-[var(--line-strong)] bg-[var(--plaster)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--plaster)] transition-colors cursor-pointer"
                      >
                        <Eye className="h-4 w-4" strokeWidth={1.35} />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleWishlist(activeProduct.slug, activeProduct.title)}
                        aria-label={
                          isActiveWishlisted
                            ? `Remove ${activeProduct.title} from wishlist`
                            : `Save ${activeProduct.title} to wishlist`
                        }
                        aria-pressed={isActiveWishlisted}
                        className="h-10 w-10 inline-flex items-center justify-center border border-[var(--line-strong)] bg-[var(--plaster)] text-[var(--ink)] hover:border-[var(--gold-antique)] transition-colors cursor-pointer"
                      >
                        <Heart
                          strokeWidth={1.35}
                          className={`h-4 w-4 ${
                            isActiveWishlisted
                              ? 'fill-[var(--gold-antique)] text-[var(--gold-antique)]'
                              : 'text-current'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        disabled={isActiveOut}
                        onClick={() => onQuickAdd(activeProduct, activeVariant)}
                        aria-label={`${isActiveBackorder ? 'Reserve' : 'Add'} ${activeProduct.title} to bag`}
                        className="btn btn--primary btn--sm"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>{isActiveBackorder ? 'Reserve' : 'Add to Bag'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Right Column: Ruled Architectural Edition Index (Desktop) + Clean Cards (Mobile) */}
          <div className="lg:col-span-6 ed-atelier__list" role="list" aria-label="Spotlight editions">
            {visibleProducts.map((product, idx) => {
              const vIdx = selectedVariants[product.id] ?? 0;
              const variant = product.variants[vIdx] ?? product.variants[0];
              const isActive = idx === safeActiveIdx;
              const isOut = variant.stockState === 'out_of_stock';
              const isBackorder = variant.stockState === 'backorderable';

              return (
                <article
                  key={product.id}
                  role="listitem"
                  data-active={isActive ? 'true' : 'false'}
                  onMouseEnter={() => activateEdition(idx, 240)}
                  className="ed-atelier__row"
                >
                  {/* Mobile-Only Studio Photograph (Hidden on Desktop where Sticky Left Stage leads) */}
                  <div className="lg:hidden mb-4 aspect-[4/3] w-full overflow-hidden bg-[var(--paper-1)] border border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/product/${product.slug}`)}
                      aria-label={`View ${product.title}`}
                      className="block h-full w-full cursor-pointer"
                    >
                      <img
                        src={product.image}
                        alt={product.imageAlt}
                        loading={idx < 2 ? 'eager' : 'lazy'}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  </div>

                  {/* Interactive Edition Row */}
                  <div className="flex items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        if (isActive) {
                          onNavigate(`/product/${product.slug}`);
                        } else {
                          activateEdition(idx, 1200);
                        }
                      }}
                      onFocus={() => activateEdition(idx, 800)}
                      className="flex items-start gap-4 sm:gap-5 text-left flex-1 min-w-0 cursor-pointer group"
                    >
                      <span
                        className={`mt-1.5 font-mono text-[11px] tabular-nums tracking-[0.14em] shrink-0 transition-colors ${
                          isActive ? 'text-[var(--gold-antique)] font-semibold' : 'text-[var(--muted)]'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>

                      <div className="min-w-0 space-y-1.5">
                        <h3
                          className={`font-display text-[25px] sm:text-[29px] leading-[1.12] tracking-[-0.02em] transition-colors ${
                            isActive
                              ? 'text-[var(--ink)] font-semibold'
                              : 'text-[var(--ink-soft)] font-medium group-hover:text-[var(--ink)]'
                          }`}
                        >
                          {product.title}
                        </h3>

                        <p className="font-sans text-[13.5px] leading-[1.55] text-[var(--muted)] line-clamp-1">
                          {product.subtitle.replace(/\.$/, '')}
                        </p>
                      </div>
                    </button>

                    {/* Right Price & Direct Open Affordance */}
                    <div className="flex items-center gap-3 shrink-0 pt-1">
                      <span
                        className={`font-mono tabular-nums text-[15.5px] font-medium transition-colors ${
                          isActive ? 'text-[var(--gold-antique)]' : 'text-[var(--ink-soft)]'
                        }`}
                      >
                        {formatInrMinor(variant.mrpMinor)}
                      </span>

                      <button
                        type="button"
                        onClick={() => onNavigate(`/product/${product.slug}`)}
                        aria-label={`Open ${product.title} product page`}
                        className={`h-8 w-8 inline-flex items-center justify-center border transition-all cursor-pointer ${
                          isActive
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--plaster)]'
                            : 'border-[var(--line)] bg-transparent text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  {/* Mobile-Only Direct Add Row */}
                  <div className="lg:hidden mt-4 flex items-center justify-between gap-3">
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                      {formatWeightGrams(variant.weightGrams)} · {product.categoryName}
                    </span>
                    <button
                      type="button"
                      disabled={isOut}
                      onClick={() => onQuickAdd(product, variant)}
                      className="btn btn--primary btn--sm"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{isBackorder ? 'Reserve' : 'Add to Bag'}</span>
                    </button>
                  </div>
                </article>
              );
            })}

            {/* Understated Closing Archive Row */}
            <div className="pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="font-display italic text-[20px] text-[var(--ink-soft)]">
                Showing {visibleProducts.length} spotlight works from {products.length} weighed
                editions.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="inline-flex items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--ink)] hover:text-[var(--gold-antique)] transition-colors cursor-pointer shrink-0 group"
              >
                <span>Explore Complete Catalogue</span>
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1"
                  strokeWidth={1.5}
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
