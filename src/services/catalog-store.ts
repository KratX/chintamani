import crypto from 'crypto';
import { CURATED_COLLECTIONS_SEED } from '../data/editorial-collections-journal.ts';
import { EXPANDED_CATALOG_SEEDS } from '../data/expanded-catalog-items.ts';
import {
  exportCatalogToCsv,
  parseCatalogImportCsv,
  searchPublicCatalog,
  type CatalogCsvRow,
  type PublishStatus,
  type SearchQueryOptions,
  type StockState,
} from '../domain/catalog-search-csv.ts';

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: PublishStatus;
  sortOrder: number;
}

export interface CatalogVariant {
  id: string;
  sellableUnitId: string;
  productId: string;
  sku: string;
  label: string;
  mrpMinor: number;
  compareAtMinor: number | null;
  stockState: StockState;
  availableQty: number;
  backorderRestockDate: string | null;
  isDefault: boolean;
}

export interface CatalogProduct {
  id: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  categoryStatus: PublishStatus;
  slug: string;
  title: string;
  subtitle: string;
  materialSummary: string;
  status: PublishStatus;
  occasionTags: string[];
  whatsInBox: string[];
  dimensionsSummary: string;
  weightGrams: number;
  packagingNotes: string;
  careInstructions: string;
  countryOfOrigin: string;
  packerDetails: string;
  hsnCode: string;
  gstRateBps: number;
  truthfulnessNotice: string;
  imageKey: string;
  imageUrl: string | null;
  imageAlt: string;
  variants: CatalogVariant[];
}

export interface SellableUnitRecord {
  id: string;
  sku: string;
  variantId: string;
  productId: string;
  productTitle: string;
  variantLabel: string;
  mrpMinor: number;
  stockState: StockState;
  availableQty: number;
  active: boolean;
}

export interface CatalogBundleComponent {
  sellableUnitId: string;
  sku: string;
  titleSnapshot: string;
  quantity: number;
  unitMrpMinor: number;
  isOptional: boolean;
}

export interface CatalogBundle {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  bundleType: 'fixed' | 'custom_kit';
  status: PublishStatus;
  priceMinor: number;
  compareAtMinor: number;
  savingsMinor: number;
  occasionTags: string[];
  imageKey: string;
  components: CatalogBundleComponent[];
}

export interface CatalogCollection {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: 'active' | 'draft';
  productSlugs: string[];
  sortOrder: number;
}

export interface CreateProductInput {
  categorySlug: string;
  slug: string;
  title: string;
  subtitle: string;
  materialSummary: string;
  status: PublishStatus;
  occasionTags: string[];
  whatsInBox: string[];
  dimensionsSummary: string;
  weightGrams: number;
  packagingNotes: string;
  careInstructions: string;
  countryOfOrigin: string;
  packerDetails: string;
  hsnCode: string;
  gstRateBps: number;
  truthfulnessNotice?: string;
  imageKey?: string;
  imageUrl?: string | null;
  imageAlt?: string;
  variant: {
    sku: string;
    label: string;
    mrpMinor: number;
    stockState: StockState;
    availableQty: number;
    backorderRestockDate?: string | null;
  };
}

export interface CreateBundleInput {
  slug: string;
  title: string;
  subtitle: string;
  bundleType: 'fixed' | 'custom_kit';
  status: PublishStatus;
  priceMinor: number;
  occasionTags: string[];
  imageKey?: string;
  components: Array<{
    sellableUnitId: string;
    quantity: number;
    isOptional?: boolean;
  }>;
}

export class CatalogServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'CONFLICT';
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'CONFLICT',
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CatalogServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * In-memory CHINTAMANI Catalogue Repository (pre-seeded with the 4 active seed families,
 * 1 hidden draft category `Temple & Home Decor`, canonical `sellable_units`, 2 ritual bundles,
 * and 2 collections). Structured cleanly to mirror Stage 4 Drizzle tables 1-to-1.
 */
export class CatalogStore {
  private readonly categoriesMap = new Map<string, CatalogCategory>();
  private readonly productsMap = new Map<string, Omit<CatalogProduct, 'categorySlug' | 'categoryName' | 'categoryStatus' | 'variants'>>();
  private readonly variantsMap = new Map<string, CatalogVariant>();
  private readonly bundlesMap = new Map<
    string,
    {
      id: string;
      slug: string;
      title: string;
      subtitle: string;
      bundleType: 'fixed' | 'custom_kit';
      status: PublishStatus;
      priceMinor: number;
      occasionTags: string[];
      imageKey: string;
      components: Array<{ sellableUnitId: string; quantity: number; isOptional: boolean }>;
    }
  >();
  private readonly collectionsMap = new Map<string, CatalogCollection>();

