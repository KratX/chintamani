import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import { PUBLISHED_JOURNAL_SEED } from '../../data/editorial-collections-journal.ts';
import {
  buildArticleJsonLd,
  formatCmsCategoryLabel,
} from '../../domain/cms-seo.ts';
import { resolveCatalogImage } from '../../lib/catalog-client.ts';
import { cmsSeoApi } from '../../lib/cms-seo-client.ts';
import type { CmsArticleDto, CmsPolicyPageDto } from '../../services/cms-seo-store.ts';
import { CmsDocumentRenderer } from './CmsDocumentRenderer.tsx';
import { EditorialImage, LuxButton } from './StorefrontMotifs.tsx';

export function useSeoHead(input: {
  title: string;
  description: string;
  canonicalPath: string;
  jsonLd?: Record<string, unknown>;
}) {
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    document.title = input.title;

    const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let tag = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attr, key);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    const canonicalUrl = `${window.location.origin}${input.canonicalPath}`;
    upsertMeta('name', 'description', input.description);
    upsertMeta('property', 'og:title', input.title);
    upsertMeta('property', 'og:description', input.description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:site_name', 'CHINTAMANI');
    upsertMeta('name', 'twitter:title', input.title);
    upsertMeta('name', 'twitter:description', input.description);

    let canonicalLink = document.head.querySelector(
      'link[rel="canonical"]',
    ) as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    const scriptId = 'chintamani-seo-jsonld';
    let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (input.jsonLd) {
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.id = scriptId;
        scriptEl.type = 'application/ld+json';
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = JSON.stringify(input.jsonLd);
    } else if (scriptEl) {
      scriptEl.remove();
    }
  }, [input.title, input.description, input.canonicalPath, input.jsonLd]);
}

const FALLBACK_JOURNAL_ARTICLES: CmsArticleDto[] = PUBLISHED_JOURNAL_SEED.map((art) => ({
  ...art,
  status: 'published',
  currentRevisionNumber: 1,
  scheduledPublishAt: null,
  createdAt: art.publishedAt,
  updatedAt: art.publishedAt,
}));

