/**
 * Stage 10 — Pure Domain Logic for Editorial Journal CMS (Sanitized Structured JSON),
 * Versioned Policy Pages, Open-Redirect-Safe SEO Redirects, XML Sitemap, Robots.txt,
 * and Schema.org JSON-LD builders.
 */

export const CMS_ARTICLE_CATEGORIES = [
  'craft_heritage',
  'brass_care',
  'ritual_etiquette',
  'rudraksha_guide',
] as const;

export type CmsArticleCategory = (typeof CMS_ARTICLE_CATEGORIES)[number];

export const CMS_ARTICLE_STATUSES = [
  'draft',
  'scheduled',
  'published',
  'archived',
] as const;

export type CmsArticleStatus = (typeof CMS_ARTICLE_STATUSES)[number];

export type CmsBlockNode =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bulletList'; items: string[] }
  | { type: 'callout'; tone: 'brass' | 'emerald'; title: string; body: string }
  | { type: 'quote'; text: string; attribution?: string };

export interface CmsDocument {
  type: 'doc';
  version: 1;
  blocks: CmsBlockNode[];
}

export const MAX_FEATURED_HOMEPAGE_PRODUCTS = 4;

/**
 * Strips raw HTML tags, dangerous URL schemes, and control characters from text
 * before persisting into structured JSON nodes (defense-in-depth alongside React escaping).
 */
export function sanitizePlainCmsText(raw: string, maxLength = 4000): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\s*\/?\s*(script|iframe|object|embed|style|svg|math|form|input)[^>]*>/gi, '')
    .replace(/\b(javascript|vbscript|data):/gi, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Normalizes and validates a structured CMS JSON document.
 * Strictly allows only known block primitives — never raw HTML strings.
 */
export function sanitizeCmsDocument(input: unknown): CmsDocument {
  if (!input || typeof input !== 'object') {
    return { type: 'doc', version: 1, blocks: [] };
  }

  const rawBlocks = Array.isArray((input as { blocks?: unknown }).blocks)
    ? ((input as { blocks: unknown[] }).blocks)
    : [];

  const blocks: CmsBlockNode[] = [];

  for (const raw of rawBlocks) {
    if (!raw || typeof raw !== 'object') continue;
    const node = raw as Record<string, unknown>;
    const type = node.type;

    if (type === 'heading') {
      const text = sanitizePlainCmsText(String(node.text ?? ''), 240);
      if (!text) continue;
      const level = node.level === 3 ? 3 : 2;
      blocks.push({ type: 'heading', level, text });
    } else if (type === 'paragraph') {
      const text = sanitizePlainCmsText(String(node.text ?? ''), 3000);
      if (!text) continue;
      blocks.push({ type: 'paragraph', text });
    } else if (type === 'bulletList') {
      const rawItems = Array.isArray(node.items) ? node.items : [];
      const items = rawItems
        .map((item) => sanitizePlainCmsText(String(item ?? ''), 500))
        .filter((item) => item.length > 0);
      if (items.length === 0) continue;
      blocks.push({ type: 'bulletList', items });
    } else if (type === 'callout') {
      const title = sanitizePlainCmsText(String(node.title ?? ''), 160);
      const body = sanitizePlainCmsText(String(node.body ?? ''), 1500);
      if (!title && !body) continue;
      const tone = node.tone === 'emerald' ? 'emerald' : 'brass';
      blocks.push({ type: 'callout', tone, title: title || 'Note', body });
    } else if (type === 'quote') {
      const text = sanitizePlainCmsText(String(node.text ?? ''), 1000);
      if (!text) continue;
      const attribution = node.attribution
        ? sanitizePlainCmsText(String(node.attribution), 160)
        : undefined;
      blocks.push({
        type: 'quote',
        text,
        ...(attribution ? { attribution } : {}),
      });
    }
  }

  return { type: 'doc', version: 1, blocks };
}

/**
 * Converts clean editorial plain text (`## Heading`, `### Subheading`, `- bullet`,
 * `> quote`, blank-line paragraphs) into a sanitized structured `CmsDocument`.
 */
export function parseEditorialTextToCmsDoc(source: string): CmsDocument {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: CmsBlockNode[] = [];
  let pendingBullets: string[] = [];
  let pendingParagraph: string[] = [];

  const flushBullets = () => {
    if (pendingBullets.length > 0) {
      blocks.push({ type: 'bulletList', items: [...pendingBullets] });
      pendingBullets = [];
    }
  };

  const flushParagraph = () => {
    if (pendingParagraph.length > 0) {
      const joined = pendingParagraph.join(' ').trim();
      if (joined) {
        blocks.push({ type: 'paragraph', text: joined });
      }
      pendingParagraph = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushBullets();
      flushParagraph();
      continue;
    }

    if (line.startsWith('### ')) {
      flushBullets();
      flushParagraph();
      blocks.push({ type: 'heading', level: 3, text: line.slice(4).trim() });
    } else if (line.startsWith('## ')) {
      flushBullets();
      flushParagraph();
      blocks.push({ type: 'heading', level: 2, text: line.slice(3).trim() });
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      flushParagraph();
      pendingBullets.push(line.slice(2).trim());
    } else if (line.startsWith('> ')) {
      flushBullets();
      flushParagraph();
      blocks.push({ type: 'quote', text: line.slice(2).trim() });
    } else {
      flushBullets();
      pendingParagraph.push(line);
    }
  }

  flushBullets();
  flushParagraph();

  return sanitizeCmsDocument({ type: 'doc', version: 1, blocks });
}

/**
 * Serializes a structured `CmsDocument` back into editable plain text for the Owner Admin editor.
 */
export function cmsDocToEditorialText(doc: CmsDocument): string {
  const sections: string[] = [];
  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        sections.push(`${block.level === 3 ? '###' : '##'} ${block.text}`);
        break;
      case 'paragraph':
        sections.push(block.text);
        break;
      case 'bulletList':
        sections.push(block.items.map((item) => `- ${item}`).join('\n'));
        break;
      case 'quote':
        sections.push(`> ${block.text}`);
        break;
      case 'callout':
        sections.push(`## ${block.title}\n\n${block.body}`);
        break;
    }
  }
  return sections.join('\n\n');
}

