/**
 * Pure scroll-choreography & typographic sizing calculations for the Didone editorial landing page.
 * Kept DOM-free so every math invariant is unit-tested cleanly via node:test.
 */

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Compute normalized progress [0, 1] through a tall pinned sticky stage.
 * stageTop is element.getBoundingClientRect().top in viewport pixels.
 * When stageTop === 0, progress is 0; when stageTop === -(stageHeight - viewportHeight), progress is 1.
 */
export function computeStageProgress(
  stageTop: number,
  stageHeight: number,
  viewportHeight: number,
): number {
  const travel = stageHeight - viewportHeight;
  if (travel <= 0) return 0;
  return clamp01(-stageTop / travel);
}

/**
 * Compute overall document scroll progress [0, 1] for the hairline pink progress rail.
 */
export function computeScrollProgress(
  scrollY: number,
  documentHeight: number,
  viewportHeight: number,
): number {
  const maxScroll = documentHeight - viewportHeight;
  if (maxScroll <= 0) return 0;
  return clamp01(scrollY / maxScroll);
}

/**
 * Compute cumulative active composition row index [0 .. rowCount - 1] from stage progress.
 * Uses floor(p * rowCount) clamped so rows light cumulatively across the 360svh stage.
 */
export function computeActiveCompositionRow(progress: number, rowCount = 4): number {
  if (rowCount <= 1) return 0;
  const p = clamp01(progress);
  return Math.min(rowCount - 1, Math.floor(p * rowCount));
}

/**
 * Character-count aware poster wordmark formula for sculpted Cormorant Garamond (~0.55em advance).
 * Prevents clipping inside overflow:hidden sticky pins across both desktop and narrow mobile viewports.
 */
export function computeWordmarkFontSize(charCount: number): string {
  const safeChars = Math.max(1, Math.floor(charCount));
  return `min(clamp(3.5rem, 34vw, 20rem), calc(88vw / (${safeChars} * 0.55)))`;
}

/**
 * Stage 2 bottom-left caption opacity: stays completely hidden (0) until the bottom-up
 * reveal passes 45% (p > 0.45), then eases in smoothly across the next 28% of travel.
 */
export function computeRevealCaptionOpacity(progress: number): number {
  const p = clamp01(progress);
  if (p <= 0.45) return 0;
  return clamp01((p - 0.45) / 0.28);
}

/**
 * Stage 2 difference-blended headline opacity: holds full visibility while the image climbs
 * across it, then fades out cleanly as the reveal completes (0.62 -> 0.94).
 */
export function computeRevealHeadlineOpacity(progress: number): number {
  const p = clamp01(progress);
  if (p <= 0.62) return 1;
  return clamp01((0.94 - p) / 0.32);
}

export interface WordDelayToken {
  word: string;
  index: number;
  delayMs: number;
}

/**
 * Split copy into per-word tokens with a 38ms incremental stagger for individual span animation.
 */
export function splitWordsWithDelays(
  text: string,
  baseDelayMs = 0,
  stepMs = 38,
): WordDelayToken[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.map((word, index) => ({
    word,
    index,
    delayMs: baseDelayMs + index * stepMs,
  }));
}

/**
 * Compute horizontal translateX in pixels for a sticky scroll-scrubbed product runway.
 * Returns 0 when the track fits inside the viewport, otherwise maps progress [0, 1] -> [0, -(trackWidth - viewportWidth)].
 */
export function computeHorizontalTrackOffset(
  progress: number,
  trackWidth: number,
  viewportWidth: number,
): number {
  const overflow = trackWidth - viewportWidth;
  if (!Number.isFinite(overflow) || overflow <= 0) return 0;
  const offset = -clamp01(progress) * overflow;
  return offset === 0 ? 0 : offset;
}

/**
 * Compute signed distance of a card from the active focal point along the runway [-1.5, 1.5].
 * Drives Codrops-style inner counter-parallax on product photography and focal scale emphasis.
 */
