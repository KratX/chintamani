import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  ArrowDown,
  ArrowUpRight,
  Columns2,
  Eye,
  Heart,
  LayoutGrid,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { SeedProduct, SeedVariant } from '../../data/seed-catalog-preview.ts';
import { catalogApi, resolveCatalogImage } from '../../lib/catalog-client.ts';
import {
  filterAndSortShopProducts,
  getLookbookPlateLayout,
  type ShopDensityMode,
  type ShopSortOption,
} from '../../lib/editorial-choreography.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import type { CatalogBundle } from '../../services/catalog-store.ts';
import { useSeoHead } from './JournalAndPolicyViews.tsx';
import { formatWeightGrams } from './StorefrontMotifs.tsx';

gsap.registerPlugin(ScrollTrigger, Flip);

export interface ShopCatalogViewProps {
  categories: Array<{ id: string; slug: string; name: string; description: string }>;
  allProducts: SeedProduct[];
  selectedCategory?: string;
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct, variant?: SeedVariant) => void;
  onQuickView: (product: SeedProduct) => void;
  onAddBundleToBag: (bundleId: string) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
}

/**
 * Full-Catalogue GSAP Asymmetric Editorial Lookbook (`/shop`).
 * Deliberately distinct from the homepage split-stage index, built on flagship gsap.com showcase patterns:
 * - Masked Cormorant Garamond masthead on sunlit plaster with live archive weight/edition summary
 * - Sticky hairline Filter Dock with GSAP Flip underline tabs & GSAP Flip density morphing (`Editorial` <-> `Compact`)
 * - 12-column asymmetric magazine cadence (7+5 wide/offset pairs alternating with 4+4+4 exhibition triptychs)
 * - Real GSAP Flip layout transitions when filtering, sorting, or toggling lookbook density
 * - Tactile GSAP ScrollTrigger velocity skew (`quickSetter` clamped to +/-3.2deg) & batch entrance reveals
 * - Closing Obsidian Bronze Paired Ritual Sets exhibition band with curtain-masked photography
 */
