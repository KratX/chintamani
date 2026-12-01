import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FolderArchive,
  Heart,
  MapPin,
  Menu,
  Minus,
  Package,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  findPublicProductBySlug,
  getPublicCategories,
  getPublicProducts,
  HERO_EDITORIAL_IMAGE,
  type SeedProduct,
  type SeedVariant,
} from '../../data/seed-catalog-preview.ts';
import { ApiClientError, type AuthSessionUser } from '../../lib/auth-client.ts';
import { catalogApi, resolveCatalogImage } from '../../lib/catalog-client.ts';
import { formatCouponRejectionMessage } from '../../lib/commerce-client.ts';
import { formatInrMinor, type AppRoute } from '../../lib/format-inr.ts';
import { formatIstShortDate, shippingApi } from '../../lib/shipping-client.ts';
import { cmsSeoApi } from '../../lib/cms-seo-client.ts';
import type { CatalogBundle, CatalogProduct } from '../../services/catalog-store.ts';
import type { HomepageConfigDto } from '../../services/cms-seo-store.ts';
import type { CartSummaryDto } from '../../services/commerce-store.ts';
import type { ServiceabilityResultDto } from '../../services/shipping-store.ts';
import { Button, PriceDisplay, SectionHeader, StatusIndicator } from '../ui/Primitives.tsx';
import { ProductReviewsSection } from './ProductReviewsSection.tsx';
import {
  JournalArticleView,
  JournalIndexView,
  PolicyPageView,
} from './JournalAndPolicyViews.tsx';
import {
  CollectionDetailView,
  NotFoundView,
  TrackOrderView,
} from './CollectionAndTrackViews.tsx';
import { CookieConsentBanner } from './CookieConsentBanner.tsx';
import { AiShoppingGuideDrawer } from './AiShoppingGuideDrawer.tsx';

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