export function estimateReadingMinutes(doc: CmsDocument): number {
  let words = 0;
  for (const block of doc.blocks) {
    if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'quote') {
      words += block.text.split(/\s+/).filter(Boolean).length;
    } else if (block.type === 'bulletList') {
      for (const item of block.items) {
        words += item.split(/\s+/).filter(Boolean).length;
      }
    } else if (block.type === 'callout') {
      words += `${block.title} ${block.body}`.split(/\s+/).filter(Boolean).length;
    }
  }
  return Math.max(1, Math.ceil(words / 200));
}

export function formatCmsCategoryLabel(category: CmsArticleCategory): string {
  switch (category) {
    case 'craft_heritage':
      return 'Craft & Provenance';
    case 'brass_care':
      return 'Brass & Metal Care';
    case 'ritual_etiquette':
      return 'Ritual Etiquette';
    case 'rudraksha_guide':
      return 'Rudraksha Guide';
  }
}

export function bumpPolicyVersionLabel(currentVersion: string): string {
  const match = /^v(\d+)\.(\d+)$/i.exec(currentVersion.trim());
  if (!match) return 'v1.1';
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return `v${major}.${minor + 1}`;
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 96);
}

/**
 * Validates and normalizes an internal same-origin URL path.
 * Strictly prevents Open Redirects (blocks external origins, protocol-relative //,
 * javascript:/data: schemes, backslashes, and whitespace).
 */
export function normalizeInternalPath(
  raw: string,
  options: { allowQuery?: boolean; forbidProtectedPrefix?: boolean } = {},
): { valid: true; path: string } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Path cannot be empty.' };
  }
  if (!trimmed.startsWith('/')) {
    return { valid: false, error: 'Only same-origin internal paths starting with "/" are permitted.' };
  }
  if (trimmed.startsWith('//') || trimmed.includes('\\')) {
    return { valid: false, error: 'Protocol-relative or backslash redirect targets are blocked.' };
  }
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(trimmed) || /[\u0000-\u001F\s]/.test(trimmed)) {
    return { valid: false, error: 'Invalid characters or scheme in path.' };
  }

  const [rawPathname, rawQuery] = trimmed.split('?');
  if (!options.allowQuery && rawQuery !== undefined) {
    return { valid: false, error: 'Source redirect paths must not include query strings.' };
  }

  const normalizedPathname =
    rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname;

  if (options.forbidProtectedPrefix) {
    const lower = normalizedPathname.toLowerCase();
    if (
      lower === '/api' ||
      lower.startsWith('/api/') ||
      lower === '/admin' ||
      lower.startsWith('/admin/') ||
      lower === '/sitemap.xml' ||
      lower === '/robots.txt'
    ) {
      return {
        valid: false,
        error: 'Protected system routes (/api, /admin, /sitemap.xml, /robots.txt) cannot be overridden by redirects.',
      };
    }
  }

  const finalPath =
    options.allowQuery && rawQuery !== undefined && rawQuery.length > 0
      ? `${normalizedPathname}?${rawQuery}`
      : normalizedPathname;

  return { valid: true, path: finalPath };
}

export interface RedirectValidationResult {
  valid: boolean;
  sourcePath?: string;
  targetPath?: string;
  statusCode?: 301 | 302;
  error?: string;
}

/**
 * Validates a redirect rule against open-redirect vectors, self-redirects,
 * and multi-hop redirect loops (`A -> B -> A`).
 */