export function computeCardParallaxOffset(
  cardIndex: number,
  totalCards: number,
  progress: number,
): number {
  if (totalCards <= 1) return 0;
  const activeFloat = clamp01(progress) * (totalCards - 1);
  const delta = cardIndex - activeFloat;
  return Math.max(-1.5, Math.min(1.5, delta));
}

/**
 * Compute the vertical scrollY coordinate that centers a given card index inside a sticky horizontal runway.
 */
export function computeScrollTargetForCard(
  stageTopDocY: number,
  stageHeight: number,
  viewportHeight: number,
  cardIndex: number,
  totalCards: number,
): number {
  const travel = Math.max(0, stageHeight - viewportHeight);
  if (totalCards <= 1 || travel <= 0) return Math.round(stageTopDocY);
  const ratio = clamp01(cardIndex / (totalCards - 1));
  return Math.round(stageTopDocY + travel * ratio);
}

export interface ShowcaseEditionCandidate {
  id: string;
  slug: string;
  categorySlug: string;
  image: string;
}

export const SHOWCASE_SPOTLIGHT_SLUGS: readonly string[] = [
  'fluted-hammered-antique-brass-urli',
  'mysore-sandalwood-108-japa-mala',
  'hand-hammered-pure-copper-kalash-achamani',
  'cast-brass-lotus-finial-temple-ghanti',
  'perforated-brass-loban-dhoop-burner',
  'kuthu-vilakku-standing-brass-deepam',
  'etched-pure-copper-sri-yantra-altar-plate',
  'hand-cast-sandhya-brass-diya',
];

/**
 * Curate a concise, visually distinct slice of editions for the homepage GSAP split-stage showcase.
 * - When `selectedCategory === 'all'`, prioritizes signature spotlight editions across all categories
 *   and caps at `allLimit` (default 8) with strictly unique images.
 * - When filtered by a specific category, returns up to `categoryLimit` (default 6) unique-image items.
 */
export function selectShowcaseEditions<T extends ShowcaseEditionCandidate>(
  products: readonly T[],
  selectedCategory: string,
  allLimit = 8,
  categoryLimit = 6,
): T[] {
  if (selectedCategory !== 'all') {
    const inCat = products.filter((p) => p.categorySlug === selectedCategory);
    const unique: T[] = [];
    const seenImgs = new Set<string>();
    for (const item of inCat) {
      if (!seenImgs.has(item.image)) {
        unique.push(item);
        seenImgs.add(item.image);
      }
      if (unique.length >= categoryLimit) break;
    }
    return unique.length > 0 ? unique : inCat.slice(0, categoryLimit);
  }

  if (products.length <= allLimit) {
    return [...products];
  }

  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const curated: T[] = [];
  const usedIds = new Set<string>();
  const usedImgs = new Set<string>();

  for (const slug of SHOWCASE_SPOTLIGHT_SLUGS) {
    const match = bySlug.get(slug);
    if (match && !usedIds.has(match.id) && !usedImgs.has(match.image)) {
      curated.push(match);
      usedIds.add(match.id);
      usedImgs.add(match.image);
    }
    if (curated.length >= allLimit) break;
  }

  if (curated.length < allLimit) {
    for (const item of products) {
      if (!usedIds.has(item.id) && !usedImgs.has(item.image)) {
        curated.push(item);
        usedIds.add(item.id);
        usedImgs.add(item.image);
      }
      if (curated.length >= allLimit) break;
    }
  }

  return curated;
}

export type ShopSortOption = 'featured' | 'price_asc' | 'price_desc' | 'weight_desc';

export interface ShopFilterableProduct {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  categorySlug: string;
  categoryName: string;
  materialSummary: string;
  occasionTags: string[];
  variants: Array<{
    mrpMinor: number;
    weightGrams: number;
    stockState: string;
  }>;
}

export interface ShopFilterQuery {
  category: string;
  searchQuery: string;
  inStockOnly: boolean;
  sortBy: ShopSortOption;
}

