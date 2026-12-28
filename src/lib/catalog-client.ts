import rudrakshaImg from '../assets/images/object_rudraksha_japa_mala_1796360253681.jpg';
import brassDiyaImg from '../assets/images/object_sandhya_brass_diya_1796360253927.jpg';
import pujaThaliImg from '../assets/images/object_puja_thali_ensemble_1796360254493.jpg';
import hinduAmuletImg from '../assets/images/object_copper_yantra_amulet_1796360254045.jpg';
import brassAartiBellImg from '../assets/images/object_brass_aarti_bell_1796442733916.jpg';
import brassDhoopBurnerImg from '../assets/images/object_brass_dhoop_burner_1796442734028.jpg';
import copperKalashLotaImg from '../assets/images/object_copper_kalash_lota_1796442734854.jpg';
import brassUrliBowlImg from '../assets/images/object_brass_urli_bowl_1796442736542.jpg';
import sandalwoodTulsiMalaImg from '../assets/images/object_sandalwood_tulsi_mala_1796442737527.jpg';
import brassKuberDeepamImg from '../assets/images/object_brass_kuber_deepam_1796442737126.jpg';
import brassDiyaClassicImg from '../assets/images/brass-diya.jpg';
import rudrakshaClassicImg from '../assets/images/rudraksha-mala.jpg';
import pujaThaliClassicImg from '../assets/images/puja-thali-set.jpg';
import hinduAmuletClassicImg from '../assets/images/hindu-amulet.jpg';
import atelierCraftImg from '../assets/images/editorial_atelier_craft_1796360256733.jpg';
import editorialHeroMultiplyImg from '../assets/images/editorial_hero_multiply_1796389546798.jpg';
import editorialNotesStillImg from '../assets/images/editorial_notes_still_1796389552801.jpg';
import editorialStripRevealImg from '../assets/images/editorial_strip_reveal_1796389555783.jpg';
import heroSanctuaryImg from '../assets/images/gallery_hero_sanctuary_1796360250054.jpg';
import heroDarkBrassImg from '../assets/images/hero_dark_brass_ritual_1796378584991.jpg';
import akhandJyotiLampImg from '../assets/images/item_akhand_jyoti_lamp.jpg';
import panchaAartiLampImg from '../assets/images/item_pancha_aarti_lamp.jpg';
import floatingLotusDiyasImg from '../assets/images/item_floating_lotus_diyas.jpg';
import mayuraNilavilakkuImg from '../assets/images/item_mayura_nilavilakku.jpg';
import hangingMandirDeepamImg from '../assets/images/item_hanging_mandir_deepam.jpg';
import copperPanchpatraSetImg from '../assets/images/item_copper_panchpatra_set.jpg';
import karpoorCamphorAartiImg from '../assets/images/item_karpoor_camphor_aarti.jpg';
import nandiSanctuaryBellImg from '../assets/images/item_nandi_sanctuary_bell.jpg';
import mysoreSandalwoodMalaImg from '../assets/images/item_mysore_sandalwood_mala.jpg';
import vrindavanTulsiMalaImg from '../assets/images/item_vrindavan_tulsi_mala.jpg';
import brassCappedMalaImg from '../assets/images/item_brass_capped_mala.jpg';
import kamalGattaMalaImg from '../assets/images/item_kamal_gatta_mala.jpg';
import raktaChandanMalaImg from '../assets/images/item_rakta_chandan_mala.jpg';
import sadhanaWristMalaImg from '../assets/images/item_sadhana_wrist_mala.jpg';
import copperLinkMalaImg from '../assets/images/item_copper_link_mala.jpg';
import haldiTurmericMalaImg from '../assets/images/item_haldi_turmeric_mala.jpg';
import copperSriYantraImg from '../assets/images/item_copper_sri_yantra.jpg';
import brassOmMedallionImg from '../assets/images/item_brass_om_medallion.jpg';
import copperGayatriKavachImg from '../assets/images/item_copper_gayatri_kavach.jpg';
import brassNavagrahaPlateImg from '../assets/images/item_brass_navagraha_plate.jpg';
import brassKuberYantraImg from '../assets/images/item_brass_kuber_yantra.jpg';
import copperSuryaPendantImg from '../assets/images/item_copper_surya_pendant.jpg';
import copperCylindricalKavachImg from '../assets/images/item_copper_cylindrical_kavach.jpg';
import panchdhatuTrishulPendantImg from '../assets/images/item_panchdhatu_trishul_pendant.jpg';
import royalElephantDiyaImg from '../assets/images/item_royal_elephant_diya.jpg';
import hvAltarPlateImg from '../assets/images/hv_altar_plate.jpg';
import hvHeroPlateImg from '../assets/images/hv_hero_plate.jpg';
import auPlate01MetalImg from '../assets/images/au_plate_01_metal.jpg';
import auPlate02PourImg from '../assets/images/au_plate_02_pour.jpg';
import auPlate03CastImg from '../assets/images/au_plate_03_cast.jpg';
import auPlate04WeighImg from '../assets/images/au_plate_04_weigh.jpg';
import auPlate05SanctumImg from '../assets/images/au_plate_05_sanctum.jpg';
import { ApiClientError } from './auth-client.ts';
import type {
  CatalogBundle,
  CatalogCategory,
  CatalogCollection,
  CatalogProduct,
  CreateBundleInput,
  CreateProductInput,
  SellableUnitRecord,
} from '../services/catalog-store.ts';
import type { PublishStatus } from '../domain/catalog-search-csv.ts';