export function ShopCatalogView({
  categories,
  allProducts,
  selectedCategory,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onQuickView,
  onAddBundleToBag,
  onToggleWishlist,
}: ShopCatalogViewProps) {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const bundlesRef = useRef<HTMLElement | null>(null);
  const tabIndicatorRef = useRef<HTMLSpanElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tabFlipStateRef = useRef<Flip.FlipState | null>(null);
  const cardFlipStateRef = useRef<Flip.FlipState | null>(null);
  const didFlipThisRenderRef = useRef(false);

  const [activeCategory, setActiveCategory] = useState<string>(selectedCategory ?? 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<ShopSortOption>('featured');
  const [density, setDensity] = useState<ShopDensityMode>('editorial');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, number>>({});
  const [bundles, setBundles] = useState<CatalogBundle[]>([]);

  useEffect(() => {
    setActiveCategory(selectedCategory ?? 'all');
  }, [selectedCategory]);

  useEffect(() => {
    let active = true;
    catalogApi
      .listPublicBundles()
      .then((res) => {
        if (active) setBundles(res.bundles);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const activeCategoryMeta = categories.find((c) => c.slug === activeCategory);

  useSeoHead({
    title: activeCategoryMeta
      ? `${activeCategoryMeta.name} — CHINTAMANI Lookbook`
      : 'Foundry Lookbook — CHINTAMANI Cast Brass & Ritual Objects',
    description:
      activeCategoryMeta?.description ??
      'Browse hand-cast solid brass diyas, knotted 108-bead Rudraksha malas, hammered puja thalis, and engraved copper pendants with tax-inclusive INR pricing.',
    canonicalPath: activeCategory !== 'all' ? `/shop?category=${activeCategory}` : '/shop',
  });

  const categoryTabs = useMemo(
    () => [
      { slug: 'all', label: 'All', count: allProducts.length },
      ...categories.map((cat) => ({
        slug: cat.slug,
        label: cat.name.replace(' Set', ''),
        count: allProducts.filter((p) => p.categorySlug === cat.slug).length,
      })),
    ],
    [categories, allProducts],
  );

  const filteredProducts = useMemo(
    () =>
      filterAndSortShopProducts(allProducts, {
        category: activeCategory,
        searchQuery,
        inStockOnly,
        sortBy,
      }),
    [allProducts, activeCategory, searchQuery, inStockOnly, sortBy],
  );

  const captureCardsBeforeMorph = () => {
    if (typeof window === 'undefined' || !gridRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cards = gridRef.current.querySelectorAll('.lb-card');
    if (cards.length > 0) {
      gsap.set(cards, { opacity: 1, y: 0 });
      gsap.set(gridRef.current.querySelectorAll('.lb-plate__curtain'), {
        clipPath: 'inset(0% 0% 0% 0%)',
        opacity: 1,
      });
      gsap.set(gridRef.current.querySelectorAll('.lb-plate__img'), {
        xPercent: 0,
        yPercent: 0,
        scale: 1,
      });
      gsap.set(gridRef.current.querySelectorAll('.lb-plate__ledger'), {
        opacity: 1,
        y: 0,
      });
      cardFlipStateRef.current = Flip.getState(cards);
    }
  };

  const handleCategoryChange = (nextSlug: string) => {
    if (nextSlug === activeCategory) return;
    if (tabIndicatorRef.current) {
      tabFlipStateRef.current = Flip.getState(tabIndicatorRef.current);
    }
    captureCardsBeforeMorph();
    setActiveCategory(nextSlug);
    if (nextSlug === 'all') {
      onNavigate('/shop');
    } else {
      onNavigate(`/shop?category=${nextSlug}`);
    }
  };

  const handleDensityChange = (nextDensity: ShopDensityMode) => {
    if (nextDensity === density) return;
    captureCardsBeforeMorph();
    setDensity(nextDensity);
  };

  const handleSortChange = (nextSort: ShopSortOption) => {
    if (nextSort === sortBy) return;
    captureCardsBeforeMorph();
    setSortBy(nextSort);
  };

  const handleInStockChange = (checked: boolean) => {
    captureCardsBeforeMorph();
    setInStockOnly(checked);
  };

  const resetFilters = () => {
    captureCardsBeforeMorph();
    setSearchQuery('');
    setInStockOnly(false);
    setSortBy('featured');
    if (activeCategory !== 'all') {
      handleCategoryChange('all');
    }
  };

  // 1. GSAP Flip category tab underline glide
  useLayoutEffect(() => {
    const indicatorEl = tabIndicatorRef.current;
    const targetBtn = tabRefs.current[activeCategory];
    if (!indicatorEl || !targetBtn) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    targetBtn.appendChild(indicatorEl);

    if (tabFlipStateRef.current && !prefersReduced) {
      Flip.from(tabFlipStateRef.current, {
        duration: 0.45,
        ease: 'power3.inOut',
        absolute: false,
      });
      tabFlipStateRef.current = null;
    }
  }, [activeCategory, categories.length]);

  // 2. GSAP Flip liquid layout morphing across lookbook plates when filtering, sorting, or toggling density
  useLayoutEffect(() => {
    const state = cardFlipStateRef.current;
    if (!state || !gridRef.current) return;
    cardFlipStateRef.current = null;
    didFlipThisRenderRef.current = true;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const targets = gridRef.current.querySelectorAll('.lb-card');
    Flip.from(state, {
      targets,
      duration: 0.62,
      ease: 'power3.inOut',
      stagger: 0.012,
      prune: true,
      nested: true,
      onEnter: (elements) =>
        gsap.fromTo(
          elements,
          { opacity: 0, y: 18 },
          {
            opacity: 1,
            y: 0,
            duration: 0.48,
            stagger: 0.03,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          },
        ),
      onComplete: () => {
        gsap.set(targets, { clearProps: 'transform,opacity' });
        ScrollTrigger.refresh();
      },
    });
  }, [activeCategory, density, sortBy, inStockOnly, filteredProducts.length]);

  // 3A. Mount-only GSAP masked masthead reveal (never re-hides on catalog loads or filters)
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const tl = gsap.timeline({ defaults: { overwrite: 'auto' } });
        tl.fromTo(
          '.lb-masthead__eyebrow',
          { y: 12, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.52, ease: 'power3.out', clearProps: 'transform,opacity' },
        )
          .fromTo(
            '.lb-masthead__title-inner',
            { yPercent: 106 },
            {
              yPercent: 0,
              duration: 0.85,
              stagger: 0.08,
              ease: 'power4.out',
              clearProps: 'transform',
            },
            '-=0.35',
          )
          .fromTo(
            '.lb-masthead__aside',
            { y: 14, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out', clearProps: 'transform,opacity' },
            '-=0.52',
          );
      });

      return () => mm.revert();
    },
    { scope: pageRef, dependencies: [] },
  );

  // 3B. Smooth-scroll scrubbed image sliding parallax + directional curtain wipe reveals (zero skew/tilt)
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Scrubbed smooth-scroll inner image glide across every lookbook plate + subtle editorial column drift
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const cards = gsap.utils.toArray<HTMLElement>('.lb-card');

        cards.forEach((card) => {
          const track = card.querySelector<HTMLElement>('.lb-plate__track');
          if (track) {
            gsap.fromTo(
              track,
              { yPercent: -6 },
              {
                yPercent: 6,
                ease: 'none',
                scrollTrigger: {
                  trigger: card,
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: 0.9,
                  invalidateOnRefresh: true,
                },
              },
            );
          }
        });
      });

      // Gentle smooth-scroll offset column glide in Editorial mode (upright, zero tilt)
      mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
        if (density !== 'editorial') return;
        const offsetCards = gsap.utils.toArray<HTMLElement>('.lb-card[data-offset-col="true"]');
        offsetCards.forEach((card) => {
          gsap.fromTo(
            card,
            { y: 26 },
            {
              y: -14,
              ease: 'none',
              scrollTrigger: {
                trigger: card,
                start: 'top bottom',
                end: 'bottom top',
                scrub: 1.05,
                invalidateOnRefresh: true,
              },
            },
          );
        });
      });

      // Directional sliding image curtain reveals (left, right, up) — skipped right after a Flip morph
      const skipRevealHide = didFlipThisRenderRef.current;
      didFlipThisRenderRef.current = false;

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (skipRevealHide) return;

        const allCards = gsap.utils.toArray<HTMLElement>('.lb-card');
        const inView: HTMLElement[] = [];
        const belowFold: HTMLElement[] = [];

        allCards.forEach((card) => {
          if (card.getBoundingClientRect().top > window.innerHeight * 0.96) {
            belowFold.push(card);
          } else {
            inView.push(card);
          }
        });

        const animatePlateSlide = (card: HTMLElement, delay = 0) => {
          const dir = card.dataset.slideDir ?? 'up';
          const curtain = card.querySelector<HTMLElement>('.lb-plate__curtain');
          const img = card.querySelector<HTMLElement>('.lb-plate__img');
          const ledger = card.querySelector<HTMLElement>('.lb-plate__ledger');

          const fromClip =
            dir === 'left'
              ? 'inset(0% 100% 0% 0%)'
              : dir === 'right'
                ? 'inset(0% 0% 0% 100%)'
                : 'inset(100% 0% 0% 0%)';
          const fromX = dir === 'left' ? -7 : dir === 'right' ? 7 : 0;
          const fromY = dir === 'up' ? 7 : 0;

          if (curtain) {
            gsap.fromTo(
              curtain,
              { clipPath: fromClip },
              {
                clipPath: 'inset(0% 0% 0% 0%)',
                duration: 0.92,
                delay,
                ease: 'power3.out',
                overwrite: 'auto',
                clearProps: 'clipPath',
              },
            );
          }
          if (img) {
            gsap.fromTo(
              img,
              { xPercent: fromX, yPercent: fromY, scale: 1.09 },
              {
                xPercent: 0,
                yPercent: 0,
                scale: 1,
                duration: 1.05,
                delay,
                ease: 'power3.out',
                overwrite: 'auto',
                clearProps: 'transform',
              },
            );
          }
          if (ledger) {
            gsap.fromTo(
              ledger,
              { y: 16, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.62,
                delay: delay + 0.14,
                ease: 'power3.out',
                overwrite: 'auto',
                clearProps: 'transform,opacity',
              },
            );
          }
        };

        // Immediately slide open plates visible above the fold on arrival
        inView.forEach((card, i) => {
          animatePlateSlide(card, i * 0.1);
        });

        // Pre-arm below-fold curtains & slide open smoothly on scroll via ScrollTrigger.batch
        if (belowFold.length > 0) {
          belowFold.forEach((card) => {
            const dir = card.dataset.slideDir ?? 'up';
            const curtain = card.querySelector<HTMLElement>('.lb-plate__curtain');
            const ledger = card.querySelector<HTMLElement>('.lb-plate__ledger');
            const initialClip =
              dir === 'left'
                ? 'inset(0% 100% 0% 0%)'
                : dir === 'right'
                  ? 'inset(0% 0% 0% 100%)'
                  : 'inset(100% 0% 0% 0%)';
            if (curtain) gsap.set(curtain, { clipPath: initialClip });
            if (ledger) gsap.set(ledger, { y: 16, opacity: 0.01 });
          });

          ScrollTrigger.batch(belowFold, {
            start: 'top 93%',
            once: true,
            onEnter: (batch) => {
              (batch as HTMLElement[]).forEach((card, i) => {
                animatePlateSlide(card, i * 0.08);
              });
            },
          });
        }
      });

      const rafId = requestAnimationFrame(() => {
        ScrollTrigger.refresh();
      });

      return () => {
        cancelAnimationFrame(rafId);
        mm.revert();
      };
    },
    {
      scope: pageRef,
      dependencies: [activeCategory, density, sortBy, inStockOnly, searchQuery, filteredProducts.length],
    },
  );

  // 3C. Obsidian Bronze Paired Ritual Sets horizontal sliding image reveal + scrubbed parallax
  useGSAP(
    () => {
      if (bundles.length === 0 || !bundlesRef.current) return;
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const frames = gsap.utils.toArray<HTMLElement>('.lb-bundle__frame');
        frames.forEach((frame, idx) => {
          const fromLeft = idx % 2 === 0;
          const img = frame.querySelector<HTMLElement>('.lb-bundle__img');
          const track = frame.querySelector<HTMLElement>('.lb-bundle__track');

          gsap.fromTo(
            frame,
            { clipPath: fromLeft ? 'inset(0% 100% 0% 0%)' : 'inset(0% 0% 0% 100%)' },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              duration: 1.05,
              delay: idx * 0.14,
              ease: 'power3.out',
              clearProps: 'clipPath',
              scrollTrigger: {
                trigger: bundlesRef.current,
                start: 'top 86%',
                once: true,
              },
            },
          );

          if (img) {
            gsap.fromTo(
              img,
              { xPercent: fromLeft ? -8 : 8, scale: 1.09 },
              {
                xPercent: 0,
                scale: 1,
                duration: 1.15,
                delay: idx * 0.14,
                ease: 'power3.out',
                clearProps: 'transform',
                scrollTrigger: {
                  trigger: bundlesRef.current,
                  start: 'top 86%',
                  once: true,
                },
              },
            );
          }

          if (track) {
            gsap.fromTo(
              track,
              { yPercent: -5 },
              {
                yPercent: 5,
                ease: 'none',
                scrollTrigger: {
                  trigger: frame,
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: 0.9,
                  invalidateOnRefresh: true,
                },
              },
            );
          }
        });
      });

      return () => mm.revert();
    },
    { scope: bundlesRef, dependencies: [bundles.length] },
  );

  const hasActiveFilters = activeCategory !== 'all' || searchQuery.trim() !== '' || inStockOnly;

  const scrollToBundles = () => {
    bundlesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div ref={pageRef} data-testid="shop-lookbook-page" className="lb-page">
      {/* =====================================================================
          BAND 1 — MONUMENTAL FOUNDRY LOOKBOOK MASTHEAD (SUNLIT PLASTER)
          ===================================================================== */}
      <header className="lb-masthead">
        <div className="wrap">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
            <div className="lg:col-span-8 space-y-3">
              <p className="lb-masthead__eyebrow ed-furniture text-[var(--gold-antique)]">
                FOUNDRY EXHIBITION — {allProducts.length} WEIGHED WORKS · TAX-INCLUSIVE INR
              </p>

              <h1 className="font-display text-[clamp(2.8rem,5.4vw,4.75rem)] font-medium leading-[0.98] tracking-[-0.03em] text-[var(--ink)]">
                {activeCategoryMeta ? (
                  <span className="ed-atelier__title-mask">
                    <span className="lb-masthead__title-inner">{activeCategoryMeta.name}</span>
                  </span>
                ) : (
                  <>
                    <span className="ed-atelier__title-mask">
                      <span className="lb-masthead__title-inner">The Foundry</span>
                    </span>{' '}
                    <span className="ed-atelier__title-mask">
                      <span className="lb-masthead__title-inner italic font-normal text-[var(--gold-antique)]">
                        Lookbook
                      </span>
                    </span>
                  </>
                )}
              </h1>
            </div>

            <div className="lg:col-span-4 lb-masthead__aside flex flex-col lg:items-end justify-end gap-4 pb-1">
              <p className="font-sans text-[14px] leading-[1.65] text-[var(--ink-soft)] lg:text-right max-w-sm">
                {activeCategoryMeta
                  ? activeCategoryMeta.description
                  : 'Unlacquered Moradabad sand-cast brass, hand-knotted Himalayan Rudraksha, and pure copper altar vessels — each weighed before dispatch.'}
              </p>

              {bundles.length > 0 && (
                <button
                  type="button"
                  onClick={scrollToBundles}
                  className="inline-flex items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--gold-antique)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                >
                  <span>Paired Ritual Sets ({bundles.length})</span>
                  <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* =====================================================================
          STICKY ARCHITECTURAL FILTER & FLIP DENSITY DOCK (DESKTOP STICKY)
          ===================================================================== */}
      <div className="lb-dock" role="region" aria-label="Catalogue filters and view controls">
        <div className="wrap">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 py-3.5">
            {/* GSAP Flip Category Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter objects by category"
              className="flex items-center gap-4 2xl:gap-5 overflow-x-auto max-w-full pb-1 xl:pb-0 shrink-0"
            >
              {categoryTabs.map((tab) => {
                const selected = activeCategory === tab.slug;
                return (
                  <button
                    key={tab.slug}
                    ref={(el) => {
                      tabRefs.current[tab.slug] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => handleCategoryChange(tab.slug)}
                    className={`relative pb-2 inline-flex items-baseline gap-1 font-sans text-[11px] font-medium uppercase tracking-[0.13em] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'text-[var(--ink)]'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] tabular-nums text-[var(--gold-antique)]">
                      {tab.count}
                    </span>
                    {selected && (
                      <span
                        ref={tabIndicatorRef}
                        data-flip-id="lb-tab-indicator"
                        aria-hidden="true"
                        className="ed-atelier__tab-indicator"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Utility Controls: Search, Stock, Sort, GSAP Flip Density Switch */}
            <div className="flex flex-wrap items-center gap-3.5 2xl:gap-4 border-t xl:border-t-0 border-[var(--line)] pt-3 xl:pt-0 shrink-0">
              {/* Borderless Inline Search */}
              <div className="flex items-center gap-2 border-b border-[var(--line-strong)] focus-within:border-[var(--gold-antique)] transition-colors w-[155px] 2xl:w-[190px]">
                <Search className="h-3.5 w-3.5 text-[var(--muted)] shrink-0" strokeWidth={1.5} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search works…"
                  aria-label="Filter catalogue"
                  className="w-full h-8 bg-transparent font-sans text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear filter search"
                    onClick={() => setSearchQuery('')}
                    className="h-6 w-6 inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                )}
              </div>

              <label className="inline-flex items-center gap-2 min-h-[32px] font-sans text-[12px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => handleInStockChange(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--gold-antique)] cursor-pointer"
                />
                <span>In stock</span>
              </label>

              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as ShopSortOption)}
                aria-label="Sort objects"
                className="h-8 bg-transparent border-b border-[var(--line-strong)] pr-1.5 font-sans text-[12px] font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--gold-antique)] cursor-pointer"
              >
                <option value="featured">Featured order</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="weight_desc">Weight: heavy to light</option>
              </select>

              {/* GSAP Flip Density Morph Switch (Editorial Asymmetric <-> Compact 4-Col Wall) */}
              <div
                role="group"
                aria-label="Lookbook grid density"
                className="hidden lg:inline-flex items-center border border-[var(--line-strong)]"
              >
                <button
                  type="button"
                  aria-pressed={density === 'editorial'}
                  onClick={() => handleDensityChange('editorial')}
                  className={`h-8 px-2.5 inline-flex items-center gap-1.5 font-sans text-[10.5px] font-medium uppercase tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap ${
                    density === 'editorial'
                      ? 'bg-[var(--ink)] text-[var(--plaster)]'
                      : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Editorial</span>
                </button>
                <button
                  type="button"
                  aria-pressed={density === 'compact'}
                  onClick={() => handleDensityChange('compact')}
                  className={`h-8 px-2.5 inline-flex items-center gap-1.5 font-sans text-[10.5px] font-medium uppercase tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap ${
                    density === 'compact'
                      ? 'bg-[var(--ink)] text-[var(--plaster)]'
                      : 'bg-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Compact</span>
                </button>
              </div>

              <span className="font-mono text-[11px] tabular-nums uppercase tracking-[0.12em] text-[var(--muted)] whitespace-nowrap">
                {String(filteredProducts.length).padStart(2, '0')}
              </span>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-sans text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--gold-antique)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          BAND 2 — GSAP ASYMMETRIC EDITORIAL LOOKBOOK (FLIP + VELOCITY SKEW)
          ===================================================================== */}
      <section className="lb-canvas" aria-label="Product lookbook">
        <div className="wrap">
          {filteredProducts.length === 0 ? (
            <div className="py-24 text-center space-y-4">
              <p className="ed-furniture text-[var(--gold-antique)]">NO ARCHIVE MATCH</p>
              <h2 className="font-display text-[34px] font-medium text-[var(--ink)]">
                No objects match your current selection
              </h2>
              <p className="font-sans text-[14.5px] text-[var(--muted)] max-w-md mx-auto">
                Clear your search term or include prepaid backorder editions to view all{' '}
                {allProducts.length} weighed foundry works.
              </p>
              <div className="pt-2">
                <button type="button" onClick={resetFilters} className="btn btn--primary btn--sm">
                  Reset all filters
                </button>
              </div>
            </div>
          ) : (
            <div
              ref={gridRef}
              data-density={density}
              role="list"
              aria-label="Weighed foundry editions"
              className={`grid grid-cols-1 sm:grid-cols-12 ${
                density === 'editorial'
                  ? 'items-start gap-x-8 lg:gap-x-10 gap-y-12 lg:gap-y-16'
                  : 'items-stretch gap-x-6 gap-y-10'
              }`}
            >
              {filteredProducts.map((product, idx) => {
                const layout = getLookbookPlateLayout(idx, density);
                const vIdx = selectedVariants[product.id] ?? 0;
                const variant = product.variants[vIdx] ?? product.variants[0];
                const isWishlisted =
                  wishlistKeys.has(product.id) || wishlistKeys.has(product.slug);
                const isOut = variant.stockState === 'out_of_stock';
                const isBackorder = variant.stockState === 'backorderable';

                const slot = idx % 7;
                const slideDir =
                  density === 'compact'
                    ? idx % 2 === 0
                      ? 'left'
                      : 'right'
                    : slot === 0 || slot === 5
                      ? 'left'
                      : slot === 1 || slot === 6
                        ? 'right'
                        : 'up';
                const isOffsetCol = density === 'editorial' && Boolean(layout.offsetClass);

                return (
                  <article
                    key={product.id}
                    data-flip-id={`lb-product-${product.id}`}
                    data-slide-dir={slideDir}
                    data-offset-col={isOffsetCol ? 'true' : 'false'}
                    role="listitem"
                    className={`lb-card group ${layout.colSpanClass} ${layout.offsetClass} ${
                      density === 'compact' ? 'h-full' : ''
                    }`}
                  >
                    {/* Pure Borderless Studio Photography Plate with Sliding Curtain & Scrubbed Parallax */}
                    <button
                      type="button"
                      onClick={() => onNavigate(`/product/${product.slug}`)}
                      aria-label={`Inspect ${product.title}`}
                      className={`lb-plate__media block w-full overflow-hidden bg-[var(--paper-2)] border border-[var(--line)] cursor-pointer ${layout.aspectClass}`}
                    >
                      <div className="lb-plate__curtain h-full w-full overflow-hidden">
                        <div className="lb-plate__track">
                          <img
                            src={product.image}
                            alt={product.imageAlt}
                            loading={idx < 4 ? 'eager' : 'lazy'}
                            referrerPolicy="no-referrer"
                            className="lb-plate__img h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                          />
                        </div>
                      </div>
                    </button>

                    {/* Architectural Plate Ledger Below Photography */}
                    <div className="lb-plate__ledger pt-4 pb-5 border-b border-[var(--line)] flex flex-col gap-3 flex-1">
                      {/* Unboxed Metadata Row: Index · Category | Verified Weight */}
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)] truncate">
                          {String(idx + 1).padStart(2, '0')} · {product.categoryName}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-[var(--muted)] shrink-0">
                          {formatWeightGrams(variant.weightGrams)}
                        </span>
                      </div>

                      {/* Title & Concise Descriptor */}
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/product/${product.slug}`)}
                          className="text-left inline-flex items-baseline gap-2 group/title cursor-pointer"
                        >
                          <h2
                            className={`font-display font-medium leading-[1.12] tracking-[-0.02em] text-[var(--ink)] group-hover/title:text-[var(--gold-antique)] transition-colors ${
                              layout.isFeatured
                                ? 'text-[27px] sm:text-[31px]'
                                : density === 'compact'
                                  ? 'text-[20px]'
                                  : 'text-[23px] sm:text-[25px]'
                            }`}
                          >
                            {product.title}
                          </h2>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 shrink-0 text-[var(--muted)] opacity-0 -translate-x-1 transition-all duration-300 group-hover/title:opacity-100 group-hover/title:translate-x-0 group-hover/title:text-[var(--gold-antique)]"
                            strokeWidth={1.5}
                          />
                        </button>

                        {density === 'editorial' && (
                          <p className="font-sans text-[13.5px] leading-[1.55] text-[var(--muted)] line-clamp-1">
                            {product.subtitle.replace(/\.$/, '')}
                          </p>
                        )}
                      </div>

                      {/* Inline Variant Selector in Editorial Mode (when >1 variant) */}
                      {density === 'editorial' && product.variants.length > 1 && (
                        <div
                          className="flex flex-wrap items-center gap-1.5 pt-0.5"
                          role="group"
                          aria-label={`Select edition size for ${product.title}`}
                        >
                          {product.variants.map((v, optionIdx) => {
                            const selected = optionIdx === vIdx;
                            const shortLabel = v.label.split('·')[0].trim();
                            return (
                              <button
                                key={v.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  setSelectedVariants((prev) => ({
                                    ...prev,
                                    [product.id]: optionIdx,
                                  }))
                                }
                                className={`h-7 px-2 font-mono text-[10px] uppercase tracking-[0.05em] border transition-colors cursor-pointer ${
                                  selected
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

                      {/* Contiguous Price & Purchase Controls */}
                      <div className="flex items-center justify-between gap-3 pt-2 mt-auto">
                        <div className="flex items-baseline gap-2">
                          <span
                            className={`font-mono tabular-nums font-medium leading-none text-[var(--gold-antique)] ${
                              layout.isFeatured ? 'text-[20px]' : 'text-[17px]'
                            }`}
                          >
                            {formatInrMinor(variant.mrpMinor)}
                          </span>
                          {layout.isFeatured && (
                            <span className="ed-furniture text-[var(--muted)]">INCL. GST</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onQuickView(product)}
                            aria-label={`Quick view ${product.title}`}
                            className="h-9 w-9 inline-flex items-center justify-center border border-[var(--line-strong)] bg-[var(--plaster)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--plaster)] transition-colors cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.35} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleWishlist(product.slug, product.title)}
                            aria-label={
                              isWishlisted
                                ? `Remove ${product.title} from wishlist`
                                : `Save ${product.title} to wishlist`
                            }
                            aria-pressed={isWishlisted}
                            className="h-9 w-9 inline-flex items-center justify-center border border-[var(--line-strong)] bg-[var(--plaster)] text-[var(--ink)] hover:border-[var(--gold-antique)] transition-colors cursor-pointer"
                          >
                            <Heart
                              strokeWidth={1.35}
                              className={`h-3.5 w-3.5 ${
                                isWishlisted
                                  ? 'fill-[var(--gold-antique)] text-[var(--gold-antique)]'
                                  : 'text-current'
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            disabled={isOut}
                            onClick={() => onQuickAdd(product, variant)}
                            aria-label={`${isBackorder ? 'Reserve' : 'Add'} ${product.title} to bag`}
                            className="btn btn--primary btn--sm"
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>
                              {isBackorder ? 'Reserve' : layout.isFeatured ? 'Add to Bag' : 'Add'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          BAND 3 — OBSIDIAN BRONZE PAIRED RITUAL SETS EXHIBITION
          ===================================================================== */}
      {bundles.length > 0 && (
        <section
          ref={bundlesRef}
          id="paired-sets"
          aria-labelledby="shop-bundles-heading"
          className="lb-bundles"
        >
          <div className="wrap space-y-12">
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[var(--line-dark)]">
              <div className="space-y-2.5">
                <p className="ed-furniture text-[var(--gold-light)]">
                  CURATED PAIRINGS — PACKED PLASTIC-FREE
                </p>
                <h2
                  id="shop-bundles-heading"
                  className="font-display text-[clamp(2.1rem,3.8vw,3.35rem)] font-normal leading-[1.04] tracking-[-0.025em] text-[#FBF8F1]"
                >
                  Paired{' '}
                  <span className="italic text-[var(--gold-light)]">ritual sets</span>
                </h2>
              </div>

              <p className="font-sans text-[14.5px] leading-[1.65] text-[#CBC3B5] max-w-md">
                Cast brass lamps and knotted Rudraksha malas weighed together in double-walled
                kraft cartons with automatic set pricing.
              </p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14">
              {bundles.map((bundle, idx) => (
                <article
                  key={bundle.id}
                  className="flex flex-col gap-6 pb-8 border-b border-[var(--line-dark)]"
                >
                  <div className="lb-bundle__frame aspect-[16/10] overflow-hidden border border-[var(--line-dark)] bg-[#191612]">
                    <div className="lb-bundle__track">
                      <img
                        src={resolveCatalogImage(bundle.imageKey, null)}
                        alt={bundle.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="lb-bundle__img h-full w-full object-cover"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                    <div className="space-y-2 max-w-md">
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--gold-light)]">
                        {String(idx + 1).padStart(2, '0')} ·{' '}
                        {bundle.bundleType === 'custom_kit' ? 'Custom kit' : 'Paired set'} ·{' '}
                        {bundle.components.length} pieces
                      </p>
                      <h3 className="font-display text-[28px] font-normal leading-[1.12] tracking-[-0.02em] text-[#FBF8F1]">
                        {bundle.title}
                      </h3>
                      <p className="font-sans text-[14px] leading-[1.6] text-[#CBC3B5]">
                        {bundle.subtitle}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                      <div className="sm:text-right">
                        <div className="flex items-baseline gap-2.5 sm:justify-end">
                          <span className="font-mono tabular-nums text-[22px] font-medium text-[var(--gold-light)]">
                            {formatInrMinor(bundle.priceMinor)}
                          </span>
                          {bundle.compareAtMinor > bundle.priceMinor && (
                            <span className="font-mono text-[13px] tabular-nums text-[#8E8679] line-through">
                              {formatInrMinor(bundle.compareAtMinor)}
                            </span>
                          )}
                        </div>
                        <p className="ed-furniture text-[#8E8679] mt-0.5">INCL. GST</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAddBundleToBag(bundle.id)}
                        className="btn btn--gold btn--sm shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Add Set</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