  constructor() {
    this.seedInitialCatalog();
  }

  private seedInitialCatalog(): void {
    const seedCategories: CatalogCategory[] = [
      {
        id: 'cat-rudraksha',
        slug: 'rudraksha-mala',
        name: 'Rudraksha Mala',
        description: 'Hand-knotted 108+1 prayer malas crafted for daily japa and quiet contemplation.',
        status: 'active',
        sortOrder: 1,
      },
      {
        id: 'cat-brass-diya',
        slug: 'brass-diya',
        name: 'Brass Diya',
        description: 'Heavy-gauge sand-cast solid brass oil lamps finished by Indian metalcraft artisans.',
        status: 'active',
        sortOrder: 2,
      },
      {
        id: 'cat-puja-thali',
        slug: 'puja-thali-set',
        name: 'Puja Thali Set',
        description: 'Complete ceremonial brass altar plates with matching bowls, kalash, and aarti vessel.',
        status: 'active',
        sortOrder: 3,
      },
      {
        id: 'cat-hindu-amulet',
        slug: 'hindu-amulet',
        name: 'Hindu Amulet',
        description: 'Sacred engraved copper and antique brass pendants presented on woven cotton cords.',
        status: 'active',
        sortOrder: 4,
      },
      {
        id: 'cat-temple-decor',
        slug: 'temple-home-decor',
        name: 'Temple & Home Decor',
        description: 'Future heirloom wood and stone home altar accents (staged hidden in draft).',
        status: 'draft',
        sortOrder: 5,
      },
    ];

    for (const cat of seedCategories) {
      this.categoriesMap.set(cat.id, cat);
    }

    const addSeedProduct = (
      prod: Omit<CatalogProduct, 'categorySlug' | 'categoryName' | 'categoryStatus' | 'variants'>,
      variants: Array<Omit<CatalogVariant, 'productId'>>,
    ) => {
      this.productsMap.set(prod.id, prod);
      for (const v of variants) {
        this.variantsMap.set(v.id, { ...v, productId: prod.id });
      }
    };

    addSeedProduct(
      {
        id: 'prod-rudraksha-mala',
        categoryId: 'cat-rudraksha',
        slug: 'panchmukhi-rudraksha-japa-mala',
        title: 'Panchmukhi Rudraksha Japa Mala',
        subtitle: '108 + 1 natural five-mukhi beads hand-knotted on crimson cotton thread',
        materialSummary: 'Natural Panchmukhi Rudraksha beads · Hand-knotted cotton thread & tassel',
        status: 'active',
        occasionTags: ['Daily Japa', 'Meditation', 'Shivaratri', 'Gifting'],
        whatsInBox: [
          '1 × 108+1 Panchmukhi Rudraksha Japa Mala',
          '1 × Unbleached woven cotton storage pouch',
          '1 × Printed bead care & restringing card',
        ],
        dimensionsSummary: 'Approx. 82 cm full loop length (8 mm bead option)',
        weightGrams: 46,
        packagingNotes: 'Wrapped in acid-free tissue inside a rigid kraft keepsake box.',
        careInstructions: 'Keep dry during bathing. Gently brush dry beads with a soft cloth and condition annually with a drop of cold-pressed sesame oil.',
        countryOfOrigin: 'India',
        packerDetails: 'CHINTAMANI Crafts, Mumbai, Maharashtra 400001',
        hsnCode: '14049090',
        gstRateBps: 500,
        truthfulnessNotice: 'Conceptual placeholder pricing & stock shown prior to final supplier invoice verification. No unverified lab certification claims.',
        imageKey: 'rudraksha-mala',
        imageUrl: null,
        imageAlt: 'Natural Panchmukhi Rudraksha japa mala resting on woven linen cloth',
      },
      [
        {
          id: 'var-rud-8mm',
          sellableUnitId: 'su-rud-8mm',
          sku: 'CHIN-RUD-5M-08',
          label: '8 mm Classic Japa (108+1)',
          mrpMinor: 149900,
          compareAtMinor: null,
          stockState: 'in_stock',
          availableQty: 24,
          backorderRestockDate: null,
          isDefault: true,
        },
        {
          id: 'var-rud-7mm',
          sellableUnitId: 'su-rud-7mm',
          sku: 'CHIN-RUD-5M-07',
          label: '7 mm Fine Wearable (108+1)',
          mrpMinor: 169900,
          compareAtMinor: null,
          stockState: 'backorder',
          availableQty: 0,
          backorderRestockDate: '2026-12-12',
          isDefault: false,
        },
      ],
    );

    addSeedProduct(
      {
        id: 'prod-brass-diya',
        categoryId: 'cat-brass-diya',
        slug: 'hand-cast-sandhya-brass-diya',
        title: 'Hand-Cast Brass Sandhya Diya',
        subtitle: 'Heavy-gauge solid brass evening lamp with deep oil reservoir',
        materialSummary: 'Solid sand-cast Indian brass · Unlacquered antique satin finish',
        status: 'active',
        occasionTags: ['Daily Sandhya', 'Diwali', 'Housewarming'],
        whatsInBox: [
          '1 × Solid Hand-Cast Brass Sandhya Diya',
          '10 × Hand-rolled unbleached cotton wicks',
          '1 × Brass patina & tamarind care guide',
        ],
        dimensionsSummary: '11 cm diameter × 6.5 cm height (Standard size)',
        weightGrams: 340,
        packagingNotes: 'Double-cushioned corrugated craft carton with molded pulp insert.',
        careInstructions: 'Wash warm with mild soap or pitambari/tamarind paste; wipe completely dry with a soft cotton cloth to preserve warm lustre.',
        countryOfOrigin: 'India',
        packerDetails: 'CHINTAMANI Crafts, Moradabad / Mumbai Dispatch',
        hsnCode: '83062990',
        gstRateBps: 1200,
        truthfulnessNotice: 'Hand-cast brass carries subtle artisan tooling marks; weights may vary by ±15 g.',
        imageKey: 'brass-diya',
        imageUrl: null,
        imageAlt: 'Hand-cast solid brass oil diya lamp lit on warm sandstone',
      },
      [
        {
          id: 'var-diya-11cm',
          sellableUnitId: 'su-diya-11cm',
          sku: 'CHIN-DIYA-BR-11',
          label: '11 cm Daily Altar Diya',
          mrpMinor: 124900,
          compareAtMinor: null,
          stockState: 'in_stock',
          availableQty: 32,
          backorderRestockDate: null,
          isDefault: true,
        },
        {
          id: 'var-diya-15cm',
          sellableUnitId: 'su-diya-15cm',
          sku: 'CHIN-DIYA-BR-15',
          label: '15 cm Ceremonial Deepam',
          mrpMinor: 189900,
          compareAtMinor: null,
          stockState: 'in_stock',
          availableQty: 14,
          backorderRestockDate: null,
          isDefault: false,
        },
      ],
    );

    addSeedProduct(
      {
        id: 'prod-puja-thali',
        categoryId: 'cat-puja-thali',
        slug: 'complete-brass-puja-thali-set',
        title: '5-Piece Brass Puja Thali Set',
        subtitle: 'Hammered altar plate paired with kalash, chandan katori, bell, and aarti diya',
        materialSummary: 'Heavy-gauge solid brass · Fine hand-beaded rim',
        status: 'active',
        occasionTags: ['Griha Pravesh', 'Festivals', 'Wedding Gift', 'Daily Puja'],
        whatsInBox: [
          '1 × 28 cm Hammered Brass Thali Plate',
          '1 × Brass Achamani Kalash with Spoon',
          '2 × Kumkum & Haldi Katori Bowls',
          '1 × Handheld Brass Aarti Diya',
        ],
        dimensionsSummary: '28 cm plate diameter · Complete 5-piece set',
        weightGrams: 920,
        packagingNotes: 'Individual cotton sleeves inside a rigid presentation gift box.',
        careInstructions: 'Rinse after kumkum or chandan use and wipe dry immediately to prevent mineral spotting.',
        countryOfOrigin: 'India',
        packerDetails: 'CHINTAMANI Crafts, Mumbai, Maharashtra 400001',
        hsnCode: '74181021',
        gstRateBps: 1200,
        truthfulnessNotice: 'Conceptual placeholder pricing prior to final artisan lot sign-off.',
        imageKey: 'puja-thali-set',
        imageUrl: null,
        imageAlt: 'Five-piece solid brass puja thali set with kalash and bowls',
      },
      [
        {
          id: 'var-thali-28cm',
          sellableUnitId: 'su-thali-28cm',
          sku: 'CHIN-THAL-BR-28',
          label: '28 cm Complete 5-Piece Set',
          mrpMinor: 349900,
          compareAtMinor: null,
          stockState: 'in_stock',
          availableQty: 11,
          backorderRestockDate: null,
          isDefault: true,
        },
      ],
    );

    addSeedProduct(
      {
        id: 'prod-hindu-amulet',
        categoryId: 'cat-hindu-amulet',
        slug: 'engraved-copper-yantra-amulet',
        title: 'Engraved Copper Kavach Amulet',
        subtitle: 'Solid pure copper sacred pendant strung on hand-braided cotton cord',
        materialSummary: '99.9% solid copper sheet · Deep etched sacred motif · Cotton cord',
        status: 'active',
        occasionTags: ['Personal Devotion', 'Travel', 'Gifting'],
        whatsInBox: [
          '1 × Engraved Solid Copper Kavach Pendant',
          '1 × Adjustable hand-braided dark red cotton cord',
          '1 × Linen travel pouch & copper care note',
        ],
        dimensionsSummary: '2.8 cm × 2.8 cm pendant · 60 cm adjustable cord',
        weightGrams: 18,
        packagingNotes: 'Tucked in a cotton draw-string pouch inside a protective mailer.',
        careInstructions: 'Natural copper develops a warm earthy patina over time; restore brightness anytime with lemon juice and salt.',
        countryOfOrigin: 'India',
        packerDetails: 'CHINTAMANI Crafts, Varanasi / Mumbai Dispatch',
        hsnCode: '74198090',
        gstRateBps: 1200,
        truthfulnessNotice: 'Presented as a traditional devotional craft object; no medical or supernatural guarantees are claimed.',
        imageKey: 'hindu-amulet',
        imageUrl: null,
        imageAlt: 'Engraved solid copper Hindu kavach amulet pendant on woven cord',
      },
      [
        {
          id: 'var-amul-copper',
          sellableUnitId: 'su-amul-copper',
          sku: 'CHIN-AMUL-CP-01',
          label: 'Pure Copper Pendant',
          mrpMinor: 99900,
          compareAtMinor: null,
          stockState: 'in_stock',
          availableQty: 40,
          backorderRestockDate: null,
          isDefault: true,
        },
        {
          id: 'var-amul-brass',
          sellableUnitId: 'su-amul-brass',
          sku: 'CHIN-AMUL-BR-02',
          label: 'Antique Brass Pendant',
          mrpMinor: 114900,
          compareAtMinor: null,
          stockState: 'in_stock',
          availableQty: 18,
          backorderRestockDate: null,
          isDefault: false,
        },
      ],
    );

    // Seed 60 additional active craft editions (15 per active category -> 64 active public items total)
    for (const item of EXPANDED_CATALOG_SEEDS) {
      const { variants, ...productMeta } = item;
      addSeedProduct(productMeta, variants);
    }

    // Hidden Draft Product inside hidden draft category `Temple & Home Decor`
    addSeedProduct(
      {
        id: 'prod-draft-mandir-arch',
        categoryId: 'cat-temple-decor',
        slug: 'hand-carved-teak-mandir-arch',
        title: 'Hand-Carved Teak Mandir Arch',
        subtitle: 'Staged draft heirloom piece — must remain invisible on public storefront',
        materialSummary: 'Seasoned Indian teakwood · Hand-carved jali arch',
        status: 'draft',
        occasionTags: ['Home Sanctum'],
        whatsInBox: ['1 × Carved Teak Arch Frame'],
        dimensionsSummary: '45 cm × 32 cm',
        weightGrams: 2400,
        packagingNotes: 'Foam-cornered export carton',
        careInstructions: 'Dust with a soft dry muslin cloth.',
        countryOfOrigin: 'India',
        packerDetails: 'CHINTAMANI Crafts, India',
        hsnCode: '44201000',
        gstRateBps: 1200,
        truthfulnessNotice: 'Internal staged draft item.',
        imageKey: 'brass-diya',
        imageUrl: null,
        imageAlt: 'Draft temple wood decor placeholder',
      },
      [
        {
          id: 'var-draft-arch',
          sellableUnitId: 'su-draft-arch',
          sku: 'CHIN-DECR-TK-01',
          label: '45 cm Natural Teak',
          mrpMinor: 649900,
          compareAtMinor: null,
          stockState: 'out_of_stock',
          availableQty: 0,
          backorderRestockDate: null,
          isDefault: true,
        },
      ],
    );

    // Seed Fixed & Custom Ritual Bundles referencing real sellable_units
    this.bundlesMap.set('bundle-sandhya-set', {
      id: 'bundle-sandhya-set',
      slug: 'sandhya-daily-puja-set',
      title: 'Sandhya Daily Puja Set',
      subtitle: 'Hand-Cast Brass Sandhya Diya paired with our 8 mm Panchmukhi Rudraksha Japa Mala',
      bundleType: 'fixed',
      status: 'active',
      priceMinor: 249900, // ₹2,499 vs ₹2,748 separate
      occasionTags: ['Daily Sandhya', 'Gifting'],
      imageKey: 'brass-diya',
      components: [
        { sellableUnitId: 'su-diya-11cm', quantity: 1, isOptional: false },
        { sellableUnitId: 'su-rud-8mm', quantity: 1, isOptional: false },
      ],
    });

    this.bundlesMap.set('bundle-griha-pravesh', {
      id: 'bundle-griha-pravesh',
      slug: 'griha-pravesh-blessing-kit',
      title: 'Griha Pravesh Blessing Kit',
      subtitle: 'Complete 5-Piece Brass Puja Thali, 11 cm Sandhya Diya, and Pure Copper Kavach',
      bundleType: 'custom_kit',
      status: 'active',
      priceMinor: 519900, // ₹5,199 vs ₹5,747 separate
      occasionTags: ['Griha Pravesh', 'Wedding Gift', 'Festivals'],
      imageKey: 'puja-thali-set',
      components: [
        { sellableUnitId: 'su-thali-28cm', quantity: 1, isOptional: false },
        { sellableUnitId: 'su-diya-11cm', quantity: 1, isOptional: false },
        { sellableUnitId: 'su-amul-copper', quantity: 1, isOptional: true },
      ],
    });

    this.bundlesMap.set('bundle-royal-elephant', {
      id: 'bundle-royal-elephant',
      slug: 'royal-elephant-evening-set',
      title: 'Royal Elephant Evening Set',
      subtitle: 'Our signature Royal Brass Elephant Diya paired with the 6-bead Travel Rudraksha & Brass Tray',
      bundleType: 'fixed',
      status: 'active',
      priceMinor: 419900,
      occasionTags: ['Daily Sandhya', 'Griha Pravesh', 'Diwali', 'Gifting'],
      imageKey: 'royal-elephant-diya',
      components: [
        { sellableUnitId: 'su-elephant-diya-std', quantity: 1, isOptional: false },
        { sellableUnitId: 'su-snd-tray-18', quantity: 1, isOptional: false },
        { sellableUnitId: 'su-pkt-54-6', quantity: 1, isOptional: false },
      ],
    });

    // Seed Curated Collections from shared editorial source of truth
    for (const col of CURATED_COLLECTIONS_SEED) {
      this.collectionsMap.set(col.id, { ...col, productSlugs: [...col.productSlugs] });
    }
  }

