export type AdminModuleGroup =
  | 'Operations'
  | 'Catalogue'
  | 'Commerce & Finance'
  | 'Customers & Content'
  | 'Platform & Audit';

export interface AdminModuleDefinition {
  slug: string;
  label: string;
  group: AdminModuleGroup;
  stageNumber: string;
  status: 'shell_ready' | 'live';
  summary: string;
  keyInvariants: string[];
  emptyStateCta: string;
}

/**
 * All 20 Owner Admin Console modules specified in Master Blueprint v3.3.
 * Stage 2A provides the complete navigation shell and architectural views;
 * subsequent stages connect each module to Neon Postgres, Kafka, QStash, and B2.
 */
export const ADMIN_MODULES: AdminModuleDefinition[] = [
  // 1. Operations
  {
    slug: 'overview',
    label: 'Overview & Alerts',
    group: 'Operations',
    stageNumber: 'Stage 2A / 12',
    status: 'shell_ready',
    summary: 'Daily owner briefing: order queue, Delayed Backorders alert with 1-click honest delay notice, low-stock items, and reconciliation flags.',
    keyInvariants: [
      'Zero hallucinated KPIs or fabricated revenue charts',
      'Delayed Backorders alert triggers when estimated restock date passes',
      'Single-parcel Mon–Sat dispatch schedule (2:00 PM IST cutoff)',
    ],
    emptyStateCta: 'Review Readiness Checklist',
  },
  {
    slug: 'orders',
    label: 'Orders & Fulfilment',
    group: 'Operations',
    stageNumber: 'Stage 7',
    status: 'shell_ready',
    summary: 'Whole-order single-parcel lifecycle, packing slips, price-free gift slips, optional Share Courier/AWB/Tracking Link toggle, and linked Replacement Orders.',
    keyInvariants: [
      'No customer self-cancel or post-placement edits after finality acknowledgment',
      'Linked Replacement Orders enforce payable_minor = 0 with parent_order_id',
      'Optional outbound tracking link only shared when explicitly enabled by owner',
    ],
    emptyStateCta: 'Configure Dispatch Cutoff',
  },
  {
    slug: 'cod-rto',
    label: 'COD & RTO Ops',
    group: 'Operations',
    stageNumber: 'Stage 7',
    status: 'shell_ready',
    summary: 'Per-order COD OTP verification audit, RTO_INITIATED → RTO_RECEIVED_QC_PENDING → RESTOCKED / DAMAGED_WRITEOFF workflow, and repeat-RTO COD suppression.',
    keyInvariants: [
      'Gift orders are strictly prepaid-only; backorders prepaid-only by default',
      'RTO parcels require QC pass before incrementing sellable on_hand stock',
      'Repeat-RTO phone numbers automatically suppress COD eligibility',
    ],
    emptyStateCta: 'Review COD Policy Rules',
  },
  {
    slug: 'pin-shipping',
    label: 'PIN & Shipping',
    group: 'Operations',
    stageNumber: 'Stage 6',
    status: 'shell_ready',
    summary: 'Seeded India Post PIN directory, serviceability rules, flat/free-shipping thresholds (post-discount), and COD PIN allow/block overrides.',
    keyInvariants: [
      '6-digit India PIN auto-fills City and State during checkout',
      'Free shipping threshold evaluates on post-discount merchandise subtotal',
      'Serviceability checks run before checkout quote hash generation',
    ],
    emptyStateCta: 'Import India PIN Directory',
  },
  {
    slug: 'holidays',
    label: 'Holiday Calendar',
    group: 'Operations',
    stageNumber: 'Stage 6',
    status: 'shell_ready',
    summary: 'Mon–Sat working dispatch calendar with India public/regional holidays that accurately shift promised dispatch dates.',
    keyInvariants: [
      'Sundays and configured holidays never count as dispatch working days',
      'Orders placed after 2:00 PM IST roll to the next working day',
      'PDP and Checkout always compute dispatch dates from this single calendar',
    ],
    emptyStateCta: 'Add Annual Holidays',
  },

  // 2. Catalogue
  {
    slug: 'catalogue',
    label: 'Catalogue & Variants',
    group: 'Catalogue',
    stageNumber: 'Stage 4',
    status: 'shell_ready',
    summary: 'Products, variants, sellable units, structured PDP clarity ("What\'s in the Box", dimensions/weight, Packaging & Care, Legal Metrology), and bulk CSV import/export.',
    keyInvariants: [
      'Tax-inclusive MRP stored strictly as integer paise (INR)',
      'Draft categories (e.g., Temple & Home Decor) stay hidden from storefront & search',
      'SVG uploads blocked; public media served via ImageKit WebP/AVIF',
    ],
    emptyStateCta: 'Create Product Draft',
  },
  {
    slug: 'inventory',
    label: 'Inventory Ledger',
    group: 'Catalogue',
    stageNumber: 'Stage 5',
    status: 'shell_ready',
    summary: 'Double-entry stock ledger (on_hand, reserved, committed, backordered, incoming), sorted row-lock reservation tracking, and FIFO backorder allocation.',
    keyInvariants: [
      'Every stock mutation writes an immutable ledger entry with actor + reason',
      'Row locks always acquire in ascending sellable_unit_id order to prevent deadlocks',
      'Incoming restock batches allocate waiting backorders strictly in FIFO order',
    ],
    emptyStateCta: 'Log Opening Stock Batch',
  },
  {
    slug: 'bundles',
    label: 'Bundles & Builders',
    group: 'Catalogue',
    stageNumber: 'Stage 4 / 5',
    status: 'shell_ready',
    summary: 'Fixed ceremonial bundles and custom build-your-own puja bundle templates that expand cleanly into component sellable units at reservation time.',
    keyInvariants: [
      'Bundle availability derives dynamically from minimum component availability',
      'Reservations lock every underlying component sellable_unit atomically',
      'Gift packing slips list individual box contents without exposing prices',
    ],
    emptyStateCta: 'Create Fixed Bundle',
  },
  {
    slug: 'collections',
    label: 'Collections',
    group: 'Catalogue',
    stageNumber: 'Stage 4',
    status: 'shell_ready',
    summary: 'Manual and rule-based seasonal/festival collections (e.g., Griha Pravesh, Daily Aarti, Diwali) and factual occasion/budget filters.',
    keyInvariants: [
      'Collections never surface draft products or draft categories',
      'Deterministic sort order with owner pin overrides',
      'SEO-clean canonical slugs with automatic redirect support',
    ],
    emptyStateCta: 'Build Festival Collection',
  },

  // 3. Commerce & Finance
  {
    slug: 'promotions',
    label: 'Promotions & Coupons',
    group: 'Commerce & Finance',
    stageNumber: 'Stage 5',
    status: 'shell_ready',
    summary: 'Deterministic one-best-offer promotion engine with single-coupon codes, minimum spend rules, and per-customer Postgres-enforced redemption caps.',
    keyInvariants: [
      'Strictly one best eligible offer applies — never uncontrolled discount stacking',
      'Redemption limits enforce inside ACID Postgres transactions (never Redis)',
      'Coupon probing endpoints rate-limited via Upstash Redis',
    ],
    emptyStateCta: 'Draft First Offer',
  },
  {
    slug: 'payments-recon',
    label: 'Payments & Recon',
    group: 'Commerce & Finance',
    stageNumber: 'Stage 7',
    status: 'shell_ready',
    summary: 'Razorpay/Cashfree webhook ledger, QStash T+2m/5m/14m UPI status polling monitor, and Late-Success Reconciliation Exception Queue.',
    keyInvariants: [
      'Raw-body HMAC signature verification precedes every webhook mutation',
      'Expired quotes receiving late UPI captures route to Exception Queue for manual resolution',
      'Zero payment gateway secrets or full tokens ever logged or exposed to browser',
    ],
    emptyStateCta: 'Inspect Webhook Health',
  },
  {
    slug: 'invoices-gst',
    label: 'Invoices & GST',
    group: 'Commerce & Finance',
    stageNumber: 'Stage 7',
    status: 'shell_ready',
    summary: 'Configurable tax-inclusive GST back-calculation (CGST+SGST vs. IGST, largest-remainder rounding), sequential pdf-lib invoices & credit notes stored in Backblaze B2.',
    keyInvariants: [
      'GST invoicing stays disabled until owner confirms GSTIN & accountant sign-off',
      'Invoice PDFs live in private Backblaze B2 and download via short-lived presigned URLs',
      'Largest-remainder paise allocation guarantees line taxes sum exactly to invoice total',
    ],
    emptyStateCta: 'Configure GST Profile',
  },
  {
    slug: 'reports-exports',
    label: 'Async CSV Reports',
    group: 'Commerce & Finance',
    stageNumber: 'Stage 12',
    status: 'shell_ready',
    summary: 'Queued accountant GST summaries, inventory valuation exports, and order fulfilment ledgers delivered via private B2 presigned downloads.',
    keyInvariants: [
      'Large exports execute asynchronously without blocking request threads',
      'CSV cells sanitize formula prefixes (=, +, -, @) against spreadsheet injection',
      'Every export download records an entry in audit_events',
    ],
    emptyStateCta: 'Schedule Accounting Export',
  },

  // 4. Customers & Content
  {
    slug: 'support',
    label: 'Support Tickets',
    group: 'Customers & Content',
    stageNumber: 'Stage 9',
    status: 'shell_ready',
    summary: 'Customer ticket inbox with order context, private Backblaze B2 photo attachments (for transit damage claims), customer replies, and internal-only owner notes.',
    keyInvariants: [
      'Internal notes never serialize into customer-facing API responses',
      'Strict DAL ownership verification prevents cross-customer ticket IDOR',
      'Direct one-click trigger to create an audited linked Replacement Order',
    ],
    emptyStateCta: 'View Support SLA Defaults',
  },
  {
    slug: 'reviews',
    label: 'Verified Reviews',
    group: 'Customers & Content',
    stageNumber: 'Stage 9',
    status: 'shell_ready',
    summary: 'Moderation queue for verified-purchase customer reviews, customer photos, helpful votes, and post-delivery QStash review invitations.',
    keyInvariants: [
      'Only customers with a delivered order containing the item can submit a review',
      'Zero synthetic or seed reviews ever generated',
      'Moderation decisions log actor, timestamp, and reason in audit_events',
    ],
    emptyStateCta: 'Configure Review Invite Delay',
  },
  {
    slug: 'journal-cms',
    label: 'Journal CMS',
    group: 'Customers & Content',
    stageNumber: 'Stage 10',
    status: 'shell_ready',
    summary: 'Tiptap structured JSON editorial articles on craft, brass care, and ritual etiquette with revision history, safe renderer, and scheduled publishing.',
    keyInvariants: [
      'Stored as sanitized structured JSON — never raw unsanitized HTML injection',
      'Full revision snapshots allow one-click rollback',
      'Scheduled publish triggers cleanly via Upstash QStash without cron polling Neon',
    ],
    emptyStateCta: 'Draft Editorial Article',
  },
  {
    slug: 'homepage-pages',
    label: 'Homepage & Pages',
    group: 'Customers & Content',
    stageNumber: 'Stage 10',
    status: 'shell_ready',
    summary: 'Homepage hero/featured section curation, policy pages (Shipping, Order Finality, Privacy, Legal Metrology), URL redirects, and sitemap/robots controls.',
    keyInvariants: [
      'Versioned Order Finality policy text tracked per order acknowledgement',
      '301 redirect table preserves SEO equity whenever product slugs change',
      'Respects Storefront section ceiling to keep homepage calm and uncluttered',
    ],
    emptyStateCta: 'Edit Storefront Policies',
  },
  {
    slug: 'marketing-consents',
    label: 'Marketing & Consents',
    group: 'Customers & Content',
    stageNumber: 'Stage 8 / 10',
    status: 'shell_ready',
    summary: 'Granular email & WhatsApp utility/promotional consent ledger, newsletter subscribers, privacy/erasure queue, and Resend/WhatsApp/DLT SMS template status.',
    keyInvariants: [
      'Transactional order updates separated strictly from marketing opt-ins',
      'Consent-gated analytics (PostHog/GA4) never fire without explicit acceptance',
      'DPDP-aligned privacy export and anonymization workflow',
    ],
    emptyStateCta: 'Review Consent Channels',
  },

  // 5. Platform & Audit
  {
    slug: 'ai-console',
    label: 'Grounded AI Suite',
    group: 'Platform & Audit',
    stageNumber: 'Stage 11',
    status: 'shell_ready',
    summary: 'Server-side Gemini shopping guide governance: feature kill-switch, daily paise spend cap, DB-only product grounding rules, and adversarial eval status.',
    keyInvariants: [
      'AI resolves only real active product IDs from Postgres — zero hallucinated SKUs',
      'AI can never mutate carts, prices, inventory, or orders',
      'Automatic fallback to Postgres FTS search when AI is disabled or cap reached',
    ],
    emptyStateCta: 'Inspect AI Spend Guardrails',
  },
  {
    slug: 'kafka-audit',
    label: 'Kafka DLQ & Audit',
    group: 'Platform & Audit',
    stageNumber: 'Stage 8 / 12',
    status: 'shell_ready',
    summary: 'Aiven Free Kafka 5-topic zero-PII outbox/inbox monitor, Dead-Letter Queue replay controls, immutable audit_events viewer, and Owner MFA/Store Settings.',
    keyInvariants: [
      'Kafka payloads contain only opaque UUIDs and codes — strictly zero PII',
      'Owner MFA + recent re-authentication required for sensitive config mutations',
      'Every admin mutation writes an immutable audit_events record with correlationId',
    ],
    emptyStateCta: 'Inspect Audit Log',
  },
];

export const ADMIN_MODULE_GROUPS: AdminModuleGroup[] = [
  'Operations',
  'Catalogue',
  'Commerce & Finance',
  'Customers & Content',
  'Platform & Audit',
];

export function findAdminModule(slug: string): AdminModuleDefinition {
  return ADMIN_MODULES.find((m) => m.slug === slug) ?? ADMIN_MODULES[0];
}
