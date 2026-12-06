/**
 * Stage 10 — Editorial Journal CMS (Sanitized Structured JSON + Full Revisions & Rollback),
 * Versioned Policy Pages (incl. Order Finality), Homepage Section Curation,
 * SEO 301/302 Redirects, and Dynamic Sitemap / Robots.txt Store.
 */

import crypto from 'crypto';
import type { ApiErrorCode } from '../lib/api-response.ts';
import type { AppEnv } from '../lib/env.ts';
import {
  bumpPolicyVersionLabel,
  estimateReadingMinutes,
  generateRobotsTxt,
  generateSitemapXml,
  MAX_FEATURED_HOMEPAGE_PRODUCTS,
  normalizeInternalPath,
  normalizeSlug,
  sanitizeCmsDocument,
  sanitizePlainCmsText,
  validateRedirectRule,
  type CmsArticleCategory,
  type CmsArticleStatus,
  type CmsDocument,
} from '../domain/cms-seo.ts';
import type { CatalogStore } from './catalog-store.ts';

export class CmsSeoServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CmsSeoServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface CmsArticleRevisionDto {
  id: string;
  articleId: string;
  revisionNumber: number;
  title: string;
  excerpt: string;
  contentDoc: CmsDocument;
  changeSummary: string;
  createdByUserId: string | null;
  createdAt: string;
}

export interface CmsArticleDto {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: CmsArticleCategory;
  status: CmsArticleStatus;
  coverImageKey: string;
  excerpt: string;
  contentDoc: CmsDocument;
  readingTimeMinutes: number;
  metaTitle: string;
  metaDescription: string;
  authorName: string;
  currentRevisionNumber: number;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revisions?: CmsArticleRevisionDto[];
}

export interface CmsPolicyPageDto {
  id: string;
  slug: string;
  title: string;
  versionLabel: string;
  summary: string;
  contentDoc: CmsDocument;
  effectiveDateIst: string;
  updatedByUserId: string | null;
  updatedAt: string;
}

export interface HomepageConfigDto {
  id: 'default';
  announcementBarEnabled: boolean;
  announcementBarText: string;
  heroEyebrow: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroPrimaryCtaLabel: string;
  heroPrimaryCtaPath: string;
  featuredSectionTitle: string;
  featuredProductSlugs: string[];
  journalSectionEnabled: boolean;
  updatedAt: string;
}

export interface SeoRedirectDto {
  id: string;
  sourcePath: string;
  targetPath: string;
  statusCode: 301 | 302;
  isActive: boolean;
  hitCount: number;
  reason: string;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface InternalArticle extends Omit<CmsArticleDto, 'revisions'> {
  revisions: CmsArticleRevisionDto[];
}

export class CmsSeoStore {
  private readonly articles = new Map<string, InternalArticle>();
  private readonly policies = new Map<string, CmsPolicyPageDto>();
  private readonly redirects = new Map<string, SeoRedirectDto>();
  private homepage: HomepageConfigDto;

  private readonly deps: {
    catalogStore: CatalogStore;
    env?: AppEnv;
  };

  constructor(deps: {
    catalogStore: CatalogStore;
    env?: AppEnv;
  }) {
    this.deps = deps;
    const nowIso = new Date().toISOString();
    this.homepage = {
      id: 'default',
      announcementBarEnabled: true,
      announcementBarText: 'Free pan-India shipping above ₹1,499 · Tax-inclusive MRP',
      heroEyebrow: 'Moradabad Brass · Verified Rudraksha · India D2C',
      heroHeadline: 'Sacred Craft for the Quiet Home Altar',
      heroSubheadline:
        'Hand-cast brass lamps, honest material weight disclosures, and ceremonial essentials dispatched Monday to Saturday across India.',
      heroPrimaryCtaLabel: 'Explore Sacred Craft',
      heroPrimaryCtaPath: '/shop',
      featuredSectionTitle: 'Foundational Altar Pieces',
      featuredProductSlugs: this.deps.catalogStore
        .searchPublicProducts({})
        .slice(0, MAX_FEATURED_HOMEPAGE_PRODUCTS)
        .map((p) => p.slug),
      journalSectionEnabled: true,
      updatedAt: nowIso,
    };

    this.seedInitialEditorialContent(nowIso);
  }

