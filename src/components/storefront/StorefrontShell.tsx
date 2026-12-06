import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Menu, Search, X } from 'lucide-react';
import {
  getPublicCategories,
  getPublicProducts,
  type SeedProduct,
  type SeedVariant,
} from '../../data/seed-catalog-preview.ts';
import type { AuthSessionUser } from '../../lib/auth-client.ts';
import { catalogApi } from '../../lib/catalog-client.ts';
import { cmsSeoApi } from '../../lib/cms-seo-client.ts';
import type { AppRoute } from '../../lib/format-inr.ts';
import type { CommandSearchEntry } from '../../lib/gallery-interactions.ts';
import type { CmsArticleDto } from '../../services/cms-seo-store.ts';
import type { CartSummaryDto } from '../../services/commerce-store.ts';
import { useEditorialReveal } from '../editorial/EditorialMotion.tsx';
import { CommandSearchPalette } from '../gallery/CommandSearchPalette.tsx';
import { GalleryToastStack, useGalleryToasts } from '../gallery/GalleryToastStack.tsx';
import { ProductQuickViewModal } from '../gallery/ProductQuickViewModal.tsx';
import { AiShoppingGuideDrawer } from './AiShoppingGuideDrawer.tsx';
import {
  CollectionDetailView,
  NotFoundView,
  TrackOrderView,
} from './CollectionAndTrackViews.tsx';
import { HomePageView } from './HomePageView.tsx';
import {
  JournalArticleView,
  JournalIndexView,
  PolicyPageView,
} from './JournalAndPolicyViews.tsx';
import { mapCatalogProductToSeed, ProductDetailView } from './ProductDetailView.tsx';
import { ShopCatalogView } from './ShopCatalogView.tsx';
import { SilentConciergeBagDrawer } from './SilentConciergeBagDrawer.tsx';
import { ChintamaniWordmark, formatWeightGrams } from './StorefrontMotifs.tsx';

export interface BagLineItem {
  cartItemId: string;
  itemType: 'variant' | 'bundle';
  productId: string;
  productSlug: string;
  productTitle: string;
  categoryName: string;
  image: string;
  variantId: string;
  variantLabel: string;
  sku: string;
  unitPriceMinor: number;
  stockState: SeedVariant['stockState'];
  quantity: number;
}

export interface StorefrontShellProps {
  route: Extract<
    AppRoute,
    {
      view:
        | 'storefront-home'
        | 'storefront-shop'
        | 'storefront-collection'
        | 'storefront-product'
        | 'storefront-journal'
        | 'storefront-journal-article'
        | 'storefront-policy'
        | 'storefront-track'
        | 'not-found';
    }
  >;
  cart: CartSummaryDto | null;
  bagItems: BagLineItem[];
  bagOpen: boolean;
  authToken: string | null;
  currentUser: AuthSessionUser | null;
  wishlistKeys: Set<string>;
  onOpenAuthModal: () => void;
  onSetBagOpen: (open: boolean) => void;
  onAddToBag: (product: SeedProduct, variant: SeedVariant, quantity: number) => void;
  onAddBundleToBag: (bundleId: string) => void;
  onUpdateBagQty: (cartItemId: string, delta: number) => void;
  onRemoveBagItem: (cartItemId: string) => void;
  onApplyCoupon: (code: string | null) => Promise<void>;
  onToggleWishlist: (productIdOrSlug: string) => void;
  onNavigate: (path: string) => void;
}

const STATIC_POLICY_SEARCH_ENTRIES: CommandSearchEntry[] = [
  {
    id: 'pol-shipping',
    group: 'Policies',
    title: 'Shipping and dispatch policy',
    subtitle: 'Pan-India delivery windows, 2:00 PM IST cutoff, free shipping above ₹1,499',
    path: '/policies/shipping-dispatch',
    keywords: 'shipping dispatch delivery pin courier free cod',
  },
  {
    id: 'pol-finality',
    group: 'Policies',
    title: 'Order finality and replacements',
    subtitle: 'Transit damage inspection and 48-hour replacement commitments',
    path: '/policies/order-finality',
    keywords: 'returns replacement finality refund policy damaged',
  },
  {
    id: 'pol-metrology',
    group: 'Policies',
    title: 'Legal metrology declarations',
    subtitle: 'Published net weights, millimeter dimensions, HSN codes and origin',
    path: '/policies/legal-metrology',
    keywords: 'legal metrology weight dimensions origin gst hsn',
  },
  {
    id: 'pol-dpdp',
    group: 'Policies',
    title: 'Privacy and DPDP notice',
    subtitle: 'India Digital Personal Data Protection compliance and consent log',
    path: '/policies/privacy-dpdp',
    keywords: 'privacy dpdp data consent cookies',
  },
];