  private hydrateProduct(id: string): CatalogProduct | null {
    const raw = this.productsMap.get(id);
    if (!raw) return null;
    const category = this.categoriesMap.get(raw.categoryId);
    if (!category) return null;
    const variants = Array.from(this.variantsMap.values()).filter((v) => v.productId === id);
    return {
      ...raw,
      categorySlug: category.slug,
      categoryName: category.name,
      categoryStatus: category.status,
      variants,
    };
  }

  private getAllHydratedProducts(): CatalogProduct[] {
    const list: CatalogProduct[] = [];
    for (const id of this.productsMap.keys()) {
      const hydrated = this.hydrateProduct(id);
      if (hydrated) list.push(hydrated);
    }
    return list;
  }

  listAllSellableUnits(): SellableUnitRecord[] {
    const units: SellableUnitRecord[] = [];
    for (const v of this.variantsMap.values()) {
      const prod = this.productsMap.get(v.productId);
      if (!prod) continue;
      units.push({
        id: v.sellableUnitId,
        sku: v.sku,
        variantId: v.id,
        productId: prod.id,
        productTitle: prod.title,
        variantLabel: v.label,
        mrpMinor: v.mrpMinor,
        stockState: v.stockState,
        availableQty: v.availableQty,
        active: prod.status === 'active',
      });
    }
    return units.sort((a, b) => a.sku.localeCompare(b.sku));
  }

