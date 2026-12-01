/**
 * Stage 10 — Typed Frontend API Client for Editorial Journal CMS,
 * Versioned Policy Pages, Homepage Curation, and SEO Redirects.
 */

import { ApiClientError } from './auth-client.ts';
import type {
  CmsArticleCategory,
  CmsArticleStatus,
  CmsDocument,
} from '../domain/cms-seo.ts';
import type {
  CmsArticleDto,
  CmsPolicyPageDto,
  HomepageConfigDto,
  SeoRedirectDto,
} from '../services/cms-seo-store.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !payload?.ok || payload.data === undefined) {
    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'INTERNAL_ERROR',
      payload?.error?.message ?? 'Request failed. Please try again.',
      payload?.error?.details,
    );
  }
  return payload.data;
}

export const cmsSeoApi = {
  // Public Storefront Reads
  getHomepageConfig() {
    return requestJson<{ homepage: HomepageConfigDto }>('/api/v1/cms/homepage');
  },

  listPublishedArticles() {
    return requestJson<{ articles: CmsArticleDto[] }>('/api/v1/cms/journal');
  },

  getPublishedArticle(slug: string) {
    return requestJson<{ article: CmsArticleDto }>(
      `/api/v1/cms/journal/${encodeURIComponent(slug)}`,
    );
  },

  listPolicyPages() {
    return requestJson<{ policies: CmsPolicyPageDto[] }>('/api/v1/cms/policies');
  },

  getPolicyPage(slug: string) {
    return requestJson<{ policy: CmsPolicyPageDto }>(
      `/api/v1/cms/policies/${encodeURIComponent(slug)}`,
    );
  },

  // Owner Admin CMS Articles
  listAdminArticles(token: string) {
    return requestJson<{
      articles: CmsArticleDto[];
      summary: { total: number; published: number; scheduled: number; drafts: number };
    }>('/api/v1/admin/cms/articles', { token });
  },

  createAdminArticle(
    token: string,
    body: {
      slug: string;
      title: string;
      subtitle?: string;
      category: CmsArticleCategory;
      status: CmsArticleStatus;
      coverImageKey?: string;
      excerpt: string;
      contentDoc: CmsDocument;
      metaTitle?: string;
      metaDescription?: string;
      scheduledPublishAt?: string | null;
    },
  ) {
    return requestJson<{ article: CmsArticleDto }>('/api/v1/admin/cms/articles', {
      method: 'POST',
      token,
      body,
    });
  },

  updateAdminArticle(
    token: string,
    articleId: string,
    body: {
      title?: string;
      subtitle?: string;
      category?: CmsArticleCategory;
      status?: CmsArticleStatus;
      excerpt?: string;
      contentDoc?: CmsDocument;
      metaTitle?: string;
      metaDescription?: string;
      scheduledPublishAt?: string | null;
      changeSummary: string;
    },
  ) {
    return requestJson<{ article: CmsArticleDto }>(
      `/api/v1/admin/cms/articles/${encodeURIComponent(articleId)}`,
      {
        method: 'PATCH',
        token,
        body,
      },
    );
  },

  rollbackAdminArticle(
    token: string,
    articleId: string,
    body: { targetRevisionNumber: number; reason: string },
  ) {
    return requestJson<{ article: CmsArticleDto }>(
      `/api/v1/admin/cms/articles/${encodeURIComponent(articleId)}/rollback`,
      {
        method: 'POST',
        token,
        body,
      },
    );
  },

  // Owner Admin Versioned Policies
  listAdminPolicies(token: string) {
    return requestJson<{ policies: CmsPolicyPageDto[] }>('/api/v1/admin/cms/policies', {
      token,
    });
  },

  updateAdminPolicy(
    token: string,
    slug: string,
    body: {
      title?: string;
      summary?: string;
      contentDoc: CmsDocument;
      effectiveDateIst?: string;
      reason?: string;
    },
  ) {
    return requestJson<{ policy: CmsPolicyPageDto }>(
      `/api/v1/admin/cms/policies/${encodeURIComponent(slug)}`,
      {
        method: 'PATCH',
        token,
        body,
      },
    );
  },

  // Owner Admin Homepage Curation
  getAdminHomepage(token: string) {
    return requestJson<{ homepage: HomepageConfigDto }>('/api/v1/admin/cms/homepage', {
      token,
    });
  },

  updateAdminHomepage(
    token: string,
    body: Partial<Omit<HomepageConfigDto, 'id' | 'updatedAt'>>,
  ) {
    return requestJson<{ homepage: HomepageConfigDto }>('/api/v1/admin/cms/homepage', {
      method: 'PATCH',
      token,
      body,
    });
  },

  // Owner Admin SEO Redirects
  listAdminRedirects(token: string) {
    return requestJson<{ redirects: SeoRedirectDto[] }>('/api/v1/admin/seo/redirects', {
      token,
    });
  },

  createAdminRedirect(
    token: string,
    body: { sourcePath: string; targetPath: string; statusCode: 301 | 302; reason: string },
  ) {
    return requestJson<{ redirect: SeoRedirectDto }>('/api/v1/admin/seo/redirects', {
      method: 'POST',
      token,
      body,
    });
  },

  toggleAdminRedirect(token: string, id: string, isActive: boolean) {
    return requestJson<{ redirect: SeoRedirectDto }>(
      `/api/v1/admin/seo/redirects/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        token,
        body: { isActive },
      },
    );
  },

  deleteAdminRedirect(token: string, id: string) {
    return requestJson<{ redirect: SeoRedirectDto }>(
      `/api/v1/admin/seo/redirects/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        token,
      },
    );
  },
};
