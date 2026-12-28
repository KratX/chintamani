import heroSanctuaryImg from '../assets/images/gallery_hero_sanctuary_1796360250054.jpg';
import heroDarkRitualImg from '../assets/images/hero_dark_brass_ritual_1796378584991.jpg';
import editorialHeroMultiplyImg from '../assets/images/hero_chintamani_brass_still_life_1796533005837.jpg';
import editorialStripRevealImg from '../assets/images/editorial_strip_reveal_1796389555783.jpg';
import editorialNotesStillImg from '../assets/images/editorial_notes_still_1796389552801.jpg';
import rudrakshaMalaImg from '../assets/images/object_rudraksha_japa_mala_1796360253681.jpg';
import brassDiyaImg from '../assets/images/object_sandhya_brass_diya_1796360253927.jpg';
import pujaThaliImg from '../assets/images/object_puja_thali_ensemble_1796360254493.jpg';
import hinduAmuletImg from '../assets/images/object_copper_yantra_amulet_1796360254045.jpg';
import atelierCraftImg from '../assets/images/editorial_atelier_craft_1796360256733.jpg';
import auPlate01MetalImg from '../assets/images/au_plate_01_metal.jpg';
import auPlate02PourImg from '../assets/images/au_plate_02_pour.jpg';
import auPlate03CastImg from '../assets/images/au_plate_03_cast.jpg';
import auPlate04WeighImg from '../assets/images/au_plate_04_weigh.jpg';
import auPlate05SanctumImg from '../assets/images/au_plate_05_sanctum.jpg';
import { EXPANDED_CATALOG_SEEDS, type ExpandedSeedProduct } from './expanded-catalog-items.ts';
import { resolveCatalogImage } from '../lib/catalog-client.ts';

export type CategoryStatus = 'active' | 'draft';
export type StockState = 'in_stock' | 'backorderable' | 'out_of_stock';

export interface SeedCategory {
  id: string;
  slug: string;
  name: string;
  status: CategoryStatus;
  description: string;
}

export interface SeedVariant {
  id: string;
  sku: string;
  label: string;
  mrpMinor: number; // Integer paise, tax-inclusive MRP
  stockState: StockState;
  availableQty: number;
  weightGrams: number;
  dimensionsMm: string;
}

export interface SeedProduct {
  id: string;
  slug: string;
  categorySlug: string;
  categoryName: string;
  title: string;
  subtitle: string;
  image: string;
  imageAlt: string;
  status: 'active' | 'draft';
  isConceptualPlaceholder: true;
  occasionTags: string[];
  budgetBand: string;
  materialSummary: string;
  dispatchNote: string;
  whatsInTheBox: string[];
  packagingAndCare: string[];
  legalMetrology: {
    netQuantity: string;
    countryOfOrigin: string;
    packerNote: string;
  };
  variants: SeedVariant[];
}

