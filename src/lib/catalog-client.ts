import rudrakshaImg from '../assets/images/rudraksha-mala.jpg';
import brassDiyaImg from '../assets/images/brass-diya.jpg';
import pujaThaliImg from '../assets/images/puja-thali-set.jpg';
import hinduAmuletImg from '../assets/images/hindu-amulet.jpg';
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
  'brass-diya': brassDiyaImg,
  'puja-thali-set': pujaThaliImg,
  'hindu-amulet': hinduAmuletImg,
};

export function resolveCatalogImage(imageKey: string, imageUrl?: string | null): string {
  if (imageUrl && (imageUrl.startsWith('https://') || imageUrl.startsWith('http://'))) {
    return imageUrl;
  }
  return IMAGE_KEY_MAP[imageKey] ?? brassDiyaImg;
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
