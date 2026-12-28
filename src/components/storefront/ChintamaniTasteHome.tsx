import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Plus } from 'lucide-react';
import hvAltarPlate from '../../assets/images/hv_altar_plate.jpg';
import auPlate04Weigh from '../../assets/images/au_plate_04_weigh.jpg';
import royalElephantDiya from '../../assets/images/item_royal_elephant_diya.jpg';
import {
  CURATED_COLLECTIONS_SEED,
  PUBLISHED_JOURNAL_SEED,
} from '../../data/editorial-collections-journal.ts';
import type { SeedProduct, SeedVariant } from '../../data/seed-catalog-preview.ts';
import { resolveCatalogImage } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import {
  PictureDevelopsFrame,
  WordHighlightSection,
} from '../taste/TasteMoments.tsx';
import {
  EditorialImage,
  StorefrontProductCard,
  formatWeightGrams,
} from './StorefrontMotifs.tsx';

export interface ChintamaniTasteHomeProps {
  categories: Array<{ id: string; slug: string; name: string; description: string }>;
  products: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct, variant?: SeedVariant) => void;
  onQuickView: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
}

const COLLECTION_PREVIEW_IMAGE: Record<string, string> = {
  'daily-sandhya-essentials': 'hv-altar-plate',
  'temple-fauna-and-heritage-motifs': 'royal-elephant-diya',
  'griha-pravesh-and-gifting': 'puja-thali-classic',
  'japa-and-meditation': 'mysore-sandalwood-mala',
  'pure-copper-and-sacred-geometry': 'copper-sri-yantra',
  'deepawali-and-evening-light': 'brass-kuber-deepam',
};

/**
 * Completely new Chintamani Flagship Landing Page (`/`).
 * Quiet museum-grade editorial cadence in Playfair Display + Outfit + tabular IBM Plex Mono:
 * 1. Asymmetric Sunlit Hero (#FAF4EC) featuring the Royal Brass Elephant Diya
 * 2. Warm Sand Signature Spotlight (#F2E6D3) with inline variant picker & add-to-bag
 * 3. Interactive Four-Workshop Material Explorer (#FAF4EC)
 * 4. Curated Signature Quartet (#FFFDF9) — one standout from each craft family
 * 5. Scroll-Illuminated Foundry Manifesto (#211811) using WordHighlightSection
 * 6. Interactive Six-Collection Editorial Ledger (#FAF4EC) with live preview plate
 * 7. Journal Field Notes Asymmetric Spread (#F2E6D3) leading into the #211811 footer
 */