export const HERO_EDITORIAL_IMAGE = heroSanctuaryImg;
export const HERO_PHOTO_DARK_IMAGE = heroDarkRitualImg;
export const EDITORIAL_HERO_MULTIPLY_IMAGE = editorialHeroMultiplyImg;
export const EDITORIAL_STRIP_REVEAL_IMAGE = editorialStripRevealImg;
export const EDITORIAL_NOTES_STILL_IMAGE = editorialNotesStillImg;
export const SANDHYA_CHAPTER_IMAGE = pujaThaliImg;
export const ATELIER_CRAFT_IMAGE = atelierCraftImg;
export const AU_PLATE_01_METAL = auPlate01MetalImg;
export const AU_PLATE_02_POUR = auPlate02PourImg;
export const AU_PLATE_03_CAST = auPlate03CastImg;
export const AU_PLATE_04_WEIGH = auPlate04WeighImg;
export const AU_PLATE_05_SANCTUM = auPlate05SanctumImg;

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    id: 'cat-rudraksha',
    slug: 'rudraksha-mala',
    name: 'Rudraksha Mala',
    status: 'active',
    description: 'Hand-knotted bead malas prepared for daily japa and quiet personal practice.',
  },
  {
    id: 'cat-brass-diya',
    slug: 'brass-diya',
    name: 'Brass Diya',
    status: 'active',
    description: 'Heavy-gauge cast brass oil lamps finished for daily home sanctum lighting.',
  },
  {
    id: 'cat-puja-thali',
    slug: 'puja-thali-set',
    name: 'Puja Thali Set',
    status: 'active',
    description: 'Coordinated hammered brass ritual vessels sized for home altars and gifting.',
  },
  {
    id: 'cat-amulets',
    slug: 'hindu-amulets',
    name: 'Hindu Amulets',
    status: 'active',
    description: 'Engraved metal pendants finished on natural braided cotton cords.',
  },
  {
    id: 'cat-decor-draft',
    slug: 'temple-home-decor',
    name: 'Temple & Home Decor',
    status: 'draft',
    description: 'Hidden draft category reserved for future owner-approved catalog expansion.',
  },
];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    id: 'prod-rudraksha-108',
    slug: 'hand-knotted-panchmukhi-rudraksha-mala',
    categorySlug: 'rudraksha-mala',
    categoryName: 'Rudraksha Mala',
    title: 'Hand-Knotted 108-Bead Rudraksha Mala',
    subtitle: 'Traditional knotted natural seed mala finished with an unbleached raw silk tassel',
    image: rudrakshaMalaImg,
    imageAlt: 'Hand-knotted 108-bead natural brown Rudraksha mala coiled on pale travertine stone',
    status: 'active',
    isConceptualPlaceholder: true,
    occasionTags: ['Daily Japa', 'Thoughtful Gifting'],
    budgetBand: '₹1,000 – ₹2,500',
    materialSummary: 'Natural Rudraksha beads hand-knotted on braided cotton cord with unbleached silk tassel.',
    dispatchNote: 'Dispatches within 2 working days (Mon–Sat, 2:00 PM IST cutoff)',
    whatsInTheBox: [
      '1 × Hand-knotted 108 + 1 sumeru bead Rudraksha mala',
      '1 × Unbleached breathable cotton storage pouch',
      '1 × Printed care & handling card',
    ],
    packagingAndCare: [
      'Packed inside a rigid recyclable kraft box with dry cotton cushioning.',
      'Remove before bathing or applying soaps/oils; wipe gently with a dry soft cloth.',
      'Store in the included breathable cotton pouch away from prolonged dampness.',
    ],
    legalMetrology: {
      netQuantity: '1 Unit (108 + 1 beads)',
      countryOfOrigin: 'India',
      packerNote: 'Packed & marketed by CHINTAMANI Craft Atelier, India',
    },
    variants: [
      {
        id: 'var-rudra-7mm',
        sku: 'CHM-RUD-108-7MM',
        label: '7 mm Bead · Standard Length',
        mrpMinor: 165000,
        stockState: 'in_stock',
        availableQty: 14,
        weightGrams: 52,
        dimensionsMm: 'Approx. 820 mm full loop (7 mm bead dia.)',
      },
      {
        id: 'var-rudra-8mm',
        sku: 'CHM-RUD-108-8MM',
        label: '8 mm Bead · Extended Length',
        mrpMinor: 195000,
        stockState: 'in_stock',
        availableQty: 8,
        weightGrams: 68,
        dimensionsMm: 'Approx. 910 mm full loop (8 mm bead dia.)',
      },
    ],
  },
  {
    id: 'prod-brass-diya',
    slug: 'cast-solid-brass-sandhya-diya',
    categorySlug: 'brass-diya',
    categoryName: 'Brass Diya',
    title: 'Cast Solid Brass Sandhya Diya',
    subtitle: 'Heavy-base hammered solid brass oil lamp for daily morning and evening lighting',
    image: brassDiyaImg,
    imageAlt: 'Heavy hand-cast solid brass Indian oil diya lamp with hammered antique patina on travertine stone',
    status: 'active',
    isConceptualPlaceholder: true,
    occasionTags: ['Daily Aarti', 'Griha Pravesh', 'Diwali'],
    budgetBand: 'Under ₹1,500',
    materialSummary: 'Heavy-gauge sand-cast solid brass with hand-burnished matte antique finish.',
    dispatchNote: 'Dispatches within 2 working days (Mon–Sat, 2:00 PM IST cutoff)',
    whatsInTheBox: [
      '1 × Cast solid brass Sandhya Diya',
      '1 × Cotton wick starter bundle (10 hand-rolled wicks)',
      '1 × Brass care guide',
    ],
    packagingAndCare: [
      'Wrapped in acid-free tissue and double-walled corrugated protection for transit.',
      'Clean cooled brass with mild tamarind or gentle pitambari paste; dry immediately to reduce water spots.',
      'Natural brass develops a warm patina over time; polish lightly if a brighter sheen is preferred.',
    ],
    legalMetrology: {
      netQuantity: '1 Unit',
      countryOfOrigin: 'India',
      packerNote: 'Packed & marketed by CHINTAMANI Craft Atelier, India',
    },
    variants: [
      {
        id: 'var-diya-medium',
        sku: 'CHM-DIY-SND-MED',
        label: 'Medium · 95 mm Dia.',
        mrpMinor: 129000,
        stockState: 'in_stock',
        availableQty: 22,
        weightGrams: 340,
        dimensionsMm: '95 × 95 × 58 mm',
      },
      {
        id: 'var-diya-large',
        sku: 'CHM-DIY-SND-LRG',
        label: 'Large · 120 mm Dia.',
        mrpMinor: 179000,
        stockState: 'in_stock',
        availableQty: 9,
        weightGrams: 510,
        dimensionsMm: '120 × 120 × 72 mm',
      },
    ],
  },
  {
    id: 'prod-puja-thali',
    slug: 'hammered-brass-puja-thali-set',
    categorySlug: 'puja-thali-set',
    categoryName: 'Puja Thali Set',
    title: 'Hammered Brass 6-Piece Puja Thali Set',
    subtitle: 'Coordinated brass plate, ghanti bell, incense holder, kumkum katoris, and diya',
    image: pujaThaliImg,
    imageAlt: 'Hammered solid brass Puja Thali set with matching bell, bowls, incense holder, and oil lamp on limestone',
    status: 'active',
    isConceptualPlaceholder: true,
    occasionTags: ['Festive Ritual', 'Wedding Gift', 'Griha Pravesh'],
    budgetBand: '₹2,500 – ₹5,000',
    materialSummary: 'Hand-hammered solid brass thali paired with matching heavy-cast ritual vessels.',
    dispatchNote: 'Prepaid backorder window open — next artisan batch due in 7 working days',
    whatsInTheBox: [
      '1 × Hammered solid brass thali plate (260 mm)',
      '1 × Cast brass hand bell (ghanti)',
      '2 × Brass kumkum / haldi katoris',
      '1 × Brass incense stick holder',
      '1 × Small brass aarti diya',
    ],
    packagingAndCare: [
      'Individually compartmented inside a rigid presentation box with protective foam-free paper dividers.',
      'Wash gently with warm water and mild dish soap after use; wipe completely dry with cotton cloth.',
      'Avoid abrasive steel scrubbers to preserve the hand-hammered surface texture.',
    ],
    legalMetrology: {
      netQuantity: '1 Set (6 Pieces)',
      countryOfOrigin: 'India',
      packerNote: 'Packed & marketed by CHINTAMANI Craft Atelier, India',
    },
    variants: [
      {
        id: 'var-thali-10in',
        sku: 'CHM-THL-6PC-260',
        label: '260 mm Thali · 6-Piece Set',
        mrpMinor: 389000,
        stockState: 'backorderable',
        availableQty: 0,
        weightGrams: 1180,
        dimensionsMm: '260 × 260 × 85 mm (assembled)',
      },
    ],
  },
  {
    id: 'prod-amulet-kavach',
    slug: 'engraved-copper-brass-sacred-pendant',
    categorySlug: 'hindu-amulets',
    categoryName: 'Hindu Amulets',
    title: 'Engraved Copper & Brass Sacred Pendant',
    subtitle: 'Fine-engraved geometric pendant finished on a braided unbleached cotton cord',
    image: hinduAmuletImg,
    imageAlt: 'Engraved matte antique brass and copper geometric pendant on natural braided cotton cord resting on travertine',
    status: 'active',
    isConceptualPlaceholder: true,
    occasionTags: ['Personal Keepsake', 'Thoughtful Gifting'],
    budgetBand: 'Under ₹1,500',
    materialSummary: 'Solid copper core with hand-engraved antique brass bezel and adjustable cotton cord.',
    dispatchNote: 'Dispatches within 2 working days (Mon–Sat, 2:00 PM IST cutoff)',
    whatsInTheBox: [
      '1 × Engraved copper & brass pendant on adjustable braided cotton cord',
      '1 × Soft cotton protective drawstring pouch',
      '1 × Care & material note',
    ],
    packagingAndCare: [
      'Delivered in a compact rigid kraft keepsake box with zero plastic sleeves.',
      'Copper naturally oxidizes on contact with skin and humidity; clean lightly with lemon juice and soft cloth if desired.',
      'Keep cord dry when possible to preserve natural cotton weave strength.',
    ],
    legalMetrology: {
      netQuantity: '1 Unit (Pendant with cord)',
      countryOfOrigin: 'India',
      packerNote: 'Packed & marketed by CHINTAMANI Craft Atelier, India',
    },
    variants: [
      {
        id: 'var-amulet-std',
        sku: 'CHM-AMU-GEO-01',
        label: '28 mm Pendant · Adjustable Cord',
        mrpMinor: 115000,
        stockState: 'in_stock',
        availableQty: 19,
        weightGrams: 24,
        dimensionsMm: '28 × 28 × 4 mm (cord 420–620 mm adjustable)',
      },
    ],
  },
];