const IMAGE_KEY_MAP: Record<string, string> = {
  'rudraksha-mala': rudrakshaImg,
  rudraksha_mala: rudrakshaImg,
  rudraksha: rudrakshaImg,
  'rudraksha-classic': rudrakshaClassicImg,
  'sandalwood-tulsi-mala': sandalwoodTulsiMalaImg,
  'mysore-sandalwood-mala': mysoreSandalwoodMalaImg,
  'vrindavan-tulsi-mala': vrindavanTulsiMalaImg,
  'brass-capped-mala': brassCappedMalaImg,
  'kamal-gatta-mala': kamalGattaMalaImg,
  'rakta-chandan-mala': raktaChandanMalaImg,
  'sadhana-wrist-mala': sadhanaWristMalaImg,
  'copper-link-mala': copperLinkMalaImg,
  'haldi-turmeric-mala': haldiTurmericMalaImg,
  'brass-diya': brassDiyaImg,
  brass_diya: brassDiyaImg,
  'brass-diya-classic': brassDiyaClassicImg,
  'brass-kuber-deepam': brassKuberDeepamImg,
  'akhand-jyoti-lamp': akhandJyotiLampImg,
  'pancha-aarti-lamp': panchaAartiLampImg,
  'floating-lotus-diyas': floatingLotusDiyasImg,
  'mayura-nilavilakku': mayuraNilavilakkuImg,
  'hanging-mandir-deepam': hangingMandirDeepamImg,
  'brass-urli-bowl': brassUrliBowlImg,
  'brass-aarti-bell': brassAartiBellImg,
  'nandi-sanctuary-bell': nandiSanctuaryBellImg,
  'brass-dhoop-burner': brassDhoopBurnerImg,
  'karpoor-camphor-aarti': karpoorCamphorAartiImg,
  'copper-kalash-lota': copperKalashLotaImg,
  'copper-panchpatra-set': copperPanchpatraSetImg,
  'puja-thali-set': pujaThaliImg,
  'puja-thali': pujaThaliImg,
  puja_thali: pujaThaliImg,
  puja_thali_set: pujaThaliImg,
  'puja-thali-classic': pujaThaliClassicImg,
  'hindu-amulet': hinduAmuletImg,
  hindu_amulet: hinduAmuletImg,
  amulet: hinduAmuletImg,
  'hindu-amulet-classic': hinduAmuletClassicImg,
  'copper-sri-yantra': copperSriYantraImg,
  'brass-om-medallion': brassOmMedallionImg,
  'copper-gayatri-kavach': copperGayatriKavachImg,
  'brass-navagraha-plate': brassNavagrahaPlateImg,
  'brass-kuber-yantra': brassKuberYantraImg,
  'copper-surya-pendant': copperSuryaPendantImg,
  'copper-cylindrical-kavach': copperCylindricalKavachImg,
  'panchdhatu-trishul-pendant': panchdhatuTrishulPendantImg,
  'royal-elephant-diya': royalElephantDiyaImg,
  'elephant-diya': royalElephantDiyaImg,
  'hv-altar-plate': hvAltarPlateImg,
  'hv-hero-plate': hvHeroPlateImg,
  'hamsa-swan-deepam': auPlate05SanctumImg,
  'twin-peacock-diya': mayuraNilavilakkuImg,
  'hammered-akhand-diya': akhandJyotiLampImg,
  'lotus-petal-urli-diya': floatingLotusDiyasImg,
  'six-mukhi-rudraksha': rudrakshaClassicImg,
  'red-silk-panchmukhi': rudrakshaImg,
  'sandalwood-brass-spacer': brassCappedMalaImg,
  'pocket-54-rudraksha': sadhanaWristMalaImg,
  'seven-mukhi-rudraksha': kamalGattaMalaImg,
  'festive-9-piece-thali': pujaThaliClassicImg,
  'brushed-panchadhatu-lota': copperKalashLotaImg,
  'copper-arghya-vessel': copperPanchpatraSetImg,
  'tripod-dhoop-censer': brassDhoopBurnerImg,
  'daily-sandhya-tray': pujaThaliImg,
  'gajalakshmi-coin-pendant': brassOmMedallionImg,
  'baglamukhi-yantra-plate': copperSriYantraImg,
  'sudarshana-chakra-locket': copperSuryaPendantImg,
  'panchdhatu-om-tag': panchdhatuTrishulPendantImg,
  'copper-vastu-plate': brassNavagrahaPlateImg,
  'au-plate-metal': auPlate01MetalImg,
  'au-plate-pour': auPlate02PourImg,
  'au-plate-cast': auPlate03CastImg,
  'au-plate-weigh': auPlate04WeighImg,
  'au-plate-sanctum': auPlate05SanctumImg,
  atelier_craft: atelierCraftImg,
  'atelier-craft': atelierCraftImg,
  'editorial-atelier-craft': atelierCraftImg,
  'editorial-hero-multiply': editorialHeroMultiplyImg,
  'editorial-notes-still': editorialNotesStillImg,
  'editorial-strip-reveal': editorialStripRevealImg,
  hero_sanctuary: heroSanctuaryImg,
  'gallery-hero-sanctuary': heroSanctuaryImg,
  'hero-dark-brass': heroDarkBrassImg,
};