export function validateRedirectRule(input: {
  sourcePath: string;
  targetPath: string;
  statusCode: number;
  existingRules: ReadonlyArray<{ sourcePath: string; targetPath: string; isActive: boolean }>;
}): RedirectValidationResult {
  if (input.statusCode !== 301 && input.statusCode !== 302) {
    return { valid: false, error: 'Redirect status code must be 301 (Permanent) or 302 (Temporary).' };
  }

  const src = normalizeInternalPath(input.sourcePath, {
    allowQuery: false,
    forbidProtectedPrefix: true,
  });
  if (!src.valid) {
    return { valid: false, error: `Source path invalid: ${src.error}` };
  }

  const dst = normalizeInternalPath(input.targetPath, {
    allowQuery: true,
    forbidProtectedPrefix: false,
  });
  if (!dst.valid) {
    return { valid: false, error: `Target path invalid: ${dst.error}` };
  }

  const dstPathname = dst.path.split('?')[0];
  if (src.path.toLowerCase() === dstPathname.toLowerCase()) {
    return { valid: false, error: 'Source and target paths cannot be identical (self-redirect loop).' };
  }

  // Build adjacency map to detect multi-hop redirect cycles
  const edges = new Map<string, string>();
  for (const rule of input.existingRules) {
    if (!rule.isActive) continue;
    edges.set(rule.sourcePath.toLowerCase(), rule.targetPath.split('?')[0].toLowerCase());
  }
  edges.set(src.path.toLowerCase(), dstPathname.toLowerCase());

  const visited = new Set<string>([src.path.toLowerCase()]);
  let cursor = dstPathname.toLowerCase();
  for (let hop = 0; hop < 16; hop++) {
    if (visited.has(cursor)) {
      return {
        valid: false,
        error: `Redirect loop detected involving "${cursor}". Update the target path to a final destination.`,
      };
    }
    visited.add(cursor);
    const next = edges.get(cursor);
    if (!next) break;
    cursor = next;
  }

  return {
    valid: true,
    sourcePath: src.path,
    targetPath: dst.path,
    statusCode: input.statusCode,
  };
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateSitemapXml(input: {
  baseUrl: string;
  collectionSlugs?: ReadonlyArray<{ slug: string; updatedAt?: string }>;
  productSlugs: ReadonlyArray<{ slug: string; updatedAt?: string }>;
  articleSlugs: ReadonlyArray<{ slug: string; updatedAt?: string }>;
  policySlugs: ReadonlyArray<{ slug: string; updatedAt?: string }>;
}): string {
  const origin = input.baseUrl.replace(/\/+$/, '');
  const urls: Array<{ loc: string; lastmod?: string; changefreq: string; priority: string }> = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/shop`, changefreq: 'daily', priority: '0.9' },
    { loc: `${origin}/journal`, changefreq: 'weekly', priority: '0.8' },
  ];

  for (const col of input.collectionSlugs ?? []) {
    urls.push({
      loc: `${origin}/collections/${encodeURIComponent(col.slug)}`,
      lastmod: col.updatedAt?.slice(0, 10),
      changefreq: 'weekly',
      priority: '0.85',
    });
  }

  for (const p of input.productSlugs) {
    urls.push({
      loc: `${origin}/product/${encodeURIComponent(p.slug)}`,
      lastmod: p.updatedAt?.slice(0, 10),
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  for (const a of input.articleSlugs) {
    urls.push({
      loc: `${origin}/journal/${encodeURIComponent(a.slug)}`,
      lastmod: a.updatedAt?.slice(0, 10),
      changefreq: 'monthly',
      priority: '0.7',
    });
  }

  for (const pol of input.policySlugs) {
    urls.push({
      loc: `${origin}/policies/${encodeURIComponent(pol.slug)}`,
      lastmod: pol.updatedAt?.slice(0, 10),
      changefreq: 'monthly',
      priority: '0.5',
    });
  }

  const entries = urls
    .map((u) => {
      const lastmodTag = u.lastmod ? `<lastmod>${escapeXml(u.lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeXml(u.loc)}</loc>${lastmodTag}<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function generateRobotsTxt(baseUrl: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /checkout',
    'Disallow: /track',
    'Disallow: /downloads',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildStoreJsonLd(baseUrl: string) {
  const origin = baseUrl.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: 'CHINTAMANI',
    description:
      'Contemporary Indian sacred craft and devotional essentials — hand-cast Moradabad brass diyas, lab-verified Rudraksha malas, and ceremonial puja thalis.',
    url: origin,
    currenciesAccepted: 'INR',
    priceRange: '₹₹',
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'IN',
    },
  };
}

export function buildArticleJsonLd(input: {
  baseUrl: string;
  slug: string;
  title: string;
  excerpt: string;
  authorName: string;
  publishedAt: string | null;
  updatedAt: string;
}) {
  const origin = input.baseUrl.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.excerpt,
    author: {
      '@type': 'Organization',
      name: input.authorName,
    },
    publisher: {
      '@type': 'Organization',
      name: 'CHINTAMANI',
    },
    datePublished: input.publishedAt ?? input.updatedAt,
    dateModified: input.updatedAt,
    mainEntityOfPage: `${origin}/journal/${encodeURIComponent(input.slug)}`,
  };
}