const CATEGORY_META_BY_ID: Record<
  ExpandedSeedProduct['categoryId'],
  { slug: string; name: string }
> = {
  'cat-rudraksha': { slug: 'rudraksha-mala', name: 'Rudraksha Mala' },
  'cat-brass-diya': { slug: 'brass-diya', name: 'Brass Diya' },
  'cat-puja-thali': { slug: 'puja-thali-set', name: 'Puja Thali Set' },
  'cat-hindu-amulet': { slug: 'hindu-amulets', name: 'Hindu Amulets' },
};

const CORE_SLUG_ALIASES: Record<string, string> = {
  'panchmukhi-rudraksha-japa-mala': 'hand-knotted-panchmukhi-rudraksha-mala',
  'hand-cast-sandhya-brass-diya': 'cast-solid-brass-sandhya-diya',
  'complete-brass-puja-thali-set': 'hammered-brass-puja-thali-set',
  'engraved-copper-yantra-amulet': 'engraved-copper-brass-sacred-pendant',
};

function mapExpandedSeedToPreview(item: ExpandedSeedProduct): SeedProduct {
  const cat = CATEGORY_META_BY_ID[item.categoryId];
  const lowestMrp = item.variants.reduce(
    (min, v) => (v.mrpMinor < min ? v.mrpMinor : min),
    item.variants[0]?.mrpMinor ?? 0,
  );
  const budgetBand =
    lowestMrp < 150000
      ? 'Under ₹1,500'
      : lowestMrp <= 250000
        ? '₹1,500 – ₹2,500'
        : 'Above ₹2,500';
  const hasBackorder = item.variants.some((v) => v.stockState === 'backorder');
  return {
    id: item.id,
    slug: item.slug,
    categorySlug: cat.slug,
    categoryName: cat.name,
    title: item.title,
    subtitle: item.subtitle,
    image: resolveCatalogImage(item.imageKey, item.imageUrl),
    imageAlt: item.imageAlt,
    status: item.status === 'active' ? 'active' : 'draft',
    isConceptualPlaceholder: true,
    occasionTags: item.occasionTags,
    budgetBand,
    materialSummary: item.materialSummary,
    dispatchNote: hasBackorder
      ? 'Prepaid backorder window open — next artisan batch ships Mon–Sat from Mumbai.'
      : 'Dispatches within 2 working days (Mon–Sat, 2:00 PM IST cutoff)',
    whatsInTheBox: item.whatsInBox,
    packagingAndCare: [item.packagingNotes, item.careInstructions, item.truthfulnessNotice].filter(
      (line) => Boolean(line) && !/conceptual placeholder/i.test(line),
    ),
    legalMetrology: {
      netQuantity: `${Math.max(1, item.whatsInBox.length)} unit(s)`,
      countryOfOrigin: item.countryOfOrigin,
      packerNote: item.packerDetails,
    },
    variants: item.variants.map((v) => {
      const labelWeightMatch = v.label.match(/(\d+(?:,\d+)?)\s*g\b/i);
      const variantWeightGrams = labelWeightMatch
        ? Number(labelWeightMatch[1].replace(/,/g, ''))
        : item.weightGrams;
      return {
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
        weightGrams: Number.isFinite(variantWeightGrams) ? variantWeightGrams : item.weightGrams,
        dimensionsMm: item.dimensionsSummary,
      };
    }),
  };
}

