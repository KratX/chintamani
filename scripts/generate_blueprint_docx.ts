import fs from 'fs';
import path from 'path';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

const PALETTE = {
  ink: '1F1A17',
  muted: '5C524A',
  terracotta: '7C2D12',
  gold: '9A6B2F',
  olive: '4A553B',
  sandstone: 'F5EFE6',
  ivory: 'FBF8F3',
  codeBg: 'F4F1EC',
  border: 'D8CEC0',
};

const FONT_HEADING = 'Georgia';
const FONT_BODY = 'Calibri';
const FONT_MONO = 'Consolas';

function parseInlineRuns(text: string, baseOptions: { size?: number; color?: string; bold?: boolean; italics?: boolean } = {}): TextRun[] {
  const runs: TextRun[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(
        new TextRun({
          text: text.slice(lastIndex, match.index),
          font: FONT_BODY,
          size: baseOptions.size ?? 21,
          color: baseOptions.color ?? PALETTE.ink,
          bold: baseOptions.bold,
          italics: baseOptions.italics,
        }),
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          font: FONT_BODY,
          size: baseOptions.size ?? 21,
          color: baseOptions.color ?? PALETTE.ink,
          bold: true,
          italics: baseOptions.italics,
        }),
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: FONT_MONO,
          size: (baseOptions.size ?? 21) - 2,
          color: PALETTE.terracotta,
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: PALETTE.codeBg },
        }),
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: FONT_BODY,
          size: baseOptions.size ?? 21,
          color: baseOptions.color ?? PALETTE.muted,
          bold: baseOptions.bold,
          italics: true,
        }),
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(lastIndex),
        font: FONT_BODY,
        size: baseOptions.size ?? 21,
        color: baseOptions.color ?? PALETTE.ink,
        bold: baseOptions.bold,
        italics: baseOptions.italics,
      }),
    );
  }

  return runs.length > 0
    ? runs
    : [
        new TextRun({
          text,
          font: FONT_BODY,
          size: baseOptions.size ?? 21,
          color: baseOptions.color ?? PALETTE.ink,
        }),
      ];
}

function h1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 340, after: 140 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: PALETTE.gold, space: 4 },
    },
    children: [
      new TextRun({
        text,
        font: FONT_HEADING,
        size: 32,
        bold: true,
        color: PALETTE.terracotta,
      }),
    ],
  });
}

function h2(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 100 },
    children: [
      new TextRun({
        text,
        font: FONT_HEADING,
        size: 25,
        bold: true,
        color: PALETTE.ink,
      }),
    ],
  });
}

function h3(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 180, after: 80 },
    children: [
      new TextRun({
        text,
        font: FONT_BODY,
        size: 22,
        bold: true,
        color: PALETTE.olive,
      }),
    ],
  });
}

function p(text: string, spacingAfter = 120): Paragraph {
  return new Paragraph({
    spacing: { after: spacingAfter, line: 276 },
    children: parseInlineRuns(text),
  });
}

function bullet(text: string, level = 0): Paragraph {
  return new Paragraph({
    bullet: { level },
    spacing: { after: 70, line: 264 },
    children: parseInlineRuns(text),
  });
}

function numbered(num: string, text: string): Paragraph {
  return new Paragraph({
    indent: { left: 360, hanging: 240 },
    spacing: { after: 80, line: 268 },
    children: [
      new TextRun({
        text: `${num}. `,
        font: FONT_BODY,
        size: 21,
        bold: true,
        color: PALETTE.terracotta,
      }),
      ...parseInlineRuns(text),
    ],
  });
}

function checkbox(text: string): Paragraph {
  return new Paragraph({
    indent: { left: 320, hanging: 240 },
    spacing: { after: 75, line: 264 },
    children: [
      new TextRun({
        text: '☐  ',
        font: FONT_BODY,
        size: 21,
        color: PALETTE.gold,
      }),
      ...parseInlineRuns(text),
    ],
  });
}

function callout(title: string, body: string): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      right: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      left: { style: BorderStyle.SINGLE, size: 24, color: PALETTE.gold },
      insideHorizontal: { style: BorderStyle.NONE },
      insideVertical: { style: BorderStyle.NONE },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: PALETTE.ivory },
            margins: { top: 140, bottom: 140, left: 200, right: 200 },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: title,
                    font: FONT_BODY,
                    size: 21,
                    bold: true,
                    color: PALETTE.terracotta,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 0, line: 264 },
                children: parseInlineRuns(body, { size: 20 }),
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function codeBlock(lines: string[]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      left: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      right: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
      insideHorizontal: { style: BorderStyle.NONE },
      insideVertical: { style: BorderStyle.NONE },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: PALETTE.codeBg },
            margins: { top: 120, bottom: 120, left: 160, right: 160 },
            children: lines.map(
              (line, idx) =>
                new Paragraph({
                  spacing: { after: idx === lines.length - 1 ? 0 : 28, line: 230 },
                  children: [
                    new TextRun({
                      text: line === '' ? ' ' : line,
                      font: FONT_MONO,
                      size: 17,
                      color: PALETTE.ink,
                    }),
                  ],
                }),
            ),
          }),
        ],
      }),
    ],
  });
}

function styledTable(headers: string[], rows: string[][]): Table {
  const tableBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: PALETTE.border },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: PALETTE.border },
    left: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
    right: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
    insideVertical: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.border },
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (header) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: PALETTE.sandstone },
              margins: { top: 100, bottom: 100, left: 120, right: 120 },
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: header,
                      font: FONT_BODY,
                      size: 19,
                      bold: true,
                      color: PALETTE.terracotta,
                    }),
                  ],
                }),
              ],
            }),
        ),
      }),
      ...rows.map(
        (row, rowIndex) =>
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  shading:
                    rowIndex % 2 === 1
                      ? { type: ShadingType.CLEAR, color: 'auto', fill: PALETTE.ivory }
                      : undefined,
                  margins: { top: 85, bottom: 85, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 0, line: 248 },
                      children: parseInlineRuns(cell, { size: 19 }),
                    }),
                  ],
                }),
            ),
          }),
      ),
    ],
  });
}

function spacer(after = 120): Paragraph {
  return new Paragraph({ spacing: { after }, children: [] });
}