  private hydrateBundle(bundleId: string): CatalogBundle | null {
    const raw = this.bundlesMap.get(bundleId);
    if (!raw) return null;

    const unitMap = new Map(this.listAllSellableUnits().map((u) => [u.id, u]));
    const components: CatalogBundleComponent[] = [];
    let compareAtMinor = 0;

    for (const comp of raw.components) {
      const unit = unitMap.get(comp.sellableUnitId);
      if (!unit) continue;
      compareAtMinor += unit.mrpMinor * comp.quantity;
      components.push({
        sellableUnitId: unit.id,
        sku: unit.sku,
        titleSnapshot: `${unit.productTitle} — ${unit.variantLabel}`,
        quantity: comp.quantity,
        unitMrpMinor: unit.mrpMinor,
        isOptional: comp.isOptional,
      });
    }

    return {
      id: raw.id,
      slug: raw.slug,
      title: raw.title,
      subtitle: raw.subtitle,
      bundleType: raw.bundleType,
      status: raw.status,
      priceMinor: raw.priceMinor,
      compareAtMinor,
      savingsMinor: Math.max(0, compareAtMinor - raw.priceMinor),
      occasionTags: raw.occasionTags,
      imageKey: raw.imageKey,
      components,
    };
  }

  // ==========================================================================
  // Public Storefront Reads (Strict Active-Only Isolation)
  // ==========================================================================