export function resolveCatalogImage(imageKey: string, imageUrl?: string | null): string {
  if (imageUrl && (imageUrl.startsWith('https://') || imageUrl.startsWith('http://'))) {
    return imageUrl;
  }
  const normalized = imageKey.trim().toLowerCase();
  if (IMAGE_KEY_MAP[normalized]) {
    return IMAGE_KEY_MAP[normalized];
  }
  if (normalized.includes('elephant') || normalized.includes('gaja')) return royalElephantDiyaImg;
  if (normalized.includes('bell') || normalized.includes('ghanti')) return brassAartiBellImg;
  if (normalized.includes('dhoop') || normalized.includes('loban') || normalized.includes('censer')) {
    return brassDhoopBurnerImg;
  }
  if (normalized.includes('kalash') || normalized.includes('lota') || normalized.includes('panchpatra')) {
    return copperKalashLotaImg;
  }
  if (normalized.includes('urli')) return brassUrliBowlImg;
  if (normalized.includes('sandalwood') || normalized.includes('tulsi') || normalized.includes('chandan')) {
    return sandalwoodTulsiMalaImg;
  }
  if (normalized.includes('deepam') || normalized.includes('vilakku') || normalized.includes('kuber')) {
    return brassKuberDeepamImg;
  }
  if (normalized.includes('rudraksha') || normalized.includes('mala')) return rudrakshaImg;
  if (normalized.includes('thali')) return pujaThaliImg;
  if (normalized.includes('atelier') || normalized.includes('foundry') || normalized.includes('craft')) {
    return atelierCraftImg;
  }
  if (normalized.includes('amulet') || normalized.includes('copper') || normalized.includes('kavach') || normalized.includes('yantra')) {
    return hinduAmuletImg;
  }
  return brassDiyaImg;
}