/**
 * Deterministic filter and sort pipeline for the /shop editorial archive.
 * Supports category filtering, full-text matching across title/subtitle/material/occasions,
 * in-stock filtering, and featured/price/gram-weight ordering without mutating input.
 */
export function filterAndSortShopProducts<T extends ShopFilterableProduct>(
  products: readonly T[],
  query: ShopFilterQuery,
): T[] {
  const normalizedSearch = query.searchQuery.trim().toLowerCase();

  const filtered = products.filter((product) => {
    if (query.category !== 'all' && product.categorySlug !== query.category) {
      return false;
    }
    if (query.inStockOnly && !product.variants.some((v) => v.stockState === 'in_stock')) {
      return false;
    }
    if (normalizedSearch) {
      const haystack =
        `${product.title} ${product.subtitle} ${product.categoryName} ${product.materialSummary} ${product.occasionTags.join(' ')}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) {
        return false;
      }
    }
    return true;
  });

  if (query.sortBy === 'price_asc') {
    return [...filtered].sort(
      (a, b) => (a.variants[0]?.mrpMinor ?? 0) - (b.variants[0]?.mrpMinor ?? 0),
    );
  }
  if (query.sortBy === 'price_desc') {
    return [...filtered].sort(
      (a, b) => (b.variants[0]?.mrpMinor ?? 0) - (a.variants[0]?.mrpMinor ?? 0),
    );
  }
  if (query.sortBy === 'weight_desc') {
    return [...filtered].sort(
      (a, b) => (b.variants[0]?.weightGrams ?? 0) - (a.variants[0]?.weightGrams ?? 0),
    );
  }
  return filtered;
}

export type ShopDensityMode = 'editorial' | 'compact';

export interface LookbookPlateLayout {
  colSpanClass: string;
  aspectClass: string;
  offsetClass: string;
  isFeatured: boolean;
}

/**
 * Computes the 12-column architectural lookbook geometry for a product plate.
 * - `editorial`: Repeating 7-item magazine cadence (7+5 wide/offset pair -> 4+4+4 triptych -> 5+7 offset/wide pair)
 *   so every row sums cleanly to 12 columns on desktop with deliberate asymmetric visual rhythm.
 * - `compact`: Uniform 4-column exhibition wall (3 cols each on 12-col grid) for rapid side-by-side comparison.
 */
export function getLookbookPlateLayout(
  index: number,
  density: ShopDensityMode,
): LookbookPlateLayout {
  if (density === 'compact') {
    return {
      colSpanClass: 'sm:col-span-6 lg:col-span-3',
      aspectClass: 'aspect-[4/3]',
      offsetClass: '',
      isFeatured: false,
    };
  }

  const slot = Math.abs(Math.floor(index)) % 7;

  switch (slot) {
    case 0:
      return {
        colSpanClass: 'sm:col-span-12 lg:col-span-7',
        aspectClass: 'aspect-[16/10]',
        offsetClass: '',
        isFeatured: true,
      };
    case 1:
      return {
        colSpanClass: 'sm:col-span-12 lg:col-span-5',
        aspectClass: 'aspect-[4/3]',
        offsetClass: 'lg:mt-14',
        isFeatured: false,
      };
    case 2:
    case 3:
    case 4:
      return {
        colSpanClass: 'sm:col-span-6 lg:col-span-4',
        aspectClass: 'aspect-[4/3]',
        offsetClass: slot === 3 ? 'lg:mt-8' : '',
        isFeatured: false,
      };
    case 5:
      return {
        colSpanClass: 'sm:col-span-12 lg:col-span-5',
        aspectClass: 'aspect-[4/3]',
        offsetClass: 'lg:mt-14',
        isFeatured: false,
      };
    case 6:
    default:
      return {
        colSpanClass: 'sm:col-span-12 lg:col-span-7',
        aspectClass: 'aspect-[16/10]',
        offsetClass: '',
        isFeatured: true,
      };
  }
}