  listPublicCategories(): CatalogCategory[] {
    return Array.from(this.categoriesMap.values())
      .filter((c) => c.status === 'active')
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  searchPublicProducts(options: SearchQueryOptions = {}): CatalogProduct[] {
    const searchable = this.getAllHydratedProducts().map((p) => ({
      ...p,
      minMrpMinor: Math.min(...p.variants.map((v) => v.mrpMinor)),
      inStock: p.variants.some((v) => v.stockState === 'in_stock' && v.availableQty > 0),
    }));

    return searchPublicCatalog(searchable, options).map((match) => {
      const { minMrpMinor: _m, inStock: _i, ...product } = match.item;
      return product;
    });
  }

  getPublicProductBySlug(slug: string): CatalogProduct | null {
    const clean = slug.trim().toLowerCase();
    for (const p of this.getAllHydratedProducts()) {
      if (p.slug === clean && p.status === 'active' && p.categoryStatus === 'active') {
        return p;
      }
    }
    return null;
  }

  listPublicBundles(): CatalogBundle[] {
    const results: CatalogBundle[] = [];
    for (const id of this.bundlesMap.keys()) {
      const b = this.hydrateBundle(id);
      if (b && b.status === 'active') {
        results.push(b);
      }
    }
    return results;
  }

  listPublicCollections(): CatalogCollection[] {
    return Array.from(this.collectionsMap.values())
      .filter((c) => c.status === 'active')
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  // ==========================================================================
  // Owner Admin Reads & Mutations
  // ==========================================================================

  getAdminOverview() {
    const categories = Array.from(this.categoriesMap.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );
    const products = this.getAllHydratedProducts().sort((a, b) => a.title.localeCompare(b.title));
    const sellableUnits = this.listAllSellableUnits();
    const bundles = Array.from(this.bundlesMap.keys())
      .map((id) => this.hydrateBundle(id))
      .filter((b): b is CatalogBundle => Boolean(b));
    const collections = Array.from(this.collectionsMap.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );

    return {
      categories,
      products,
      sellableUnits,
      bundles,
      collections,
    };
  }

  createCategory(input: {
    slug: string;
    name: string;
    description: string;
    status: PublishStatus;
  }): CatalogCategory {
    const slug = input.slug.trim().toLowerCase();
    for (const existing of this.categoriesMap.values()) {
      if (existing.slug === slug) {
        throw new CatalogServiceError(409, 'CONFLICT', `Category slug "${slug}" already exists.`);
      }
    }
    const category: CatalogCategory = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      name: input.name.trim(),
      description: input.description.trim(),
      status: input.status,
      sortOrder: this.categoriesMap.size + 1,
    };
    this.categoriesMap.set(category.id, category);
    return category;
  }

  updateCategoryStatus(categoryId: string, status: PublishStatus): CatalogCategory {
    const existing = this.categoriesMap.get(categoryId);
    if (!existing) {
      throw new CatalogServiceError(404, 'NOT_FOUND', 'Category not found.');
    }
    const updated: CatalogCategory = { ...existing, status };
    this.categoriesMap.set(categoryId, updated);
    return updated;
  }

  createProductWithVariant(input: CreateProductInput): CatalogProduct {
    const category = Array.from(this.categoriesMap.values()).find(
      (c) => c.slug === input.categorySlug.trim().toLowerCase(),
    );
    if (!category) {
      throw new CatalogServiceError(
        400,
        'VALIDATION_ERROR',
        `Unknown category slug "${input.categorySlug}".`,
      );
    }

    const slug = input.slug.trim().toLowerCase();
    for (const p of this.productsMap.values()) {
      if (p.slug === slug) {
        throw new CatalogServiceError(409, 'CONFLICT', `Product slug "${slug}" already exists.`);
      }
    }

    const sku = input.variant.sku.trim().toUpperCase();
    for (const v of this.variantsMap.values()) {
      if (v.sku === sku) {
        throw new CatalogServiceError(409, 'CONFLICT', `SKU "${sku}" is already assigned.`);
      }
    }

    if (!Number.isInteger(input.variant.mrpMinor) || input.variant.mrpMinor <= 0) {
      throw new CatalogServiceError(400, 'VALIDATION_ERROR', 'MRP must be a positive integer in paise.');
    }

    const productId = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const variantId = `var-${crypto.randomUUID().slice(0, 8)}`;
    const sellableUnitId = `su-${crypto.randomUUID().slice(0, 8)}`;

    this.productsMap.set(productId, {
      id: productId,
      categoryId: category.id,
      slug,
      title: input.title.trim(),
      subtitle: input.subtitle.trim(),
      materialSummary: input.materialSummary.trim(),
      status: input.status,
      occasionTags: input.occasionTags,
      whatsInBox: input.whatsInBox,
      dimensionsSummary: input.dimensionsSummary.trim(),
      weightGrams: input.weightGrams,
      packagingNotes: input.packagingNotes.trim(),
      careInstructions: input.careInstructions.trim(),
      countryOfOrigin: input.countryOfOrigin.trim() || 'India',
      packerDetails: input.packerDetails.trim() || 'CHINTAMANI Crafts, India',
      hsnCode: input.hsnCode.trim(),
      gstRateBps: input.gstRateBps,
      truthfulnessNotice: input.truthfulnessNotice?.trim() || '',
      imageKey: input.imageKey?.trim() || 'brass-diya',
      imageUrl: input.imageUrl ?? null,
      imageAlt: input.imageAlt?.trim() || input.title.trim(),
    });

    this.variantsMap.set(variantId, {
      id: variantId,
      sellableUnitId,
      productId,
      sku,
      label: input.variant.label.trim(),
      mrpMinor: input.variant.mrpMinor,
      compareAtMinor: null,
      stockState: input.variant.stockState,
      availableQty: input.variant.availableQty,
      backorderRestockDate: input.variant.backorderRestockDate ?? null,
      isDefault: true,
    });

    return this.hydrateProduct(productId)!;
  }

  createBundle(input: CreateBundleInput): CatalogBundle {
    const slug = input.slug.trim().toLowerCase();
    for (const existing of this.bundlesMap.values()) {
      if (existing.slug === slug) {
        throw new CatalogServiceError(409, 'CONFLICT', `Bundle slug "${slug}" already exists.`);
      }
    }

    if (!Number.isInteger(input.priceMinor) || input.priceMinor <= 0) {
      throw new CatalogServiceError(400, 'VALIDATION_ERROR', 'Bundle price must be a positive integer in paise.');
    }

    if (input.components.length < 2) {
      throw new CatalogServiceError(
        400,
        'VALIDATION_ERROR',
        'A bundle must reference at least 2 valid sellable units.',
      );
    }

    const validUnits = new Set(this.listAllSellableUnits().map((u) => u.id));
    for (const comp of input.components) {
      if (!validUnits.has(comp.sellableUnitId)) {
        throw new CatalogServiceError(
          400,
          'VALIDATION_ERROR',
          `Unknown sellable_unit "${comp.sellableUnitId}". Every bundle component must reference an existing SKU.`,
        );
      }
      if (!Number.isInteger(comp.quantity) || comp.quantity <= 0) {
        throw new CatalogServiceError(400, 'VALIDATION_ERROR', 'Component quantity must be a positive integer.');
      }
    }

    const id = `bundle-${crypto.randomUUID().slice(0, 8)}`;
    this.bundlesMap.set(id, {
      id,
      slug,
      title: input.title.trim(),
      subtitle: input.subtitle.trim(),
      bundleType: input.bundleType,
      status: input.status,
      priceMinor: input.priceMinor,
      occasionTags: input.occasionTags,
      imageKey: input.imageKey?.trim() || 'puja-thali-set',
      components: input.components.map((c) => ({
        sellableUnitId: c.sellableUnitId,
        quantity: c.quantity,
        isOptional: Boolean(c.isOptional),
      })),
    });

    return this.hydrateBundle(id)!;
  }

  createCollection(input: {
    slug: string;
    title: string;
    description: string;
    status: 'active' | 'draft';
    productSlugs: string[];
  }): CatalogCollection {
    const slug = input.slug.trim().toLowerCase();
    for (const existing of this.collectionsMap.values()) {
      if (existing.slug === slug) {
        throw new CatalogServiceError(
          409,
          'CONFLICT',
          `Collection slug "${slug}" already exists.`,
        );
      }
    }

    const activePublicSlugs = new Set(this.searchPublicProducts({}).map((p) => p.slug));
    const uniqueValidSlugs: string[] = [];
    for (const rawSlug of input.productSlugs) {
      const clean = rawSlug.trim().toLowerCase();
      if (!activePublicSlugs.has(clean)) {
        throw new CatalogServiceError(
          400,
          'VALIDATION_ERROR',
          `Product "${clean}" is not an active public product. Collections never surface draft items.`,
        );
      }
      if (!uniqueValidSlugs.includes(clean)) {
        uniqueValidSlugs.push(clean);
      }
    }

    if (uniqueValidSlugs.length === 0) {
      throw new CatalogServiceError(
        400,
        'VALIDATION_ERROR',
        'Select at least one active public product for this collection.',
      );
    }

    const collection: CatalogCollection = {
      id: `col-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      title: input.title.trim(),
      description: input.description.trim(),
      status: input.status,
      productSlugs: uniqueValidSlugs,
      sortOrder: this.collectionsMap.size + 1,
    };

    this.collectionsMap.set(collection.id, collection);
    return { ...collection, productSlugs: [...collection.productSlugs] };
  }

  updateCollectionStatus(
    collectionId: string,
    status: 'active' | 'draft',
  ): CatalogCollection {
    const existing = this.collectionsMap.get(collectionId);
    if (!existing) {
      throw new CatalogServiceError(404, 'NOT_FOUND', 'Collection not found.');
    }
    const updated: CatalogCollection = { ...existing, status };
    this.collectionsMap.set(collectionId, updated);
    return { ...updated, productSlugs: [...updated.productSlugs] };
  }

  exportCsv(): string {
    const rows: CatalogCsvRow[] = [];
    for (const prod of this.getAllHydratedProducts()) {
      for (const variant of prod.variants) {
        rows.push({
          sku: variant.sku,
          productSlug: prod.slug,
          title: prod.title,
          categorySlug: prod.categorySlug,
          variantLabel: variant.label,
          mrpMinor: variant.mrpMinor,
          stockState: variant.stockState,
          availableQty: variant.availableQty,
          status: prod.status,
          hsnCode: prod.hsnCode,
          gstRateBps: prod.gstRateBps,
        });
      }
    }
    rows.sort((a, b) => a.sku.localeCompare(b.sku));
    return exportCatalogToCsv(rows);
  }

  importCsv(csvText: string, dryRun: boolean) {
    const allowedCategories = new Set(Array.from(this.categoriesMap.values()).map((c) => c.slug));
    const parsed = parseCatalogImportCsv(csvText, allowedCategories);

    if (parsed.errors.length > 0) {
      return {
        dryRun,
        applied: false,
        createdCount: 0,
        updatedCount: 0,
        validRowCount: parsed.validRows.length,
        errors: parsed.errors,
      };
    }

    const existingSkuMap = new Map(
      Array.from(this.variantsMap.values()).map((v) => [v.sku, v]),
    );

    let createdCount = 0;
    let updatedCount = 0;

    for (const row of parsed.validRows) {
      if (existingSkuMap.has(row.sku)) {
        updatedCount += 1;
      } else {
        createdCount += 1;
      }
    }

    if (!dryRun) {
      for (const row of parsed.validRows) {
        const existingVariant = existingSkuMap.get(row.sku);
        if (existingVariant) {
          this.variantsMap.set(existingVariant.id, {
            ...existingVariant,
            label: row.variantLabel,
            mrpMinor: row.mrpMinor,
            stockState: row.stockState,
            availableQty: row.availableQty,
          });
          const existingProduct = this.productsMap.get(existingVariant.productId);
          if (existingProduct) {
            this.productsMap.set(existingProduct.id, {
              ...existingProduct,
              title: row.title,
              status: row.status,
              hsnCode: row.hsnCode,
              gstRateBps: row.gstRateBps,
            });
          }
        } else {
          this.createProductWithVariant({
            categorySlug: row.categorySlug,
            slug: row.productSlug,
            title: row.title,
            subtitle: `${row.title} (${row.variantLabel})`,
            materialSummary: 'Imported via CHINTAMANI Bulk CSV',
            status: row.status,
            occasionTags: ['Daily Puja'],
            whatsInBox: [`1 × ${row.title}`],
            dimensionsSummary: 'Standard craft dimensions',
            weightGrams: 100,
            packagingNotes: 'Protective craft box',
            careInstructions: 'Wipe gently with a soft dry cloth.',
            countryOfOrigin: 'India',
            packerDetails: 'CHINTAMANI Crafts, India',
            hsnCode: row.hsnCode,
            gstRateBps: row.gstRateBps,
            variant: {
              sku: row.sku,
              label: row.variantLabel,
              mrpMinor: row.mrpMinor,
              stockState: row.stockState,
              availableQty: row.availableQty,
            },
          });
        }
      }
    }

    return {
      dryRun,
      applied: !dryRun,
      createdCount,
      updatedCount,
      validRowCount: parsed.validRows.length,
      errors: [],
    };
  }
}