export function JournalIndexView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [articles, setArticles] = useState<CmsArticleDto[]>(FALLBACK_JOURNAL_ARTICLES);
  const [loading, setLoading] = useState(false);

  useSeoHead({
    title: 'CHINTAMANI Journal — Brass Care, Rudraksha & Home Ritual Notes',
    description:
      'Notes from CHINTAMANI on solid brass care, five-mukhi Rudraksha inspection, and Indian home altar practices.',
    canonicalPath: '/journal',
  });

  useEffect(() => {
    let active = true;
    cmsSeoApi
      .listPublishedArticles()
      .then((res) => {
        if (active && res.articles.length > 0) setArticles(res.articles);
      })
      .catch(() => {
        if (active) setArticles(FALLBACK_JOURNAL_ARTICLES);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-[var(--g-main)] pt-12 pb-20">
      <div className="wrap space-y-10">
        <header className="border-b border-[var(--line)] pb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-[13px] font-normal text-[#8B5E2A]">
              Field notes &amp; material care
            </p>
            <h1 className="font-display text-[clamp(36px,4.8vw,56px)] font-normal leading-[1.06] tracking-[-0.025em] text-[#211811]">
              Chintamani <em className="italic text-[#8B5E2A]">Journal</em>
            </h1>
            <p className="text-[16px] leading-[1.6] text-[var(--ink-soft)]">
              Factual notes on unlacquered brass maintenance, natural Rudraksha inspection, and
              everyday home altar setup.
            </p>
          </div>
          <p className="font-mono tabular-nums text-[13px] text-[var(--muted)]">
            {articles.length} {articles.length === 1 ? 'edition' : 'editions'}
          </p>
        </header>

        {loading ? (
          <div className="py-12 text-[16px] text-[var(--muted)]">Loading journal notes...</div>
        ) : articles.length === 0 ? (
          <div className="ts-card p-12 text-center text-[16px] text-[var(--muted)]">
            No published journal notes yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
            {articles.map((article) => (
              <article
                key={article.id}
                className="ts-card ts-card--linked flex flex-col justify-between"
              >
                <div data-visual="">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/journal/${article.slug}`)}
                    aria-label={`Read ${article.title}`}
                    className="block aspect-[16/10] w-full bg-[var(--g-alt)] border-b border-[var(--line)] overflow-hidden cursor-pointer"
                  >
                    <EditorialImage
                      src={resolveCatalogImage(article.coverImageKey, null)}
                      alt={article.title}
                      fallbackTitle={article.title}
                      className="ts-card-img h-full w-full object-cover"
                    />
                  </button>
                </div>

                <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--muted)]">
                      <span>{formatCmsCategoryLabel(article.category)}</span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[13px]">
                        <Clock className="h-3.5 w-3.5" />
                        {article.readingTimeMinutes} min
                      </span>
                    </div>

                    <h2 className="font-display text-[24px] font-normal leading-[1.22] tracking-[-0.015em] text-[var(--ink)]">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/journal/${article.slug}`)}
                        className="text-left hover:text-[var(--action)] transition-colors cursor-pointer"
                      >
                        {article.title}
                      </button>
                    </h2>

                    <p className="text-[16px] leading-[1.58] text-[var(--ink-soft)]">
                      {article.excerpt}
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--line)] pt-4 text-[13px]">
                    <span className="font-mono text-[var(--muted)]">
                      {(article.publishedAt ?? article.updatedAt).slice(0, 10)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/journal/${article.slug}`)}
                      className="ts-link text-[14px] font-medium text-[var(--ink)] hover:text-[var(--action)]"
                    >
                      <span>Read note</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function JournalArticleView({
  slug,
  onNavigate,
}: {
  slug: string;
  onNavigate: (path: string) => void;
}) {
  const [article, setArticle] = useState<CmsArticleDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    const fallbackMatch =
      FALLBACK_JOURNAL_ARTICLES.find((a) => a.slug.toLowerCase() === slug.toLowerCase()) ?? null;
    if (fallbackMatch) {
      setArticle(fallbackMatch);
      setLoading(false);
      setNotFound(false);
    } else {
      setLoading(true);
      setNotFound(false);
    }
    cmsSeoApi
      .getPublishedArticle(slug)
      .then((res) => {
        if (active) {
          setArticle(res.article);
          setNotFound(false);
        }
      })
      .catch(() => {
        if (!active) return;
        if (fallbackMatch) {
          setArticle(fallbackMatch);
          setNotFound(false);
        } else {
          setArticle(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://chintamani.in';

  useSeoHead({
    title: article?.metaTitle ?? 'CHINTAMANI Journal',
    description:
      article?.metaDescription ?? 'Craft heritage and material care notes from CHINTAMANI.',
    canonicalPath: `/journal/${slug}`,
    jsonLd: article
      ? buildArticleJsonLd({
          baseUrl: origin,
          slug: article.slug,
          title: article.title,
          excerpt: article.excerpt,
          authorName: article.authorName,
          publishedAt: article.publishedAt,
          updatedAt: article.updatedAt,
        })
      : undefined,
  });

  if (loading) {
    return (
      <div className="wrap py-20 text-center text-[16px] text-[var(--muted)]">
        Loading article...
      </div>
    );
  }

  if (notFound || !article) {
    return (
      <div className="wrap py-20 text-center space-y-4">
        <h1 className="font-display text-[36px] font-normal text-[var(--ink)]">
          Article not published
        </h1>
        <p className="text-[16px] text-[var(--ink-soft)]">
          This journal note may still be in review or has moved.
        </p>
        <LuxButton variant="primary" onClick={() => onNavigate('/journal')}>
          Return to journal
        </LuxButton>
      </div>
    );
  }

  return (
    <article className="bg-[var(--g-main)] pt-12 pb-20">
      <div className="wrap">
        <div className="mx-auto max-w-[760px] space-y-8">
          <button
            type="button"
            onClick={() => onNavigate('/journal')}
            className="ts-link text-[14px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to journal</span>
          </button>

          <header className="space-y-4 border-b border-[var(--line)] pb-7">
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[var(--muted)]">
              <span>{formatCmsCategoryLabel(article.category)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{article.readingTimeMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {(article.publishedAt ?? article.updatedAt).slice(0, 10)}
              </span>
            </div>

            <h1 className="font-display text-[clamp(34px,4.5vw,50px)] font-normal leading-[1.08] tracking-[-0.025em] text-[var(--ink)]">
              {article.title}
            </h1>

            {article.subtitle && (
              <p className="text-[18px] leading-[1.55] text-[var(--ink-soft)]">
                {article.subtitle}
              </p>
            )}
          </header>

          <div
            data-visual=""
            className="aspect-[16/10] w-full rounded-[var(--r-lg)] bg-[var(--g-alt)] border border-[var(--line)] overflow-hidden"
          >
            <EditorialImage
              src={resolveCatalogImage(article.coverImageKey, null)}
              alt={article.title}
              fallbackTitle={article.title}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="ts-card p-7 sm:p-10">
            <CmsDocumentRenderer doc={article.contentDoc} />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-[var(--line)] pt-6">
            <p className="text-[16px] text-[var(--ink-soft)]">
              Browse sand-cast brass lamps and knotted Rudraksha malas dispatched across India.
            </p>
            <LuxButton variant="primary" size="md" onClick={() => onNavigate('/shop')}>
              Browse catalogue
            </LuxButton>
          </div>
        </div>
      </div>
    </article>
  );
}

export function PolicyPageView({
  slug,
  onNavigate,
}: {
  slug: string;
  onNavigate: (path: string) => void;
}) {
  const [policies, setPolicies] = useState<CmsPolicyPageDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    cmsSeoApi
      .listPolicyPages()
      .then((res) => {
        if (active) setPolicies(res.policies);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activePolicy = policies.find((p) => p.slug === slug) ?? policies[0] ?? null;

  useSeoHead({
    title: activePolicy ? `${activePolicy.title} | CHINTAMANI` : 'Store Policies | CHINTAMANI',
    description:
      activePolicy?.summary ??
      'CHINTAMANI shipping calendar, order finality, DPDP privacy, and legal metrology policies.',
    canonicalPath: `/policies/${activePolicy?.slug ?? slug}`,
  });

  return (
    <div className="bg-[var(--g-main)] pt-12 pb-20">
      <div className="wrap space-y-8">
        <header className="border-b border-[var(--line)] pb-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div className="space-y-2">
            <p className="text-[13px] font-normal text-[#8B5E2A]">Statutory disclosures</p>
            <h1 className="font-display text-[clamp(34px,4.2vw,48px)] font-normal leading-[1.08] tracking-[-0.025em] text-[#211811]">
              {activePolicy?.title ?? 'Store Policies'}
            </h1>
          </div>
          {activePolicy && (
            <p className="font-mono text-[13px] text-[var(--muted)] whitespace-nowrap">
              {activePolicy.versionLabel} · Effective {activePolicy.effectiveDateIst}
            </p>
          )}
        </header>

        {loading ? (
          <div className="py-10 text-[16px] text-[var(--muted)]">Loading policy document...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <nav
              aria-label="Storefront Policies"
              className="lg:col-span-4 ts-card divide-y divide-[var(--line)]"
            >
              {policies.map((pol) => {
                const isSelected = activePolicy?.slug === pol.slug;
                return (
                  <button
                    key={pol.slug}
                    type="button"
                    onClick={() => onNavigate(`/policies/${pol.slug}`)}
                    className={`w-full px-5 py-4 text-left transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-[var(--g-alt)]'
                        : 'bg-[var(--card)] hover:bg-[var(--g-main)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[15px] ${
                          isSelected
                            ? 'font-semibold text-[var(--ink)]'
                            : 'font-medium text-[var(--ink-soft)]'
                        }`}
                      >
                        {pol.title}
                      </span>
                      <span className="font-mono text-[13px] text-[var(--muted)] shrink-0">
                        {pol.versionLabel}
                      </span>
                    </div>
                    <p className="text-[14px] leading-[1.45] text-[var(--muted)] line-clamp-2">
                      {pol.summary}
                    </p>
                  </button>
                );
              })}
            </nav>

            {activePolicy && (
              <div className="lg:col-span-8 ts-card p-7 sm:p-10 space-y-6">
                <p className="text-[16px] leading-[1.6] text-[var(--ink-soft)] border-b border-[var(--line)] pb-5">
                  {activePolicy.summary}
                </p>

                <CmsDocumentRenderer doc={activePolicy.contentDoc} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