const FREE_SHIPPING_THRESHOLD_MINOR = 149900; // ₹1,499 post-discount threshold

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
  const [bannerVisible, setBannerVisible] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [apiSearchResults, setApiSearchResults] = useState<CatalogProduct[] | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [liveProducts, setLiveProducts] = useState<SeedProduct[] | null>(null);
  const [liveCategories, setLiveCategories] = useState<
    Array<{ id: string; slug: string; name: string; description: string }>
  | null>(null);
  const [homepageConfig, setHomepageConfig] = useState<HomepageConfigDto | null>(null);

  const staticCategories = useMemo(() => getPublicCategories(), []);
  const staticProducts = useMemo(() => getPublicProducts(), []);

  useEffect(() => {
    let active = true;
    Promise.all([
      catalogApi.listPublicCategories().catch(() => null),
      catalogApi.searchPublicProducts({}).catch(() => null),
      cmsSeoApi.getHomepageConfig().catch(() => null),
    ]).then(([catRes, prodRes, hpRes]) => {
      if (!active) return;
      if (catRes?.categories) {
        setLiveCategories(catRes.categories);
      }
      if (prodRes?.products) {
        setLiveProducts(prodRes.products.map(mapCatalogProductToSeed));
      }
      if (hpRes?.homepage) {
        setHomepageConfig(hpRes.homepage);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const categories = liveCategories ?? staticCategories;
  const allPublicProducts = liveProducts ?? staticProducts;

  useEffect(() => {
    if (!searchOpen) return;
    let active = true;
    const timer = setTimeout(() => {
      catalogApi
        .searchPublicProducts({ q: searchQuery.trim() || undefined })
        .then((res) => {
          if (active) setApiSearchResults(res.products);
        })
        .catch(() => {
          if (active) setApiSearchResults(null);
        });
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchOpen, searchQuery]);

  const totalBagCount = useMemo(
    () => bagItems.reduce((sum, item) => sum + item.quantity, 0),
    [bagItems],
  );
  const bagSubtotalMinor =
    cart?.pricing.merchandiseSubtotalMinor ??
    bagItems.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0);
  const postDiscountSubtotalMinor =
    cart?.pricing.postDiscountSubtotalMinor ?? bagSubtotalMinor;
  const freeShippingThresholdMinor =
    cart?.pricing.freeShippingThresholdMinor ?? FREE_SHIPPING_THRESHOLD_MINOR;
  const shippingFeeMinor = cart?.pricing.shippingFeeMinor ?? 0;
  const estimatedTotalMinor =
    cart?.pricing.estimatedTotalMinor ?? postDiscountSubtotalMinor + shippingFeeMinor;

  const handleCouponSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    setCouponBusy(true);
    try {
      await onApplyCoupon(couponInput.trim().toUpperCase());
      setCouponInput('');
    } finally {
      setCouponBusy(false);
    }
  };

  const searchResults = useMemo(() => {
    if (apiSearchResults) {
      return apiSearchResults.map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        categoryName: p.categoryName,
        image: resolveCatalogImage(p.imageKey, p.imageUrl),
        imageAlt: p.imageAlt,
        mrpMinor: p.variants[0]?.mrpMinor ?? 0,
      }));
    }
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? allPublicProducts
      : allPublicProducts.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.categoryName.toLowerCase().includes(q) ||
            p.materialSummary.toLowerCase().includes(q) ||
            p.occasionTags.some((tag) => tag.toLowerCase().includes(q)),
        );
    return filtered.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      categoryName: p.categoryName,
      image: p.image,
      imageAlt: p.imageAlt,
      mrpMinor: p.variants[0].mrpMinor,
    }));
  }, [allPublicProducts, apiSearchResults, searchQuery]);

  const navigateAndClose = (path: string) => {
    setMobileMenuOpen(false);
    setSearchOpen(false);
    setGuideOpen(false);
    onNavigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1C1714]">
      {/* Slim Dismissible Top Bar (<= 36px — strict promotional restraint) */}
      {bannerVisible && (homepageConfig?.announcementBarEnabled ?? true) && (
        <div className="bg-[#1C1714] text-[#FAF7F2] text-[11px] tracking-[0.06em]">
          <div className="mx-auto flex h-9 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <span className="hidden sm:inline text-[#C6B9A6]">
              India D2C &middot; INR
            </span>
            <p className="mx-auto sm:mx-0 text-center truncate">
              {homepageConfig?.announcementBarText ??
                'Free pan-India shipping above ₹1,499 · Tax-inclusive MRP'}
            </p>
            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => setBannerVisible(false)}
              className="ml-3 p-1 text-[#C6B9A6] hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Single-Row Architectural Header */}
      <header className="sticky top-0 z-30 border-b border-[#DFD6C7] bg-[#FAF7F2]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          {/* Left Navigation */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-[#1C1714] hover:text-[#7C2D12] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium tracking-wide text-[#3E352F]" aria-label="Primary">
              <button
                type="button"
                onClick={() => navigateAndClose('/shop')}
                className={`hover:text-[#7C2D12] transition-colors cursor-pointer ${
                  route.view === 'storefront-shop' ? 'text-[#7C2D12] font-semibold' : ''
                }`}
              >
                Shop All
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('/shop?category=rudraksha-mala')}
                className="hover:text-[#7C2D12] transition-colors cursor-pointer"
              >
                Rudraksha
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('/shop?category=brass-diya')}
                className="hover:text-[#7C2D12] transition-colors cursor-pointer"
              >
                Brass Craft
              </button>
              <button
                type="button"
                onClick={() => navigateAndClose('/journal')}
                className={`hover:text-[#7C2D12] transition-colors cursor-pointer ${
                  route.view === 'storefront-journal' ||
                  route.view === 'storefront-journal-article'
                    ? 'text-[#7C2D12] font-semibold'
                    : ''
                }`}
              >
                Journal
              </button>
            </nav>
          </div>

          {/* Centered Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateAndClose('/')}
            className="font-display text-2xl sm:text-[28px] font-semibold tracking-[0.18em] text-[#7C2D12] hover:opacity-90 transition-opacity cursor-pointer"
          >
            CHINTAMANI
          </button>

          {/* Right Utility Layer */}
          <div className="flex items-center gap-3 sm:gap-5">
            <button
              type="button"
              aria-label="Open Craft Guide"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium tracking-wide text-[#9A6B2F] hover:text-[#7C2D12] transition-colors cursor-pointer"
              title="Grounded CHINTAMANI Craft & Shopping Guide"
            >
              <Sparkles className="h-[15px] w-[15px]" />
              <span className="hidden lg:inline">Craft Guide</span>
            </button>

            <button
              type="button"
              aria-label="Search catalog"
              onClick={() => setSearchOpen((prev) => !prev)}
              className="p-1.5 text-[#3E352F] hover:text-[#7C2D12] transition-colors cursor-pointer"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => (currentUser ? navigateAndClose('/account') : onOpenAuthModal())}
              className="hidden sm:inline-flex items-center gap-1.5 text-[12px] font-medium tracking-wide text-[#3E352F] hover:text-[#7C2D12] transition-colors cursor-pointer"
            >
              <User className="h-[15px] w-[15px]" />
              <span>{currentUser ? currentUser.name.split(' ')[0] : 'Sign In'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateAndClose('/downloads')}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium tracking-wide text-[#7C2D12] hover:text-[#5C1F0B] transition-colors cursor-pointer"
              title="Download latest changed files (.zip) and blueprint"
            >
              <FolderArchive className="h-[15px] w-[15px]" />
              <span className="hidden sm:inline">Downloads</span>
            </button>

            <button
              type="button"
              onClick={() => navigateAndClose('/admin')}
              className="hidden sm:inline-flex items-center text-[12px] font-medium tracking-wide text-[#5A4F47] hover:text-[#7C2D12] transition-colors cursor-pointer"
            >
              Admin
            </button>

            <button
              type="button"
              aria-label={`Shopping bag with ${totalBagCount} items`}
              onClick={() => onSetBagOpen(true)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#1C1714] hover:text-[#7C2D12] transition-colors cursor-pointer"
            >
              <ShoppingBag className="h-[18px] w-[18px]" />
              <span className="font-mono tabular-nums text-xs">({totalBagCount})</span>
            </button>
          </div>
        </div>

        {/* Inline Search Drawer */}
        {searchOpen && (
          <div className="border-t border-[#DFD6C7] bg-white">
            <div className="mx-auto max-w-4xl px-4 sm:px-6 py-5 space-y-4">
              <div className="flex items-center gap-3 border-b border-[#C6B9A6] pb-2">
                <Search className="h-4 w-4 text-[#786B60] shrink-0" />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Rudraksha Mala, Brass Diya, Puja Thali, Amulets, or occasion..."
                  aria-label="Search products"
                  className="w-full bg-transparent text-sm text-[#1C1714] placeholder:text-[#786B60] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label="Close search"
                  className="text-[#5A4F47] hover:text-[#1C1714] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {searchResults.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => navigateAndClose(`/product/${product.slug}`)}
                    className="flex items-center gap-3.5 border border-[#E6DDD0] bg-[#FAF7F2] p-2.5 text-left hover:border-[#9A6B2F] transition-colors cursor-pointer"
                  >
                    <img
                      src={product.image}
                      alt={product.imageAlt}
                      className="h-14 w-16 object-cover bg-[#F3ECE1] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                        {product.categoryName}
                      </p>
                      <p className="text-sm font-medium text-[#1C1714] truncate">{product.title}</p>
                      <p className="font-mono tabular-nums text-xs text-[#5A4F47]">
                        {formatInrMinor(product.mrpMinor)}
                      </p>
                    </div>
                  </button>
                ))}
                {searchResults.length === 0 && (
                  <p className="col-span-full text-sm text-[#5A4F47] py-2">
                    No active items matched &ldquo;{searchQuery}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white h-full border-r border-[#DFD6C7] flex flex-col">
            <div className="flex h-16 items-center justify-between border-b border-[#DFD6C7] px-5">
              <span className="font-display text-xl font-semibold tracking-[0.16em] text-[#7C2D12]">
                CHINTAMANI
              </span>
              <button
                type="button"
                aria-label="Close mobile menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-[#5A4F47] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-5 py-6 space-y-4 text-sm font-medium text-[#1C1714]">
              <button type="button" onClick={() => navigateAndClose('/')} className="block w-full text-left py-1.5 cursor-pointer">
                Home
              </button>
              <button type="button" onClick={() => navigateAndClose('/shop')} className="block w-full text-left py-1.5 cursor-pointer">
                Shop All Sacred Craft
              </button>
              <div className="border-t border-[#E6DDD0] pt-4 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                  Categories
                </p>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => navigateAndClose(`/shop?category=${cat.slug}`)}
                    className="block w-full text-left py-1 text-[#3E352F] cursor-pointer"
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
              <div className="border-t border-[#E6DDD0] pt-4 space-y-2.5">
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
                  className="block w-full text-left py-1 text-[#1C1714] cursor-pointer"
                >
                  {currentUser ? `Account (${currentUser.name})` : 'Sign In / Create Account'}
                </button>
                <button type="button" onClick={() => navigateAndClose('/track')} className="block w-full text-left py-1 text-[#1C1714] cursor-pointer">
                  Track Order &amp; Invoice
                </button>
                <button type="button" onClick={() => navigateAndClose('/admin')} className="block w-full text-left py-1 text-[#7C2D12] cursor-pointer">
                  Owner Admin Console
                </button>
                <button type="button" onClick={() => navigateAndClose('/downloads')} className="block w-full text-left py-1 text-[#5A4F47] cursor-pointer">
                  Patch Downloads (.zip)
                </button>
              </div>
            </nav>
          </div>
          <button
            type="button"
            aria-label="Close mobile overlay"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/30 cursor-pointer"
          />
        </div>
      )}

      {/* Main Content View */}
      <main className="flex-1">
        {route.view === 'storefront-home' && (
          <HomePageView
            products={allPublicProducts}
            wishlistKeys={wishlistKeys}
            onNavigate={navigateAndClose}
            onQuickAdd={(product) => onAddToBag(product, product.variants[0], 1)}
            onToggleWishlist={onToggleWishlist}
          />
        )}

        {route.view === 'storefront-shop' && (
          <ShopCatalogView
            categories={categories}
            allProducts={allPublicProducts}
            selectedCategory={route.category}
            wishlistKeys={wishlistKeys}
            onNavigate={navigateAndClose}
            onQuickAdd={(product) => onAddToBag(product, product.variants[0], 1)}
            onAddBundleToBag={onAddBundleToBag}
            onToggleWishlist={onToggleWishlist}
          />
        )}

        {route.view === 'storefront-collection' && (
          <CollectionDetailView
            slug={route.slug}
            allProducts={allPublicProducts}
            wishlistKeys={wishlistKeys}
            onNavigate={navigateAndClose}
            onQuickAdd={(product) => onAddToBag(product, product.variants[0], 1)}
            onToggleWishlist={onToggleWishlist}
          />
        )}

        {route.view === 'storefront-product' && (
          <ProductDetailView
            slug={route.slug}
            authToken={authToken}
            wishlistKeys={wishlistKeys}
            onOpenAuthModal={onOpenAuthModal}
            onNavigate={navigateAndClose}
            onAddToBag={onAddToBag}
            onToggleWishlist={onToggleWishlist}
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

      {/* Architectural Footer */}
      <footer className="border-t border-[#DFD6C7] bg-[#F3ECE1] text-[#3E352F] mt-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="space-y-3">
            <p className="font-display text-2xl font-semibold tracking-[0.18em] text-[#7C2D12]">
              CHINTAMANI
            </p>
            <p className="text-sm leading-relaxed text-[#5A4F47]">
              Contemporary Indian sacred craft and devotional essentials prepared with honest material disclosure, tax-inclusive INR pricing, and Mon–Sat dispatch clarity.
            </p>
            <p className="text-xs text-[#786B60]">
              Built for India (INR &middot; Asia/Kolkata).
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
              Sacred Craft &amp; Journal
            </h3>
            <ul className="space-y-2 text-sm">
              {categories.map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => navigateAndClose(`/shop?category=${cat.slug}`)}
                    className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/collections/daily-sandhya-essentials')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Daily Sandhya Edit
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/journal')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Editorial Journal
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
              Policies &amp; Disclosures
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/policies/shipping-dispatch')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Shipping &amp; Dispatch Calendar
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/policies/order-finality')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Order Finality &amp; Replacements
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/policies/privacy-dpdp')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Privacy &amp; DPDP Consents
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/policies/legal-metrology')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Legal Metrology Disclosure
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
              Workspace &amp; Sync
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/track')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Track Order &amp; Download Invoice
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/admin')}
                  className="hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  Owner Admin Console (20 Modules)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateAndClose('/downloads')}
                  className="inline-flex items-center gap-1.5 hover:text-[#7C2D12] transition-colors cursor-pointer"
                >
                  <FolderArchive className="h-3.5 w-3.5 text-[#9A6B2F]" />
                  <span>Changed Files Patch (.zip) &amp; Blueprint</span>
                </button>
              </li>
              <li>
                <a
                  href="/sitemap.xml"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-xs text-[#5A4F47] hover:text-[#7C2D12]"
                >
                  sitemap.xml
                </a>
                <span className="mx-1.5 text-[#C6B9A6]">&middot;</span>
                <a
                  href="/robots.txt"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-xs text-[#5A4F47] hover:text-[#7C2D12]"
                >
                  robots.txt
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[#DFD6C7]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#5A4F47]">
            <span>&copy; {new Date().getFullYear()} CHINTAMANI. Built for India (INR · Asia/Kolkata).</span>
            <span>All orders ship whole-order in protective packaging.</span>
          </div>
        </div>
      </footer>

      {/* Slide-Over Shopping Bag Drawer */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Bag">
          <button
            type="button"
            aria-label="Close shopping bag overlay"
            onClick={() => onSetBagOpen(false)}
            className="flex-1 bg-black/35 cursor-pointer"
          />
          <div className="w-full max-w-md bg-white h-full border-l border-[#DFD6C7] flex flex-col shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-[#DFD6C7] px-6">
              <h2 className="font-display text-2xl font-semibold text-[#1C1714]">
                Shopping Bag <span className="font-mono text-sm text-[#5A4F47]">({totalBagCount})</span>
              </h2>
              <button
                type="button"
                aria-label="Close shopping bag"
                onClick={() => onSetBagOpen(false)}
                className="p-1 text-[#5A4F47] hover:text-[#1C1714] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Subtle Post-Discount Free-Shipping Progress Bar (Blueprint v3.3) */}
            <div className="border-b border-[#E6DDD0] bg-[#FAF7F2] px-6 py-3.5">
              {postDiscountSubtotalMinor >= freeShippingThresholdMinor ? (
                <p className="text-xs font-medium text-[#2D5A3D] flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>Your post-discount order qualifies for complimentary pan-India shipping.</span>
                </p>
              ) : (
                <p className="text-xs text-[#3E352F]">
                  Add{' '}
                  <span className="font-mono tabular-nums font-medium text-[#1C1714]">
                    {formatInrMinor(freeShippingThresholdMinor - postDiscountSubtotalMinor)}
                  </span>{' '}
                  more (post-discount) for complimentary pan-India shipping.
                </p>
              )}
              <div className="mt-2 h-1 w-full bg-[#E6DDD0] overflow-hidden">
                <div
                  className="h-full bg-[#7C2D12] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((postDiscountSubtotalMinor / freeShippingThresholdMinor) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 divide-y divide-[#E6DDD0]">
              {bagItems.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <p className="font-display text-2xl text-[#1C1714]">Your bag is empty</p>
                  <p className="text-sm text-[#5A4F47]">
                    Explore our four foundational craft families prepared for home altars and gifting.
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      onSetBagOpen(false);
                      onNavigate('/shop');
                    }}
                  >
                    Explore Sacred Craft
                  </Button>
                </div>
              ) : (
                bagItems.map((item) => (
                  <div key={item.cartItemId} className="py-4 first:pt-0 flex gap-4">
                    <img
                      src={item.image}
                      alt={item.productTitle}
                      className="h-20 w-20 object-cover bg-[#F3ECE1] border border-[#E6DDD0] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                        {item.categoryName}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onSetBagOpen(false);
                          onNavigate(
                            item.itemType === 'bundle'
                              ? '/shop'
                              : `/product/${item.productSlug}`,
                          );
                        }}
                        className="mt-0.5 text-sm font-semibold text-[#1C1714] hover:text-[#7C2D12] text-left cursor-pointer"
                      >
                        {item.productTitle}
                      </button>
                      <p className="text-xs text-[#5A4F47] mt-0.5">{item.variantLabel}</p>
                      {item.stockState === 'backorderable' && (
                        <p className="mt-1 text-[11px] font-medium text-[#B45309]">
                          Prepaid backorder item · Ships whole-order when ready
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-[#DFD6C7]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${item.productTitle}`}
                            onClick={() => onUpdateBagQty(item.cartItemId, -1)}
                            className="p-1.5 text-[#3E352F] hover:bg-[#FAF7F2] cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-3 font-mono tabular-nums text-xs text-[#1C1714]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${item.productTitle}`}
                            onClick={() => onUpdateBagQty(item.cartItemId, 1)}
                            className="p-1.5 text-[#3E352F] hover:bg-[#FAF7F2] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-mono tabular-nums text-sm font-medium text-[#1C1714]">
                            {formatInrMinor(item.unitPriceMinor * item.quantity)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.productTitle}`}
                            onClick={() => onRemoveBagItem(item.cartItemId)}
                            className="text-[#786B60] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {bagItems.length > 0 && (
              <div className="border-t border-[#DFD6C7] bg-[#FAF7F2] px-6 py-5 space-y-3.5">
                {/* One-Best-Offer Coupon Form */}
                <form onSubmit={handleCouponSubmit} className="space-y-1.5">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#786B60]" />
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="Promo code (try WELCOME10)"
                        aria-label="Coupon code"
                        className="w-full rounded-[2px] border border-[#DFD6C7] bg-white py-2 pl-8 pr-2.5 font-mono text-xs uppercase text-[#1C1714] placeholder:normal-case placeholder:font-sans placeholder:text-[#786B60] focus:border-[#9A6B2F] focus:outline-none"
                      />
                    </div>
                    <Button type="submit" variant="secondary" size="sm" disabled={couponBusy}>
                      Apply
                    </Button>
                  </div>
                  {cart?.appliedCouponCode && (
                    <div className="flex items-center justify-between text-[11px] text-[#5A4F47]">
                      <span>
                        Entered code:{' '}
                        <strong className="font-mono text-[#7C2D12]">
                          {cart.appliedCouponCode}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => void onApplyCoupon(null)}
                        className="text-[#7C2D12] hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                  {cart?.pricing.couponRejectionReason && (
                    <p className="text-[11px] text-[#B45309]">
                      {formatCouponRejectionMessage(cart.pricing.couponRejectionReason)}
                    </p>
                  )}
                </form>

                {/* Live Server-Computed Breakdown */}
                <div className="space-y-1.5 border-t border-[#E6DDD0] pt-3 text-xs">
                  <div className="flex justify-between text-[#5A4F47]">
                    <span>Merchandise Subtotal (MRP)</span>
                    <span className="font-mono tabular-nums text-[#1C1714]">
                      {formatInrMinor(bagSubtotalMinor)}
                    </span>
                  </div>
                  {cart?.pricing.appliedOffer && (
                    <div className="flex justify-between text-[#2D5A3D] font-medium">
                      <span className="truncate pr-2">
                        Best Offer: {cart.pricing.appliedOffer.code ?? cart.pricing.appliedOffer.name}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        &minus;{formatInrMinor(cart.pricing.appliedOffer.discountMinor)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#5A4F47]">
                    <span>Pan-India Shipping</span>
                    <span className="font-mono tabular-nums text-[#1C1714]">
                      {shippingFeeMinor === 0 ? 'Complimentary' : formatInrMinor(shippingFeeMinor)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-[#DFD6C7] pt-2.5">
                    <span className="text-sm font-medium text-[#1C1714]">
                      Estimated Total (Tax-inclusive)
                    </span>
                    <span className="font-mono tabular-nums text-lg font-medium text-[#1C1714]">
                      {formatInrMinor(estimatedTotalMinor)}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-[#5A4F47]">
                  Hashed checkout quotes, Gift Note Preview, UPI/Cards &amp; COD OTP verification.
                </p>
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    onSetBagOpen(false);
                    onNavigate('/checkout');
                  }}
                >
                  <span>Proceed to Checkout</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stage 11 — Grounded Server-Side Craft & Shopping Guide Drawer */}
      <AiShoppingGuideDrawer
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onNavigate={onNavigate}
      />

      {/* DPDP Consent-Gated Cookie & Analytics Preference Banner */}
      <CookieConsentBanner onNavigate={navigateAndClose} />
    </div>
  );
}

/**
 * 3-Section Storefront Homepage (Hero -> Featured Sacred Craft -> Material Clarity Standard)
 * Strictly respects the section ceiling so the sanctuary aesthetic breathes cleanly.
 */
function HomePageView({
  products,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onToggleWishlist,
}: {
  products: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string) => void;
}) {
  return (
    <>
      {/* Section 1: Architectural Split Hero */}
      <section className="border-b border-[#DFD6C7] bg-[#F3ECE1]">
        <div className="mx-auto max-w-7xl grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center px-6 py-14 sm:px-10 lg:px-12 lg:py-20">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#9A6B2F]">
              Contemporary Indian Sacred Craft
            </p>
            <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-[54px] font-semibold leading-[1.08] tracking-tight text-[#1C1714]">
              Objects of quiet devotion, shaped for daily ritual.
            </h1>
            <p className="mt-5 text-sm sm:text-[15px] leading-relaxed text-[#5A4F47] max-w-lg">
              Hand-cast solid brass, knotted natural Rudraksha malas, and ceremonial altar vessels presented with transparent specifications and tax-inclusive INR pricing.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Button variant="primary" size="lg" onClick={() => onNavigate('/shop')}>
                <span>Explore the Collection</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => onNavigate('/product/hand-cast-sandhya-brass-diya')}
              >
                Inspect Sandhya Diya
              </Button>
            </div>
          </div>

          <div className="lg:col-span-6 relative bg-[#E6DDD0] aspect-[16/10] lg:aspect-auto lg:min-h-[520px] overflow-hidden">
            <img
              src={HERO_EDITORIAL_IMAGE}
              alt="Handcrafted solid brass diya resting on warm travertine sandstone beside handloom cotton cloth and fresh marigolds"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Section 2: Featured Sacred Craft Grid (4 Uniform 4:3 Cards) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-16 sm:pt-20">
        <SectionHeader
          eyebrow="Foundational Seed Families"
          title="Prepared for Home Sanctums & Gifting"
          description="Four active craft families with exact box contents, physical dimensions, and honest stock availability. Conceptual placeholder pricing shown for Stage 2A review."
          action={
            <Button variant="secondary" onClick={() => onNavigate('/shop')}>
              <span>View Full Catalogue</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          }
        />

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-7">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isWishlisted={wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)}
              onOpen={() => onNavigate(`/product/${product.slug}`)}
              onQuickAdd={() => onQuickAdd(product)}
              onToggleWishlist={() => onToggleWishlist(product.slug)}
            />
          ))}
        </div>
      </section>

      {/* Section 3: Craftsmanship, Packaging & Honest Dispatch Standards */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-20">
        <div className="border border-[#DFD6C7] bg-white grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#DFD6C7]">
          <div className="p-8 space-y-3">
            <Ruler className="h-5 w-5 text-[#9A6B2F]" />
            <h3 className="font-display text-2xl font-semibold text-[#1C1714]">
              Honest Scale &amp; Box Clarity
            </h3>
            <p className="text-sm leading-relaxed text-[#5A4F47]">
              Every product page states exact millimeter dimensions, gram weight, Legal Metrology disclosures, and every piece included in the box—never exaggerated claims.
            </p>
          </div>

          <div className="p-8 space-y-3">
            <Package className="h-5 w-5 text-[#9A6B2F]" />
            <h3 className="font-display text-2xl font-semibold text-[#1C1714]">
              Protective Gifting &amp; Care
            </h3>
            <p className="text-sm leading-relaxed text-[#5A4F47]">
              Solid brass and natural seed beads ship in double-walled kraft protection with care notes. Gift orders include price-free editorial packing slips.
            </p>
          </div>

          <div className="p-8 space-y-3">
            <ShieldCheck className="h-5 w-5 text-[#9A6B2F]" />
            <h3 className="font-display text-2xl font-semibold text-[#1C1714]">
              Mon–Sat Dispatch Honesty
            </h3>
            <p className="text-sm leading-relaxed text-[#5A4F47]">
              Working-day dispatch estimates respect Sundays, Indian holidays, and our 2:00 PM IST cutoff. Backorders allocate strictly in FIFO order when artisan batches arrive.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

function ProductCard({
  product,
  isWishlisted,
  onOpen,
  onQuickAdd,
  onToggleWishlist,
}: {
  product: SeedProduct;
  isWishlisted: boolean;
  onOpen: () => void;
  onQuickAdd: () => void;
  onToggleWishlist: () => void;
}) {
  const defaultVariant = product.variants[0];
  const isBackorder = defaultVariant.stockState === 'backorderable';

  return (
    <article className="group relative flex flex-col border border-[#DFD6C7] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#9A6B2F]">
      <div className="relative">
        <button
          type="button"
          onClick={onOpen}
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
          aria-label={isWishlisted ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
          onClick={onToggleWishlist}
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
          onClick={onOpen}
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
            onClick={onQuickAdd}
            className="text-xs font-semibold uppercase tracking-[0.12em] text-[#7C2D12] hover:underline cursor-pointer"
          >
            + Add
          </button>
        </div>
      </div>
    </article>
  );
}

function ShopCatalogView({
  categories,
  allProducts,
  selectedCategory,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onAddBundleToBag,
  onToggleWishlist,
}: {
  categories: Array<{ id: string; slug: string; name: string; description: string }>;
  allProducts: SeedProduct[];
  selectedCategory?: string;
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct) => void;
  onAddBundleToBag: (bundleId: string) => void;
  onToggleWishlist: (productIdOrSlug: string) => void;
}) {
  const products = useMemo(
    () =>
      selectedCategory
        ? allProducts.filter((p) => p.categorySlug === selectedCategory)
        : allProducts,
    [allProducts, selectedCategory],
  );
  const [bundles, setBundles] = useState<CatalogBundle[]>([]);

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

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-12 space-y-12">
      <div className="space-y-8">
        <SectionHeader
          eyebrow="CHINTAMANI Catalogue"
          title={
            selectedCategory
              ? categories.find((c) => c.slug === selectedCategory)?.name ?? 'Sacred Craft'
              : 'All Sacred Craft'
          }
          description="Filter across our four active devotional product families. Draft categories remain hidden until owner publication."
        />

        {/* Architectural Hairline Filter Bar (Zero Pill Spam) */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#DFD6C7] pb-4" role="tablist" aria-label="Filter by category">
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className={`px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.12em] border transition-colors cursor-pointer ${
              !selectedCategory
                ? 'border-[#7C2D12] bg-[#7C2D12] text-white'
                : 'border-[#DFD6C7] bg-white text-[#3E352F] hover:border-[#9A6B2F]'
            }`}
          >
            All ({allProducts.length})
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate(`/shop?category=${cat.slug}`)}
                className={`px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.12em] border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#7C2D12] bg-[#7C2D12] text-white'
                    : 'border-[#DFD6C7] bg-white text-[#3E352F] hover:border-[#9A6B2F]'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-7">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isWishlisted={wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)}
              onOpen={() => onNavigate(`/product/${product.slug}`)}
              onQuickAdd={() => onQuickAdd(product)}
              onToggleWishlist={() => onToggleWishlist(product.slug)}
            />
          ))}
        </div>
      </div>

      {/* Live Curated Ritual Sets & Bundles (API-backed from /api/v1/catalog/bundles) */}
      {!selectedCategory && bundles.length > 0 && (
        <section className="border-t border-[#DFD6C7] pt-10 space-y-6">
          <SectionHeader
            eyebrow="Curated Ritual Sets"
            title="Fixed & Custom Puja Bundles"
            description="Every ritual bundle maps directly to live component SKUs so inventory and dispatch dates remain accurate."
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {bundles.map((bundle) => (
              <article
                key={bundle.id}
                className="border border-[#DFD6C7] bg-white p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#9A6B2F]">
                      {bundle.bundleType === 'fixed' ? 'Fixed Set' : 'Custom Blessing Kit'}
                    </span>
                    {bundle.savingsMinor > 0 && (
                      <span className="text-xs font-medium text-[#2D5A3D]">
                        Save {formatInrMinor(bundle.savingsMinor)}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#1C1714]">
                    {bundle.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#5A4F47]">{bundle.subtitle}</p>
                  <ul className="pt-2 space-y-1.5 border-t border-[#E6DDD0]">
                    {bundle.components.map((comp) => (
                      <li key={comp.sellableUnitId} className="flex items-center gap-2 text-xs text-[#3E352F]">
                        <Package className="h-3.5 w-3.5 text-[#9A6B2F] shrink-0" />
                        <span>
                          {comp.quantity}× {comp.titleSnapshot}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-between border-t border-[#E6DDD0] pt-4 gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <PriceDisplay minorPaise={bundle.priceMinor} />
                    <span className="font-mono text-xs text-[#786B60] line-through">
                      {formatInrMinor(bundle.compareAtMinor)}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onAddBundleToBag(bundle.id)}
                  >
                    + Add Ritual Set
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * Contiguous Purchase Module PDP (Sticky 4:3 Gallery Left + Sticky Purchase Module Right)
 * Incorporates Blueprint v3.3 clarity blocks: What's in the Box, Scale/Weight, Packaging & Care, Legal Metrology.
 */
function mapCatalogProductToSeed(p: CatalogProduct): SeedProduct {
  const lowestMrp = p.variants.reduce(
    (min, v) => (v.mrpMinor < min ? v.mrpMinor : min),
    p.variants[0]?.mrpMinor ?? 0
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
      ? 'Ships Mon–Sat from India (backorder variants hold full order until restock).'
      : 'Dispatches Mon–Sat before 2:00 PM IST from our India sanctuary.',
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

function ProductDetailView({
  slug,
  authToken,
  wishlistKeys,
  onOpenAuthModal,
  onNavigate,
  onAddToBag,
  onToggleWishlist,
}: {
  slug: string;
  authToken: string | null;
  wishlistKeys: Set<string>;
  onOpenAuthModal: () => void;
  onNavigate: (path: string) => void;
  onAddToBag: (product: SeedProduct, variant: SeedVariant, quantity: number) => void;
  onToggleWishlist: (productIdOrSlug: string) => void;
}) {
  const staticProduct = useMemo(() => findPublicProductBySlug(slug), [slug]);
  const [liveProduct, setLiveProduct] = useState<SeedProduct | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);

  useEffect(() => {
    if (staticProduct) {
      setLiveProduct(null);
      setLoadingLive(false);
      return;
    }
    let active = true;
    setLoadingLive(true);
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

  const product = staticProduct ?? liveProduct;
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product?.variants[0]?.id ?? '',
  );
  const [quantity, setQuantity] = useState(1);
  const [pinInput, setPinInput] = useState('');
  const [pinCheckBusy, setPinCheckBusy] = useState(false);
  const [pinCheckError, setPinCheckError] = useState<string | null>(null);
  const [pinResult, setPinResult] = useState<ServiceabilityResultDto | null>(null);

  if (loadingLive && !product) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-20 text-center text-sm text-[#5A4F47]">
        Loading craft details...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#1C1714]">Item not found</h1>
        <p className="text-sm text-[#5A4F47]">
          This product is unavailable or remains in draft review.
        </p>
        <Button variant="primary" onClick={() => onNavigate('/shop')}>
          Return to Catalogue
        </Button>
      </div>
    );
  }

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];
  const isBackorder = activeVariant.stockState === 'backorderable';

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8">
      <button
        type="button"
        onClick={() => onNavigate('/shop')}
        className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#5A4F47] hover:text-[#7C2D12] cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to {product.categoryName}
      </button>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Sticky Gallery Column */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-4">
          <div className="aspect-[4/3] w-full border border-[#DFD6C7] bg-[#F3ECE1] overflow-hidden">
            <img
              src={product.image}
              alt={product.imageAlt}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="grid grid-cols-3 border border-[#DFD6C7] bg-white divide-x divide-[#DFD6C7] text-center">
            <div className="p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Weight
              </p>
              <p className="mt-1 font-mono tabular-nums text-sm font-medium text-[#1C1714]">
                {activeVariant.weightGrams} g
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                SKU
              </p>
              <p className="mt-1 font-mono text-xs font-medium text-[#1C1714] truncate">
                {activeVariant.sku}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Budget Band
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs font-medium text-[#1C1714]">
                {product.budgetBand}
              </p>
            </div>
          </div>
        </div>

        {/* Contiguous Purchase Module */}
        <div className="lg:col-span-5 space-y-6">
          <div className="border border-[#DFD6C7] bg-white p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
                {product.categoryName}
              </span>
              <StatusIndicator
                tone={isBackorder ? 'warning' : 'nominal'}
                label={
                  isBackorder
                    ? 'Prepaid Backorder Open'
                    : `In Stock · ${activeVariant.availableQty} Available`
                }
              />
            </div>

            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight text-[#1C1714]">
                {product.title}
              </h1>
              <p className="mt-2 text-sm text-[#5A4F47]">{product.subtitle}</p>
            </div>

            <div className="border-y border-[#E6DDD0] py-4">
              <PriceDisplay minorPaise={activeVariant.mrpMinor} showTaxNote size="lg" />
              <p className="mt-1.5 text-xs text-[#5A4F47]">{product.dispatchNote}</p>
            </div>

            {/* Variant Selector */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#3E352F]">
                Select Specification
              </p>
              <div className="grid grid-cols-1 gap-2">
                {product.variants.map((variant) => {
                  const selected = variant.id === activeVariant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`flex items-center justify-between border px-4 py-3 text-left text-sm transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#1C1714]'
                          : 'border-[#DFD6C7] bg-white text-[#3E352F] hover:border-[#9A6B2F]'
                      }`}
                    >
                      <span className="font-medium">{variant.label}</span>
                      <span className="font-mono tabular-nums text-xs font-medium">
                        {formatInrMinor(variant.mrpMinor)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantity + Primary CTA */}
            <div className="flex items-stretch gap-3 pt-1">
              <div className="inline-flex items-center border border-[#DFD6C7] bg-[#FAF7F2]">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 py-3 text-[#3E352F] hover:text-[#1C1714] cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="px-3 font-mono tabular-nums text-sm text-[#1C1714]">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                  className="px-3 py-3 text-[#3E352F] hover:text-[#1C1714] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <Button
                variant="primary"
                size="lg"
                className="flex-1"
                onClick={() => onAddToBag(product, activeVariant, quantity)}
              >
                {isBackorder ? 'Add Prepaid Backorder to Bag' : 'Add to Shopping Bag'}
              </Button>

              <button
                type="button"
                aria-label={
                  wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)
                    ? `Remove ${product.title} from wishlist`
                    : `Save ${product.title} to wishlist`
                }
                onClick={() => onToggleWishlist(product.slug)}
                className={`inline-flex items-center justify-center border px-3.5 transition-colors cursor-pointer ${
                  wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)
                    ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#7C2D12]'
                    : 'border-[#DFD6C7] bg-white text-[#5A4F47] hover:border-[#7C2D12] hover:text-[#7C2D12]'
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${
                    wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)
                      ? 'fill-[#7C2D12]'
                      : ''
                  }`}
                />
              </button>
            </div>

            {/* Stage 6 — India Post PIN Serviceability & Mon–Sat Dispatch Estimator */}
            <div className="border-t border-[#E6DDD0] pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#3E352F]">
                  <MapPin className="h-3.5 w-3.5 text-[#9A6B2F]" />
                  <span>Check Delivery &amp; Dispatch Date</span>
                </p>
                <span className="font-mono text-[10px] text-[#5A4F47]">Mon–Sat · 2 PM IST</span>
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
                        : 'Please enter a valid 6-digit Indian PIN code.',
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
                  className="flex-1 rounded-[2px] border border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2 font-mono text-xs text-[#1C1714] placeholder:font-sans placeholder:text-[#786B60] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                />
                <Button type="submit" variant="secondary" size="sm" disabled={pinCheckBusy}>
                  {pinCheckBusy ? 'Checking...' : 'Check'}
                </Button>
              </form>

              {pinCheckError && (
                <p className="text-xs text-[#991B1B]">{pinCheckError}</p>
              )}

              {pinResult && (
                <div className="border border-[#E6DDD0] bg-[#FAF7F2] p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#1C1714]">
                        {pinResult.pin.city}, {pinResult.pin.stateName} ({pinResult.pin.pinCode})
                      </p>
                      <p className="text-[11px] text-[#5A4F47]">
                        {pinResult.pin.officeName} &middot;{' '}
                        {pinResult.shippingFeeMinor === 0
                          ? 'Complimentary Pan-India Shipping'
                          : `Shipping ${formatInrMinor(pinResult.shippingFeeMinor)} (Free above ${formatInrMinor(pinResult.freeShippingThresholdMinor)})`}
                      </p>
                    </div>
                    <StatusIndicator
                      tone={pinResult.serviceable ? 'nominal' : 'alert'}
                      label={pinResult.serviceable ? 'Serviceable' : 'Unavailable'}
                    />
                  </div>

                  {pinResult.serviceable ? (
                    <div className="border-t border-[#E6DDD0] pt-2 space-y-1 text-[#3E352F]">
                      <p className="flex items-center gap-1.5">
                        <Truck className="h-3.5 w-3.5 text-[#7C2D12] shrink-0" />
                        <span>
                          Est. Dispatch:{' '}
                          <strong className="font-mono text-[#1C1714]">
                            {formatIstShortDate(pinResult.dispatch.estimatedDispatchDateIst)}
                          </strong>{' '}
                          &middot; Delivery:{' '}
                          <strong className="font-mono text-[#1C1714]">
                            {formatIstShortDate(pinResult.estimatedDeliveryStartIst)} –{' '}
                            {formatIstShortDate(pinResult.estimatedDeliveryEndIst)}
                          </strong>
                        </span>
                      </p>
                      <p className="text-[11px] text-[#5A4F47]">
                        Prepaid UPI / Cards: <strong className="text-[#2D5A3D]">Available</strong>{' '}
                        &middot; COD:{' '}
                        {pinResult.codAvailable ? (
                          <strong className="text-[#2D5A3D]">
                            Available (+{formatInrMinor(pinResult.codFeeMinor)})
                          </strong>
                        ) : (
                          <strong className="text-[#B45309]">Prepaid Only</strong>
                        )}
                      </p>
                      {pinResult.codBlockedMessage && (
                        <p className="text-[11px] text-[#B45309]">{pinResult.codBlockedMessage}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#991B1B]">
                      {pinResult.unserviceableReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5A4F47] pt-1">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-[#9A6B2F]" />
                Occasions: {product.occasionTags.join(' · ')}
              </span>
            </div>
          </div>

          {/* Structured PDP Clarity Blocks (Blueprint v3.3) */}
          <div className="border border-[#DFD6C7] bg-white divide-y divide-[#E6DDD0]">
            <div className="p-5 space-y-2.5">
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                What&rsquo;s in the Box
              </h2>
              <ul className="space-y-1.5 text-sm text-[#3E352F]">
                {product.whatsInTheBox.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <span className="text-[#9A6B2F]">&mdash;</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-5 space-y-2">
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                Scale, Dimensions &amp; Weight
              </h2>
              <p className="text-sm text-[#3E352F]">
                Dimensions: <span className="font-mono text-xs text-[#1C1714]">{activeVariant.dimensionsMm}</span>
              </p>
              <p className="text-sm text-[#3E352F]">
                Approximate Weight: <span className="font-mono tabular-nums text-xs text-[#1C1714]">{activeVariant.weightGrams} grams</span>
              </p>
            </div>

            <div className="p-5 space-y-2.5">
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                Packaging &amp; Care
              </h2>
              <ul className="space-y-1.5 text-sm text-[#3E352F]">
                {product.packagingAndCare.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <span className="text-[#9A6B2F]">&mdash;</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-5 space-y-1.5 bg-[#FAF7F2]">
              <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#5A4F47]">
                Legal Metrology Disclosure
              </h2>
              <p className="text-xs text-[#3E352F]">
                <strong>Net Quantity:</strong> {product.legalMetrology.netQuantity}
              </p>
              <p className="text-xs text-[#3E352F]">
                <strong>Country of Origin:</strong> {product.legalMetrology.countryOfOrigin}
              </p>
              <p className="text-xs text-[#5A4F47]">{product.legalMetrology.packerNote}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Stage 9 — Verified-Purchase Patron Reviews (Zero Synthetic Ratings) */}
      <ProductReviewsSection
        productSlug={product.slug}
        productTitle={product.title}
        authToken={authToken}
        onOpenAuthModal={onOpenAuthModal}
      />
    </div>
  );
}