export function ChintamaniTasteHome({
  categories,
  products,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onQuickView,
  onToggleWishlist,
}: ChintamaniTasteHomeProps) {
  const elephantDiya = useMemo(
    () => products.find((p) => p.slug === 'royal-brass-elephant-diya') ?? products[0],
    [products],
  );
  const [elephantVariantIdx, setElephantVariantIdx] = useState(0);
  const [activeCategoryIdx, setActiveCategoryIdx] = useState(0);
  const [activeCollectionIdx, setActiveCollectionIdx] = useState(0);

  const activeElephantVariant =
    elephantDiya?.variants[elephantVariantIdx] ?? elephantDiya?.variants[0];

  // Four craft workshops with real catalog counts & hero photography
  const materialTabs = useMemo(() => {
    const pickImage = (catSlug: string, fallbackSlug?: string) => {
      const match =
        (fallbackSlug ? products.find((p) => p.slug === fallbackSlug) : undefined) ??
        products.find((p) => p.categorySlug === catSlug);
      return match?.image ?? royalElephantDiya;
    };

    const metaBySlug: Record<string, { origin: string; note: string; imgSlug?: string }> = {
      'brass-diya': {
        origin: 'Moradabad & Kumbakonam',
        note: 'Thick-walled sand-cast oil lamps poured without yellow synthetic lacquer, weighted to sit steady through evening sandhya.',
        imgSlug: 'kuthu-vilakku-standing-brass-deepam',
      },
      'rudraksha-mala': {
        origin: 'Himalayan Foothills & Mysuru',
        note: 'Individually inspected five-, six-, and seven-mukhi seeds plus fragrant sandalwood and Vrindavan tulsi hand-knotted on cotton cord.',
        imgSlug: 'hand-knotted-panchmukhi-rudraksha-mala',
      },
      'puja-thali-set': {
        origin: 'Moradabad & Varanasi',
        note: 'Coordinated hammered brass thali ensembles, lotus ghantis, dhoop censers, and pure copper kalash sets sized for daily altars.',
        imgSlug: 'fluted-hammered-antique-brass-urli',
      },
      'hindu-amulets': {
        origin: 'Varanasi Metal Guilds',
        note: 'Solid copper yantra plates and antique brass kavach medallions deep-etched for honest weight and heirloom patina.',
        imgSlug: 'etched-pure-copper-sri-yantra-altar-plate',
      },
      'hindu-amulet': {
        origin: 'Varanasi Metal Guilds',
        note: 'Solid copper yantra plates and antique brass kavach medallions deep-etched for honest weight and heirloom patina.',
        imgSlug: 'etched-pure-copper-sri-yantra-altar-plate',
      },
    };

    const order = ['brass-diya', 'rudraksha-mala', 'puja-thali-set', 'hindu-amulets', 'hindu-amulet'];
    return categories
      .slice(0, 4)
      .sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug))
      .map((cat) => {
      const count = products.filter((p) => p.categorySlug === cat.slug).length;
      const meta = metaBySlug[cat.slug] ?? {
        origin: 'India Craft Guilds',
        note: cat.description,
      };
      return {
        ...cat,
        count,
        origin: meta.origin,
        note: meta.note,
        image: pickImage(cat.slug, meta.imgSlug),
      };
    });
  }, [categories, products]);

  const activeMaterial = materialTabs[activeCategoryIdx] ?? materialTabs[0];

  // Four distinct standout editions (1 per craft family, skipping Elephant Diya already featured above)
  const signatureQuartet = useMemo(() => {
    const desiredSlugs = [
      'kuthu-vilakku-standing-brass-deepam',
      'mysore-sandalwood-108-japa-mala',
      'fluted-hammered-antique-brass-urli',
      'etched-pure-copper-sri-yantra-altar-plate',
    ];
    const picked: SeedProduct[] = [];
    for (const s of desiredSlugs) {
      const found = products.find((p) => p.slug === s);
      if (found) picked.push(found);
    }
    if (picked.length < 4) {
      for (const p of products) {
        if (picked.length >= 4) break;
        if (p.slug === 'royal-brass-elephant-diya') continue;
        if (!picked.some((item) => item.id === p.id)) picked.push(p);
      }
    }
    return picked;
  }, [products]);

  const activeCollection =
    CURATED_COLLECTIONS_SEED[activeCollectionIdx] ?? CURATED_COLLECTIONS_SEED[0];

  const featuredEssay = PUBLISHED_JOURNAL_SEED[0];
  const secondaryEssays = PUBLISHED_JOURNAL_SEED.slice(1, 3);

  return (
    <div className="hm-page bg-[#FAF4EC] text-[#2A2118]">
      {/* =====================================================================
          BAND 1 — ASYMMETRIC SUNLIT EDITORIAL HERO (#FAF4EC)
          ===================================================================== */}
      <section className="hm-hero" aria-labelledby="home-hero-heading">
        <div className="wrap">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center min-h-[calc(100svh-var(--nav)-24px)] py-10 lg:py-12">
            {/* Left Typography Column */}
            <div className="lg:col-span-6 space-y-7 max-w-[540px]">
              <h1
                id="home-hero-heading"
                className="font-display text-[clamp(2.85rem,5.4vw,4.85rem)] font-normal leading-[1.03] tracking-[-0.028em] text-[#211811]"
              >
                <span className="block">Objects shaped</span>
                <span className="block">for quiet</span>
                <span className="block italic font-normal text-[#8B5E2A]">evening light</span>
              </h1>

              <p className="text-[16px] leading-[1.68] text-[#524334] max-w-[44ch]">
                Heavy sand-cast solid brass oil lamps, hand-knotted Himalayan Rudraksha malas,
                hammered puja thalis, and pure copper vessels &mdash; weighed honestly before
                dispatch across India.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/shop')}
                  className="btn btn--primary btn--lg"
                >
                  <span>Explore {products.length} works</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/product/royal-brass-elephant-diya')}
                  className="btn btn--secondary btn--lg"
                >
                  The Elephant Lamp
                </button>
              </div>
            </div>

            {/* Right Hero Studio Plate — Royal Brass Elephant Diya */}
            <div className="lg:col-span-6">
              <button
                type="button"
                onClick={() => onNavigate('/product/royal-brass-elephant-diya')}
                aria-label="Inspect Royal Brass Elephant Diya"
                className="hm-hero-plate group relative block w-full aspect-[4/4.4] lg:aspect-[4/4.5] max-h-[680px] rounded-[18px] overflow-hidden bg-[#211811] shadow-[0_28px_70px_-28px_rgba(33,24,17,0.42)] cursor-pointer text-left"
              >
                <img
                  src={royalElephantDiya}
                  alt="Royal Brass Elephant Diya lifting a lit flame on dark teak wood"
                  className="h-full w-full object-cover object-center transition-transform duration-1000 ease-out group-hover:scale-[1.035]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#19120D]/80 via-[#19120D]/28 to-transparent pointer-events-none"
                />
                <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-4">
                  <div className="space-y-0.5 text-[#F6EEE2]">
                    <p className="text-[11.5px] tracking-[0.03em] text-[#E4CFAF]">
                      Signature casting &middot; 480 g
                    </p>
                    <p className="font-display text-[22px] sm:text-[24px] font-normal leading-[1.15]">
                      Royal Brass Elephant Diya
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#FAF4EC]/92 px-3.5 py-2 font-mono tabular-nums text-[12.5px] font-medium text-[#211811] backdrop-blur-sm transition-colors group-hover:bg-[#FAF4EC]">
                    <span>₹2,199</span>
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.7} />
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BAND 2 — SIGNATURE PIECE SPOTLIGHT (#F2E6D3 WARM SAND)
          ===================================================================== */}
      {elephantDiya && activeElephantVariant && (
        <section className="bg-[#F2E6D3] border-y border-[rgba(33,24,17,0.08)] py-[clamp(64px,7.5vw,112px)]">
          <div className="wrap">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              {/* Left Paired Atmospheric Photography */}
              <div className="lg:col-span-7 grid grid-cols-12 gap-4 sm:gap-5 items-end">
                <div className="col-span-8">
                  <PictureDevelopsFrame
                    src={hvAltarPlate}
                    alt="Carved teakwood home altar pedestal bathed in quiet evening sunbeam"
                    fallbackTitle="Evening Altar Sanctuary"
                    className="aspect-[4/4.6] w-full !rounded-[16px] !border-[rgba(33,24,17,0.08)]"
                  />
                </div>
                <div className="col-span-4 space-y-3">
                  <PictureDevelopsFrame
                    src={auPlate04Weigh}
                    alt="Bench scale weighing solid cast brass foundry editions"
                    fallbackTitle="Bench Weighed Brass"
                    className="aspect-[3/4] w-full !rounded-[14px] !border-[rgba(33,24,17,0.08)]"
                  />
                  <p className="text-[12px] leading-[1.45] text-[#5C4C3D] pr-1">
                    Balanced over four planted feet before oil ever meets the lip.
                  </p>
                </div>
              </div>

              {/* Right Purchase & Story Column */}
              <div className="lg:col-span-5 space-y-6">
                <div className="space-y-2.5">
                  <p className="text-[13px] font-normal text-[#8B5E2A]">
                    The Gajadipa &middot; House icon
                  </p>
                  <h2 className="font-display text-[clamp(2rem,3.4vw,2.95rem)] font-normal leading-[1.08] tracking-[-0.02em] text-[#211811]">
                    {elephantDiya.title}
                  </h2>
                  <p className="text-[15.5px] leading-[1.68] text-[#524334]">
                    {elephantDiya.subtitle}. Chased by hand after sand casting so dark antique
                    oxidation gathers softly inside the saddle folds and ear creases.
                  </p>
                </div>

                {/* Inline Edition Selector */}
                <div className="space-y-2.5">
                  <p className="text-[12.5px] text-[#766756]">Choose casting weight</p>
                  <div className="flex flex-wrap gap-2">
                    {elephantDiya.variants.map((v, idx) => {
                      const active = idx === elephantVariantIdx;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setElephantVariantIdx(idx)}
                          className={`h-10 px-4 rounded-full text-[13px] font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#211811] border-[#211811] text-[#F6EEE2]'
                              : 'bg-[#FAF4EC] border-[rgba(33,24,17,0.16)] text-[#2A2118] hover:border-[#211811]'
                          }`}
                        >
                          {v.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-baseline gap-3 pt-1">
                  <span className="font-mono tabular-nums text-[26px] font-medium text-[#211811]">
                    {formatInrMinor(activeElephantVariant.mrpMinor)}
                  </span>
                  <span className="text-[13px] text-[#766756]">
                    MRP inclusive of all taxes &middot;{' '}
                    {formatWeightGrams(activeElephantVariant.weightGrams)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onQuickAdd(elephantDiya, activeElephantVariant)}
                    className="btn btn--primary btn--lg"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.6} />
                    <span>Add to bag</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/journal/the-elephant-lamp-and-temple-iconography')}
                    className="ts-link px-2 text-[14px] font-medium text-[#211811] hover:text-[#8B5E2A]"
                  >
                    <span>Read the casting essay</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          BAND 3 — FOUR CRAFT FAMILIES, INTERACTIVE WORKSHOP EXPLORER (#FAF4EC)
          ===================================================================== */}
      {activeMaterial && (
        <section className="py-[clamp(64px,7.5vw,112px)]" aria-labelledby="workshops-heading">
          <div className="wrap space-y-8">
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-6">
              <div className="space-y-2.5 shrink-0">
                <p className="text-[13px] font-normal text-[#8B5E2A]">Four disciplines</p>
                <h2
                  id="workshops-heading"
                  className="font-display text-[clamp(2rem,3.4vw,2.95rem)] font-normal leading-[1.08] tracking-[-0.02em] text-[#211811] whitespace-nowrap"
                >
                  Four materials, <em className="italic">four workshops</em>
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Explore craft categories"
                className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0"
              >
                {materialTabs.map((tab, idx) => {
                  const selected = idx === activeCategoryIdx;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveCategoryIdx(idx)}
                      className={`h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-[#211811] border-[#211811] text-[#F6EEE2]'
                          : 'bg-[#FFFDF9] border-[rgba(33,24,17,0.14)] text-[#524334] hover:border-[#211811] hover:text-[#211811]'
                      }`}
                    >
                      <span>{tab.name}</span>
                      <span className="font-mono text-[11px] opacity-65">{tab.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              <div className="lg:col-span-8 relative rounded-[16px] overflow-hidden bg-[#F2E6D3] aspect-[16/10] shadow-[var(--shadow-soft)]">
                {materialTabs.map((tab, idx) => {
                  const isCurrent = idx === activeCategoryIdx;
                  return (
                    <div
                      key={tab.id}
                      aria-hidden={!isCurrent}
                      className={`absolute inset-0 transition-opacity duration-300 ${
                        isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                      }`}
                    >
                      <EditorialImage
                        src={tab.image}
                        alt={tab.name}
                        fallbackTitle={tab.name}
                        loading={idx === 0 ? 'eager' : 'lazy'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-4 rounded-[16px] bg-[#FFFDF9] border border-[rgba(33,24,17,0.09)] shadow-[var(--shadow-soft)] p-7 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-[12.5px] text-[#766756]">
                    <span>{activeMaterial.origin}</span>
                    <span className="font-mono tabular-nums">
                      0{activeCategoryIdx + 1} / 0{materialTabs.length}
                    </span>
                  </div>
                  <h3 className="font-display text-[30px] font-normal leading-[1.12] tracking-[-0.015em] text-[#211811]">
                    {activeMaterial.name}
                  </h3>
                  <p className="text-[15.5px] leading-[1.68] text-[#524334]">
                    {activeMaterial.note}
                  </p>
                </div>

                <div className="pt-5 border-t border-[rgba(33,24,17,0.09)] flex items-center justify-between gap-4">
                  <span className="font-mono tabular-nums text-[13px] text-[#766756]">
                    {activeMaterial.count} editions
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/shop?category=${activeMaterial.slug}`)}
                    className="btn btn--primary btn--sm"
                  >
                    <span>Shop category</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          BAND 4 — CURATED SIGNATURE QUARTET (#FFFDF9)
          ===================================================================== */}
      <section className="bg-[#FFFDF9] border-t border-[rgba(33,24,17,0.08)] py-[clamp(64px,7.5vw,112px)]">
        <div className="wrap space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-[13px] font-normal text-[#8B5E2A]">From the archive</p>
              <h2 className="font-display text-[clamp(2rem,3.4vw,2.9rem)] font-normal leading-[1.08] tracking-[-0.02em] text-[#211811]">
                Selected foundry <em className="italic">editions</em>
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="ts-link text-[14px] font-medium text-[#211811] hover:text-[#8B5E2A] self-start sm:self-auto"
            >
              <span>Browse all {products.length} works</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10">
            {signatureQuartet.map((product) => (
              <StorefrontProductCard
                key={product.id}
                product={product}
                isWishlisted={wishlistKeys.has(product.id) || wishlistKeys.has(product.slug)}
                onOpen={() => onNavigate(`/product/${product.slug}`)}
                onQuickAdd={(variant) => onQuickAdd(product, variant)}
                onQuickView={() => onQuickView(product)}
                onToggleWishlist={() => onToggleWishlist(product.slug, product.title)}
              />
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          BAND 5 — SCROLL-ILLUMINATED FOUNDRY MANIFESTO (#211811)
          ===================================================================== */}
      <WordHighlightSection
        statement="Solid metal holds weight long after a flame goes out. We weigh every casting on a bench scale, skip synthetic yellow lacquer, and pack plastic-free in kraft cartons from Mumbai."
      />

      {/* =====================================================================
          BAND 6 — INTERACTIVE SIX-COLLECTION LEDGER (#FAF4EC)
          ===================================================================== */}
      <section className="py-[clamp(64px,7.5vw,112px)]" aria-labelledby="collections-ledger-heading">
        <div className="wrap space-y-10">
          <div className="space-y-2 max-w-xl">
            <p className="text-[13px] font-normal text-[#8B5E2A]">Six curated edits</p>
            <h2
              id="collections-ledger-heading"
              className="font-display text-[clamp(2rem,3.4vw,2.95rem)] font-normal leading-[1.08] tracking-[-0.02em] text-[#211811]"
            >
              Browse by <em className="italic">ritual collection</em>
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Hairline Editorial Index Rows */}
            <div className="lg:col-span-7 border-t border-[rgba(33,24,17,0.14)]">
              {CURATED_COLLECTIONS_SEED.map((col, idx) => {
                const active = idx === activeCollectionIdx;
                return (
                  <button
                    key={col.id}
                    type="button"
                    data-active={active ? 'true' : 'false'}
                    onMouseEnter={() => setActiveCollectionIdx(idx)}
                    onFocus={() => setActiveCollectionIdx(idx)}
                    onClick={() => onNavigate(`/collections/${col.slug}`)}
                    className={`w-full py-5 sm:py-6 border-b border-[rgba(33,24,17,0.12)] flex items-baseline justify-between gap-4 text-left transition-colors duration-200 cursor-pointer group ${
                      active ? 'text-[#211811]' : 'text-[#766756] hover:text-[#211811]'
                    }`}
                  >
                    <div className="flex items-baseline gap-4 min-w-0">
                      <span className="font-mono text-[12px] tabular-nums text-[#8B5E2A] shrink-0">
                        0{idx + 1}
                      </span>
                      <div className="space-y-1 min-w-0">
                        <p
                          className={`font-display text-[22px] sm:text-[26px] leading-[1.16] tracking-[-0.015em] ${
                            active ? 'font-medium text-[#211811]' : 'font-normal'
                          }`}
                        >
                          {col.title}
                        </p>
                        {active && (
                          <p className="text-[13.5px] leading-[1.55] text-[#5C4C3D] line-clamp-2 max-w-[46ch]">
                            {col.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-[12px] tabular-nums text-[#766756]">
                        {col.productSlugs.length}
                      </span>
                      <ArrowUpRight
                        className={`h-4 w-4 transition-opacity duration-200 ${
                          active ? 'text-[#8B5E2A] opacity-100' : 'opacity-0'
                        }`}
                        strokeWidth={1.6}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Preview Plate */}
            <div className="lg:col-span-5 lg:sticky lg:top-[calc(var(--nav)+24px)]">
              <button
                type="button"
                onClick={() => onNavigate(`/collections/${activeCollection.slug}`)}
                className="group block w-full text-left space-y-4 cursor-pointer"
              >
                <div className="aspect-[4/3] w-full rounded-[16px] overflow-hidden bg-[#F2E6D3] shadow-[var(--shadow-soft)]">
                  <img
                    key={activeCollection.id}
                    src={resolveCatalogImage(
                      COLLECTION_PREVIEW_IMAGE[activeCollection.slug] ?? 'royal-elephant-diya',
                      null,
                    )}
                    alt={activeCollection.title}
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]"
                  />
                </div>
                <div className="flex items-center justify-between gap-4 px-0.5">
                  <p className="text-[13.5px] text-[#524334]">
                    {activeCollection.productSlugs.length} curated pieces
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#211811] group-hover:text-[#8B5E2A] transition-colors">
                    <span>Open collection</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BAND 7 — JOURNAL FIELD NOTES SPREAD (#F2E6D3 WARM SAND)
          ===================================================================== */}
      <section className="bg-[#F2E6D3] border-t border-[rgba(33,24,17,0.08)] py-[clamp(64px,7.5vw,112px)]">
        <div className="wrap space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-[13px] font-normal text-[#8B5E2A]">Field notes &amp; craft care</p>
              <h2 className="font-display text-[clamp(2rem,3.4vw,2.9rem)] font-normal leading-[1.08] tracking-[-0.02em] text-[#211811]">
                From the <em className="italic">Journal</em>
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/journal')}
              className="btn btn--secondary btn--sm self-start sm:self-auto"
            >
              Read all {PUBLISHED_JOURNAL_SEED.length} notes
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Lead Feature Article */}
            <article className="lg:col-span-6 group flex flex-col gap-5">
              <button
                type="button"
                onClick={() => onNavigate(`/journal/${featuredEssay.slug}`)}
                className="block aspect-[16/10] w-full rounded-[16px] overflow-hidden bg-[#211811] shadow-[var(--shadow-soft)] cursor-pointer"
              >
                <img
                  src={resolveCatalogImage(featuredEssay.coverImageKey, null)}
                  alt={featuredEssay.title}
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                />
              </button>
              <div className="space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <p className="font-mono text-[12px] text-[#766756]">
                    {featuredEssay.readingTimeMinutes} min read &middot;{' '}
                    {featuredEssay.publishedAt.slice(0, 10)}
                  </p>
                  <h3 className="font-display text-[28px] font-normal leading-[1.16] tracking-[-0.015em] text-[#211811]">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/journal/${featuredEssay.slug}`)}
                      className="text-left hover:text-[#8B5E2A] transition-colors cursor-pointer"
                    >
                      {featuredEssay.title}
                    </button>
                  </h3>
                  <p className="text-[15px] leading-[1.62] text-[#524334] line-clamp-2">
                    {featuredEssay.excerpt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(`/journal/${featuredEssay.slug}`)}
                  className="ts-link self-start pt-2 text-[14px] font-medium text-[#211811] hover:text-[#8B5E2A]"
                >
                  <span>Read essay</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                </button>
              </div>
            </article>

            {/* Two Secondary Stacked Editorial Stories */}
            <div className="lg:col-span-6 flex flex-col divide-y divide-[rgba(33,24,17,0.12)] border-y border-[rgba(33,24,17,0.12)]">
              {secondaryEssays.map((essay) => (
                <article
                  key={essay.id}
                  className="py-7 first:pt-6 last:pb-6 flex-1 grid grid-cols-12 gap-5 items-center group"
                >
                  <div className="col-span-5 sm:col-span-4">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/journal/${essay.slug}`)}
                      className="block aspect-[4/3] w-full rounded-[12px] overflow-hidden bg-[#FAF4EC] cursor-pointer"
                    >
                      <img
                        src={resolveCatalogImage(essay.coverImageKey, null)}
                        alt={essay.title}
                        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                      />
                    </button>
                  </div>
                  <div className="col-span-7 sm:col-span-8 space-y-2">
                    <p className="font-mono text-[11.5px] text-[#766756]">
                      {essay.readingTimeMinutes} min read
                    </p>
                    <h3 className="font-display text-[21px] sm:text-[23px] font-normal leading-[1.2] text-[#211811]">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/journal/${essay.slug}`)}
                        className="text-left hover:text-[#8B5E2A] transition-colors cursor-pointer"
                      >
                        {essay.title}
                      </button>
                    </h3>
                    <p className="text-[14px] leading-[1.55] text-[#5C4C3D] line-clamp-2 hidden sm:block">
                      {essay.excerpt}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
