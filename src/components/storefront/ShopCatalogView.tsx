import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  ChevronDown,
  Columns2,
  Eye,
  Heart,
  LayoutGrid,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { CURATED_COLLECTIONS_SEED } from '../../data/editorial-collections-journal.ts';
import {
  ATELIER_CRAFT_IMAGE,
  type SeedProduct,
  type SeedVariant,
} from '../../data/seed-catalog-preview.ts';
import { catalogApi, resolveCatalogImage } from '../../lib/catalog-client.ts';
import {
  filterAndSortShopProducts,
  getLookbookPlateLayout,
  type ShopDensityMode,
  type ShopSortOption,
} from '../../lib/editorial-choreography.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import type { CatalogBundle } from '../../services/catalog-store.ts';
import { PictureDevelopsFrame } from '../taste/TasteMoments.tsx';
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
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement | null>(null);
  const [density, setDensity] = useState<ShopDensityMode>('editorial');
  const initialPageCount = density === 'compact' ? 24 : 21;
  const [visibleCount, setVisibleCount] = useState<number>(initialPageCount);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, number>>({});
  const [bundles, setBundles] = useState<CatalogBundle[]>([]);

  useEffect(() => {
    setVisibleCount(density === 'compact' ? 24 : 21);
  }, [activeCategory, searchQuery, inStockOnly, sortBy, density]);

  useEffect(() => {
    if (!sortOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sortOpen]);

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

  // 2. Crisp gentle settle when filtering, sorting, or toggling density (zero FLIP overlap/occlusion)
  useLayoutEffect(() => {
    cardFlipStateRef.current = null;
    didFlipThisRenderRef.current = true;
    if (!gridRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targets = gridRef.current.querySelectorAll('.lb-card');
    if (targets.length === 0) return;

    if (prefersReduced) {
      gsap.set(targets, { clearProps: 'transform,opacity' });
      return;
    }

    gsap.killTweensOf(targets);
    gsap.fromTo(
      targets,
      { opacity: 0.9, y: 10 },
      {
        opacity: 1,
        y: 0,
        duration: 0.28,
        stagger: 0.025,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        overwrite: 'auto',
      },
    );
    ScrollTrigger.refresh();
  }, [activeCategory, density, sortBy, inStockOnly, filteredProducts.length]);

  // 3A. Mount-only masthead safety: keep headline & subtitle always crisp and unclipped at y = 0
  useGSAP(
    () => {
      gsap.set(['.lb-masthead__eyebrow', '.lb-masthead__title-inner', '.lb-masthead__aside'], {
        clearProps: 'transform,opacity',
        opacity: 1,
      });
    },
    { scope: pageRef, dependencies: [] },
  );

  // 3B. Calm edge-to-edge card reveal — zero sliding clip-path letterboxing, zero stuck-dim cards
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      const skipRevealHide = didFlipThisRenderRef.current;
      didFlipThisRenderRef.current = false;

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (skipRevealHide) return;

        const allCards = gsap.utils.toArray<HTMLElement>('.lb-card');
        allCards.forEach((card) => {
          gsap.set(card, { clearProps: 'transform,opacity' });
          const curtain = card.querySelector<HTMLElement>('.lb-plate__curtain');
          const img = card.querySelector<HTMLElement>('.lb-plate__img');
          const ledger = card.querySelector<HTMLElement>('.lb-plate__ledger');
          if (curtain) gsap.set(curtain, { clipPath: 'none', clearProps: 'clipPath' });
          if (img) gsap.set(img, { clearProps: 'transform' });
          if (ledger) gsap.set(ledger, { clearProps: 'transform,opacity' });
        });

        const belowFold = allCards.filter(
          (card) => card.getBoundingClientRect().top > window.innerHeight * 0.98,
        );

        if (belowFold.length > 0) {
          gsap.set(belowFold, { clearProps: 'transform,opacity' });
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

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount],
  );
  const remainingCount = Math.max(0, filteredProducts.length - visibleProducts.length);

  const hasActiveFilters = activeCategory !== 'all' || searchQuery.trim() !== '' || inStockOnly;

  const scrollToBundles = () => {
    bundlesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div ref={pageRef} data-testid="shop-lookbook-page" className="lb-page">
      {/* =====================================================================
          BAND 1 — SERENE SUNLIT FOUNDRY MASTHEAD (#FAF4EC)
          ===================================================================== */}
      <header className="lb-masthead">
        <div className="wrap">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
            <div className="lg:col-span-7 space-y-3">
              <p className="lb-masthead__eyebrow text-[13px] font-normal tracking-[0.02em] text-[#8B5E2A]">
                Weighed foundry editions · {allProducts.length} works · tax-inclusive INR
              </p>

              <h1 className="font-display text-[clamp(2.6rem,5.2vw,4.5rem)] font-normal leading-[1.02] tracking-[-0.025em] text-[#211811]">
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
                      <span className="lb-masthead__title-inner italic font-normal text-[#8B5E2A]">
                        Lookbook
                      </span>
                    </span>
                  </>
                )}
              </h1>
            </div>

            <div className="lg:col-span-5 lb-masthead__aside flex flex-col lg:items-end justify-end gap-4 pb-1">
              <p className="font-sans text-[15px] leading-[1.65] text-[#5C4C3D] lg:text-right max-w-md">
                {activeCategoryMeta
                  ? activeCategoryMeta.description
                  : 'Unlacquered Moradabad sand-cast brass, hand-knotted Himalayan Rudraksha, and pure copper altar vessels — each weighed before dispatch.'}
              </p>

              {bundles.length > 0 && (
                <button
                  type="button"
                  onClick={scrollToBundles}
                  className="inline-flex items-center gap-2 rounded-full border border-[rgba(33,24,17,0.16)] bg-[#F2E6D3]/60 px-4 py-2 text-[12.5px] font-medium text-[#211811] hover:bg-[#211811] hover:text-[#F6EEE2] hover:border-[#211811] transition-colors cursor-pointer"
                >
                  <span>Paired ritual sets ({bundles.length})</span>
                  <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* =====================================================================
          STICKY OPAQUE FILTER & DENSITY DOCK (PILL & UNDERLINE RESTRAINT)
          ===================================================================== */}
      <div className="lb-dock" role="region" aria-label="Catalogue filters and view controls">
        <div className="wrap">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 py-3.5">
            {/* GSAP Flip Category Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter objects by category"
              className="no-scrollbar flex items-center gap-5 2xl:gap-6 overflow-x-auto max-w-full pb-1 xl:pb-0 shrink-0"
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
                    className={`relative pb-2 inline-flex items-baseline gap-1.5 font-sans text-[13.5px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'font-medium text-[#211811]'
                        : 'font-normal text-[#6E5F4E] hover:text-[#211811]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#8B5E2A]/85">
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

            {/* Utility Controls: Soft Pill Search, Stock Toggle, Sort, Density Switch */}
            <div className="flex flex-wrap items-center gap-2.5 2xl:gap-3 border-t xl:border-t-0 border-[rgba(33,24,17,0.08)] pt-3 xl:pt-0 shrink-0">
              {/* Soft Pill Search */}
              <div className="flex items-center gap-2 rounded-full bg-[#F2E6D3]/75 px-3.5 h-9 border border-transparent focus-within:border-[rgba(33,24,17,0.28)] focus-within:bg-[#FFFDF9] transition-colors w-[170px] 2xl:w-[205px]">
                <Search className="h-3.5 w-3.5 text-[#766756] shrink-0" strokeWidth={1.6} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search works..."
                  aria-label="Filter catalogue"
                  className="w-full h-full bg-transparent font-sans text-[13px] text-[#211811] placeholder:text-[#766756] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear filter search"
                    onClick={() => setSearchQuery('')}
                    className="h-5 w-5 rounded-full inline-flex items-center justify-center text-[#766756] hover:text-[#211811] cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" strokeWidth={1.7} />
                  </button>
                )}
              </div>

              {/* Tactile Pill Stock Filter Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={inStockOnly}
                onClick={() => handleInStockChange(!inStockOnly)}
                className={`h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  inStockOnly
                    ? 'bg-[#211811] border-[#211811] text-[#F6EEE2]'
                    : 'bg-transparent border-[rgba(33,24,17,0.16)] text-[#524334] hover:border-[#211811] hover:text-[#211811]'
                }`}
              >
                {inStockOnly && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                <span>In stock</span>
              </button>

              {/* Custom Accessible Sort Pill Dropdown (zero OS native arrow) */}
              <div ref={sortRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={sortOpen}
                  aria-label="Sort objects"
                  onClick={() => setSortOpen((open) => !open)}
                  className="h-9 px-3.5 rounded-full inline-flex items-center gap-2 bg-transparent border border-[rgba(33,24,17,0.16)] font-sans text-[12.5px] font-medium text-[#2A2118] hover:border-[rgba(33,24,17,0.38)] focus:outline-none focus-visible:border-[#211811] cursor-pointer transition-colors whitespace-nowrap"
                >
                  <span>
                    {sortBy === 'featured'
                      ? 'Featured'
                      : sortBy === 'price_asc'
                        ? 'Price: low to high'
                        : sortBy === 'price_desc'
                          ? 'Price: high to low'
                          : 'Weight: heaviest'}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 text-[#524334] transition-transform duration-200 ${
                      sortOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.7}
                  />
                </button>

                {sortOpen && (
                  <ul
                    role="listbox"
                    aria-label="Sort order"
                    className="absolute right-0 mt-2 min-w-[188px] rounded-[14px] bg-[#FFFDF9] border border-[rgba(33,24,17,0.12)] shadow-[0_14px_36px_-12px_rgba(33,24,17,0.24)] p-1.5 z-40"
                  >
                    {(
                      [
                        { value: 'featured', label: 'Featured' },
                        { value: 'price_asc', label: 'Price: low to high' },
                        { value: 'price_desc', label: 'Price: high to low' },
                        { value: 'weight_desc', label: 'Weight: heaviest' },
                      ] as const
                    ).map((opt) => {
                      const active = sortBy === opt.value;
                      return (
                        <li key={opt.value} role="option" aria-selected={active}>
                          <button
                            type="button"
                            onClick={() => {
                              handleSortChange(opt.value);
                              setSortOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-[10px] flex items-center justify-between gap-3 text-left text-[13px] transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#F2E6D3] font-medium text-[#211811]'
                                : 'text-[#524334] hover:bg-[#FAF4EC] hover:text-[#211811]'
                            }`}
                          >
                            <span>{opt.label}</span>
                            {active && <Check className="h-3.5 w-3.5 text-[#8B5E2A]" strokeWidth={2} />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Pill Density Morph Switch (Editorial <-> Compact) */}
              <div
                role="group"
                aria-label="Lookbook grid density"
                className="hidden lg:inline-flex items-center rounded-full bg-[#F2E6D3]/80 p-1"
              >
                <button
                  type="button"
                  aria-pressed={density === 'editorial'}
                  onClick={() => handleDensityChange('editorial')}
                  className={`h-7 px-3 rounded-full inline-flex items-center gap-1.5 font-sans text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    density === 'editorial'
                      ? 'bg-[#211811] text-[#F6EEE2] shadow-sm'
                      : 'bg-transparent text-[#5C4C3D] hover:text-[#211811]'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>Editorial</span>
                </button>
                <button
                  type="button"
                  aria-pressed={density === 'compact'}
                  onClick={() => handleDensityChange('compact')}
                  className={`h-7 px-3 rounded-full inline-flex items-center gap-1.5 font-sans text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    density === 'compact'
                      ? 'bg-[#211811] text-[#F6EEE2] shadow-sm'
                      : 'bg-transparent text-[#5C4C3D] hover:text-[#211811]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>Compact</span>
                </button>
              </div>

              <span className="font-mono text-[12px] tabular-nums text-[#766756] whitespace-nowrap pl-1">
                {String(filteredProducts.length).padStart(2, '0')}
              </span>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[12.5px] font-medium text-[#8B5E2A] hover:text-[#211811] underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          BAND 2 — MUSEUM LOOKBOOK PLATES (12-COL ASYMMETRIC / 4-COL COMPACT)
          ===================================================================== */}
      <section className="lb-canvas" aria-label="Product lookbook">
        <div className="wrap">
          {filteredProducts.length === 0 ? (
            <div className="py-24 text-center space-y-4">
              <p className="text-[13px] font-medium text-[#8B5E2A]">No archive match</p>
              <h2 className="font-display text-[32px] font-normal text-[#211811]">
                No objects match your selection
              </h2>
              <p className="font-sans text-[15px] text-[#6E5F4E] max-w-md mx-auto">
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
                  ? 'items-start gap-x-8 lg:gap-x-10 gap-y-14 lg:gap-y-20'
                  : 'items-stretch gap-x-6 gap-y-12'
              }`}
            >
              {visibleProducts.map((product, idx) => {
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
                    {/* Pure Rounded Photography Plate with Floating Frosted Action Pills */}
                    <div
                      className={`lb-plate__media relative w-full overflow-hidden bg-[#F2E6D3] ${layout.aspectClass}`}
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate(`/product/${product.slug}`)}
                        aria-label={`Inspect ${product.title}`}
                        className="block h-full w-full cursor-pointer"
                      >
                        <div className="lb-plate__curtain h-full w-full overflow-hidden">
                          <div className="lb-plate__track">
                            <img
                              src={product.image}
                              alt={product.imageAlt}
                              loading={idx < 4 ? 'eager' : 'lazy'}
                              referrerPolicy="no-referrer"
                              className="lb-plate__img h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]"
                            />
                          </div>
                        </div>
                      </button>

                      {/* Floating Top-Right Quick Actions — keeps bottom ledger whisper-clean */}
                      <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickView(product);
                          }}
                          aria-label={`Quick view ${product.title}`}
                          className="lb-plate__action-pill h-9 w-9 rounded-full inline-flex items-center justify-center cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWishlist(product.slug, product.title);
                          }}
                          aria-label={
                            isWishlisted
                              ? `Remove ${product.title} from wishlist`
                              : `Save ${product.title} to wishlist`
                          }
                          aria-pressed={isWishlisted}
                          className="lb-plate__action-pill h-9 w-9 rounded-full inline-flex items-center justify-center cursor-pointer"
                        >
                          <Heart
                            strokeWidth={1.6}
                            className={`h-3.5 w-3.5 ${
                              isWishlisted ? 'fill-[#8B5E2A] text-[#8B5E2A]' : 'text-current'
                            }`}
                          />
                        </button>
                      </div>

                      {isBackorder && (
                        <span className="absolute left-3.5 bottom-3.5 z-10 rounded-full bg-[#211811]/82 px-3 py-1 text-[11px] font-medium text-[#F6EEE2] backdrop-blur-sm pointer-events-none">
                          Next batch open
                        </span>
                      )}
                    </div>

                    {/* Airy Unboxed Typography Ledger Below Photography */}
                    <div className="lb-plate__ledger pt-4 flex flex-col gap-2.5 flex-1 px-0.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-[12.5px] font-normal text-[#766756] truncate">
                          {product.categoryName}
                        </span>
                        <span className="font-mono text-[11.5px] tabular-nums text-[#766756] shrink-0">
                          {formatWeightGrams(variant.weightGrams)}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/product/${product.slug}`)}
                          className="text-left inline-flex items-baseline gap-1.5 group/title cursor-pointer"
                        >
                          <h2
                            className={`font-display font-medium leading-[1.15] tracking-[-0.015em] text-[#211811] group-hover/title:text-[#8B5E2A] transition-colors ${
                              layout.isFeatured
                                ? 'text-[26px] sm:text-[30px]'
                                : density === 'compact'
                                  ? 'text-[19px]'
                                  : 'text-[22px] sm:text-[24px]'
                            }`}
                          >
                            {product.title}
                          </h2>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 shrink-0 text-[#8B5E2A] opacity-0 -translate-x-1 transition-all duration-300 group-hover/title:opacity-100 group-hover/title:translate-x-0"
                            strokeWidth={1.6}
                          />
                        </button>

                        {density === 'editorial' && (
                          <p className="font-sans text-[14px] leading-[1.58] text-[#5C4C3D] line-clamp-2 max-w-[46ch]">
                            {product.subtitle.replace(/\.$/, '')}
                          </p>
                        )}
                      </div>

                      {/* Subtle Variant Pills in Editorial Mode */}
                      {density === 'editorial' && product.variants.length > 1 && (
                        <div
                          className="flex flex-wrap items-center gap-1.5 pt-1"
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
                                className={`h-7 px-3 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[#211811] bg-[#211811] text-[#F6EEE2]'
                                    : 'border-[rgba(33,24,17,0.16)] bg-transparent text-[#524334] hover:border-[#211811] hover:text-[#211811]'
                                }`}
                              >
                                {shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Clean Price & Espresso Pill CTA */}
                      <div className="flex items-center justify-between gap-3 pt-3 mt-auto border-t border-[rgba(33,24,17,0.08)] min-w-0">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span
                            className={`font-mono tabular-nums font-medium leading-none text-[#211811] whitespace-nowrap ${
                              layout.isFeatured
                                ? 'text-[19px]'
                                : density === 'compact'
                                  ? 'text-[15px]'
                                  : 'text-[17px]'
                            }`}
                          >
                            {formatInrMinor(variant.mrpMinor)}
                          </span>
                          {density === 'editorial' && (
                            <span className="text-[11.5px] text-[#766756] whitespace-nowrap">
                              incl. GST
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isOut}
                          onClick={() => onQuickAdd(product, variant)}
                          aria-label={`${isBackorder ? 'Reserve' : 'Add'} ${product.title} to bag`}
                          className={`btn btn--primary btn--sm ${
                            density === 'compact' ? '!px-3.5 !min-h-[32px] !text-[11.5px]' : ''
                          }`}
                        >
                          {density !== 'compact' && (
                            <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
                          )}
                          <span>
                            {isBackorder ? 'Reserve' : layout.isFeatured ? 'Add to bag' : 'Add'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {remainingCount > 0 && (
            <div className="pt-14 flex flex-col items-center gap-3">
              <p className="font-mono text-[12px] tabular-nums text-[#766756]">
                Showing {visibleProducts.length} of {filteredProducts.length} weighed works
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + (density === 'compact' ? 24 : 21))}
                  className="btn btn--primary"
                >
                  Load {Math.min(density === 'compact' ? 24 : 21, remainingCount)} more works
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredProducts.length)}
                  className="btn btn--secondary"
                >
                  View all {filteredProducts.length}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          BAND 2.5 — WARM SAND ATELIER MATERIAL INTERLUDE (#F2E6D3)
          Echoes Homepage Scene 2 palette & gives /shop true editorial pacing
          ===================================================================== */}
      <section className="lb-atelier-band" aria-labelledby="atelier-standard-heading">
        <div className="wrap space-y-14">
          <div className="flex flex-col gap-5 pb-10 border-b border-[rgba(33,24,17,0.12)]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-[13px] font-normal text-[#8B5E2A]">Curated edits</p>
                <h2 className="font-display text-[clamp(1.75rem,3vw,2.4rem)] font-normal leading-[1.12] tracking-[-0.02em] text-[#211811]">
                  Browse by <em className="italic">collection</em>
                </h2>
              </div>
              <p className="text-[13.5px] text-[#5C4C3D]">
                {CURATED_COLLECTIONS_SEED.length} themed groupings across {allProducts.length} editions
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {CURATED_COLLECTIONS_SEED.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => onNavigate(`/collections/${col.slug}`)}
                  className="h-12 px-5 rounded-full flex items-center justify-between gap-3 bg-[#FAF4EC] border border-[rgba(33,24,17,0.14)] text-[13.5px] font-medium text-[#2A2118] hover:bg-[#211811] hover:text-[#F6EEE2] hover:border-[#211811] transition-colors cursor-pointer"
                >
                  <span className="truncate">{col.title}</span>
                  <span className="font-mono text-[11.5px] opacity-65 shrink-0">
                    {col.productSlugs.length}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6">
              <PictureDevelopsFrame
                src={ATELIER_CRAFT_IMAGE}
                alt="Hand-cast solid brass oil lamps and ritual objects on a sunlit wooden workbench"
                fallbackTitle="Chintamani Foundry Workbench"
                className="aspect-[4/3] w-full !rounded-[16px] !border-[rgba(33,24,17,0.08)]"
              />
            </div>

            <div className="lg:col-span-6 space-y-7 max-w-xl">
              <div className="space-y-3">
                <p className="text-[13px] font-normal text-[#8B5E2A]">
                  The workshop standard
                </p>
                <h2
                  id="atelier-standard-heading"
                  className="font-display text-[clamp(2rem,3.4vw,2.9rem)] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]"
                >
                  Unlacquered metal, <em className="italic">weighed honestly</em>
                </h2>
                <p className="text-[15.5px] leading-[1.68] text-[#524334]">
                  Every Chintamani edition leaves our foundry without synthetic yellow lacquer —
                  so brass darkens into a warm antique bronze over years of lighting, and every
                  parcel ships with its exact net gram weight declared.
                </p>
              </div>

              <dl className="divide-y divide-[rgba(33,24,17,0.12)] border-y border-[rgba(33,24,17,0.12)]">
                {[
                  {
                    title: 'Moradabad sand-cast brass',
                    detail: 'Thick-walled pours finished by hand with natural burnishing oils.',
                  },
                  {
                    title: 'Natural five-mukhi Rudraksha',
                    detail: 'Each bead individually inspected and double-knotted on cotton cord.',
                  },
                  {
                    title: 'Plastic-free kraft dispatch',
                    detail: 'Double-walled corrugated cartons leaving Mumbai Mon–Sat before 2 PM.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="py-4 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-6"
                  >
                    <dt className="font-display text-[19px] font-medium text-[#211811] shrink-0">
                      {item.title}
                    </dt>
                    <dd className="text-[14px] leading-[1.55] text-[#5C4C3D] sm:text-right">
                      {item.detail}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/journal')}
                  className="btn btn--primary"
                >
                  Read care notes
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/collections/daily-sandhya-essentials')}
                  className="btn btn--secondary"
                >
                  Daily Sandhya edit
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BAND 3 — EVENING ALTAR PAIRED RITUAL SETS (#211811)
          ===================================================================== */}
      {bundles.length > 0 && (
        <section
          ref={bundlesRef}
          id="paired-sets"
          aria-labelledby="shop-bundles-heading"
          className="lb-bundles"
        >
          <div className="wrap space-y-12">
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[rgba(246,238,226,0.14)]">
              <div className="space-y-2.5">
                <p className="text-[13px] font-normal text-[#D6B07A]">
                  Curated pairings · packed plastic-free
                </p>
                <h2
                  id="shop-bundles-heading"
                  className="font-display text-[clamp(2.1rem,3.8vw,3.3rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#F6EEE2]"
                >
                  Paired{' '}
                  <span className="italic text-[#E4CFAF]">ritual sets</span>
                </h2>
              </div>

              <p className="font-sans text-[15px] leading-[1.65] text-[#CBBCAE] max-w-md">
                Cast brass lamps and knotted Rudraksha malas weighed together in double-walled
                kraft cartons with automatic set pricing.
              </p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14">
              {bundles.map((bundle, idx) => (
                <article
                  key={bundle.id}
                  className="flex flex-col gap-6 pb-8 border-b border-[rgba(246,238,226,0.14)]"
                >
                  <div className="lb-bundle__frame aspect-[16/10] overflow-hidden border border-[rgba(246,238,226,0.12)] bg-[#2B2017]">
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
                      <p className="text-[12.5px] font-normal text-[#D6B07A]">
                        {String(idx + 1).padStart(2, '0')} ·{' '}
                        {bundle.bundleType === 'custom_kit' ? 'Custom kit' : 'Paired set'} ·{' '}
                        {bundle.components.length} pieces
                      </p>
                      <h3 className="font-display text-[28px] font-normal leading-[1.14] tracking-[-0.015em] text-[#F6EEE2]">
                        {bundle.title}
                      </h3>
                      <p className="font-sans text-[14.5px] leading-[1.6] text-[#CBBCAE]">
                        {bundle.subtitle}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                      <div className="sm:text-right">
                        <div className="flex items-baseline gap-2.5 sm:justify-end">
                          <span className="font-mono tabular-nums text-[22px] font-medium text-[#E4CFAF]">
                            {formatInrMinor(bundle.priceMinor)}
                          </span>
                          {bundle.compareAtMinor > bundle.priceMinor && (
                            <span className="font-mono text-[13px] tabular-nums text-[#9D8F7E] line-through">
                              {formatInrMinor(bundle.compareAtMinor)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#9D8F7E] mt-0.5">incl. GST</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAddBundleToBag(bundle.id)}
                        className="btn btn--gold btn--sm shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
                        <span>Add set</span>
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