export const ALL_PREVIEW_PRODUCTS: SeedProduct[] = (() => {
  const expanded = EXPANDED_CATALOG_SEEDS.map(mapExpandedSeedToPreview);
  const heroIdx = expanded.findIndex((p) => p.slug === 'royal-brass-elephant-diya');
  const heroFirst = heroIdx >= 0 ? [expanded[heroIdx]] : [];
  const restExpanded = heroIdx >= 0 ? expanded.filter((_, i) => i !== heroIdx) : expanded;
  return [...heroFirst, ...SEED_PRODUCTS, ...restExpanded];
})();

export function getPublicCategories(): SeedCategory[] {
  return SEED_CATEGORIES.filter((cat) => cat.status === 'active');
}

export function getPublicProducts(categorySlug?: string): SeedProduct[] {
  const activeCategorySlugs = new Set(getPublicCategories().map((c) => c.slug));
  return ALL_PREVIEW_PRODUCTS.filter(
    (product) =>
      product.status === 'active' &&
      activeCategorySlugs.has(product.categorySlug) &&
      (!categorySlug || product.categorySlug === categorySlug),
  );
}

export function findPublicProductBySlug(slug: string): SeedProduct | undefined {
  const normalized = slug.trim().toLowerCase();
  const aliased = CORE_SLUG_ALIASES[normalized] ?? normalized;
  return getPublicProducts().find(
    (p) => p.slug.toLowerCase() === normalized || p.slug.toLowerCase() === aliased,
  );
}

export function matchesCollectionProductSlug(productSlug: string, targetSlug: string): boolean {
  const pLow = productSlug.toLowerCase();
  const tLow = targetSlug.toLowerCase();
  return pLow === tLow || (CORE_SLUG_ALIASES[tLow] ?? '') === pLow;
}
