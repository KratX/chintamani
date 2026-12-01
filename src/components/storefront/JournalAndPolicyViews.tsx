import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Clock, FileText, ShieldCheck } from 'lucide-react';
import {
  buildArticleJsonLd,
  formatCmsCategoryLabel,
} from '../../domain/cms-seo.ts';
import { resolveCatalogImage } from '../../lib/catalog-client.ts';
import { cmsSeoApi } from '../../lib/cms-seo-client.ts';
import type { CmsArticleDto, CmsPolicyPageDto } from '../../services/cms-seo-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';
import { CmsDocumentRenderer } from './CmsDocumentRenderer.tsx';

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

export function JournalIndexView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [articles, setArticles] = useState<CmsArticleDto[]>([]);
  const [loading, setLoading] = useState(true);

  useSeoHead({
    title: 'CHINTAMANI Journal — Sacred Brass Care, Rudraksha & Ritual Etiquette',
    description:
      'Editorial notes from CHINTAMANI on Moradabad brass care, five-mukhi Nepali Rudraksha authenticity, and calm Indian home altar rituals.',
    canonicalPath: '/journal',
  });

  useEffect(() => {
    let active = true;
    cmsSeoApi
      .listPublishedArticles()
      .then((res) => {
        if (active) setArticles(res.articles);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 space-y-10">
      <div className="border-b border-[#DFD6C7] pb-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Editorial Journal &middot; Craft &amp; Ritual Notes
          </p>
          <h1 className="mt-2 font-display text-4xl sm:text-5xl font-semibold text-[#1C1714]">
            The CHINTAMANI Journal
          </h1>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#5A4F47]">
            Quiet, factual writing on solid brass maintenance, organic Rudraksha inspection, and
            thoughtful home altar etiquette.
          </p>
        </div>
        <StatusIndicator tone="nominal" label={`${articles.length} Published Editions`} />
      </div>

      {loading ? (
        <div className="border border-[#DFD6C7] bg-white p-10 text-sm text-[#5A4F47]">
          Loading published craft notes...
        </div>
      ) : articles.length === 0 ? (
        <div className="border border-dashed border-[#C6B9A6] bg-white p-12 text-center space-y-2">
          <BookOpen className="mx-auto h-6 w-6 text-[#9A6B2F]" />
          <p className="text-sm font-medium text-[#1C1714]">No published journal editions yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {articles.map((article) => (
            <article
              key={article.id}
              className="border border-[#DFD6C7] bg-white flex flex-col overflow-hidden"
            >
              <div className="aspect-[16/9] w-full bg-[#F3ECE1] border-b border-[#E6DDD0] overflow-hidden">
                <img
                  src={resolveCatalogImage(article.coverImageKey, null)}
                  alt={article.title}
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                      {formatCmsCategoryLabel(article.category)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[#786B60]">
                      <Clock className="h-3 w-3" />
                      {article.readingTimeMinutes} min read
                    </span>
                  </div>

                  <h2 className="font-display text-2xl font-semibold leading-snug text-[#1C1714]">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/journal/${article.slug}`)}
                      className="text-left hover:text-[#7C2D12] transition-colors cursor-pointer"
                    >
                      {article.title}
                    </button>
                  </h2>

                  <p className="text-sm leading-relaxed text-[#5A4F47]">{article.excerpt}</p>
                </div>

                <div className="flex items-center justify-between border-t border-[#E6DDD0] pt-4 text-xs">
                  <span className="font-mono text-[#786B60]">
                    {(article.publishedAt ?? article.updatedAt).slice(0, 10)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/journal/${article.slug}`)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#7C2D12] hover:underline cursor-pointer"
                  >
                    <span>Read Edition</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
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
    setLoading(true);
    setNotFound(false);
    cmsSeoApi
      .getPublishedArticle(slug)
      .then((res) => {
        if (active) setArticle(res.article);
      })
      .catch(() => {
        if (active) {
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
    title: article?.metaTitle ?? 'CHINTAMANI Editorial Journal',
    description:
      article?.metaDescription ??
      'Craft heritage and ritual care guidance from CHINTAMANI.',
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
      <div className="mx-auto max-w-3xl px-4 py-20 text-center text-sm text-[#5A4F47]">
        Loading editorial edition...
      </div>
    );
  }

  if (notFound || !article) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold text-[#1C1714]">
          Article not published
        </h1>
        <p className="text-sm text-[#5A4F47]">
          This journal article may still be in editorial draft review or has moved.
        </p>
        <Button variant="primary" onClick={() => onNavigate('/journal')}>
          Return to Journal
        </Button>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-3xl px-4 sm:px-6 pt-10 space-y-8">
      <button
        type="button"
        onClick={() => onNavigate('/journal')}
        className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#5A4F47] hover:text-[#7C2D12] cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Journal
      </button>

      <header className="space-y-4 border-b border-[#DFD6C7] pb-7">
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="font-semibold uppercase tracking-[0.18em] text-[#9A6B2F]">
            {formatCmsCategoryLabel(article.category)}
          </span>
          <span className="text-[#C6B9A6]">&middot;</span>
          <span className="font-mono text-[#5A4F47]">{article.readingTimeMinutes} min read</span>
          <span className="text-[#C6B9A6]">&middot;</span>
          <span className="font-mono text-[#5A4F47]">
            {(article.publishedAt ?? article.updatedAt).slice(0, 10)}
          </span>
        </div>

        <h1 className="font-display text-4xl sm:text-5xl font-semibold leading-tight text-[#1C1714]">
          {article.title}
        </h1>

        {article.subtitle && (
          <p className="text-base leading-relaxed text-[#5A4F47]">{article.subtitle}</p>
        )}
      </header>

      <div className="aspect-[16/9] w-full border border-[#DFD6C7] bg-[#F3ECE1] overflow-hidden">
        <img
          src={resolveCatalogImage(article.coverImageKey, null)}
          alt={article.title}
          className="h-full w-full object-cover"
        />
      </div>

      <div className="border border-[#DFD6C7] bg-white p-7 sm:p-10">
        <CmsDocumentRenderer doc={article.contentDoc} />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-[#DFD6C7] bg-[#FAF7F2] p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
            Explore the Craft
          </p>
          <p className="mt-1 text-sm text-[#3E352F]">
            Discover hand-cast brass lamps and lab-checked Rudraksha malas dispatched across India.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => onNavigate('/shop')}>
          Shop Catalogue
        </Button>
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
    title: activePolicy ? `${activePolicy.title} | CHINTAMANI` : 'Storefront Policies | CHINTAMANI',
    description:
      activePolicy?.summary ??
      'CHINTAMANI shipping calendar, order finality, DPDP privacy, and legal metrology policies.',
    canonicalPath: `/policies/${activePolicy?.slug ?? slug}`,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 space-y-8">
      <div className="border-b border-[#DFD6C7] pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Transparent Store Governance &middot; Versioned Policies
          </p>
          <h1 className="mt-1.5 font-display text-4xl font-semibold text-[#1C1714]">
            {activePolicy?.title ?? 'CHINTAMANI Store Policies'}
          </h1>
        </div>
        {activePolicy && (
          <div className="shrink-0 whitespace-nowrap">
            <StatusIndicator
              tone="nominal"
              label={`Version ${activePolicy.versionLabel} · Effective ${activePolicy.effectiveDateIst}`}
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="border border-[#DFD6C7] bg-white p-8 text-sm text-[#5A4F47]">
          Loading store policy document...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Policy Directory Navigation */}
          <nav
            aria-label="Storefront Policies"
            className="lg:col-span-4 border border-[#DFD6C7] bg-white divide-y divide-[#E6DDD0]"
          >
            {policies.map((pol) => {
              const isSelected = activePolicy?.slug === pol.slug;
              return (
                <button
                  key={pol.slug}
                  type="button"
                  onClick={() => onNavigate(`/policies/${pol.slug}`)}
                  className={`w-full px-5 py-4 text-left transition-colors cursor-pointer space-y-1 ${
                    isSelected
                      ? 'bg-[#F9F0EC] border-l-2 border-[#7C2D12]'
                      : 'bg-white hover:bg-[#FAF7F2]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#1C1714]">{pol.title}</span>
                    <span className="font-mono text-[10px] text-[#9A6B2F] shrink-0">
                      {pol.versionLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A4F47] line-clamp-2">{pol.summary}</p>
                </button>
              );
            })}
          </nav>

          {/* Policy Document Body */}
          {activePolicy && (
            <div className="lg:col-span-8 border border-[#DFD6C7] bg-white p-7 sm:p-9 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD0] pb-4 text-xs text-[#5A4F47]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1714]">
                  <FileText className="h-3.5 w-3.5 text-[#9A6B2F]" />
                  <span>Canonical Route: /policies/{activePolicy.slug}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[#2D5A3D]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>
                    {activePolicy.versionLabel} &middot; {activePolicy.effectiveDateIst}
                  </span>
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[#5A4F47] bg-[#FAF7F2] border border-[#E6DDD0] p-4">
                {activePolicy.summary}
              </p>

              <CmsDocumentRenderer doc={activePolicy.contentDoc} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