async function generateDocx() {
  const children: (Paragraph | Table)[] = [
    // Cover Block
    new Paragraph({
      spacing: { before: 400, after: 100 },
      children: [
        new TextRun({
          text: 'MASTER ENGINEERING & PRODUCT BLUEPRINT',
          font: FONT_BODY,
          size: 20,
          bold: true,
          color: PALETTE.gold,
          characterSpacing: 60,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: 'Hindu Spiritual Products E-Commerce Platform',
          font: FONT_HEADING,
          size: 48,
          bold: true,
          color: PALETTE.terracotta,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 320 },
      children: [
        new TextRun({
          text: 'Full-Scope Next.js & Zero-Card Architecture Edition (Version 3.3.0)',
          font: FONT_HEADING,
          size: 26,
          italics: true,
          color: PALETTE.muted,
        }),
      ],
    }),
    styledTable(
      ['Attribute', 'Specification'],
      [
        ['Document Version', '**3.3.0** — Finalized Full-Scope Master Specification'],
        ['Project', 'Single-brand Hindu religious and spiritual products D2C e-commerce platform'],
        ['Target Framework', '**Next.js 15+ (App Router, Node.js `output: "standalone"`)** + React 19 + TypeScript (strict)'],
        ['Launch Market / Locale', '**India** | **English** | **INR** (integer paise, tax-inclusive MRP display)'],
        ['Operating Model', 'Single retailer with owner-managed inventory and one MFA-protected owner/administrator'],
        ['Experience Direction', 'Contemporary Indian, earthy luxury, editorial, culturally respectful, strictly truthful'],
        ['Delivery Model', 'Full-fledged website built start-to-finish across **12 sequential stages** (no MVP cuts, no deferred feature rings)'],
        ['Cost Strategy', '**100% No-Credit-Card Free Tier** for development and pre-launch staging; clean upgrade path to commercial hosting and live Indian merchant accounts at launch'],
        ['Status', 'Master specification only — does not assert existing code, live provider onboarding, or legal sign-off'],
      ],
    ),
    spacer(240),
    callout(
      'Truthfulness & Operational Integrity Principle',
      'This specification forbids fabricating product prices, SKUs, stock, materials, origins, certifications, artisan stories, medical/healing/astrological efficacy claims, customer reviews, or guaranteed delivery dates. Every financial, inventory, payment, and consent rule is enforced server-side in PostgreSQL.',
    ),
    new Paragraph({ children: [new PageBreak()] }),

    // Section 0
    h1('0. Purpose, Authority & Normative Conventions'),
    h2('0.1 Purpose'),
    p(
      'This document is the single authoritative specification for building a complete, real-world D2C e-commerce business for Hindu religious and spiritual products. It defines the commercial model, Indian D2C operational rules, customer storefront, complete 20-module owner administration console, exact domain invariants, finalized zero-card Next.js architecture, database schema, Kafka event backbone, grounded AI shopping suite, security/privacy/India compliance gates, testing strategy, 12-stage build plan, environment contract, and operational runbooks.',
    ),
    h2('0.2 Requirement Prefixes & Normative Language'),
    styledTable(
      ['Prefix', 'Domain', 'Prefix', 'Domain'],
      [
        ['`BUS`', 'Business & commercial model', '`CMS`', 'Editorial, Journal & homepage'],
        ['`UX`', 'Customer storefront experience', '`MKT`', 'Promotions, consent & campaigns'],
        ['`ADM`', 'Owner admin operations', '`SUP`', 'Support tickets & replacement orders'],
        ['`CAT`', 'Catalogue, bundles & media', '`REV`', 'Verified reviews & moderation'],
        ['`CART`', 'Cart, wishlist & quotes', '`AI`', 'Grounded AI shopping suite'],
        ['`INV`', 'Inventory ledger & FIFO backorders', '`SEC`', 'Security, privacy & abuse prevention'],
        ['`ORD`', 'Checkout & order lifecycle', '`OBS`', 'Analytics, logging & monitoring'],
        ['`PAY`', 'Payments, UPI, COD & RTO', '`OPS`', 'Infrastructure, Kafka, backups & runbooks'],
        ['`SHIP`', 'Addresses, PINs, calendar & fulfilment', '`QA`', 'Testing, WCAG 2.2 AA & performance'],
      ],
    ),
    spacer(100),
    bullet('**MUST / MUST NOT:** Mandatory or prohibited unless changed via a dated blueprint addendum / ADR.'),
    bullet('**SHOULD:** Default architectural or product choice unless a documented trade-off justifies deviation.'),
    bullet('**LAUNCH BLOCKER:** Public commercial sales MUST NOT begin while unresolved.'),

    // Section 1
    h1('1. Product Vision, Commercial Model & Truthfulness'),
    h2('1.1 Business Model'),
    bullet('One brand and one retailer owning products, pricing, inventory, packaging, customer relationship, and fulfilment.'),
    bullet('India-only shipping (bounded by verified PIN serviceability), English UI, INR currency.'),
    bullet('One owner/administrator operates the entire business through the Admin Console without routine SQL edits or developer intervention.'),
    bullet(
      '**Explicitly Out of Scope:** Multi-vendor marketplace/commissions/payouts, B2B/wholesale portals, multi-staff RBAC hierarchies, global shipping/multi-currency, live courier tracking event timelines, automated courier aggregator booking at launch, split shipments within an order, general Hindu doctrine/religious advice chatbot, AI image generation, AI cart/order/payment mutations, open product Q&A forums, Redis, Elasticsearch, and microservices.',
    ),

    h2('1.2 Seed Catalogue Families & Strict Truthfulness'),
    p(
      'The catalogue supports full dynamic expansion through Admin and starts with four seed families (plus one hidden draft category). These are conceptual starting families — never permission to invent descriptions, prices, authenticity, or provenance:',
    ),
    styledTable(
      ['Seed Product Concept', 'Category', 'Required Owner-Supplied Facts'],
      [
        ['Rudraksha Mala', 'Rudraksha & Malas', 'Verified bead/material specs, bead mm, origin only if verified, photos, price, SKU, weight, stock, care'],
        ['Brass Diya', 'Puja Samagri', 'Material/finish, dimensions, net weight, usage/care, photos, price, SKU, stock'],
        ['Puja Thali Set', 'Puja Samagri', 'Itemized "What\'s in the Box" components, material, dimensions, weight, photos, price, SKU, stock'],
        ['Hindu Amulets', 'Amulets & Spiritual Accessories', 'Exact type/material, supported description, dimensions, photos, price, SKU, stock'],
        ['*(Draft / Hidden)*', 'Temple & Home Decor', 'Remains hidden publicly until real owner-supplied products exist'],
      ],
    ),
    spacer(100),
    p(
      'Development fixtures MUST be visibly labeled as synthetic placeholders and replaced completely with owner-verified facts and photography before public launch.',
    ),

    h2('1.3 Brand & Experience Direction'),
    bullet('Visual language: contemporary Indian, warm, calm, editorial, earthy luxury, culturally respectful, and restrained.'),
    bullet('Palette direction: warm ivory, sandstone, muted olive, antique gold, and restrained terracotta (managed as semantic Tailwind v4 tokens).'),
    bullet('Typography: editorial display serif for selected headings paired with a highly legible sans-serif for product facts, pricing, forms, and dense Admin consoles.'),
    bullet('Motion: subtle, purposeful transitions honoring `prefers-reduced-motion` — never delaying discovery or checkout.'),
    bullet('Packaging economics: standard packaging is built into product economics; **gift packaging is included free** on order-level gift orders.'),

    h2('1.4 Order Finality & Audited Customer Remedies'),
    bullet('Orders become final upon confirmation. There is **no customer self-service edit or discretionary change-of-mind cancellation/refund workflow**.'),
    bullet('**Replacement-First Process:** Damaged, defective, or incorrect items follow an audited replacement workflow creating a linked replacement order (`parent_order_id`, `payable_minor = 0`) that flows cleanly through standard inventory commitment and fulfilment.'),
    bullet('**Restricted Legal & Operational Exceptions:** Audited owner-initiated refund/cancellation remains technically possible for statutory consumer rights, duplicate/late payments, and unfulfillable backorders.'),
    bullet('Never hard-code blanket denial of statutory consumer rights. Public policy copy MUST be reviewed by an Indian legal professional before live sales.'),

    // Section 2
    h1('2. Finalized Tech Stack & Next.js Architecture'),
    h2('2.1 Complete Zero-Card Full-Scope Tech Stack'),
    styledTable(
      ['Layer', 'Locked Choice', 'Quotas / Architectural Role'],
      [
        ['**App Framework**', '**Next.js 15+ (App Router, `output: "standalone"`) + React 19 + TypeScript (strict)**', 'Native SSR/RSC SEO, `generateMetadata` (rich WhatsApp/OG cards), `sitemap.ts`, `robots.ts`, `next/image`, `/api/v1/*` Route Handlers'],
        ['**UI, Motion & State**', '**Tailwind CSS v4 + Radix UI + Motion + Lucide React + `@tanstack/react-query` + React Hook Form + Zod + TanStack Table + Tiptap**', 'Contemporary Indian tokens on WCAG 2.2 AA primitives, optimistic cart rollback, dense 20-module Admin tables, safe JSON Journal CMS'],
        ['**Database & Search**', '**Neon PostgreSQL Free** *(Singapore `ap-southeast-1`, `0.25–0.5 CU` cap)* + **Drizzle ORM (`drizzle-orm/node-postgres`)** + **Postgres FTS (`tsvector` + `pg_trgm`)**', '1 GB DB, 100 CU-hrs/mo, 5 GB transfer, ACID `FOR UPDATE` row locks, `CHECK` constraints, instant branching, zero idle polling'],
        ['**Authentication**', '**Better Auth** *(Drizzle Postgres adapter)*', 'Lives inside Neon ($0, no card); mandatory **Phone OTP** before first purchase + separate **per-order COD OTP**, Google OAuth, Email/Password, mandatory Admin TOTP MFA'],
        ['**Public Media**', '**ImageKit Free** *(no card)*', '**20 GB/mo CDN bandwidth**, 3 GB storage, automatic WebP/AVIF resizing, fast Indian edge PoPs, 100% isolated from Neon\'s 5 GB cap; SVG/executables banned'],
        ['**Private Files & Backups**', '**Backblaze B2 Private Bucket** *(no card)* via `@aws-sdk/client-s3`', '**10 GB storage**, 1 GB/day egress; private `pdf-lib` GST invoices, support attachments (short-lived presigned URLs), nightly encrypted GitHub Actions `pg_dump` backups'],
        ['**Event Streaming**', '**Aiven Free Kafka** *(no card)* via **`kafkajs`** + **Postgres Outbox / Inbox / DLQ**', 'Native TCP/TLS/SASL, 5-topic zero-PII topology, broker-outage safe, transparent local bus fallback when live broker secrets are absent'],
        ['**Delayed Jobs**', '**Upstash QStash Free** *(no card, 500 msgs/day)* + Next.js `after()`', 'Event-driven outbox relay + one-shot delayed HTTP callbacks (T+2m/5m/14m UPI polling, 15-min expiry, scheduled CMS publish, review invites) — **allows Neon to sleep cleanly overnight**'],
        ['**Rate Limiting & Logs**', '**3-Layer Rate Limiter** *(Postgres durable buckets + Next.js route guards + Cloudflare Free WAF/Turnstile)* + **`pino`** *(auto-redacting JSON)*', 'Blocks SMS pumping, coupon brute-force, IDOR, webhook replay, and PII leaks *(Redis omitted; `RateLimiter`/`CacheStore` ports remain swappable)*'],
        ['**Documents & AI**', '**`pdf-lib`** + **Gemini API (`@google/genai`)** behind `AIProvider` port', 'GST-ready PDF invoices & price-free Gift Packing Slips; DB-grounded NL search & shopping assistant with hard spend caps and FTS fallback'],
        ['**India Live Adapters**', '**Razorpay / Cashfree** · **TRAI DLT SMS / WhatsApp Business Utility** · **Resend Free** *(3k emails/mo, no card)* · **PostHog & GA4** *(consent-gated)* · **Sentry** *(PII-scrubbed)*', 'Deterministic sandbox/local adapters for complete testing; live credentials plug in cleanly via server Secrets'],
        ['**Hosting**', '**Vercel Hobby / Render Free** *(no-card dev/staging)* -> Commercial Node host at live sales', 'Seamless portability via Next.js standalone Node build'],
        ['**Testing**', '**Vitest + Postgres Concurrency Tests + Playwright E2E + axe-core**', 'Pure domain unit tests, lock race tests, real-browser customer & admin journeys, WCAG 2.2 AA'],
      ],
    ),
    spacer(120),

    h2('2.2 Modular Monolith Repository Layout'),
    codeBlock([
      'repo/',
      '├── app/',
      '│   ├── (storefront)/       # SSR/RSC: Home, Shop, Category, PDP, Bundles, Journal, Our Story, Policies',
      '│   ├── (auth)/             # Register, Login, Phone OTP, OAuth Callbacks, Admin MFA',
      '│   ├── (account)/          # Orders, Invoices, Addresses, Wishlist, Security, Privacy, AI History, Support',
      '│   ├── (admin)/            # MFA-protected 20-module Owner Operations Console',
      '│   ├── api/v1/             # Versioned Route Handlers (commerce mutations, webhooks, admin APIs, AI)',
      '│   ├── api/internal/       # QStash signature-verified callbacks (/jobs/*, /outbox/relay)',
      '│   ├── sitemap.ts          # Dynamic indexable sitemap',
      '│   └── robots.ts           # Disallow /account, /checkout, /admin, /api',
      '├── src/',
      '│   ├── domain/             # Pure TS (ZERO Next.js/DB imports): money-gst, inventory-fifo, promos, calendar, state-machines',
      '│   ├── application/        # Use-case services, centralized Auth/MFA/IDOR DAL, ports/interfaces',
      '│   ├── db/                 # Drizzle schema, SQL migrations, repositories, tuned pg.Pool',
      '│   ├── adapters/           # ImageKit, Backblaze B2 S3, Razorpay/Cashfree, Resend, DLT SMS, WhatsApp Utility, Kafka, QStash, Gemini AI, RateLimiter',
      '│   ├── worker/             # Dedicated Kafka consumer + DLQ processor (graceful SIGTERM)',
      '│   ├── components/         # Radix UI + Tailwind v4 design system primitives & feature components',
      '│   ├── lib/                # pino auto-redacting logger, Zod env validation, correlation IDs',
      '│   └── instrumentation.ts  # Graceful SIGTERM shutdown (disconnect kafkajs + drain pg.Pool)',
      '├── tests/                  # unit/, integration/, concurrency/, e2e/, ai-eval/',
      '├── docs/                   # MASTER_BLUEPRINT.md, REQUIREMENT_MAP.md, adr/, operations/',
      '├── next.config.ts          # output: "standalone", ImageKit remotePatterns, strict CSP & security headers',
      '└── drizzle.config.ts',
    ]),
    spacer(120),

    h2('2.3 Critical Next.js & Free-Tier Runtime Guardrails'),
    numbered('1', '**Defense-in-Depth Auth (DAL Pattern):** Never rely on `middleware.ts` alone. Every Server Component, Route Handler, and Admin API enforces authentication, resource ownership (anti-IDOR), and Admin MFA via `src/application/auth/dal.ts`.'),
    numbered('2', '**Caching & Rendering Discipline:** Public storefront routes (`/product/[slug]`, `/shop/[category]`, `/bundles/[slug]`, `/journal/[slug]`) use RSC + `generateMetadata` + accurate JSON-LD (`Product`, `BreadcrumbList`, `Organization`, `Article`) and invalidate via `revalidateTag` on Admin updates. All transactional/private routes (`/cart`, `/checkout`, `/account/*`, `/admin/*`, `/api/v1/*`) enforce `export const dynamic = "force-dynamic"` + `Cache-Control: private, no-store`.'),
    numbered('3', '**Mutations & Webhooks via `/api/v1/*`:** Checkout, payments, webhooks, uploads, and admin mutations use typed `/api/v1/*` Route Handlers with explicit `Idempotency-Key`, rate limits, Zod validation, and raw body capture (`await req.text()` before HMAC verification).'),
    numbered('4', '**Zero-Idle-Polling Neon Rule:** Neon Free suspends after 5 minutes of inactivity and caps at **100 CU-hours/month** (~400 active hrs at `0.25 CU`). **Never** run a 1-minute cron against Neon. Trigger outbox relay immediately after writes via Next.js `after()`, schedule delayed tasks as **one-shot QStash callbacks** only when work exists, cap Neon autoscale to **`0.25–0.5 CU`**, and run a **free nightly GitHub Actions encrypted `pg_dump`** to **Backblaze B2 Private** for 30-day rolling backups.'),
    numbered('5', '**Region Co-Location:** Neon\'s closest region to India is **Singapore (`ap-southeast-1`)**. Co-locate the production Next.js host in Singapore (~2–4ms app-to-DB, ~35–55ms to Indian shoppers).'),

    // Section 3
    h1('3. Core Business & India D2C Invariants'),
    h2('3.1 Money, Tax-Inclusive MRP & GST-Ready Arithmetic'),
    bullet('All currency values are persisted as **integer paise** (`currency: "INR"`). Zero JavaScript floating-point math for authoritative totals.'),
    bullet('**Tax-Inclusive MRP Display:** Storefront prices are displayed inclusive of all applicable taxes per Indian Legal Metrology norms.'),
    bullet('**Configurable GST Engine (disabled until accountant sign-off):** Discounts reduce the tax-inclusive selling price first. For discounted line total `L` (paise) and GST rate `r` (basis points, e.g., `1200` = 12%): `taxableMinor = Math.round((L * 10000) / (10000 + r))` and `taxMinor = L - taxableMinor`.'),
    bullet('**Intra-State (`sellerState === shippingState`):** `cgstMinor = Math.floor(taxMinor / 2)`, `sgstMinor = taxMinor - cgstMinor`, `igstMinor = 0`. **Inter-State:** `igstMinor = taxMinor`, `cgstMinor = sgstMinor = 0`.'),
    bullet('Order-level discount allocation across multi-rate lines uses **largest-remainder allocation** so line totals sum to the exact payable total to the last paisa.'),
    bullet('While GST is disabled, persist `taxMode: "EXEMPT_OR_UNREGISTERED"`, `taxMinor: 0`, and generate a compliant commercial receipt without claiming "Tax Invoice" or displaying a GSTIN. Credit Notes handle audited refund/RTO exceptions without mutating historical invoices.'),

    h2('3.2 Double-Entry Inventory & FIFO Backorder Matrix'),
    p('Every `sellable_unit` tracks five distinct values: `on_hand`, `reserved`, `committed`, `backordered`, and `incoming`. **Derived availability:** `available = max(0, on_hand - reserved - committed)`.'),
    styledTable(
      ['Event', 'on_hand', 'reserved', 'committed', 'backordered', 'Immutable Ledger Type'],
      [
        ['Checkout reserve (`qty`, `avail`)', '0', '+min(qty, avail)', '0', '0 *(provisional)*', '`RESERVATION_CREATED`'],
        ['Order confirmed (paid / COD OTP)', '0', '-res', '+res', '+(qty - res)', '`RESERVATION_COMMITTED` + `BACKORDER_CREATED`'],
        ['Pending order expired / failed', '0', '-res', '0', '0', '`RESERVATION_RELEASED`'],
        ['Incoming stock received (`rcvd`)', '+rcvd', '0', '0', '0', '`STOCK_RECEIVED`'],
        ['FIFO allocation (`alloc`, same txn)', '0', '0', '+alloc', '-alloc', '`BACKORDER_ALLOCATED`'],
        ['Order shipped (`qty`)', '-qty', '0', '-qty', '0', '`SHIPMENT_DISPATCHED`'],
        ['RTO returned & passed QC (`qty`)', '+qty', '0', '0', '0 *(run FIFO)*', '`RTO_RESTOCKED`'],
        ['RTO returned damaged (`qty`)', '0', '0', '0', '0', '`RTO_DAMAGED_WRITEOFF`'],
        ['Unfulfillable backorder cancelled', '0', '0', '0', '-bo', '`BACKORDER_CANCELLED`'],
        ['Audited manual adjustment (`±d`)', '±d', '0', '0', '0', '`MANUAL_ADJUSTMENT`'],
      ],
    ),
    spacer(100),
    bullet('Always lock `inventory_balances` rows ordered by `sellable_unit_id ASC` to prevent deadlocks across multi-item carts and bundles.'),
    bullet('Fixed and custom bundles expand into underlying component `sellable_unit_id` quantities. Whole orders wait until **100% of items/components are `committed`** (one order = one parcel; no split shipments).'),
    bullet('FIFO allocates received stock by `(orders.confirmed_at ASC, order_items.id ASC)` idempotently inside the stock receipt transaction.'),
    bullet('**Backorder Aging Safety Valve:** Admin Overview highlights a **"Delayed Backorders"** alert whenever any confirmed backorder passes its expected `incoming_stock` arrival date, with a **1-click honest delay update** (Email / WhatsApp Utility).'),

    h2('3.3 Four-Axis Order Lifecycle'),
    bullet('**Order State:** `AWAITING_PAYMENT` | `AWAITING_COD_VERIFICATION` | `CONFIRMED` | `PROCESSING` | `PACKED` | `SHIPPED` | `DELIVERED` | `RTO_IN_PROGRESS` | `RTO_COMPLETED` | `EXPIRED` | `EXCEPTION_REVIEW` | `CANCELLED_EXCEPTION`.'),
    bullet('**Payment State:** `INITIATED` | `PENDING` | `SUCCEEDED` | `FAILED` | `EXPIRED` | `COD_DUE` | `COD_COLLECTED` | `COD_NOT_COLLECTED_RTO` | `REQUIRES_RECONCILIATION` | `REFUND_PENDING` | `REFUNDED_EXCEPTION`.'),
    bullet('**Fulfilment State:** `UNALLOCATED` | `READY_TO_PACK` | `PROCESSING` | `PACKED` | `SHIPPED` | `DELIVERED` | `RTO_INITIATED` | `RTO_RECEIVED_QC_PENDING` | `RTO_CLOSED`.'),
    bullet('**Linked Replacements:** Approved replacement requests create a child order (`parent_order_id`, `order_type: "REPLACEMENT"`, `payable_minor = 0`) processed through the standard inventory & fulfilment pipeline.'),

    h2('3.4 Identity, Checkout Verification & Quote Integrity'),
    bullet('**Mandatory Phone OTP before first purchase:** Smooth in-checkout OTP step preserving cart and address state.'),
    bullet('**Email captured without checkout friction:** Email is collected for receipts/invoices/updates and **is not forced to verify** before placing an order (verified only when needed for password reset or email change).'),
    bullet('**Guest Cart:** `HttpOnly; Secure; SameSite=Lax` cookie storing a 256-bit random token, persisted as SHA-256 hash (`carts.guest_token_hash`), merged and revalidated against live DB prices/stock upon sign-in.'),
    bullet('**Hashed Checkout Quotes:** `POST /api/v1/checkout/quote` returns `quoteId`, `cartVersion`, `quoteHash` (SHA-256 of canonical pricing/items/address/promo/shipping), and `expiresAt` (15-min TTL). `POST /api/v1/checkout/orders` requires `Idempotency-Key`, `quoteId`, and versioned `finalityPolicyVersion` acceptance; returns `PRICE_CHANGED` or `QUOTE_EXPIRED` with a structured diff if anything shifted.'),

    h2('3.5 Payments, Proactive UPI Reconciliation, COD & RTO'),
    bullet('**Webhook + Proactive UPI Polling:** Browser redirect is never payment proof. Confirmation requires a raw-body HMAC-verified webhook OR authoritative server-to-server status fetch. Every `AWAITING_PAYMENT` order schedules one-shot QStash callbacks at **T+2m, T+5m, and T+14m** (before the configurable **15-min expiry**) to catch UPI app-switch completions where the customer closes the tab.'),
    bullet('**Late Success After Expiry:** Persisted and routed to an audited Reconciliation Exception Queue; never silently reopens an expired order.'),
    bullet('**COD Commercial Guardrails:** Separate **per-order COD OTP** (hashed, 5-min TTL, max 3 attempts, throttled). **Gift Orders MUST be Prepaid-only.** **Backorder Carts SHOULD be Prepaid-only by default** (configurable in Admin). **COD Fee** is a distinct fee, never discounted by offers.'),
    bullet('**Full RTO Lifecycle:** Undelivered/refused parcels move `RTO_INITIATED -> RTO_RECEIVED_QC_PENDING -> RTO_RESTOCKED / RTO_DAMAGED_WRITEOFF`, update COD receivable state, and trigger **automatic repeat-RTO COD suppression** for accounts/phone hashes/PINs crossing the configured threshold.'),

    h2('3.6 Deterministic Promotions (One Best Offer)'),
    bullet('Supports percentage, fixed amount, coupon, automatic, first-order, newsletter welcome, product/category, bundle, cart threshold, free shipping, festival, and prepaid offers.'),
    bullet('Evaluates all eligible candidates server-side and selects **exactly one offer** yielding the maximum monetary benefit (tie-break: `priority DESC, promotion_id ASC`).'),
    bullet('**Free-shipping threshold** applies strictly to `merchandiseSubtotal - discountMinor` (excluding COD fee). Per-customer and global usage caps are enforced under transaction locks + unique `promotion_redemptions` constraints and released idempotently on pending order expiry.'),

    h2('3.7 India Address UX, Calendar & Optional Outbound Tracking'),
    bullet('**PIN Auto-Fill:** Seeded lightweight Indian PIN directory (from public India Post data) auto-fills **City & State** from the 6-digit PIN, validates `+91` 10-digit mobile numbers, and captures an optional **Landmark** field.'),
    bullet('**PIN Serviceability:** Pluggable `PinServiceabilityProvider` with source/freshness metadata or explicit owner manual-review rule; never promise blanket pan-India serviceability without data.'),
    bullet('**Business Calendar:** Configurable store timezone (`Asia/Kolkata`), **Monday–Saturday** working days (Sundays & configured holidays excluded), daily dispatch cutoff, store default processing time + product-level override, slowest-component readiness for whole-order estimates, and honest restock uncertainty wording.'),
    bullet('**Optional Outbound Tracking Link on `SHIPPED` Orders:** Manual courier booking stays simple; Admin has an optional per-shipment toggle to display **Courier Name + AWB + outbound tracking URL** (Delhivery / BlueDart / DTDC / India Post) on the customer\'s Order Detail page & dispatch notice.'),

    h2('3.8 Gift Orders & Calm Conversion Experience'),
    bullet('**Order-Level Gift Flag:** Applies to the entire order, one recipient, one gift delivery address, required recipient name & phone, optional sender name & bounded gift message, **free gift packaging**, **prepaid-only**.'),
    bullet('**Live Editorial Gift Note Preview:** Displayed calmly at checkout and rendered cleanly onto the **price-free Gift Packing Slip** (invoice goes privately to the purchaser). Recipient phone is strictly fulfilment-only (never marketing consent).'),
    bullet('**Subtle Free-Shipping Progress Bar:** Editorial micro-copy in the cart drawer computed strictly against the post-discount threshold.'),
    bullet('**Factual Occasion & Budget Tags:** Admin-curated tags (**Griha Pravesh**, **Diwali**, **Wedding Gifting**, **Daily Puja**, **Under ₹1,500**) enabling clean gift browsing without fabricated claims.'),

    h2('3.9 Transactional Channels (Email + WhatsApp Utility) & Consent'),
    bullet('Unified `NotificationChannel` port models **Resend Email** and **WhatsApp Business Utility** side-by-side from Day 1 (runs on Email immediately; flips on WhatsApp Business API via Secrets when ready), paired with a transactional-only checkout opt-in (*"Send order updates on WhatsApp — no promotions"*).'),
    bullet('**TRAI DLT SMS** (`MSG91` / `Fast2SMS`) handles mandatory Phone OTP & COD OTP (with optional WhatsApp OTP fallback).'),
    bullet('Marketing consents default **OFF** per category (newsletter, festival/occasion, new products, personalization, abandoned cart) with stored timestamp/source/policy version. Unsubscribing from marketing never suppresses transactional messages.'),

    // Section 4
    h1('4. Storefront UX & 20-Module Owner Admin Console'),
    h2('4.1 Customer Storefront Routes & PDP Clarity'),
    bullet('**Primary Navigation:** `Home`, `Shop`, `Bundles`, `Journal`, `Our Story` + expandable Search, Account, Wishlist, Cart.'),
    bullet('**PDP Clarity & Trust:** Responsive gallery + zoom, variant selector, honest availability wording, PIN serviceability/dispatch check, structured **"What\'s in the Box"** itemized component list, **Scale / Dimensions / Bead mm / Net Weight**, respectful **"Packaging & Care"** accordion, Indian Legal Metrology fields (`countryOfOrigin`, `packerOrManufacturerDetails`), verified-purchase reviews, and related products/bundles.'),
    bullet('**Bundles (`/bundles`):** Dedicated landing page for **Fixed Bundles** (component-derived availability) and **Customer-Created Custom Bundle Builder** (any active non-bundle catalogue items/variants, server-calculated pricing & deterministic bundle discount).'),
    bullet('**Customer Account (`/account/*`):** Overview, Orders (status, optional outbound tracking link, PDF invoice download, Buy Again, Support link), Saved Addresses (PIN auto-fill), Synced Wishlist, Profile & Security (sessions, optional customer MFA), Marketing/Privacy Preferences (export/deletion requests), AI History (view/delete/opt-out), Support Tickets, and Reviews.'),

    h2('4.2 Complete 20-Module Owner Operations Console (`/admin/*`)'),
    p('Single MFA-protected owner account with re-authentication on financial, security, and destructive actions, backed by immutable `audit_events`:'),
    numbered('1', '**Overview & Alert Inbox:** Truthful KPI definitions (gross order value, verified paid amount, AOV, orders by state, pending reconciliation, COD due, low stock, **Delayed Backorders** with 1-click honest delay update, open tickets, pending reviews, Kafka outbox lag, backup status) + date filters (`today, yesterday, 7d, 30d, current month, previous month, custom`).'),
    numbered('2', '**Products & Variants:** Full CRUD, arbitrary product-level variant options, unique SKU enforcement, PDP clarity/Legal Metrology/GST fields, Occasion/Budget tags, preview, archive, and **Bulk CSV Import/Export** (dry-run, column mapping, row errors, rollback-safe commit).'),
    numbered('3', '**Categories & Subcategories:** Hierarchy, ordering, visibility, intro copy, media, and SEO.'),
    numbered('4', '**Media Library:** ImageKit public uploads + Backblaze B2 private files, magic-byte validation, SVG ban, alt text, gallery reorder, and reference-checked deletion.'),
    numbered('5', '**Fixed & Custom Bundles:** Fixed component builder + Custom Bundle rules & live discount preview.'),
    numbered('6', '**Collections & Festival Scheduling:** Manual and explainable rule-based collections with owner-verified festival date windows.'),
    numbered('7', '**Inventory & Restocking:** Live `on_hand / reserved / committed / available / backordered / incoming` table, audited manual adjustments, incoming stock receipts triggering atomic FIFO allocation, low-stock alerts, and ledger-vs-balance reconciliation.'),
    numbered('8', '**Orders & Fulfilment:** Search/filters, immutable order snapshot, whole-order readiness check, manual courier entry + optional **Share Courier/AWB/Tracking Link** toggle, price-free Gift Packing Slips (with printed Gift Note), PDF invoice download/resend, **RTO QC Restock / Write-off**, and **Linked Replacement Order** creation.'),
    numbered('9', '**Payments, COD & Reconciliation:** Attempts, raw webhook verification logs, late-success/amount-mismatch exception queue, COD OTP logs, COD collection reconciliation, repeat-RTO suppression rules, and restricted audited refund/Credit Note actions.'),
    numbered('10', '**Customer Management:** Profile, phone/email verification status, orders, consent history, disable/reactivate with session revocation, and privacy export/deletion queue.'),
    numbered('11', '**Support Inbox:** Ticket threads, private Backblaze B2 attachments via presigned URLs, strict **Customer Reply vs. Private Internal Note** separation, status workflow, and replacement linkage.'),
    numbered('12', '**Review Moderation:** Purchase-verified queue, photo preview, approve/reject/hide/restore, moderation log, and optional public owner response.'),
    numbered('13', '**Promotions & Coupons:** Offer builder, live test-order preview showing deterministic one-best-offer selection, caps/exclusions, pause/schedule, and usage reports.'),
    numbered('14', '**CMS, Journal & Homepage Editor:** Tiptap structured JSON Journal editor + safe allowlisted renderer + revisions + QStash scheduled publish; constrained Homepage Section Manager (approved blocks, reorder/hide/show, desktop/mobile preview); static editorial & legal placeholder pages + redirects.'),
    numbered('15', '**Transactional Templates & Marketing Campaigns:** Resend email & WhatsApp Utility templates + test-send; consented subscriber lists, category-gated campaign builder, and suppression/bounce tracking.'),
    numbered('16', '**AI Operations Console:** Per-capability toggles, model/prompt versioning + rollback, approved knowledge sources, visitor/customer quotas, hard daily/monthly spend caps, token/cost/latency/fallback charts, and redacted interaction diagnostics.'),
    numbered('17', '**Kafka Event & DLQ Console:** Broker connectivity status (live Aiven vs. local bus badge), outbox backlog age, topic/partition publish metrics, consumer inbox stats, redacted DLQ metadata, dry-run & audited selected replay.'),
    numbered('18', '**Store, Shipping, Calendar & Tax Settings:** Brand identity/contact placeholders, timezone, Mon–Sat holiday calendar, cutoff, processing default, shipping modes/thresholds, COD/backorder/gift rules, GST toggle & HSN defaults, finality policy version, and provider health.'),
    numbered('19', '**Business Reports & Async Exports:** Sales, payment vs. COD/RTO, product performance, inventory movement, backorder aging, promo attribution, and AI spend; large exports archived as expiring Backblaze B2 downloads.'),
    numbered('20', '**System Health & Immutable Audit Log:** Neon pool/quota indicators, ImageKit/B2/QStash/Kafka/Payment/Email/SMS/AI status, latest GitHub Actions encrypted backup & restore-test date, and searchable audit log.'),

    // Section 5
    h1('5. Database Schema, Kafka Backbone & Grounded AI'),
    h2('5.1 Incremental Drizzle Schema Groups (Neon PostgreSQL)'),
    p('Applied strictly via `drizzle-kit` SQL migrations (never auto-migrated on app boot):'),
    numbered('1', '**Settings & Auth:** `store_settings`, `store_calendar_holidays`, `pin_directory`, `pin_serviceability`, Better Auth tables (`users`, `sessions`, `accounts`, `verifications`, `two_factor`), `customers`, `admin_identities`, `otp_challenges`, `customer_addresses`, `rate_limit_buckets`.'),
    numbered('2', '**Catalogue & Media:** `categories`, `products`, `product_variants`, `sellable_units`, `media_assets`, `product_media`, `product_tags`, `product_relations`, `bundles`, `bundle_components`, `collections`, `collection_items`.'),
    numbered('3', '**Inventory:** `inventory_balances`, `inventory_movements`, `inventory_reservations`, `incoming_stock`, `backorder_allocations`.'),
    numbered('4', '**Cart, Wishlist & Promotions:** `carts`, `cart_lines`, `wishlist_items`, `promotions`, `promotion_redemptions`.'),
    numbered('5', '**Orders, Payments, Fulfilment & Invoices:** `checkout_quotes`, `orders`, `order_items`, `order_addresses`, `order_gift_details`, `order_status_history`, `order_policy_acceptances`, `payment_attempts`, `payment_webhook_receipts`, `cod_collections`, `payment_adjustments`, `shipments`, `invoice_sequences`, `invoices`, `credit_notes`.'),
    numbered('6', '**Notifications, Support, Reviews & Consent:** `notification_intents`, `notification_deliveries`, `email_templates`, `marketing_consents`, `newsletter_subscribers`, `email_campaigns`, `suppression_records`, `support_tickets`, `support_messages` (`visibility IN (\'customer\',\'internal\')`), `support_attachments`, `product_reviews`, `review_media`, `review_votes`, `review_invitations`.'),
    numbered('7', '**CMS, AI, Kafka & Ops:** `cms_pages`, `journal_articles`, `homepage_sections`, `content_revisions`, `redirects`, `ai_conversations`, `ai_messages`, `ai_feedback`, `ai_usage_records`, `ai_prompt_versions`, `ai_budget_windows`, `outbox_events`, `consumer_inbox`, `dlq_records`, `audit_events`, `customer_privacy_requests`.'),
    p(
      '**Mandatory DB Constraints:** Unique `(provider, provider_event_id)` on webhooks; unique `(scope, idempotency_key)` on checkout/receipts; unique `(consumer_name, event_id)` on `consumer_inbox`; unique `order_number`, `invoice_number`, `sku`, `slug`; unique `(customer_id, review_id)` on helpful votes; `CHECK` non-negative constraints on inventory balances, prices, and quantities.',
    ),

    h2('5.2 Kafka Event Backbone (`kafkajs` + Outbox / Inbox / DLQ)'),
    styledTable(
      ['Topic (<= 2 Partitions on Aiven Free)', 'Partition Key', 'Event Families (Zero PII)'],
      [
        ['`commerce.domain.v1`', '`aggregateId`', 'Order, payment, inventory, backorder, fulfilment, and RTO facts'],
        ['`commerce.customer.v1`', '`customerId`', 'Pseudonymous verification & marketing consent changes'],
        ['`commerce.analytics.v1`', '`sessionId`', 'Consent-gated browsing, search, and funnel signals'],
        ['`commerce.ops.v1`', '`correlationId`', 'Redacted integration and system health alerts'],
        ['`commerce.events.dlq.v1`', '`eventId`', 'Redacted dead-letter metadata for audited dry-run/replay'],
      ],
    ),
    spacer(100),
    bullet('**Transactional Outbox:** Every domain commit writes a Zod-validated event envelope (`eventId`, `eventType`, `eventVersion`, `occurredAt`, `aggregateType`, `aggregateId`, `partitionKey`, `correlationId`, `data`) into `outbox_events` in the **exact same PostgreSQL transaction**.'),
    bullet('**Event-Driven Relay:** Next.js `after()` triggers immediate relay (`FOR UPDATE SKIP LOCKED`, publishes via `kafkajs` outside the DB transaction, records partition/offset). If Aiven Free sleeps or is offline, events buffer safely in Neon — **zero impact on checkout, stock, or payments** (never emit artificial keepalive traffic).'),
    bullet('**Idempotent Consumer (`src/worker/`):** Validates schema, inserts `consumer_inbox` + applies projection in **one PostgreSQL transaction**, commits Kafka offset only after DB commit, disconnects cleanly on `SIGTERM`, and routes permanent failures to `commerce.events.dlq.v1`.'),
    bullet('**Local Bus Fallback:** When live broker secrets are absent, a transparent local bus adapter exercises the identical pipeline and displays `LOCAL / NO LIVE BROKER` in Admin Health.'),

    h2('5.3 Grounded AI Shopping Suite (Gemini API)'),
    bullet('Independently toggleable capabilities behind `AIProvider` (`@google/genai`): `PRODUCT_QUERY_PARSER`, `SHOPPING_ASSISTANT`, `PRODUCT_RECOMMENDER`, `GIFT_SUGGESTIONS`, `BUNDLE_SUGGESTIONS`.'),
    bullet('**Hard Safety Boundaries:** Every recommended item resolves strictly to an active PostgreSQL product ID; current title, price, stock, URL, and dispatch estimate always come from live application services; zero tools to mutate cart/orders/payments/addresses; refuses religious doctrine, medical, healing, or astrological advice; prompt-injection hardened.'),
    bullet('**Cost & Privacy Controls:** Lower visitor quotas vs. registered quotas, daily/monthly hard spend caps, redacted Admin diagnostics, customer history view/delete/opt-out controls, curated adversarial + factual grounding evaluation suite, and instant fallback to deterministic PostgreSQL FTS search & deterministic recommendations when disabled or capped.'),

    // Section 6
    h1('6. API Contracts, Security, Privacy & India Compliance'),
    h2('6.1 Versioned API Families (`/api/v1/*` & `/api/internal/*`)'),
    bullet('**Public Storefront:** `/storefront/home`, `/catalog/{categories,products,products/[slug],collections/[slug],bundles,bundles/[slug]}`, `/search`, `/search/suggestions`, `/shipping/pin/[pincode]`, `/shipping/estimate`, `/content/pages/[slug]`, `/journal`, `/journal/[slug]`.'),
    bullet('**Account & Cart:** `/account/{profile,addresses,orders,orders/[orderNumber],orders/[orderNumber]/invoice,wishlist,sessions,preferences,privacy-requests}`, `/cart/{guest,lines,merge,buy-again/[orderNumber]}`.'),
    bullet('**Checkout & Payments:** `/checkout/quote`, `/checkout/orders`, `/orders/[orderNumber]/{payment-attempts,cod-verification,cod-verification/confirm,status}`, `/webhooks/payments/[provider]` *(raw body)*.'),
    bullet('**Support, Reviews & AI:** `/support/tickets`, `/support/tickets/[id]/{messages,attachments}`, `/reviews`, `/reviews/[id]/helpful`, `/ai/{search-assist,assistant/messages,assistant/conversations,feedback}`.'),
    bullet('**Admin (`/api/v1/admin/*`):** Complete CRUD, fulfilment, inventory, payment/COD/RTO, promo, CMS, AI, Kafka DLQ, report, and settings endpoints for all 20 Admin modules.'),
    bullet('**Internal QStash Callbacks (`/api/internal/*`):** Signature-verified `/jobs/reservation-expiry`, `/jobs/upi-reconcile`, `/jobs/notifications`, `/jobs/review-invite`, `/jobs/cms-publish`, `/outbox/relay`.'),
    bullet('**Stable Error Codes:** `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `IDEMPOTENCY_CONFLICT`, `QUOTE_EXPIRED`, `PRICE_CHANGED`, `ITEM_UNAVAILABLE`, `PIN_UNSERVICEABLE`, `PROMOTION_INELIGIBLE`, `COD_NOT_ELIGIBLE`, `PAYMENT_PENDING`, `PAYMENT_REQUIRES_RECONCILIATION`, `RATE_LIMITED`, `INTEGRATION_UNAVAILABLE`, `INTERNAL_ERROR`.'),

    h2('6.2 Security, Privacy & India Launch Compliance'),
    bullet('**3-Layer Rate Limiting:** (1) Durable Postgres atomic buckets (`otp_challenges` + `rate_limit_buckets`) for SMS OTP (60s cooldown, 5/hr per phone, max 3–5 attempts), coupon probing, and checkout submits; (2) Next.js route-tiered guards; (3) Cloudflare Free WAF + Turnstile at go-live.'),
    bullet('**Redacted Logging & Telemetry:** `pino` automatically redacts `authorization`, `cookie`, `otp`, `password`, `secret`, `token`, `phone`, `email`, `address`, and `giftMessage`. PostHog/GA4 load strictly post-consent with zero PII; Sentry scrubs PII and disables session replay on auth, checkout, account, support, and admin routes.'),
    bullet('**Upload Security:** Magic-byte validation, max file size & dimensions, random object keys, **SVG & HTML uploads banned**, private Backblaze B2 attachments served exclusively via short-lived presigned URLs after DAL ownership checks.'),
    bullet('**India Pre-Launch Legal & Telecom Gates (Owner-Supplied):** Legal entity/address & e-commerce grievance officer details, **TRAI DLT** Entity + Header + OTP Template registration (start early — 1–2 weeks lead time), Resend domain SPF/DKIM/DMARC, Razorpay/Cashfree merchant KYC, accountant-verified GST & invoice treatment, Indian legal review of order-finality/replacement/privacy/terms copy, and owner verification of every product claim & photograph.'),

    // Section 7
    h1('7. Full-Scope 12-Stage Engineering Build Plan'),
    p('Every stage ships with automated tests, migration checks, and UI verification before moving forward:'),
    styledTable(
      ['Stage', 'Scope & Deliverables'],
      [
        ['**Stage 1 — Foundation & Infra**', 'Next.js App Router standalone scaffold, strict TS/ESLint, Neon Postgres + Drizzle (`pg.Pool` tuned, `0.25–0.5 CU`), `pino` auto-redacting logger, Zod env validation, 3-layer rate limiter, CSP/security headers, `instrumentation.ts` `SIGTERM` hooks, `/api/v1/health`, GitHub Actions nightly encrypted `pg_dump` to Backblaze B2'],
        ['**Stage 2 — Design System & Shells**', 'Contemporary Indian earthy-luxury Tailwind v4 tokens, Radix UI accessible primitives, responsive Storefront Shell (`Home, Shop, Bundles, Journal, Our Story`), and 20-module Owner Admin Shell'],
        ['**Stage 3 — Identity, Phone OTP & Security**', 'Better Auth + Drizzle setup, smooth in-checkout Phone OTP + SMS-pumping rate limits, Google OAuth, Email/Password, private owner Admin bootstrap + mandatory TOTP MFA + re-auth guards, centralized DAL ownership & IDOR test matrix'],
        ['**Stage 4 — Catalogue, PDP Clarity, Media & Bundles**', 'Product/variant/`sellable_unit`/category CRUD ("What\'s in the Box", scale/dimensions/weight, Packaging & Care, Indian Legal Metrology & GST fields, Occasion/Budget tags), ImageKit public media + Backblaze B2 private storage (magic-byte check, SVG ban), Fixed Bundles, Custom Bundle Builder, Manual & Rule-Based Festival Collections, Bulk CSV Import/Export (dry-run & rollback-safe), SSR Shop/Category/PDP/FTS+`pg_trgm` Search with `generateMetadata` & JSON-LD'],
        ['**Stage 5 — Inventory, FIFO, Cart & Promotions**', 'Double-entry inventory ledger, sorted row-lock reservations, incoming stock & FIFO allocator + race tests, persistent cart + SHA-256 guest merge + Free-Shipping Progress Bar + synced wishlist + Buy Again + TanStack Query optimistic rollback, deterministic one-best-offer promotion engine + admin preview & cap race tests'],
        ['**Stage 6 — India PIN Auto-Fill, Shipping & Calendar**', 'Seeded India Post PIN directory (City/State auto-fill + `+91` validation + Landmark), PIN serviceability adapter, configurable shipping modes/thresholds, Mon–Sat holiday calendar + cutoff + slowest-component dispatch estimator'],
        ['**Stage 7 — Checkout, Payments, UPI, COD/RTO & Invoices**', 'Versioned hashed quotes, Gift checkout (prepaid-only + live editorial Gift Note Preview), finality acknowledgement, idempotent order creation, PaymentGateway adapter + raw-body HMAC webhooks, QStash one-shot callbacks (**T+2m/5m/14m UPI polling** + **15-min expiry**), late-success reconciliation queue, COD per-order OTP + collection + RTO/QC restock + repeat-RTO suppression, GST paise engine, sequential `pdf-lib` PDF invoices (Backblaze B2) & price-free Gift Packing Slips (with printed Gift Note)'],
        ['**Stage 8 — Kafka Outbox/Inbox/DLQ & Messaging**', 'Transactional outbox, `after()` + QStash relay, native `kafkajs` producer/consumer (`src/worker/`) + local bus fallback, idempotent `consumer_inbox`, DLQ & Admin Replay Console, unified `NotificationChannel` (**Resend Email + WhatsApp Utility** + **TRAI DLT SMS**) with transactional WhatsApp opt-in and independent marketing suppression'],
        ['**Stage 9 — Support Portal, Replacements & Reviews**', 'Logged-in Support Ticket Portal (private Backblaze B2 presigned attachments, strict customer vs. private internal note boundary), audited linked Replacement Orders, Verified-Purchase Reviews (1–5 rating, moderated photos, helpful votes, moderation queue, owner public reply, delayed QStash Review Invitation jobs)'],
        ['**Stage 10 — Tiptap CMS, Homepage & Marketing**', 'Structured JSON Tiptap Journal editor + safe allowlisted renderer, revisions & QStash scheduled publishing, Homepage Section Manager (approved blocks, reorder/hide/show, desktop/mobile preview), static editorial/legal pages, dynamic `sitemap.ts`/`robots.ts`/redirects, category-based marketing consents + Newsletter + Consented Campaign Builder'],
        ['**Stage 11 — Grounded AI Shopping Suite (Gemini)**', 'Provider-neutral `AIProvider` + Gemini API, NL query parser, grounded store Q&A / gift / bundle assistant, deterministic + AI-reranked recommendations, visitor/customer quotas & hard spend caps, customer AI history & privacy delete/opt-out, Admin Prompt/Model/Usage/Redacted Diagnostics console, curated adversarial & grounding evaluation suite'],
        ['**Stage 12 — Full 20-Module Admin, Observability & QA**', 'Overview KPIs + Alert Inbox (**Delayed Backorders** alert + 1-click honest delay update), optional **Share Courier Name / AWB / Outbound Tracking Link** toggle on `SHIPPED` orders, Async CSV Reports, Customer Privacy/Export/Deletion Queue, System/Kafka/Integration Health, Immutable Audit Log, consent-gated PostHog + GA4 + PII-scrubbed Sentry, full Vitest + Postgres concurrency + Playwright E2E + WCAG 2.2 AA audit'],
      ],
    ),

    // Section 8
    h1('8. Testing Strategy, Environment Contract & Runbooks'),
    h2('8.1 Multi-Layer Verification Strategy'),
    bullet('**Unit Tests (Vitest):** Integer-paise GST back-calculation & largest-remainder rounding, one-best-offer promotion tie-breaks, post-discount shipping threshold, Mon–Sat holiday/cutoff calendar math, bundle expansion, double-entry inventory transitions, and AI product-ID/output validation.'),
    bullet('**PostgreSQL Concurrency & Integration Tests:** Full migration chain from empty DB, final-unit reservation race, partial physical stock + provisional shortage, FIFO backorder allocation under concurrent stock receipt, duplicate webhook & coupon cap race, outbox/inbox deduplication, immutable snapshot survival after product edits, customer IDOR & private internal support note isolation.'),
    bullet('**Kafka & QStash Resilience Tests:** Outbox publish, broker offline/idle-sleep backlog accumulation & recovery, crash between DB commit and Kafka offset commit (inbox no-op), DLQ routing & audited replay, stale QStash expiry unable to release a confirmed order.'),
    bullet('**Playwright E2E & Accessibility:** Storefront browsing, PIN auto-fill, in-checkout Phone OTP, guest cart merge, fixed & custom bundles, gift order + price-free packing slip, sandbox UPI success / timeout-reconcile / late-success exception, COD OTP + RTO restock, FIFO backorder fulfilment, linked replacement order, verified review moderation, Tiptap Journal render, AI cap fallback, Admin MFA — plus automated axe-core + manual keyboard/responsive WCAG 2.2 AA QA.'),

    h2('8.2 Core Environment Contract (`.env.example` — Never Commit Secrets)'),
    codeBlock([
      '# App & Store',
      'APP_ENV=development',
      'NEXT_PUBLIC_APP_URL=http://localhost:3000',
      'STORE_NAME=REPLACE_WITH_OWNER_APPROVED_NAME',
      'STORE_TIMEZONE=Asia/Kolkata',
      'STORE_CURRENCY=INR',
      'LOG_LEVEL=info',
      '',
      '# Neon PostgreSQL (pooled app URL + direct migration URL)',
      'DATABASE_URL=postgresql://USER:PASS@HOST-pooler.ap-southeast-1.aws.neon.tech/DB?sslmode=require',
      'MIGRATION_DATABASE_URL=postgresql://MIGRATOR:PASS@HOST.ap-southeast-1.aws.neon.tech/DB?sslmode=require',
      '',
      '# Better Auth',
      'BETTER_AUTH_SECRET=GENERATE_LONG_RANDOM_SECRET',
      'BETTER_AUTH_URL=http://localhost:3000',
      'GOOGLE_CLIENT_ID=REPLACE',
      'GOOGLE_CLIENT_SECRET=REPLACE',
      '',
      '# Public Media (ImageKit Free) & Private Storage (Backblaze B2 Private S3)',
      'IMAGEKIT_PUBLIC_KEY=REPLACE',
      'IMAGEKIT_PRIVATE_KEY=REPLACE',
      'IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/REPLACE',
      'B2_S3_ENDPOINT=https://s3.REGION.backblazeb2.com',
      'B2_S3_REGION=REPLACE',
      'B2_BUCKET_NAME=REPLACE_PRIVATE_BUCKET',
      'B2_ACCESS_KEY_ID=REPLACE',
      'B2_SECRET_ACCESS_KEY=REPLACE',
      '',
      '# Kafka (Aiven Free via kafkajs — leave KAFKA_ENABLED=false for local bus fallback)',
      'KAFKA_ENABLED=false',
      'KAFKA_BROKERS=host:port',
      'KAFKA_SASL_USERNAME=REPLACE',
      'KAFKA_SASL_PASSWORD=REPLACE',
      'KAFKA_SSL_CA_BASE64=REPLACE',
      '',
      '# Upstash QStash (Delayed Callbacks)',
      'QSTASH_TOKEN=REPLACE',
      'QSTASH_CURRENT_SIGNING_KEY=REPLACE',
      'QSTASH_NEXT_SIGNING_KEY=REPLACE',
      '',
      '# India Payments, Email, SMS, WhatsApp & AI Adapters',
      'PAYMENT_PROVIDER=sandbox',
      'PAYMENT_KEY_ID=REPLACE',
      'PAYMENT_KEY_SECRET=REPLACE',
      'PAYMENT_WEBHOOK_SECRET=REPLACE',
      'RESEND_API_KEY=REPLACE',
      'EMAIL_FROM_ADDRESS=orders@yourdomain.in',
      'SMS_PROVIDER=mock',
      'SMS_API_KEY=REPLACE',
      'SMS_DLT_ENTITY_ID=REPLACE',
      'SMS_SENDER_ID=REPLACE',
      'WHATSAPP_UTILITY_ENABLED=false',
      'GEMINI_API_KEY=REPLACE',
      'AI_ENABLED=false',
      'AI_DAILY_BUDGET_MINOR=10000',
      '',
      '# Consent-Gated Observability (Optional)',
      'NEXT_PUBLIC_POSTHOG_KEY=',
      'NEXT_PUBLIC_GA4_ID=',
      'SENTRY_DSN=',
    ]),
    spacer(120),

    h2('8.3 Essential Operational Runbooks'),
    bullet('**Neon Quota / Outage:** Return controlled `503` on transactional writes; verify no polling loop kept compute awake; inspect CU-hours & 5 GB transfer; never silently accept unpersisted orders.'),
    bullet('**Payment Webhook Failure / Late UPI Success:** Verify raw HMAC signature; rely on QStash T+2m/5m/14m polling; route late successes after expiry to the Reconciliation Exception Queue; resolve with audited provider evidence.'),
    bullet('**Stock Mismatch / RTO Discrepancy:** Never edit `inventory_balances` directly; pause SKU if needed, compare physical count against `inventory_movements`, and post an audited compensating movement.'),
    bullet('**Aiven Free Kafka Offline / Idle Sleep:** Never generate artificial keepalive traffic; let `outbox_events` buffer safely in Neon; commerce continues unaffected; drain outbox smoothly when broker resumes; inspect & dry-run DLQ before replay.'),
    bullet('**SMS OTP Abuse / Failure:** Enforce durable Postgres cooldowns & IP caps + Cloudflare Turnstile; never expose OTPs in logs or UI; never bypass Phone/COD OTP verification.'),
    bullet('**AI Outage / Budget Exhausted:** Hard stop paid Gemini calls; storefront falls back transparently to PostgreSQL FTS & deterministic recommendations.'),
    bullet('**Backup & Tested Restore:** Nightly GitHub Actions encrypted `pg_dump` to Backblaze B2 Private; rehearse full restore into an isolated Neon branch and verify order/payment/inventory totals before commercial launch.'),

    // Section 9
    h1('9. Final Commercial Launch Definition of Done'),
    checkbox('All 12 engineering stages pass Vitest, PostgreSQL concurrency tests, Playwright E2E, and WCAG 2.2 AA QA with zero unresolved P0/P1 security, payment, inventory, or privacy defects.'),
    checkbox('Real owner-supplied brand identity, legal/policy copy (Indian legal counsel reviewed), GST/invoice rules (accountant reviewed), product photography, prices, SKUs, and opening stock replace all dev placeholders.'),
    checkbox('Live provider accounts are verified end-to-end (Razorpay/Cashfree live webhook + UPI reconciliation, TRAI DLT SMS OTP, Resend SPF/DKIM/DMARC, ImageKit, Backblaze B2 Private, commercial Node hosting, and tested backup restoration).'),
    checkbox('A real end-to-end customer purchase (prepaid UPI + COD OTP) and complete owner fulfilment, invoice, and support cycle have been executed and reconciled without developer intervention.'),

    // Appendix
    h1('Appendix — Architecture Decision Record (ADR) Template'),
    codeBlock([
      '# ADR-NNN: <Decision Title>',
      '- Status: proposed | accepted | rejected | superseded',
      '- Date: YYYY-MM-DD',
      '- Owner: <Approving Owner>',
      '',
      '## Context',
      'What technical or business constraint requires this decision?',
      '',
      '## Considered Options',
      '1. Option A',
      '2. Option B',
      '',
      '## Decision & Evidence',
      'Selected option, measured quotas/limits, test evidence, and explicit non-selections.',
      '',
      '## Consequences, Failure Modes & Rollback',
      'Positive/negative trade-offs, outage fallback behavior, and data-safe migration/rollback path.',
    ]),
  ];

  const doc = new Document({
    creator: 'Master Architecture Specification',
    title: 'Hindu Spiritual Products E-Commerce Platform — Master Blueprint v3.3',
    description: 'Full-Scope Next.js & Zero-Card Master Engineering and Product Blueprint',
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: 'Hindu Spiritual Products E-Commerce Platform  |  Master Blueprint v3.3',
                    font: FONT_BODY,
                    size: 16,
                    color: PALETTE.muted,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Full-Scope Next.js & Zero-Card Edition  •  Page ',
                    font: FONT_BODY,
                    size: 16,
                    color: PALETTE.muted,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: FONT_BODY,
                    size: 16,
                    color: PALETTE.muted,
                  }),
                  new TextRun({
                    text: ' of ',
                    font: FONT_BODY,
                    size: 16,
                    color: PALETTE.muted,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: FONT_BODY,
                    size: 16,
                    color: PALETTE.muted,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const publicOut = path.resolve(process.cwd(), 'public', 'hindu_spiritual_ecommerce_master_blueprint_v3_3.docx');
  fs.mkdirSync(path.dirname(publicOut), { recursive: true });
  fs.writeFileSync(publicOut, buffer);
  console.log(`Generated ${publicOut} (${buffer.byteLength} bytes)`);
}

generateDocx().catch((err) => {
  console.error(err);
  process.exit(1);
});
