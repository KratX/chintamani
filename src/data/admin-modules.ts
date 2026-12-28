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
 * All 20 Chintamani Owner Console modules organized into 5 clear groups.
 */
export const ADMIN_MODULES: AdminModuleDefinition[] = [
  // 1. Operations
  {
    slug: 'overview',
    label: 'Overview',
    group: 'Operations',
    stageNumber: 'Operations',
    status: 'live',
    summary: 'Daily store briefing: live orders, overdue backorders, low-stock items, and readiness checks.',
    keyInvariants: [
      'Shows live store data only — no placeholder sales figures',
      'Highlights overdue backorders past their estimated restock date',
      'Follows Monday–Saturday dispatch schedule (2:00 PM IST cutoff)',
    ],
    emptyStateCta: 'Review readiness checklist',
  },
  {
    slug: 'orders',
    label: 'Orders',
    group: 'Operations',
    stageNumber: 'Fulfilment',
    status: 'live',
    summary: 'Manage packing, dispatch dates, gift slips, optional courier tracking links, and replacement orders.',
    keyInvariants: [
      'Orders lock after placement so fulfilment stays consistent',
      'Replacement orders stay linked to the original order at ₹0 payable',
      'Tracking links are shared only when explicitly turned on',
    ],
    emptyStateCta: 'Check dispatch cutoff',
  },
  {
    slug: 'cod-rto',
    label: 'COD & returns',
    group: 'Operations',
    stageNumber: 'Fulfilment',
    status: 'live',
    summary: 'Review cash-on-delivery OTP checks, return inspections, and repeat-return COD blocks.',
    keyInvariants: [
      'Gift and backorder orders stay prepaid-only by default',
      'Returned parcels require quality inspection before returning to stock',
      'Repeat undelivered phone numbers automatically pause COD eligibility',
    ],
    emptyStateCta: 'Review COD rules',
  },
  {
    slug: 'pin-shipping',
    label: 'Shipping & PINs',
    group: 'Operations',
    stageNumber: 'Logistics',
    status: 'live',
    summary: 'Control India Post PIN serviceability, free-shipping thresholds, flat rates, and COD overrides.',
    keyInvariants: [
      '6-digit PIN lookup fills city and state automatically at checkout',
      'Free shipping applies on the subtotal after discounts',
      'Serviceability is checked before generating a checkout quote',
    ],
    emptyStateCta: 'Import PIN directory',
  },
  {
    slug: 'holidays',
    label: 'Dispatch calendar',
    group: 'Operations',
    stageNumber: 'Logistics',
    status: 'live',
    summary: 'Set public and regional holidays so promised dispatch dates stay accurate all year.',
    keyInvariants: [
      'Sundays and marked holidays are skipped in dispatch estimates',
      'Orders placed after 2:00 PM IST roll to the next working day',
      'Product pages and checkout share this single calendar',
    ],
    emptyStateCta: 'Add holidays',
  },

  // 2. Catalogue
  {
    slug: 'catalogue',
    label: 'Catalogue',
    group: 'Catalogue',
    stageNumber: 'Products',
    status: 'live',
    summary: 'Products, variants, net weights, dimensions, care notes, legal metrology, and CSV import/export.',
    keyInvariants: [
      'Prices are stored tax-inclusive in exact integer paise',
      'Draft categories and products stay hidden from shoppers and search',
      'Images are served in modern optimized formats with strict upload checks',
    ],
    emptyStateCta: 'Add product draft',
  },
  {
    slug: 'inventory',
    label: 'Inventory',
    group: 'Catalogue',
    stageNumber: 'Stock',
    status: 'live',
    summary: 'Track on-hand, reserved, committed, incoming, and backordered stock with a full history trail.',
    keyInvariants: [
      'Every stock adjustment records who changed it and why',
      'Reservations prevent overselling during concurrent checkouts',
      'Restock batches fulfil waiting backorders in chronological order',
    ],
    emptyStateCta: 'Log opening stock',
  },
  {
    slug: 'bundles',
    label: 'Bundles & sets',
    group: 'Catalogue',
    stageNumber: 'Merchandising',
    status: 'live',
    summary: 'Create fixed ritual pairings and custom gift sets whose availability stays synced with each item.',
    keyInvariants: [
      'Set stock is calculated live from its lowest-stock piece',
      'Adding a set reserves every included item together',
      'Gift packing slips list contents without showing prices',
    ],
    emptyStateCta: 'Create paired set',
  },
  {
    slug: 'collections',
    label: 'Collections',
    group: 'Catalogue',
    stageNumber: 'Merchandising',
    status: 'live',
    summary: 'Curate seasonal and ritual edits such as Daily Sandhya, Temple Fauna, and Griha Pravesh.',
    keyInvariants: [
      'Collections never expose draft products or categories',
      'Custom display order keeps lead editions front and center',
      'Clean URLs support automatic redirects if a slug changes',
    ],
    emptyStateCta: 'Create collection',
  },

  // 3. Commerce & Finance
  {
    slug: 'promotions',
    label: 'Promotions',
    group: 'Commerce & Finance',
    stageNumber: 'Pricing',
    status: 'live',
    summary: 'Manage promo codes, minimum order rules, and per-customer redemption limits without stacking.',
    keyInvariants: [
      'Only the single best eligible offer applies per order',
      'Usage limits are enforced atomically during checkout',
      'Repeated invalid code attempts are rate-limited',
    ],
    emptyStateCta: 'Draft new offer',
  },
  {
    slug: 'payments-recon',
    label: 'Payments',
    group: 'Commerce & Finance',
    stageNumber: 'Finance',
    status: 'live',
    summary: 'Monitor gateway webhooks, pending UPI status checks, and late-capture exceptions.',
    keyInvariants: [
      'Every webhook verifies its cryptographic signature before updating orders',
      'Late UPI captures on expired quotes route to manual review',
      'Payment secrets and full tokens are never exposed to the browser',
    ],
    emptyStateCta: 'Review webhook health',
  },
  {
    slug: 'invoices-gst',
    label: 'Invoices & GST',
    group: 'Commerce & Finance',
    stageNumber: 'Tax',
    status: 'live',
    summary: 'Configure GSTIN, intra/inter-state tax splits, sequential PDF invoices, and credit notes.',
    keyInvariants: [
      'GST invoicing remains off until accountant sign-off is confirmed',
      'Invoice PDFs stay private and download via expiring links',
      'Rounding ensures line taxes always add up exactly to the invoice total',
    ],
    emptyStateCta: 'Configure GST profile',
  },
  {
    slug: 'reports-exports',
    label: 'Exports & reports',
    group: 'Commerce & Finance',
    stageNumber: 'Accounting',
    status: 'live',
    summary: 'Generate accountant-ready GST summaries, inventory valuations, and fulfilment ledgers as CSV files.',
    keyInvariants: [
      'Large exports process smoothly in the background',
      'Spreadsheet cells are escaped safely to prevent formula issues',
      'Every report download is recorded in the activity log',
    ],
    emptyStateCta: 'Generate CSV report',
  },

  // 4. Customers & Content
  {
    slug: 'support',
    label: 'Support',
    group: 'Customers & Content',
    stageNumber: 'Care',
    status: 'live',
    summary: 'Respond to customer inquiries, inspect private damage photos, add internal notes, and issue replacements.',
    keyInvariants: [
      'Internal notes stay private and never appear to customers',
      'Customers can only view their own tickets and attachments',
      'Linked replacement orders can be started right from a ticket',
    ],
    emptyStateCta: 'View response defaults',
  },
  {
    slug: 'reviews',
    label: 'Reviews',
    group: 'Customers & Content',
    stageNumber: 'Trust',
    status: 'live',
    summary: 'Moderate verified-purchase buyer notes, photos, helpful votes, and post-delivery invitations.',
    keyInvariants: [
      'Only buyers with a delivered order can submit a review',
      'No placeholder or synthetic reviews are ever generated',
      'Moderation actions log who approved or hid each note',
    ],
    emptyStateCta: 'Review moderation rules',
  },
  {
    slug: 'journal-cms',
    label: 'Journal',
    group: 'Customers & Content',
    stageNumber: 'Editorial',
    status: 'live',
    summary: 'Write, preview, schedule, and roll back essays on brass care, Rudraksha inspection, and altar rituals.',
    keyInvariants: [
      'Articles use structured safe blocks instead of raw HTML',
      'Every save keeps a snapshot for one-click rollback',
      'Draft articles remain hidden from the public journal and sitemap',
    ],
    emptyStateCta: 'Write new note',
  },
  {
    slug: 'homepage-pages',
    label: 'Storefront & pages',
    group: 'Customers & Content',
    stageNumber: 'Editorial',
    status: 'live',
    summary: 'Curate announcements, store policies, SEO redirects, and search indexing rules.',
    keyInvariants: [
      'Policy updates maintain version labels and effective dates',
      '301 redirects keep old links working when product URLs change',
      'Keeps homepage curation calm and uncluttered',
    ],
    emptyStateCta: 'Edit store policies',
  },
  {
    slug: 'marketing-consents',
    label: 'Audience & privacy',
    group: 'Customers & Content',
    stageNumber: 'Privacy',
    status: 'live',
    summary: 'Manage email and WhatsApp permissions, newsletter sign-ups, and customer data requests.',
    keyInvariants: [
      'Order updates stay separate from marketing opt-ins',
      'Analytics load only after explicit customer consent',
      'Supports data export and anonymization requests',
    ],
    emptyStateCta: 'Review preferences',
  },

  // 5. Platform & Audit
  {
    slug: 'ai-console',
    label: 'Shopping guide AI',
    group: 'Platform & Audit',
    stageNumber: 'Controls',
    status: 'live',
    summary: 'Manage the optional craft guide assistant: on/off switch, daily spend cap, and safety checks.',
    keyInvariants: [
      'Recommends only real active products from your catalogue',
      'Cannot modify carts, prices, stock levels, or orders',
      'Falls back smoothly to keyword search whenever paused or capped',
    ],
    emptyStateCta: 'Check spend limits',
  },
  {
    slug: 'kafka-audit',
    label: 'Activity & settings',
    group: 'Platform & Audit',
    stageNumber: 'Security',
    status: 'live',
    summary: 'Review recent store events, retry queued notifications, inspect audit logs, and manage owner security.',
    keyInvariants: [
      'Background notification events omit personal customer details',
      'Sensitive settings require verified owner two-factor login',
      'All admin changes are written to an immutable activity log',
    ],
    emptyStateCta: 'Open activity log',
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