  private seedInitialEditorialContent(nowIso: string): void {
    // 1. Seed 2 published Journal articles + 1 draft article (structured JSON only — zero raw HTML)
    const seededArticles: Array<Omit<InternalArticle, 'revisions'> & { changeSummary: string }> = [
      {
        id: 'art-brass-care-001',
        slug: 'caring-for-hand-cast-moradabad-brass',
        title: 'Caring for Hand-Cast Moradabad Brass Without Harsh Polishes',
        subtitle: 'Preserving warm living patina on daily sandhya diyas and puja thalis',
        category: 'brass_care',
        status: 'published',
        coverImageKey: 'brass_diya',
        excerpt:
          'Traditional sand-cast brass develops a quiet honey patina over years of oil lamps. Learn how tamarind, warm water, and cotton drying preserve heirloom weight without abrasive chemicals.',
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'paragraph',
              text: 'Every CHINTAMANI brass diya is poured in heavy sand moulds in Moradabad and finished by hand. Unlike thin spun metal coated in synthetic lacquer, honest solid brass responds naturally to sesame oil, camphor smoke, and monsoon humidity.',
            },
            {
              type: 'heading',
              level: 2,
              text: 'Daily Care After Evening Sandhya',
            },
            {
              type: 'bulletList',
              items: [
                'Allow the brass reservoir to cool completely before lifting spent cotton wicks.',
                'Wash gently with warm water and mild soap to clear soot before it carbonizes.',
                'Dry thoroughly with a soft, lint-free cotton cloth — lingering water droplets leave mineral rings.',
              ],
            },
            {
              type: 'callout',
              tone: 'brass',
              title: 'Why We Skip Chemical Lacquers',
              body: 'Clear synthetic lacquers peel and scorch when exposed to a live diya flame. Unlacquered heavy brass can be refreshed gently with tamarind pulp or pitambari whenever you wish to restore bright festival lustre.',
            },
            {
              type: 'quote',
              text: 'A lamp kept clean with care outlives three generations on the same household altar.',
              attribution: 'CHINTAMANI Craft Notes · Moradabad',
            },
          ],
        }),
        readingTimeMinutes: 3,
        metaTitle: 'Caring for Hand-Cast Moradabad Brass | CHINTAMANI Journal',
        metaDescription:
          'How to clean and preserve solid hand-cast brass diyas and puja thalis using warm water, tamarind, and dry cotton without harsh lacquer.',
        authorName: 'CHINTAMANI Editorial',
        currentRevisionNumber: 1,
        scheduledPublishAt: null,
        publishedAt: '2026-01-15T09:00:00.000Z',
        createdAt: '2026-01-15T09:00:00.000Z',
        updatedAt: nowIso,
        changeSummary: 'Initial published edition',
      },
      {
        id: 'art-rudraksha-002',
        slug: 'choosing-authentic-nepali-rudraksha',
        title: 'Understanding Five-Mukhi Nepali Rudraksha: Density, Faces & Knotting',
        subtitle: 'What honest physical inspection looks like before a mala reaches your home',
        category: 'rudraksha_guide',
        status: 'published',
        coverImageKey: 'rudraksha_mala',
        excerpt:
          'How natural Panchmukhi Elaeocarpus ganitrus beads differ from carved imitations, why traditional hand-knotting protects each bead, and how to care for organic seed malas.',
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'paragraph',
              text: 'A genuine Five-Mukhi Nepali Rudraksha carries five natural vertical clefts (mukhis) running cleanly from apex to base without glued seams or artificial drilling lines.',
            },
            {
              type: 'heading',
              level: 2,
              text: 'Three Factual Checks We Perform',
            },
            {
              type: 'bulletList',
              items: [
                'Visual seam check under magnification to confirm continuous organic partitions.',
                'Consistent 8 mm bead sizing paired with durable cotton thread knotting between all 108 beads plus guru bead.',
                'No synthetic dye baths — natural warm brown tones deepen slightly with light sandalwood or sesame oiling.',
              ],
            },
            {
              type: 'callout',
              tone: 'emerald',
              title: 'Organic Care Reminder',
              body: 'Remove your Rudraksha mala before bathing with soap or shampoo. Store in its breathable cotton pouch away from damp bathroom shelves.',
            },
          ],
        }),
        readingTimeMinutes: 3,
        metaTitle: 'Authentic Five-Mukhi Nepali Rudraksha Guide | CHINTAMANI',
        metaDescription:
          'Factual inspection guide for genuine 108-bead Nepali Rudraksha malas: mukhi clefts, hand-knotting, and organic care.',
        authorName: 'CHINTAMANI Editorial',
        currentRevisionNumber: 1,
        scheduledPublishAt: null,
        publishedAt: '2026-02-04T09:00:00.000Z',
        createdAt: '2026-02-04T09:00:00.000Z',
        updatedAt: nowIso,
        changeSummary: 'Initial published edition',
      },
      {
        id: 'art-draft-003',
        slug: 'preparing-a-calm-griha-pravesh-altar',
        title: 'Preparing a Calm Griha Pravesh Altar (Editorial Draft)',
        subtitle: 'Unpublished draft article — stays strictly hidden from public journal and sitemap',
        category: 'ritual_etiquette',
        status: 'draft',
        coverImageKey: 'puja_thali',
        excerpt:
          'Draft checklist for setting up a minimal, dignified home shrine when moving into a new residence.',
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'paragraph',
              text: 'Draft notes under custodian review before publication.',
            },
          ],
        }),
        readingTimeMinutes: 1,
        metaTitle: 'Griha Pravesh Altar Guide (Draft) | CHINTAMANI',
        metaDescription: 'Draft checklist for Griha Pravesh puja essentials.',
        authorName: 'CHINTAMANI Editorial',
        currentRevisionNumber: 1,
        scheduledPublishAt: null,
        publishedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        changeSummary: 'Initial draft',
      },
    ];

    for (const item of seededArticles) {
      const { changeSummary, ...article } = item;
      this.articles.set(article.id, {
        ...article,
        revisions: [
          {
            id: crypto.randomUUID(),
            articleId: article.id,
            revisionNumber: 1,
            title: article.title,
            excerpt: article.excerpt,
            contentDoc: article.contentDoc,
            changeSummary,
            createdByUserId: null,
            createdAt: article.createdAt,
          },
        ],
      });
    }

    // 2. Seed 4 Versioned Policy Pages (Blueprint v3.3)
    const seededPolicies: CmsPolicyPageDto[] = [
      {
        id: 'pol-shipping-dispatch',
        slug: 'shipping-dispatch',
        title: 'Shipping, Dispatch Calendar & Backorder Policy',
        versionLabel: 'v1.0',
        summary:
          'Mon–Sat 2:00 PM IST dispatch cutoff, whole-order protective packaging, and free pan-India shipping above ₹1,499 post-discount.',
        effectiveDateIst: '2026-01-01',
        updatedByUserId: null,
        updatedAt: nowIso,
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'heading',
              level: 2,
              text: 'Mon–Sat Working Dispatch Schedule',
            },
            {
              type: 'paragraph',
              text: 'All in-stock orders confirmed before 2:00 PM IST on Monday through Saturday enter our packing queue the same working day and dispatch within 2 working days. Sundays and notified Indian public holidays are non-dispatch days.',
            },
            {
              type: 'heading',
              level: 2,
              text: 'Whole-Order Protective Packaging',
            },
            {
              type: 'bulletList',
              items: [
                'Orders ship together as a single protective parcel — if your bag includes a prepaid backorder piece, the full order ships together on the promised restock dispatch date.',
                'Complimentary pan-India shipping applies automatically when your post-discount merchandise subtotal is ₹1,499 or higher.',
                'Gift orders include a price-free Gift Slip and are prepaid-only.',
              ],
            },
          ],
        }),
      },
      {
        id: 'pol-order-finality',
        slug: 'order-finality',
        title: 'Order Finality, Transit Damage Claims & Linked Replacements',
        versionLabel: 'v1.0',
        summary:
          'Clear pre-payment order finality terms plus complimentary ₹0 linked replacements for verified transit damage.',
        effectiveDateIst: '2026-01-01',
        updatedByUserId: null,
        updatedAt: nowIso,
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'heading',
              level: 2,
              text: 'Order Finality Acknowledgement',
            },
            {
              type: 'paragraph',
              text: 'Because artisan brass, Rudraksha malas, and ceremonial thalis are allocated and packed promptly upon payment or COD OTP verification, customers cannot self-cancel or alter shipping addresses after checkout confirmation.',
            },
            {
              type: 'callout',
              tone: 'emerald',
              title: 'Verified Transit Damage Protection',
              body: 'If your parcel arrives damaged or missing an item, open a Support Ticket inside /account within 48 hours of delivery and attach clear photos. Once verified, our custodian issues a Linked ₹0 Replacement Order with priority dispatch.',
            },
          ],
        }),
      },
      {
        id: 'pol-privacy-dpdp',
        slug: 'privacy-dpdp',
        title: 'Privacy & DPDP Consent Governance',
        versionLabel: 'v1.0',
        summary:
          'Granular opt-in controls for WhatsApp Utility, Email Releases, and Analytics under India’s Digital Personal Data Protection (DPDP) Act.',
        effectiveDateIst: '2026-01-01',
        updatedByUserId: null,
        updatedAt: nowIso,
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'heading',
              level: 2,
              text: 'Separation of Transactional & Promotional Channels',
            },
            {
              type: 'paragraph',
              text: 'Order confirmations, honest backorder notices, and sequential invoice PDFs are transactional and remain active for statutory fulfilment. Promotional emails, WhatsApp offers, and optional analytics remain strictly opt-in and can be toggled any time inside /account.',
            },
            {
              type: 'bulletList',
              items: [
                'Internal event pipelines transmit opaque UUIDs only — zero customer phone numbers, emails, or addresses ever enter message brokers.',
                'Private support photos and tax invoice PDFs are scoped strictly to the owning account and MFA-verified Owner Admin.',
              ],
            },
          ],
        }),
      },
      {
        id: 'pol-legal-metrology',
        slug: 'legal-metrology',
        title: 'Legal Metrology & Material Disclosure',
        versionLabel: 'v1.0',
        summary:
          'Tax-inclusive INR MRP transparency, net quantity, country of origin (India), and handcrafted weight tolerances.',
        effectiveDateIst: '2026-01-01',
        updatedByUserId: null,
        updatedAt: nowIso,
        contentDoc: sanitizeCmsDocument({
          type: 'doc',
          version: 1,
          blocks: [
            {
              type: 'heading',
              level: 2,
              text: 'Standard Packaged Commodity Disclosures',
            },
            {
              type: 'paragraph',
              text: 'Every CHINTAMANI product page publishes net quantity, dimensions in millimetres, approximate weight in grams, country of origin, and tax-inclusive Maximum Retail Price (MRP) in Indian Rupees (INR).',
            },
            {
              type: 'callout',
              tone: 'brass',
              title: 'Artisan Casting Tolerance',
              body: 'Hand-cast Moradabad brass pieces carry subtle tooling marks and may vary by ±15 grams per piece — a natural signature of sand-cast metalwork.',
            },
          ],
        }),
      },
    ];

    for (const pol of seededPolicies) {
      this.policies.set(pol.slug, pol);
    }

    // 3. Seed 2 canonical SEO 301 Redirects
    const seededRedirects: SeoRedirectDto[] = [
      {
        id: 'redir-brass-lamps-001',
        sourcePath: '/brass-lamps',
        targetPath: '/shop?category=brass-diya',
        statusCode: 301,
        isActive: true,
        hitCount: 0,
        reason: 'Legacy category alias preserved for brass diya SEO equity.',
        createdByUserId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'redir-sandhya-diya-002',
        sourcePath: '/sandhya-diya',
        targetPath: '/product/hand-cast-sandhya-brass-diya',
        statusCode: 301,
        isActive: true,
        hitCount: 0,
        reason: 'Short print-card vanity URL redirecting to canonical Sandhya Diya PDP.',
        createdByUserId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    for (const r of seededRedirects) {
      this.redirects.set(r.id, r);
    }
  }

  private promoteDueScheduledArticles(now: Date = new Date()): void {
    const nowMs = now.getTime();
    for (const article of this.articles.values()) {
      if (
        article.status === 'scheduled' &&
        article.scheduledPublishAt &&
        new Date(article.scheduledPublishAt).getTime() <= nowMs
      ) {
        article.status = 'published';
        article.publishedAt = article.scheduledPublishAt;
        article.updatedAt = now.toISOString();
      }
    }
  }

  private serializeArticle(
    article: InternalArticle,
    includeRevisions: boolean,
  ): CmsArticleDto {
    const { revisions, ...rest } = article;
    return includeRevisions
      ? {
          ...rest,
          revisions: [...revisions].sort((a, b) => b.revisionNumber - a.revisionNumber),
        }
      : { ...rest };
  }

  // ==========================================================================
  // Public Storefront Reads (Published Only — Zero Draft Leakage)
  // ==========================================================================

  public getHomepageConfig(): HomepageConfigDto {
    return { ...this.homepage, featuredProductSlugs: [...this.homepage.featuredProductSlugs] };
  }

  public listPublishedArticles(now?: Date): CmsArticleDto[] {
    this.promoteDueScheduledArticles(now);
    return Array.from(this.articles.values())
      .filter((a) => a.status === 'published')
      .sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt))
      .map((a) => this.serializeArticle(a, false));
  }

  public getPublishedArticleBySlug(slug: string, now?: Date): CmsArticleDto {
    this.promoteDueScheduledArticles(now);
    const normalized = normalizeSlug(slug);
    const article = Array.from(this.articles.values()).find(
      (a) => a.slug === normalized && a.status === 'published',
    );
    if (!article) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Editorial article not found.');
    }
    return this.serializeArticle(article, false);
  }

  public listPolicyPages(): CmsPolicyPageDto[] {
    return Array.from(this.policies.values()).map((p) => ({ ...p }));
  }

  public getPolicyPageBySlug(slug: string): CmsPolicyPageDto {
    const normalized = normalizeSlug(slug);
    const page = this.policies.get(normalized);
    if (!page) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Policy page not found.');
    }
    return { ...page };
  }

  public matchActiveRedirect(
    rawPathname: string,
  ): { statusCode: 301 | 302; targetPath: string } | null {
    const cleanPath =
      rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '').toLowerCase() : rawPathname;
    for (const rule of this.redirects.values()) {
      if (!rule.isActive) continue;
      if (rule.sourcePath.toLowerCase() === cleanPath) {
        rule.hitCount += 1;
        return { statusCode: rule.statusCode, targetPath: rule.targetPath };
      }
    }
    return null;
  }

  public buildSitemapXml(baseUrl: string): string {
    this.promoteDueScheduledArticles();
    const publicCollections = this.deps.catalogStore
      .listPublicCollections()
      .map((c) => ({ slug: c.slug, updatedAt: this.homepage.updatedAt }));
    const publicProducts = this.deps.catalogStore
      .searchPublicProducts({})
      .map((p) => ({ slug: p.slug, updatedAt: this.homepage.updatedAt }));
    const publishedArticles = this.listPublishedArticles().map((a) => ({
      slug: a.slug,
      updatedAt: a.updatedAt,
    }));
    const policySlugs = this.listPolicyPages().map((p) => ({
      slug: p.slug,
      updatedAt: p.updatedAt,
    }));

    return generateSitemapXml({
      baseUrl,
      collectionSlugs: publicCollections,
      productSlugs: publicProducts,
      articleSlugs: publishedArticles,
      policySlugs,
    });
  }

  public buildRobotsTxt(baseUrl: string): string {
    return generateRobotsTxt(baseUrl);
  }

  // ==========================================================================
  // Owner Admin CMS, Policy Versioning & SEO Redirects
  // ==========================================================================

  public listAdminArticles(): {
    articles: CmsArticleDto[];
    summary: { total: number; published: number; scheduled: number; drafts: number };
  } {
    this.promoteDueScheduledArticles();
    const list = Array.from(this.articles.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((a) => this.serializeArticle(a, true));

    return {
      articles: list,
      summary: {
        total: list.length,
        published: list.filter((a) => a.status === 'published').length,
        scheduled: list.filter((a) => a.status === 'scheduled').length,
        drafts: list.filter((a) => a.status === 'draft').length,
      },
    };
  }

  public createArticle(input: {
    slug: string;
    title: string;
    subtitle?: string;
    category: CmsArticleCategory;
    status: CmsArticleStatus;
    coverImageKey?: string;
    excerpt: string;
    contentDoc: unknown;
    metaTitle?: string;
    metaDescription?: string;
    authorName?: string;
    scheduledPublishAt?: string | null;
    actorId: string;
    now?: Date;
  }): CmsArticleDto {
    const now = input.now ?? new Date();
    const slug = normalizeSlug(input.slug || input.title);
    if (slug.length < 3) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        'Article slug must contain at least 3 URL-safe characters.',
      );
    }

    const exists = Array.from(this.articles.values()).some((a) => a.slug === slug);
    if (exists) {
      throw new CmsSeoServiceError(
        409,
        'CONFLICT',
        `An editorial article with slug "${slug}" already exists.`,
      );
    }

    const sanitizedDoc = sanitizeCmsDocument(input.contentDoc);
    if (sanitizedDoc.blocks.length === 0) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        'Article body must contain at least one structured content block.',
      );
    }

    if (input.status === 'scheduled' && !input.scheduledPublishAt) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        'Scheduled articles require a valid scheduledPublishAt timestamp.',
      );
    }

    const title = sanitizePlainCmsText(input.title, 180);
    const excerpt = sanitizePlainCmsText(input.excerpt, 400);
    const articleId = crypto.randomUUID();
    const nowIso = now.toISOString();

    const article: InternalArticle = {
      id: articleId,
      slug,
      title,
      subtitle: sanitizePlainCmsText(input.subtitle ?? '', 220),
      category: input.category,
      status: input.status,
      coverImageKey: sanitizePlainCmsText(input.coverImageKey ?? 'brass_diya', 64) || 'brass_diya',
      excerpt,
      contentDoc: sanitizedDoc,
      readingTimeMinutes: estimateReadingMinutes(sanitizedDoc),
      metaTitle: sanitizePlainCmsText(input.metaTitle || `${title} | CHINTAMANI`, 120),
      metaDescription: sanitizePlainCmsText(input.metaDescription || excerpt, 220),
      authorName: sanitizePlainCmsText(input.authorName || 'CHINTAMANI Editorial', 80),
      currentRevisionNumber: 1,
      scheduledPublishAt: input.status === 'scheduled' ? input.scheduledPublishAt ?? null : null,
      publishedAt: input.status === 'published' ? nowIso : null,
      createdAt: nowIso,
      updatedAt: nowIso,
      revisions: [
        {
          id: crypto.randomUUID(),
          articleId,
          revisionNumber: 1,
          title,
          excerpt,
          contentDoc: sanitizedDoc,
          changeSummary: `Created article (${input.status})`,
          createdByUserId: input.actorId,
          createdAt: nowIso,
        },
      ],
    };

    this.articles.set(articleId, article);
    return this.serializeArticle(article, true);
  }

  public updateArticle(input: {
    articleId: string;
    title?: string;
    subtitle?: string;
    category?: CmsArticleCategory;
    status?: CmsArticleStatus;
    excerpt?: string;
    contentDoc?: unknown;
    metaTitle?: string;
    metaDescription?: string;
    scheduledPublishAt?: string | null;
    changeSummary: string;
    actorId: string;
    now?: Date;
  }): CmsArticleDto {
    const now = input.now ?? new Date();
    const article = this.articles.get(input.articleId);
    if (!article) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Editorial article not found.');
    }

    const nextDoc =
      input.contentDoc !== undefined ? sanitizeCmsDocument(input.contentDoc) : article.contentDoc;
    if (nextDoc.blocks.length === 0) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        'Article body must contain at least one structured content block.',
      );
    }

    const nextStatus = input.status ?? article.status;
    if (nextStatus === 'scheduled' && !(input.scheduledPublishAt ?? article.scheduledPublishAt)) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        'Scheduled articles require a valid scheduledPublishAt timestamp.',
      );
    }

    if (input.title !== undefined) article.title = sanitizePlainCmsText(input.title, 180);
    if (input.subtitle !== undefined) article.subtitle = sanitizePlainCmsText(input.subtitle, 220);
    if (input.category !== undefined) article.category = input.category;
    if (input.excerpt !== undefined) article.excerpt = sanitizePlainCmsText(input.excerpt, 400);
    if (input.metaTitle !== undefined) article.metaTitle = sanitizePlainCmsText(input.metaTitle, 120);
    if (input.metaDescription !== undefined) {
      article.metaDescription = sanitizePlainCmsText(input.metaDescription, 220);
    }

    article.contentDoc = nextDoc;
    article.readingTimeMinutes = estimateReadingMinutes(nextDoc);
    article.status = nextStatus;

    if (nextStatus === 'published' && !article.publishedAt) {
      article.publishedAt = now.toISOString();
      article.scheduledPublishAt = null;
    } else if (nextStatus === 'scheduled') {
      article.scheduledPublishAt = input.scheduledPublishAt ?? article.scheduledPublishAt;
    } else if (nextStatus === 'draft' || nextStatus === 'archived') {
      article.scheduledPublishAt = null;
    }

    article.currentRevisionNumber += 1;
    article.updatedAt = now.toISOString();
    article.revisions.push({
      id: crypto.randomUUID(),
      articleId: article.id,
      revisionNumber: article.currentRevisionNumber,
      title: article.title,
      excerpt: article.excerpt,
      contentDoc: article.contentDoc,
      changeSummary: sanitizePlainCmsText(input.changeSummary, 200) || 'Updated article',
      createdByUserId: input.actorId,
      createdAt: article.updatedAt,
    });

    return this.serializeArticle(article, true);
  }

  public rollbackArticleToRevision(input: {
    articleId: string;
    targetRevisionNumber: number;
    reason: string;
    actorId: string;
    now?: Date;
  }): CmsArticleDto {
    const now = input.now ?? new Date();
    const article = this.articles.get(input.articleId);
    if (!article) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Editorial article not found.');
    }

    const targetRev = article.revisions.find(
      (r) => r.revisionNumber === input.targetRevisionNumber,
    );
    if (!targetRev) {
      throw new CmsSeoServiceError(
        404,
        'NOT_FOUND',
        `Revision #${input.targetRevisionNumber} not found for this article.`,
      );
    }

    article.title = targetRev.title;
    article.excerpt = targetRev.excerpt;
    article.contentDoc = sanitizeCmsDocument(targetRev.contentDoc);
    article.readingTimeMinutes = estimateReadingMinutes(article.contentDoc);
    article.currentRevisionNumber += 1;
    article.updatedAt = now.toISOString();
    article.revisions.push({
      id: crypto.randomUUID(),
      articleId: article.id,
      revisionNumber: article.currentRevisionNumber,
      title: article.title,
      excerpt: article.excerpt,
      contentDoc: article.contentDoc,
      changeSummary: `Rolled back to Revision #${targetRev.revisionNumber}: ${sanitizePlainCmsText(input.reason, 160)}`,
      createdByUserId: input.actorId,
      createdAt: article.updatedAt,
    });

    return this.serializeArticle(article, true);
  }

  public updatePolicyPage(input: {
    slug: string;
    title?: string;
    summary?: string;
    contentDoc: unknown;
    effectiveDateIst?: string;
    actorId: string;
    now?: Date;
  }): CmsPolicyPageDto {
    const now = input.now ?? new Date();
    const normalized = normalizeSlug(input.slug);
    const existing = this.policies.get(normalized);
    if (!existing) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Policy page not found.');
    }

    const doc = sanitizeCmsDocument(input.contentDoc);
    if (doc.blocks.length === 0) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        'Policy page must contain at least one structured content block.',
      );
    }

    const updated: CmsPolicyPageDto = {
      ...existing,
      title: input.title ? sanitizePlainCmsText(input.title, 180) : existing.title,
      summary: input.summary ? sanitizePlainCmsText(input.summary, 320) : existing.summary,
      contentDoc: doc,
      versionLabel: bumpPolicyVersionLabel(existing.versionLabel),
      effectiveDateIst: input.effectiveDateIst?.trim() || existing.effectiveDateIst,
      updatedByUserId: input.actorId,
      updatedAt: now.toISOString(),
    };

    this.policies.set(normalized, updated);
    return { ...updated };
  }

  public updateHomepageConfig(input: {
    announcementBarEnabled?: boolean;
    announcementBarText?: string;
    heroEyebrow?: string;
    heroHeadline?: string;
    heroSubheadline?: string;
    heroPrimaryCtaLabel?: string;
    heroPrimaryCtaPath?: string;
    featuredSectionTitle?: string;
    featuredProductSlugs?: string[];
    journalSectionEnabled?: boolean;
    now?: Date;
  }): HomepageConfigDto {
    const now = input.now ?? new Date();

    if (input.heroPrimaryCtaPath !== undefined) {
      const checked = normalizeInternalPath(input.heroPrimaryCtaPath, { allowQuery: true });
      if (!checked.valid) {
        throw new CmsSeoServiceError(
          400,
          'VALIDATION_ERROR',
          `Hero CTA path invalid: ${checked.error}`,
        );
      }
      this.homepage.heroPrimaryCtaPath = checked.path;
    }

    if (input.featuredProductSlugs !== undefined) {
      const uniqueSlugs = Array.from(
        new Set(input.featuredProductSlugs.map((s) => normalizeSlug(s)).filter(Boolean)),
      );
      if (uniqueSlugs.length > MAX_FEATURED_HOMEPAGE_PRODUCTS) {
        throw new CmsSeoServiceError(
          400,
          'VALIDATION_ERROR',
          `Homepage section ceiling allows at most ${MAX_FEATURED_HOMEPAGE_PRODUCTS} featured products.`,
        );
      }
      this.homepage.featuredProductSlugs = uniqueSlugs;
    }

    if (input.announcementBarEnabled !== undefined) {
      this.homepage.announcementBarEnabled = input.announcementBarEnabled;
    }
    if (input.announcementBarText !== undefined) {
      this.homepage.announcementBarText = sanitizePlainCmsText(input.announcementBarText, 160);
    }
    if (input.heroEyebrow !== undefined) {
      this.homepage.heroEyebrow = sanitizePlainCmsText(input.heroEyebrow, 100);
    }
    if (input.heroHeadline !== undefined) {
      this.homepage.heroHeadline = sanitizePlainCmsText(input.heroHeadline, 120);
    }
    if (input.heroSubheadline !== undefined) {
      this.homepage.heroSubheadline = sanitizePlainCmsText(input.heroSubheadline, 320);
    }
    if (input.heroPrimaryCtaLabel !== undefined) {
      this.homepage.heroPrimaryCtaLabel = sanitizePlainCmsText(input.heroPrimaryCtaLabel, 48);
    }
    if (input.featuredSectionTitle !== undefined) {
      this.homepage.featuredSectionTitle = sanitizePlainCmsText(input.featuredSectionTitle, 100);
    }
    if (input.journalSectionEnabled !== undefined) {
      this.homepage.journalSectionEnabled = input.journalSectionEnabled;
    }

    this.homepage.updatedAt = now.toISOString();
    return this.getHomepageConfig();
  }

  public listRedirects(): SeoRedirectDto[] {
    return Array.from(this.redirects.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({ ...r }));
  }

  public createRedirect(input: {
    sourcePath: string;
    targetPath: string;
    statusCode: number;
    reason: string;
    actorId: string;
    now?: Date;
  }): SeoRedirectDto {
    const now = input.now ?? new Date();
    const validation = validateRedirectRule({
      sourcePath: input.sourcePath,
      targetPath: input.targetPath,
      statusCode: input.statusCode,
      existingRules: Array.from(this.redirects.values()),
    });

    if (!validation.valid || !validation.sourcePath || !validation.targetPath || !validation.statusCode) {
      throw new CmsSeoServiceError(
        400,
        'VALIDATION_ERROR',
        validation.error ?? 'Invalid redirect rule.',
      );
    }

    const duplicate = Array.from(this.redirects.values()).some(
      (r) => r.sourcePath.toLowerCase() === validation.sourcePath!.toLowerCase(),
    );
    if (duplicate) {
      throw new CmsSeoServiceError(
        409,
        'CONFLICT',
        `A redirect rule for "${validation.sourcePath}" already exists.`,
      );
    }

    const record: SeoRedirectDto = {
      id: crypto.randomUUID(),
      sourcePath: validation.sourcePath,
      targetPath: validation.targetPath,
      statusCode: validation.statusCode,
      isActive: true,
      hitCount: 0,
      reason: sanitizePlainCmsText(input.reason, 200),
      createdByUserId: input.actorId,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.redirects.set(record.id, record);
    return { ...record };
  }

  public toggleRedirect(id: string, isActive: boolean, now: Date = new Date()): SeoRedirectDto {
    const existing = this.redirects.get(id);
    if (!existing) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Redirect rule not found.');
    }

    if (isActive) {
      const others = Array.from(this.redirects.values()).filter((r) => r.id !== id);
      const check = validateRedirectRule({
        sourcePath: existing.sourcePath,
        targetPath: existing.targetPath,
        statusCode: existing.statusCode,
        existingRules: others,
      });
      if (!check.valid) {
        throw new CmsSeoServiceError(
          400,
          'VALIDATION_ERROR',
          check.error ?? 'Activating this redirect would create a loop.',
        );
      }
    }

    existing.isActive = isActive;
    existing.updatedAt = now.toISOString();
    return { ...existing };
  }

  public deleteRedirect(id: string): SeoRedirectDto {
    const existing = this.redirects.get(id);
    if (!existing) {
      throw new CmsSeoServiceError(404, 'NOT_FOUND', 'Redirect rule not found.');
    }
    this.redirects.delete(id);
    return { ...existing };
  }
}