export interface AdminCatalogOverviewDto {
  categories: CatalogCategory[];
  products: CatalogProduct[];
  sellableUnits: SellableUnitRecord[];
  bundles: CatalogBundle[];
  collections: CatalogCollection[];
  media: {
    imageKitConfigured: boolean;
    imageKitUrlEndpoint: string | null;
    b2Configured: boolean;
    b2BucketName: string | null;
  };
}

export interface CsvImportResultDto {
  dryRun: boolean;
  applied: boolean;
  createdCount: number;
  updatedCount: number;
  validRowCount: number;
  errors: Array<{ rowNumber: number; field: string; message: string }>;
}

async function catalogRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    token?: string | null;
    body?: Record<string, unknown>;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }
    | null;

  if (!res.ok || !payload || !payload.ok) {
    const errObj = payload && !payload.ok ? payload.error : null;
    throw new ApiClientError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? 'Catalogue request failed.',
      errObj?.details,
    );
  }

  return payload.data;
}

export const catalogApi = {
  // Public Storefront APIs
  listPublicCategories: () =>
    catalogRequest<{ categories: CatalogCategory[] }>('/api/v1/catalog/categories'),

  searchPublicProducts: (params: {
    q?: string;
    category?: string;
    occasion?: string;
    inStockOnly?: boolean;
    sort?: 'relevance' | 'price_asc' | 'price_desc';
  } = {}) => {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.category) search.set('category', params.category);
    if (params.occasion) search.set('occasion', params.occasion);
    if (params.inStockOnly) search.set('inStockOnly', 'true');
    if (params.sort) search.set('sort', params.sort);
    const qs = search.toString();
    return catalogRequest<{ products: CatalogProduct[]; total: number; query: string | null }>(
      `/api/v1/catalog/products${qs ? `?${qs}` : ''}`,
    );
  },

  listPublicBundles: () =>
    catalogRequest<{ bundles: CatalogBundle[] }>('/api/v1/catalog/bundles'),

  getPublicProductBySlug: (slug: string) =>
    catalogRequest<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(slug)}`),

  listPublicCollections: () =>
    catalogRequest<{ collections: CatalogCollection[] }>('/api/v1/catalog/collections'),

  // Owner Admin MFA-Protected APIs
  getAdminOverview: (token: string) =>
    catalogRequest<AdminCatalogOverviewDto>('/api/v1/admin/catalog/overview', { token }),

  updateCategoryStatus: (token: string, categoryId: string, status: PublishStatus) =>
    catalogRequest<CatalogCategory>(`/api/v1/admin/catalog/categories/${encodeURIComponent(categoryId)}`, {
      method: 'PATCH',
      token,
      body: { status },
    }),

  createProduct: (token: string, input: CreateProductInput) =>
    catalogRequest<CatalogProduct>('/api/v1/admin/catalog/products', {
      method: 'POST',
      token,
      body: input as unknown as Record<string, unknown>,
    }),

  createBundle: (token: string, input: CreateBundleInput) =>
    catalogRequest<CatalogBundle>('/api/v1/admin/catalog/bundles', {
      method: 'POST',
      token,
      body: input as unknown as Record<string, unknown>,
    }),

  createCollection: (
    token: string,
    input: {
      slug: string;
      title: string;
      description: string;
      status: 'active' | 'draft';
      productSlugs: string[];
    },
  ) =>
    catalogRequest<CatalogCollection>('/api/v1/admin/catalog/collections', {
      method: 'POST',
      token,
      body: input,
    }),

  updateCollectionStatus: (
    token: string,
    collectionId: string,
    status: 'active' | 'draft',
  ) =>
    catalogRequest<CatalogCollection>(
      `/api/v1/admin/catalog/collections/${encodeURIComponent(collectionId)}`,
      {
        method: 'PATCH',
        token,
        body: { status },
      },
    ),

  exportCsvText: async (token: string): Promise<string> => {
    const res = await fetch('/api/v1/admin/catalog/export.csv', {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'CHINTAMANI-SPA',
      },
    });
    if (!res.ok) {
      throw new ApiClientError(res.status, 'EXPORT_FAILED', 'Unable to export catalogue CSV.');
    }
    return res.text();
  },

  importCsv: (token: string, csvText: string, dryRun: boolean) =>
    catalogRequest<CsvImportResultDto>('/api/v1/admin/catalog/import-csv', {
      method: 'POST',
      token,
      body: { csvText, dryRun },
    }),
};