export function StorefrontShell({
  route,
  cart,
  bagItems,
  bagOpen,
  authToken,
  currentUser,
  wishlistKeys,
  onOpenAuthModal,
  onSetBagOpen,
  onAddToBag,
  onAddBundleToBag,
  onUpdateBagQty,
  onRemoveBagItem,
  onApplyCoupon,
  onToggleWishlist,
  onNavigate,
}: StorefrontShellProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<SeedProduct | null>(null);
  const [liveProducts, setLiveProducts] = useState<SeedProduct[] | null>(null);
  const [liveCategories, setLiveCategories] = useState<
    Array<{ id: string; slug: string; name: string; description: string }>
  | null>(null);
  const [liveArticles, setLiveArticles] = useState<CmsArticleDto[]>([]);

  const { toasts, pushToast, dismissToast } = useGalleryToasts();

  const staticCategories = useMemo(() => getPublicCategories(), []);
  const staticProducts = useMemo(() => getPublicProducts(), []);

  useEffect(() => {
    let active = true;
    Promise.all([
      catalogApi.listPublicCategories().catch(() => null),
      catalogApi.searchPublicProducts({}).catch(() => null),
      cmsSeoApi.listPublishedArticles().catch(() => null),
    ]).then(([catRes, prodRes, artRes]) => {
      if (!active) return;
      if (catRes?.categories) setLiveCategories(catRes.categories);
      if (prodRes?.products) setLiveProducts(prodRes.products.map(mapCatalogProductToSeed));
      if (artRes?.articles) setLiveArticles(artRes.articles);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
      if (event.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const categories = liveCategories ?? staticCategories;
  const allPublicProducts = liveProducts ?? staticProducts;

  const revealDepKey = useMemo(
    () => `${route.view}-${allPublicProducts.map((p) => p.id).join(',')}-${categories.length}`,
    [route.view, allPublicProducts, categories.length],
  );

  // ONE single IntersectionObserver (threshold 0.12) covering nav, landing bands, and footer lines
  useEditorialReveal(shellRef, revealDepKey);

  const totalBagCount = useMemo(
    () => bagItems.reduce((sum, item) => sum + item.quantity, 0),
    [bagItems],
  );

  const commandEntries = useMemo<CommandSearchEntry[]>(() => {
    const productEntries: CommandSearchEntry[] = allPublicProducts.map((p) => ({
      id: `prod-${p.id}`,
      group: 'Objects',
      title: p.title,
      subtitle: `${p.categoryName} · ${formatWeightGrams(p.variants[0]?.weightGrams ?? 0)}`,
      path: `/product/${p.slug}`,
      keywords: `${p.materialSummary} ${p.occasionTags.join(' ')} ${p.categoryName}`,
      priceMinor: p.variants[0]?.mrpMinor,
      image: p.image,
    }));

    const collectionEntries: CommandSearchEntry[] = [
      {
        id: 'col-daily-sandhya',
        group: 'Collections',
        title: 'Daily Sandhya Essentials',
        subtitle: 'Heavy-gauge cast brass lamps and knotted 108-bead japa malas',
        path: '/collections/daily-sandhya-essentials',
        keywords: 'daily sandhya brass diya rudraksha essentials morning evening',
      },
      ...categories.map((cat) => ({
        id: `cat-${cat.id}`,
        group: 'Collections' as const,
        title: cat.name,
        subtitle: cat.description,
        path: `/shop?category=${cat.slug}`,
        keywords: `${cat.name} ${cat.slug} ${cat.description}`,
      })),
    ];

    const journalEntries: CommandSearchEntry[] = liveArticles.map((art) => ({
      id: `art-${art.id}`,
      group: 'Journal',
      title: art.title,
      subtitle: `${art.readingTimeMinutes} min read · ${art.excerpt}`,
      path: `/journal/${art.slug}`,
      keywords: `${art.title} ${art.excerpt} ${art.category}`,
    }));

    return [
      ...productEntries,
      ...collectionEntries,
      ...journalEntries,
      ...STATIC_POLICY_SEARCH_ENTRIES,
    ];
  }, [allPublicProducts, categories, liveArticles]);

  const navigateAndClose = (path: string) => {
    setMobileMenuOpen(false);
    setCommandOpen(false);
    setGuideOpen(false);
    setQuickViewProduct(null);
    onNavigate(path);
  };

  const handleAddWithToast = (product: SeedProduct, variant: SeedVariant, quantity: number) => {
    onAddToBag(product, variant, quantity);
    pushToast({
      title: 'Added to bag',
      detail: `${product.title} · ${variant.label.split('·')[0].trim()}`,
      tone: 'success',
    });
  };

  const handleWishlistWithToast = (productIdOrSlug: string, productTitle?: string) => {
    const alreadySaved = wishlistKeys.has(productIdOrSlug);
    onToggleWishlist(productIdOrSlug);
    if (authToken && currentUser) {
      pushToast({
        title: alreadySaved ? 'Removed from saved objects' : 'Saved to wishlist',
        detail: productTitle,
        tone: 'neutral',
      });
    }
  };

  const navItems = [
    { label: 'Shop', path: '/shop', active: route.view === 'storefront-shop' },
    {
      label: 'Collections',
      path: '/collections/daily-sandhya-essentials',
      active: route.view === 'storefront-collection',
    },
    {
      label: 'Journal',
      path: '/journal',
      active:
        route.view === 'storefront-journal' || route.view === 'storefront-journal-article',
    },
    {
      label: 'Track',
      path: '/track',
      active: route.view === 'storefront-track',
    },
  ];

  const isHome = route.view === 'storefront-home';

  return (
    <div ref={shellRef} className="min-h-screen flex flex-col bg-[var(--plaster)] text-[var(--black)]">
      {/* Dusty-Pink Hairline Scroll Progress Rail */}
      <div className="ed-progress-rail" aria-hidden="true">
        <div className="ed-progress-rail__bar" />
      </div>

      {/* Quiet Didone 3-Zone Top Bar (Zero radii, zero shadows, hairline rule) */}
      <header className="ed-nav">
        <div className="wrap h-full flex items-center justify-between gap-3 md:gap-8">
          <a className="skip-link" href="#top">
            Skip to content
          </a>

          {/* Zone 1: Single-line Brand Wordmark (+ mobile menu button) */}
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden h-10 w-10 -ml-2 inline-flex items-center justify-center text-[var(--black)] cursor-pointer"
            >
              <Menu className="h-4 w-4" strokeWidth={1.35} />
            </button>

            <button
              type="button"
              data-rev="in"
              style={{ '--d': '0ms' } as CSSProperties}
              onClick={() => navigateAndClose('/')}
              aria-label="Chintamani home"
              className="cursor-pointer"
            >
              <ChintamaniWordmark />
            </button>
          </div>

          {/* Zone 2: 4 Concise Bodoni Furniture Navigation Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
            {navItems.map((item, idx) => (
              <button
                key={item.label}
                type="button"
                data-rev="in"
                data-active={item.active ? 'true' : 'false'}
                style={{ '--d': `${50 + idx * 50}ms` } as CSSProperties}
                onClick={() => navigateAndClose(item.path)}
                className={`ed-furniture ts-link whitespace-nowrap shrink-0 ${
                  item.active
                    ? 'text-[var(--black)]'
                    : 'text-[var(--ink-soft)] hover:text-[var(--black)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Quiet Search & Account Links + Single Primary Bag Button */}
          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              data-rev="in"
              style={{ '--d': '250ms' } as CSSProperties}
              onClick={() => {
                if (!currentUser) {
                  onOpenAuthModal();
                } else {
                  navigateAndClose('/account');
                }
              }}
              className="hidden md:inline-flex items-center ed-furniture ts-link text-[var(--ink-soft)] hover:text-[var(--black)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {currentUser ? currentUser.name.split(' ')[0] : 'Sign in'}
            </button>

            <button
              type="button"
              data-rev="in"
              style={{ '--d': '300ms' } as CSSProperties}
              aria-label="Search catalogue"
              onClick={() => setCommandOpen(true)}
              className="h-9 px-2 inline-flex items-center gap-1.5 ed-furniture text-[var(--ink-soft)] hover:text-[var(--black)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.35} />
              <span className="hidden lg:inline">Search</span>
            </button>

            <button
              type="button"
              data-rev="in"
              style={{ '--d': '350ms' } as CSSProperties}
              aria-label={`Open shopping bag (${totalBagCount} items)`}
              onClick={() => onSetBagOpen(true)}
              className="btn btn--primary btn--sm"
            >
              <span>Bag</span>
              <span className="tabular-nums">({totalBagCount})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Mobile Navigation Sheet */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-[var(--plaster)] text-[var(--black)] flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div className="wrap h-[var(--nav)] flex items-center justify-between border-b border-[var(--line)]">
            <ChintamaniWordmark />
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="h-10 w-10 -mr-2 inline-flex items-center justify-center text-[var(--black)] cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.35} />
            </button>
          </div>

          <nav className="wrap flex-1 overflow-y-auto py-4 divide-y divide-[var(--line)]">
            {[
              { label: 'Home', path: '/' },
              { label: 'Shop Catalogue', path: '/shop' },
              { label: 'Daily Sandhya Edit', path: '/collections/daily-sandhya-essentials' },
              { label: 'Journal', path: '/journal' },
              { label: 'Track Order', path: '/track' },
            ].map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => navigateAndClose(item.path)}
                className="w-full h-14 flex items-center justify-between text-left font-display text-[20px] text-[var(--black)] cursor-pointer"
              >
                <span>{item.label}</span>
                <ArrowRight className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.35} />
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (currentUser) {
                  navigateAndClose('/account');
                } else {
                  onOpenAuthModal();
                }
              }}
              className="w-full h-14 flex items-center justify-between text-left font-display text-[18px] italic text-[var(--ink-soft)] cursor-pointer"
            >
              <span>{currentUser ? `Account (${currentUser.name})` : 'Sign in or create account'}</span>
              <ArrowRight className="h-4 w-4 text-[var(--muted)]" strokeWidth={1.35} />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setGuideOpen(true);
              }}
              className="w-full h-14 flex items-center justify-between text-left ed-furniture text-[var(--black)] cursor-pointer"
            >
              <span>Craft &amp; Care Guide</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.35} />
            </button>
          </nav>

          <div className="wrap py-5 border-t border-[var(--line)]">
            <button
              type="button"
              onClick={() => navigateAndClose('/shop')}
              className="btn btn--primary btn--lg w-full"
            >
              Explore Full Catalogue
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main id="top" className={isHome ? 'flex-1' : 'flex-1 pt-[var(--nav)]'}>
        {route.view === 'storefront-home' && (
          <HomePageView
            categories={categories}
            products={allPublicProducts}
            wishlistKeys={wishlistKeys}
            onNavigate={navigateAndClose}
            onQuickAdd={(product, variant) =>
              handleAddWithToast(product, variant ?? product.variants[0], 1)
            }
            onQuickView={(product) => setQuickViewProduct(product)}
            onToggleWishlist={(key, title) => handleWishlistWithToast(key, title)}
            onOpenSearch={() => setCommandOpen(true)}
            onOpenCraftGuide={() => setGuideOpen(true)}
          />
        )}

        {route.view === 'storefront-shop' && (
          <ShopCatalogView
            categories={categories}
            allProducts={allPublicProducts}
            selectedCategory={route.category}
            wishlistKeys={wishlistKeys}
            onNavigate={navigateAndClose}
            onQuickAdd={(product, variant) =>
              handleAddWithToast(product, variant ?? product.variants[0], 1)
            }
            onQuickView={(product) => setQuickViewProduct(product)}
            onAddBundleToBag={(bundleId) => {
              onAddBundleToBag(bundleId);
              pushToast({
                title: 'Paired set added to bag',
                detail: 'Bundle pricing applied automatically',
                tone: 'success',
              });
            }}
            onToggleWishlist={(key, title) => handleWishlistWithToast(key, title)}
          />
        )}

        {route.view === 'storefront-collection' && (
          <CollectionDetailView
            slug={route.slug}
            allProducts={allPublicProducts}
            wishlistKeys={wishlistKeys}
            onNavigate={navigateAndClose}
            onQuickAdd={(product, variant) =>
              handleAddWithToast(product, variant ?? product.variants[0], 1)
            }
            onQuickView={(product) => setQuickViewProduct(product)}
            onToggleWishlist={(key, title) => handleWishlistWithToast(key, title)}
          />
        )}

        {route.view === 'storefront-product' && (
          <ProductDetailView
            slug={route.slug}
            authToken={authToken}
            wishlistKeys={wishlistKeys}
            onOpenAuthModal={onOpenAuthModal}
            onOpenCraftGuide={() => setGuideOpen(true)}
            onNavigate={navigateAndClose}
            onAddToBag={handleAddWithToast}
            onToggleWishlist={(key, title) => handleWishlistWithToast(key, title)}
          />
        )}

        {route.view === 'storefront-journal' && (
          <JournalIndexView onNavigate={navigateAndClose} />
        )}

        {route.view === 'storefront-journal-article' && (
          <JournalArticleView slug={route.slug} onNavigate={navigateAndClose} />
        )}

        {route.view === 'storefront-policy' && (
          <PolicyPageView slug={route.slug} onNavigate={navigateAndClose} />
        )}

        {route.view === 'storefront-track' && (
          <TrackOrderView
            initialOrderNumber={route.orderNumber}
            authToken={authToken}
            currentUser={currentUser}
            onOpenAuthModal={onOpenAuthModal}
            onNavigate={navigateAndClose}
          />
        )}

        {route.view === 'not-found' && (
          <NotFoundView path={route.path} onNavigate={navigateAndClose} />
        )}
      </main>

      {/* Didone Editorial Footer on Plaster (#F7F7F4) with staggered data-rev lines */}
      <footer className="bg-[var(--plaster)] border-t border-[var(--line-strong)] text-[var(--black)]">
        <div className="wrap py-16 space-y-14">
          {/* Closing Statement Strip */}
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8 border-b border-[var(--line)] pb-12">
            <div className="space-y-3 max-w-xl">
              <p
                data-rev=""
                className="ed-furniture text-[var(--muted)]"
                style={{ '--d': '40ms' } as CSSProperties}
              >
                MUMBAI STUDIO — MON TO SAT BEFORE 2:00 PM IST
              </p>
              <h2
                data-rev=""
                className="font-display text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[1.08] tracking-[-0.03em] text-[var(--black)]"
                style={{ '--d': '90ms' } as CSSProperties}
              >
                Heavy-gauge brass and natural Rudraksha, <em className="italic">packed in India</em>
              </h2>
            </div>

            <div
              data-rev=""
              className="flex flex-wrap items-center gap-3 shrink-0"
              style={{ '--d': '140ms' } as CSSProperties}
            >
              <button
                type="button"
                onClick={() => navigateAndClose('/shop')}
                className="btn btn--primary btn--lg"
              >
                Browse Catalogue
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('/track')}
                className="btn btn--secondary btn--lg"
              >
                Track Order
              </button>
            </div>
          </div>

          {/* Directory Columns — every footer line has its own data-rev and staggered --d */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4 space-y-4">
              <div data-rev="" style={{ '--d': '40ms' } as CSSProperties}>
                <ChintamaniWordmark />
              </div>
              <p
                data-rev=""
                className="italic text-[15px] leading-[1.6] text-[var(--ink-soft)] max-w-xs"
                style={{ '--d': '90ms' } as CSSProperties}
              >
                Sand-cast solid brass diyas, knotted 108-bead Rudraksha malas, hammered puja thalis,
                and engraved copper pendants with published gram weights.
              </p>
            </div>

            <div className="lg:col-span-2 space-y-3">
              <h3
                data-rev=""
                className="ed-furniture text-[var(--muted)]"
                style={{ '--d': '60ms' } as CSSProperties}
              >
                Catalogue
              </h3>
              <ul className="space-y-2.5 text-[15px]">
                <li data-rev="" style={{ '--d': '100ms' } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => navigateAndClose('/shop')}
                    className="ts-link text-[var(--ink-soft)] hover:text-[var(--black)]"
                  >
                    All objects
                  </button>
                </li>
                {categories.map((cat, idx) => (
                  <li
                    key={cat.id}
                    data-rev=""
                    style={{ '--d': `${140 + idx * 45}ms` } as CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => navigateAndClose(`/shop?category=${cat.slug}`)}
                      className="ts-link text-[var(--ink-soft)] hover:text-[var(--black)]"
                    >
                      {cat.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-3 space-y-3">
              <h3
                data-rev=""
                className="ed-furniture text-[var(--muted)]"
                style={{ '--d': '80ms' } as CSSProperties}
              >
                Journal &amp; Policies
              </h3>
              <ul className="space-y-2.5 text-[15px]">
                {[
                  { label: 'Daily Sandhya edit', path: '/collections/daily-sandhya-essentials' },
                  { label: 'Journal notes', path: '/journal' },
                  { label: 'Shipping & dispatch', path: '/policies/shipping-dispatch' },
                  { label: 'Order finality & replacements', path: '/policies/order-finality' },
                  { label: 'Legal metrology', path: '/policies/legal-metrology' },
                  { label: 'Privacy & DPDP', path: '/policies/privacy-dpdp' },
                ].map((link, idx) => (
                  <li
                    key={link.path}
                    data-rev=""
                    style={{ '--d': `${120 + idx * 45}ms` } as CSSProperties}
                  >
                    <button
                      type="button"
                      onClick={() => navigateAndClose(link.path)}
                      className="ts-link text-[var(--ink-soft)] hover:text-[var(--black)]"
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-3 space-y-3">
              <h3
                data-rev=""
                className="ed-furniture text-[var(--muted)]"
                style={{ '--d': '100ms' } as CSSProperties}
              >
                Orders &amp; Studio
              </h3>
              <ul className="space-y-2.5 text-[15px]">
                <li data-rev="" style={{ '--d': '140ms' } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => setGuideOpen(true)}
                    className="ts-link text-[var(--ink-soft)] hover:text-[var(--black)]"
                  >
                    Craft &amp; care guide
                  </button>
                </li>
                <li data-rev="" style={{ '--d': '185ms' } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => navigateAndClose('/track')}
                    className="ts-link text-[var(--ink-soft)] hover:text-[var(--black)]"
                  >
                    Track order &amp; invoice
                  </button>
                </li>
                <li data-rev="" style={{ '--d': '230ms' } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => (currentUser ? navigateAndClose('/account') : onOpenAuthModal())}
                    className="ts-link text-[var(--ink-soft)] hover:text-[var(--black)]"
                  >
                    {currentUser ? 'Customer account' : 'Sign in or create account'}
                  </button>
                </li>
                <li
                  data-rev=""
                  style={{ '--d': '275ms' } as CSSProperties}
                  className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center gap-x-5 gap-y-2 ed-furniture text-[var(--muted)]"
                >
                  <button
                    type="button"
                    onClick={() => navigateAndClose('/admin')}
                    className="ts-link hover:text-[var(--black)]"
                  >
                    Owner Console
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateAndClose('/downloads')}
                    className="ts-link hover:text-[var(--black)]"
                  >
                    Project Archives
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Colophon Row */}
          <div className="border-t border-[var(--line)] pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ed-furniture text-[var(--muted)]">
            <span data-rev="" style={{ '--d': '60ms' } as CSSProperties}>
              &copy; {new Date().getFullYear()} CHINTAMANI INDIA
            </span>
            <span data-rev="" style={{ '--d': '120ms' } as CSSProperties}>
              PACKED PLASTIC-FREE IN RECYCLABLE DOUBLE-WALLED KRAFT CARTONS
            </span>
          </div>
        </div>
      </footer>

      {/* Product Quick-View Inspector Modal */}
      <ProductQuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onAddToBag={handleAddWithToast}
        onNavigateProduct={(slug) => navigateAndClose(`/product/${slug}`)}
      />

      {/* Shopping Bag Drawer */}
      <SilentConciergeBagDrawer
        open={bagOpen}
        cart={cart}
        bagItems={bagItems}
        onClose={() => onSetBagOpen(false)}
        onNavigate={navigateAndClose}
        onUpdateBagQty={onUpdateBagQty}
        onRemoveBagItem={onRemoveBagItem}
        onApplyCoupon={async (code) => {
          await onApplyCoupon(code);
          pushToast({
            title: code ? `Coupon ${code.toUpperCase()} applied` : 'Coupon removed',
            tone: 'success',
          });
        }}
      />

      {/* Grounded Craft Guide Drawer */}
      <AiShoppingGuideDrawer
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigate={navigateAndClose}
      />

      {/* Command Search Palette */}
      <CommandSearchPalette
        open={commandOpen}
        entries={commandEntries}
        onClose={() => setCommandOpen(false)}
        onSelectPath={navigateAndClose}
      />

      {/* Toast Stack */}
      <GalleryToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
