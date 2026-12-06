import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * CHINTAMANI PostgreSQL Schema (Drizzle ORM — Neon PostgreSQL)
 * Stage 1: Foundation (`store_settings`, `audit_events`)
 * Stage 3: Identity, Sessions, OAuth Accounts, Phone OTP, Owner MFA & Customer Addresses
 */

export const storeSettings = pgTable('store_settings', {
  id: text('id').primaryKey().default('default'),
  storeName: text('store_name').notNull().default('CHINTAMANI'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  currency: text('currency').notNull().default('INR'),
  gstEnabled: boolean('gst_enabled').notNull().default(false),
  sellerStateCode: text('seller_state_code'),
  gstin: text('gstin'),
  defaultProcessingDays: integer('default_processing_days').notNull().default(2),
  dispatchCutoffHourIst: integer('dispatch_cutoff_hour_ist').notNull().default(14),
  reservationWindowMinutes: integer('reservation_window_minutes').notNull().default(15),
  codEnabled: boolean('cod_enabled').notNull().default(true),
  codFeeMinor: integer('cod_fee_minor').notNull().default(4900),
  allowCodOnBackorders: boolean('allow_cod_on_backorders').notNull().default(false),
  rtoCodSuppressionThreshold: integer('rto_cod_suppression_threshold').notNull().default(2),
  freeShippingThresholdMinor: integer('free_shipping_threshold_minor').notNull().default(149900),
  flatShippingFeeMinor: integer('flat_shipping_fee_minor').notNull().default(9900),
  finalityPolicyVersion: text('finality_policy_version').notNull().default('v1.0-draft'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorType: text('actor_type').notNull(), // 'owner_admin' | 'customer' | 'system'
    actorId: text('actor_id').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason'),
    correlationId: text('correlation_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_audit_events_created_at').on(table.createdAt),
    index('idx_audit_events_target').on(table.targetType, table.targetId),
  ],
);

// ============================================================================
// Stage 3 — Identity, Better-Auth-Compatible Sessions, Phone OTP & Owner MFA
// ============================================================================

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid'),
    role: text('role').notNull().default('customer'), // 'customer' | 'owner_admin'
    name: text('name').notNull(),
    email: text('email'),
    emailVerified: boolean('email_verified').notNull().default(false),
    phoneE164: text('phone_e164'),
    phoneVerified: boolean('phone_verified').notNull().default(false),
    passwordHash: text('password_hash'),
    status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'deleted'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_users_firebase_uid').on(table.firebaseUid),
    uniqueIndex('uq_users_email').on(table.email),
    uniqueIndex('uq_users_phone_e164').on(table.phoneE164),
    index('idx_users_role').on(table.role),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    roleSnapshot: text('role_snapshot').notNull(), // 'customer' | 'owner_admin'
    mfaVerifiedAt: timestamp('mfa_verified_at', { withTimezone: true }),
    reauthenticatedAt: timestamp('reauthenticated_at', { withTimezone: true }),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_sessions_token_hash').on(table.tokenHash),
    index('idx_sessions_user_id').on(table.userId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(), // 'google' | 'credential' | 'phone_otp'
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_accounts_provider').on(table.providerId, table.providerAccountId),
    index('idx_accounts_user_id').on(table.userId),
  ],
);

export const phoneOtpChallenges = pgTable(
  'phone_otp_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    phoneE164: text('phone_e164').notNull(),
    purpose: text('purpose').notNull().default('customer_login'), // 'customer_login' | 'cod_confirm'
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_phone_otp_phone_purpose').on(table.phoneE164, table.purpose),
    index('idx_phone_otp_expires_at').on(table.expiresAt),
  ],
);

export const adminMfaConfigs = pgTable('admin_mfa_configs', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  secretEncrypted: text('secret_encrypted').notNull(),
  enabled: boolean('enabled').notNull().default(false),
  recoveryCodeHashes: jsonb('recovery_code_hashes').$type<string[]>().notNull().default([]),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const customerAddresses = pgTable(
  'customer_addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').notNull().default('Home'),
    recipientName: text('recipient_name').notNull(),
    phoneE164: text('phone_e164').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    landmark: text('landmark'),
    city: text('city').notNull(),
    stateCode: text('state_code').notNull(), // 2-letter Indian state/UT code (e.g. MH, DL, KA)
    pinCode: text('pin_code').notNull(), // 6-digit Indian PIN code
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_customer_addresses_user_id').on(table.userId)],
);

// ============================================================================
// Stage 4 — Catalogue, Variants, sellable_units, Bundles & Collections
// ============================================================================

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('draft'), // 'active' | 'draft' | 'archived'
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_categories_slug').on(table.slug),
    index('idx_categories_status').on(table.status),
  ],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    materialSummary: text('material_summary').notNull().default(''),
    status: text('status').notNull().default('draft'), // 'active' | 'draft' | 'archived'
    occasionTags: jsonb('occasion_tags').$type<string[]>().notNull().default([]),
    whatsInBox: jsonb('whats_in_box').$type<string[]>().notNull().default([]),
    dimensionsSummary: text('dimensions_summary').notNull().default(''),
    weightGrams: integer('weight_grams').notNull().default(0),
    packagingNotes: text('packaging_notes').notNull().default(''),
    careInstructions: text('care_instructions').notNull().default(''),
    countryOfOrigin: text('country_of_origin').notNull().default('India'),
    packerDetails: text('packer_details').notNull().default('CHINTAMANI Crafts, India'),
    hsnCode: text('hsn_code').notNull().default('8306'),
    gstRateBps: integer('gst_rate_bps').notNull().default(0), // e.g., 1200 = 12%
    truthfulnessNotice: text('truthfulness_notice').notNull().default(''),
    imageUrl: text('image_url').notNull().default(''),
    imageAlt: text('image_alt').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_products_slug').on(table.slug),
    index('idx_products_category_status').on(table.categoryId, table.status),
  ],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    label: text('label').notNull(),
    mrpMinor: integer('mrp_minor').notNull(), // Integer paise (tax-inclusive MRP)
    compareAtMinor: integer('compare_at_minor'),
    stockState: text('stock_state').notNull().default('in_stock'), // 'in_stock' | 'backorder' | 'out_of_stock'
    availableQty: integer('available_qty').notNull().default(0),
    backorderRestockDate: text('backorder_restock_date'), // YYYY-MM-DD when backorderable
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_product_variants_sku').on(table.sku),
    index('idx_product_variants_product_id').on(table.productId),
  ],
);

/**
 * Canonical lockable inventory unit bridged 1:1 with product_variants.
 * Bundles and Stage 5 Inventory Ledger lock ascending `sellable_units.id` to prevent deadlocks.
 */
export const sellableUnits = pgTable(
  'sellable_units',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sku: text('sku').notNull(),
    unitType: text('unit_type').notNull().default('variant'),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    titleSnapshot: text('title_snapshot').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_sellable_units_sku').on(table.sku),
    uniqueIndex('uq_sellable_units_variant_id').on(table.variantId),
  ],
);

export const bundles = pgTable(
  'bundles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    bundleType: text('bundle_type').notNull().default('fixed'), // 'fixed' | 'custom_kit'
    status: text('status').notNull().default('active'), // 'active' | 'draft' | 'archived'
    priceMinor: integer('price_minor').notNull(),
    compareAtMinor: integer('compare_at_minor'),
    occasionTags: jsonb('occasion_tags').$type<string[]>().notNull().default([]),
    imageUrl: text('image_url').notNull().default(''),
    imageAlt: text('image_alt').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_bundles_slug').on(table.slug),
    index('idx_bundles_status').on(table.status),
  ],
);

export const bundleComponents = pgTable(
  'bundle_components',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bundleId: uuid('bundle_id')
      .notNull()
      .references(() => bundles.id, { onDelete: 'cascade' }),
    sellableUnitId: uuid('sellable_unit_id')
      .notNull()
      .references(() => sellableUnits.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull().default(1),
    isOptional: boolean('is_optional').notNull().default(false),
  },
  (table) => [index('idx_bundle_components_bundle_id').on(table.bundleId)],
);

export const collections = pgTable(
  'collections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('active'), // 'active' | 'draft'
    productIds: jsonb('product_ids').$type<string[]>().notNull().default([]),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_collections_slug').on(table.slug)],
);

// ============================================================================
// Stage 5 — Inventory Ledger, Reservations, FIFO Backorders, Carts, Wishlist & Promotions
// ============================================================================

export const inventoryBalances = pgTable(
  'inventory_balances',
  {
    sellableUnitId: uuid('sellable_unit_id')
      .primaryKey()
      .references(() => sellableUnits.id, { onDelete: 'cascade' }),
    onHand: integer('on_hand').notNull().default(0),
    reserved: integer('reserved').notNull().default(0),
    committed: integer('committed').notNull().default(0),
    backordered: integer('backordered').notNull().default(0),
    incoming: integer('incoming').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_inventory_balances_on_hand').on(table.onHand)],
);

export const inventoryLedger = pgTable(
  'inventory_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sellableUnitId: uuid('sellable_unit_id')
      .notNull()
      .references(() => sellableUnits.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    deltaOnHand: integer('delta_on_hand').notNull().default(0),
    deltaReserved: integer('delta_reserved').notNull().default(0),
    deltaCommitted: integer('delta_committed').notNull().default(0),
    deltaBackordered: integer('delta_backordered').notNull().default(0),
    deltaIncoming: integer('delta_incoming').notNull().default(0),
    referenceId: text('reference_id').notNull(),
    reason: text('reason').notNull(),
    actorId: text('actor_id').notNull().default('system'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inventory_ledger_unit_created').on(table.sellableUnitId, table.createdAt),
    index('idx_inventory_ledger_reference').on(table.referenceId),
  ],
);

export const inventoryReservations = pgTable(
  'inventory_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'committed' | 'released' | 'expired'
    itemsSnapshot: jsonb('items_snapshot')
      .$type<Array<{ sellableUnitId: string; quantity: number }>>()
      .notNull()
      .default([]),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inventory_reservations_cart').on(table.cartId),
    index('idx_inventory_reservations_status_exp').on(table.status, table.expiresAt),
  ],
);

export const backorderQueue = pgTable(
  'backorder_queue',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderRef: text('order_ref').notNull(),
    sellableUnitId: uuid('sellable_unit_id')
      .notNull()
      .references(() => sellableUnits.id, { onDelete: 'restrict' }),
    customerLabel: text('customer_label').notNull(),
    requestedQty: integer('requested_qty').notNull(),
    allocatedQty: integer('allocated_qty').notNull().default(0),
    promisedRestockDateIst: text('promised_restock_date_ist').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'allocated' | 'cancelled'
    delayNotifiedAt: timestamp('delay_notified_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_backorder_queue_unit_confirmed').on(table.sellableUnitId, table.confirmedAt),
    index('idx_backorder_queue_status').on(table.status),
  ],
);

export const carts = pgTable(
  'carts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    guestTokenHash: text('guest_token_hash'),
    appliedCouponCode: text('applied_coupon_code'),
    status: text('status').notNull().default('active'), // 'active' | 'merged' | 'converted'
    mergedIntoCartId: uuid('merged_into_cart_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_carts_guest_token_hash').on(table.guestTokenHash),
    index('idx_carts_user_id').on(table.userId),
  ],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull().default('variant'), // 'variant' | 'bundle'
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'cascade' }),
    bundleId: uuid('bundle_id').references(() => bundles.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_cart_items_cart_id').on(table.cartId)],
);

export const wishlistItems = pgTable(
  'wishlist_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_wishlist_user_product').on(table.userId, table.productId),
    index('idx_wishlist_user_id').on(table.userId),
  ],
);

export const promotions = pgTable(
  'promotions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    code: text('code'), // null = automatic offer
    kind: text('kind').notNull(), // 'percentage' | 'flat_minor'
    value: integer('value').notNull(), // basis points or integer paise
    maxDiscountMinor: integer('max_discount_minor'),
    minSubtotalMinor: integer('min_subtotal_minor').notNull().default(0),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    active: boolean('active').notNull().default(true),
    priority: integer('priority').notNull().default(10),
    eligibleCategorySlugs: jsonb('eligible_category_slugs').$type<string[]>().notNull().default([]),
    perCustomerLimit: integer('per_customer_limit'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_promotions_code').on(table.code),
    index('idx_promotions_active').on(table.active),
  ],
);

export const promotionRedemptions = pgTable(
  'promotion_redemptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    promotionId: uuid('promotion_id')
      .notNull()
      .references(() => promotions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orderRef: text('order_ref').notNull(),
    discountMinor: integer('discount_minor').notNull(),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_promo_redemptions_user_promo').on(table.userId, table.promotionId)],
);

// ============================================================================
// Stage 6 — India Post PIN Directory, Shipping Zones & Mon–Sat Holiday Calendar
// ============================================================================

export const indiaPinDirectory = pgTable(
  'india_pin_directory',
  {
    pinCode: text('pin_code').primaryKey(), // 6-digit Indian PIN code (^[1-9]\d{5}$)
    officeName: text('office_name').notNull(),
    city: text('city').notNull(),
    district: text('district').notNull(),
    stateName: text('state_name').notNull(),
    stateCode: text('state_code').notNull(), // 2-letter India state/UT code (e.g., MH, DL, KA)
    regionZone: text('region_zone').notNull(), // 'metro' | 'regional' | 'national' | 'remote'
    serviceable: boolean('serviceable').notNull().default(true),
    codAvailable: boolean('cod_available').notNull().default(true),
    transitDaysMin: integer('transit_days_min').notNull().default(3),
    transitDaysMax: integer('transit_days_max').notNull().default(5),
    source: text('source').notNull().default('india_post_seed'), // 'india_post_seed' | 'admin_override'
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_india_pin_state_code').on(table.stateCode),
    index('idx_india_pin_city').on(table.city),
  ],
);

export const shippingZoneRules = pgTable(
  'shipping_zone_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    zoneCode: text('zone_code').notNull(), // 'metro' | 'regional' | 'national' | 'remote'
    label: text('label').notNull(),
    flatFeeMinor: integer('flat_fee_minor').notNull(), // integer paise
    freeShippingThresholdMinor: integer('free_shipping_threshold_minor').notNull(), // evaluated post-discount
    codFeeMinor: integer('cod_fee_minor').notNull().default(5000),
    codMinOrderMinor: integer('cod_min_order_minor').notNull().default(50000),
    codMaxOrderMinor: integer('cod_max_order_minor').notNull().default(1000000),
    transitDaysMin: integer('transit_days_min').notNull().default(3),
    transitDaysMax: integer('transit_days_max').notNull().default(5),
    active: boolean('active').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_shipping_zone_code').on(table.zoneCode)],
);

export const shippingDispatchConfig = pgTable('shipping_dispatch_config', {
  id: text('id').primaryKey().default('default'),
  originPinCode: text('origin_pin_code').notNull().default('400001'),
  originCity: text('origin_city').notNull().default('Mumbai'),
  originStateCode: text('origin_state_code').notNull().default('MH'),
  cutoffHourIst: integer('cutoff_hour_ist').notNull().default(14),
  processingWorkingDays: integer('processing_working_days').notNull().default(2),
  workingDaysMask: text('working_days_mask').notNull().default('MON_SAT'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const dispatchHolidays = pgTable(
  'dispatch_holidays',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dateIst: text('date_ist').notNull(), // YYYY-MM-DD (Asia/Kolkata)
    name: text('name').notNull(),
    scope: text('scope').notNull().default('national'), // 'national' | 'regional' | 'store_closure'
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_dispatch_holidays_date_ist').on(table.dateIst),
    index('idx_dispatch_holidays_active').on(table.active),
  ],
);

// ============================================================================
// Stage 7 — Checkout Quotes, Orders, Payments, UPI Recon, COD/RTO & GST Invoices
// ============================================================================

export const checkoutQuotes = pgTable(
  'checkout_quotes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cartId: uuid('cart_id').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    quoteHash: text('quote_hash').notNull(),
    paymentMethod: text('payment_method').notNull(), // 'prepaid_upi_card' | 'cod'
    isGiftOrder: boolean('is_gift_order').notNull().default(false),
    pinCode: text('pin_code').notNull(),
    grandTotalMinor: integer('grand_total_minor').notNull(),
    payloadSnapshot: jsonb('payload_snapshot').$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'consumed' | 'expired'
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_checkout_quotes_hash').on(table.quoteHash),
    index('idx_checkout_quotes_expires').on(table.expiresAt),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderNumber: text('order_number').notNull(),
    parentOrderId: uuid('parent_order_id'), // set for linked ₹0 Replacement Orders
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestAccessTokenHash: text('guest_access_token_hash'),
    idempotencyKey: text('idempotency_key').notNull(),
    quoteHash: text('quote_hash').notNull(),
    status: text('status').notNull().default('payment_pending'),
    paymentMethod: text('payment_method').notNull(), // 'prepaid_upi_card' | 'cod' | 'replacement_free'
    paymentStatus: text('payment_status').notNull().default('pending'),
    isGiftOrder: boolean('is_gift_order').notNull().default(false),
    giftNote: jsonb('gift_note').$type<{ recipientName: string; senderName: string; message: string } | null>(),
    finalityPolicyVersion: text('finality_policy_version').notNull(),
    finalityAcknowledgedAt: timestamp('finality_acknowledged_at', { withTimezone: true }).notNull(),
    shippingAddress: jsonb('shipping_address').$type<Record<string, unknown>>().notNull(),
    merchandiseSubtotalMinor: integer('merchandise_subtotal_minor').notNull(),
    discountMinor: integer('discount_minor').notNull().default(0),
    shippingFeeMinor: integer('shipping_fee_minor').notNull().default(0),
    codFeeMinor: integer('cod_fee_minor').notNull().default(0),
    payableMinor: integer('payable_minor').notNull(),
    estimatedDispatchDateIst: text('estimated_dispatch_date_ist').notNull(),
    estimatedDeliveryStartIst: text('estimated_delivery_start_ist'),
    estimatedDeliveryEndIst: text('estimated_delivery_end_ist'),
    shareTrackingLink: boolean('share_tracking_link').notNull().default(false),
    courierName: text('courier_name'),
    awbNumber: text('awb_number'),
    trackingUrl: text('tracking_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_orders_number').on(table.orderNumber),
    uniqueIndex('uq_orders_idempotency_key').on(table.idempotencyKey),
    index('idx_orders_user_id').on(table.userId),
    index('idx_orders_status').on(table.status),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(), // 'variant' | 'bundle'
    sku: text('sku').notNull(),
    title: text('title').notNull(),
    variantLabel: text('variant_label').notNull(),
    hsnCode: text('hsn_code').notNull().default('8306'),
    gstRateBps: integer('gst_rate_bps').notNull().default(1200),
    quantity: integer('quantity').notNull(),
    unitMrpMinor: integer('unit_mrp_minor').notNull(),
    allocatedDiscountMinor: integer('allocated_discount_minor').notNull().default(0),
    lineNetMinor: integer('line_net_minor').notNull(),
    taxableValueMinor: integer('taxable_value_minor').notNull(),
    cgstMinor: integer('cgst_minor').notNull().default(0),
    sgstMinor: integer('sgst_minor').notNull().default(0),
    igstMinor: integer('igst_minor').notNull().default(0),
  },
  (table) => [index('idx_order_items_order_id').on(table.orderId)],
);

export const paymentAttempts = pgTable(
  'payment_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // 'razorpay' | 'cashfree' | 'sandbox'
    providerOrderId: text('provider_order_id').notNull(),
    providerPaymentId: text('provider_payment_id'),
    amountMinor: integer('amount_minor').notNull(),
    status: text('status').notNull().default('created'), // 'created' | 'captured' | 'failed' | 'expired' | 'late_captured' | 'refunded'
    reservationId: uuid('reservation_id'),
    qstashPollStages: jsonb('qstash_poll_stages').$type<string[]>().notNull().default([]),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_payment_attempts_provider_order').on(table.providerOrderId),
    index('idx_payment_attempts_order').on(table.orderId),
  ],
);

export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    signatureVerified: boolean('signature_verified').notNull(),
    outcome: text('outcome').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_payment_webhook_provider_event').on(table.provider, table.eventId)],
);

export const lateSuccessExceptions = pgTable(
  'late_success_exceptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerPaymentId: text('provider_payment_id').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'fulfilled' | 'refunded'
    resolutionNotes: text('resolution_notes'),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [index('idx_late_success_status').on(table.status)],
);

export const codRtoRecords = pgTable(
  'cod_rto_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    phoneE164: text('phone_e164').notNull(),
    status: text('status').notNull(), // 'RTO_INITIATED' | 'RTO_RECEIVED_QC_PENDING' | 'RESTOCKED' | 'DAMAGED_WRITEOFF'
    reason: text('reason').notNull(),
    qcNotes: text('qc_notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_cod_rto_phone').on(table.phoneE164)],
);

export const codSuppressedPhones = pgTable('cod_suppressed_phones', {
  phoneE164: text('phone_e164').primaryKey(),
  rtoCount: integer('rto_count').notNull().default(0),
  suppressed: boolean('suppressed').notNull().default(false),
  reason: text('reason').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gstStoreProfile = pgTable('gst_store_profile', {
  id: text('id').primaryKey().default('default'),
  gstEnabled: boolean('gst_enabled').notNull().default(false), // strictly OFF until accountant sign-off
  legalBusinessName: text('legal_business_name').notNull().default('CHINTAMANI Sacred Craft'),
  gstin: text('gstin'),
  sellerStateCode: text('seller_state_code').notNull().default('27'), // 27 = Maharashtra
  registeredAddress: text('registered_address').notNull(),
  accountantSignedOffAt: timestamp('accountant_signed_off_at', { withTimezone: true }),
  invoicePrefix: text('invoice_prefix').notNull().default('CHM-26-27'),
  creditNotePrefix: text('credit_note_prefix').notNull().default('CHM-CN-26-27'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orderInvoices = pgTable(
  'order_invoices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    documentType: text('document_type').notNull(), // 'invoice' | 'credit_note'
    documentNumber: text('document_number').notNull(),
    gstEnabledAtIssue: boolean('gst_enabled_at_issue').notNull().default(false),
    supplyType: text('supply_type').notNull().default('none'),
    totalMinor: integer('total_minor').notNull(),
    totalTaxMinor: integer('total_tax_minor').notNull().default(0),
    storageObjectKey: text('storage_object_key').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_order_invoices_doc_number').on(table.documentNumber),
    index('idx_order_invoices_order_id').on(table.orderId),
  ],
);

// ============================================================================
// Stage 8 — Zero-PII Aiven Kafka Outbox/Inbox, DLQ, QStash & Notifications
// ============================================================================

export const eventOutbox = pgTable(
  'event_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    topic: text('topic').notNull(), // commerce.orders | commerce.payments | commerce.inventory | commerce.notifications | commerce.dlq
    eventType: text('event_type').notNull(),
    partitionKey: text('partition_key').notNull(),
    /** Strictly zero-PII payload containing only opaque UUIDs, SKUs, order numbers & codes */
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'published' | 'failed' | 'dlq'
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    correlationId: text('correlation_id').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_event_outbox_status').on(table.status),
    index('idx_event_outbox_topic').on(table.topic),
  ],
);

export const eventInbox = pgTable(
  'event_inbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    consumerGroup: text('consumer_group').notNull(),
    eventId: uuid('event_id').notNull(),
    topic: text('topic').notNull(),
    status: text('status').notNull().default('processed'), // 'processed' | 'dlq'
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_event_inbox_group_event').on(table.consumerGroup, table.eventId)],
);

export const kafkaDlqMessages = pgTable(
  'kafka_dlq_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourceEventId: uuid('source_event_id').notNull(),
    topic: text('topic').notNull(),
    consumerGroup: text('consumer_group').notNull(),
    eventType: text('event_type').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    errorMessage: text('error_message').notNull(),
    replayCount: integer('replay_count').notNull().default(0),
    status: text('status').notNull().default('open'), // 'open' | 'replayed' | 'discarded'
    replayedAt: timestamp('replayed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_kafka_dlq_status').on(table.status)],
);

export const qstashDelayedJobs = pgTable(
  'qstash_delayed_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobType: text('job_type').notNull(), // 'post_delivery_review_invite' | 'backorder_delay_notice' | 'scheduled_publish' | 'upi_reconcile'
    targetEntityId: text('target_entity_id').notNull(),
    callbackPath: text('callback_path').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('scheduled'), // 'scheduled' | 'dispatched' | 'cancelled' | 'failed'
    qstashMessageId: text('qstash_message_id'),
    attempts: integer('attempts').notNull().default(0),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    executedAt: timestamp('executed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_qstash_jobs_status').on(table.status),
    index('idx_qstash_jobs_scheduled').on(table.scheduledFor),
  ],
);

export const customerConsents = pgTable(
  'customer_consents',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    emailTransactional: boolean('email_transactional').notNull().default(true),
    whatsappUtility: boolean('whatsapp_utility').notNull().default(false),
    emailPromotional: boolean('email_promotional').notNull().default(false),
    whatsappPromotional: boolean('whatsapp_promotional').notNull().default(false),
    analyticsCookies: boolean('analytics_cookies').notNull().default(false),
    source: text('source').notNull().default('account_settings'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
);

export const consentAuditTrail = pgTable(
  'consent_audit_trail',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channelKey: text('channel_key').notNull(),
    previousValue: boolean('previous_value').notNull(),
    newValue: boolean('new_value').notNull(),
    source: text('source').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_consent_audit_user').on(table.userId)],
);

export const notificationDispatches = pgTable(
  'notification_dispatches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    channel: text('channel').notNull(), // 'resend_email' | 'whatsapp_utility' | 'trai_dlt_sms'
    templateKey: text('template_key').notNull(),
    category: text('category').notNull(), // 'transactional' | 'utility' | 'promotional'
    recipientMasked: text('recipient_masked').notNull(),
    entityRef: text('entity_ref').notNull(),
    status: text('status').notNull(), // 'sent' | 'suppressed_no_consent' | 'failed'
    providerMessageId: text('provider_message_id'),
    correlationId: text('correlation_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_notification_dispatches_entity').on(table.entityRef),
    index('idx_notification_dispatches_status').on(table.status),
  ],
);

// ============================================================================
// Stage 9 — Support Tickets (Private B2 Attachments) & Verified-Purchase Reviews
// ============================================================================

export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketNumber: text('ticket_number').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orderNumber: text('order_number'),
    category: text('category').notNull(), // 'transit_damage' | 'missing_item' | 'backorder_inquiry' | 'gst_invoice_query' | 'general_craft_care'
    subject: text('subject').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'awaiting_customer' | 'resolved' | 'closed'
    priority: text('priority').notNull().default('normal'), // 'normal' | 'high'
    replacementOrderNumber: text('replacement_order_number'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_support_tickets_user').on(table.userId),
    index('idx_support_tickets_status').on(table.status),
    index('idx_support_tickets_order').on(table.orderNumber),
  ],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    authorType: text('author_type').notNull(), // 'customer' | 'owner_admin'
    authorId: uuid('author_id').notNull(),
    body: text('body').notNull(),
    isInternal: boolean('is_internal').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_support_messages_ticket').on(table.ticketId)],
);

export const supportAttachments = pgTable(
  'support_attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(), // strictly 'image/jpeg' | 'image/png' | 'image/webp'
    byteSize: integer('byte_size').notNull(),
    storageObjectKey: text('storage_object_key').notNull(), // strictly under support/{ticketNumber}/...
    sha256Hex: text('sha256_hex').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_support_attachments_ticket').on(table.ticketId)],
);

export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    productSlug: text('product_slug').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    authorDisplayName: text('author_display_name').notNull(),
    orderId: uuid('order_id').notNull(),
    orderNumber: text('order_number').notNull(),
    rating: integer('rating').notNull(), // 1..5
    title: text('title').notNull(),
    body: text('body').notNull(),
    verifiedPurchase: boolean('verified_purchase').notNull().default(true),
    status: text('status').notNull().default('pending_moderation'), // 'pending_moderation' | 'approved' | 'rejected'
    moderationReason: text('moderation_reason'),
    moderatedByUserId: uuid('moderated_by_user_id'),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    helpfulCount: integer('helpful_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_product_reviews_product_status').on(table.productId, table.status),
    index('idx_product_reviews_slug_status').on(table.productSlug, table.status),
    uniqueIndex('uq_product_reviews_user_product_order').on(
      table.userId,
      table.productId,
      table.orderId,
    ),
  ],
);

export const reviewHelpfulVotes = pgTable(
  'review_helpful_votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => productReviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_review_helpful_vote').on(table.reviewId, table.userId),
  ],
);

// ============================================================================
// Stage 10: Editorial Journal CMS (Structured JSON + Revisions),
// Versioned Policy Pages, Homepage Curation, and SEO Redirects
// ============================================================================

export const cmsArticles = pgTable(
  'cms_articles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    category: text('category').notNull().default('craft_heritage'), // 'craft_heritage' | 'brass_care' | 'ritual_etiquette' | 'rudraksha_guide'
    status: text('status').notNull().default('draft'), // 'draft' | 'scheduled' | 'published' | 'archived'
    coverImageKey: text('cover_image_key').notNull().default('brass_diya'),
    excerpt: text('excerpt').notNull(),
    contentDoc: jsonb('content_doc').notNull(), // Sanitized Tiptap-compatible structured JSON (never raw HTML)
    readingTimeMinutes: integer('reading_time_minutes').notNull().default(3),
    metaTitle: text('meta_title').notNull(),
    metaDescription: text('meta_description').notNull(),
    authorName: text('author_name').notNull().default('CHINTAMANI Editorial'),
    currentRevisionNumber: integer('current_revision_number').notNull().default(1),
    scheduledPublishAt: timestamp('scheduled_publish_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_cms_articles_slug').on(table.slug),
    index('idx_cms_articles_status_published').on(table.status, table.publishedAt),
  ],
);

export const cmsArticleRevisions = pgTable(
  'cms_article_revisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    articleId: uuid('article_id')
      .notNull()
      .references(() => cmsArticles.id, { onDelete: 'cascade' }),
    revisionNumber: integer('revision_number').notNull(),
    title: text('title').notNull(),
    excerpt: text('excerpt').notNull(),
    contentDoc: jsonb('content_doc').notNull(),
    changeSummary: text('change_summary').notNull(),
    createdByUserId: uuid('created_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_cms_article_revisions_num').on(table.articleId, table.revisionNumber),
  ],
);

export const cmsPolicyPages = pgTable(
  'cms_policy_pages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(), // 'shipping-dispatch' | 'order-finality' | 'privacy-dpdp' | 'legal-metrology'
    title: text('title').notNull(),
    versionLabel: text('version_label').notNull().default('v1.0'),
    summary: text('summary').notNull(),
    contentDoc: jsonb('content_doc').notNull(),
    effectiveDateIst: text('effective_date_ist').notNull(),
    updatedByUserId: uuid('updated_by_user_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_cms_policy_pages_slug').on(table.slug)],
);

export const homepageConfig = pgTable('homepage_config', {
  id: text('id').primaryKey(), // singleton 'default'
  announcementBarEnabled: boolean('announcement_bar_enabled').notNull().default(true),
  announcementBarText: text('announcement_bar_text').notNull(),
  heroEyebrow: text('hero_eyebrow').notNull(),
  heroHeadline: text('hero_headline').notNull(),
  heroSubheadline: text('hero_subheadline').notNull(),
  heroPrimaryCtaLabel: text('hero_primary_cta_label').notNull(),
  heroPrimaryCtaPath: text('hero_primary_cta_path').notNull(),
  featuredSectionTitle: text('featured_section_title').notNull(),
  featuredProductSlugs: jsonb('featured_product_slugs').notNull(), // max 4 slugs
  journalSectionEnabled: boolean('journal_section_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const seoRedirects = pgTable(
  'seo_redirects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourcePath: text('source_path').notNull(),
    targetPath: text('target_path').notNull(),
    statusCode: integer('status_code').notNull().default(301), // 301 | 302
    isActive: boolean('is_active').notNull().default(true),
    hitCount: integer('hit_count').notNull().default(0),
    reason: text('reason').notNull(),
    createdByUserId: uuid('created_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_seo_redirects_source_path').on(table.sourcePath),
    index('idx_seo_redirects_active').on(table.isActive),
  ],
);

// ============================================================================
// Stage 11: Server-Side Grounded Gemini AI Shopping Guide & Governance
// ============================================================================

export const aiGovernanceConfig = pgTable('ai_governance_config', {
  id: text('id').primaryKey(), // singleton 'default'
  aiEnabled: boolean('ai_enabled').notNull().default(false),
  modelName: text('model_name').notNull().default('gemini-4-hydrogen'),
  dailyBudgetMinor: integer('daily_budget_minor').notNull().default(10000), // INR paise (₹100.00 default)
  maxPromptChars: integer('max_prompt_chars').notNull().default(400),
  maxRecommendedProducts: integer('max_recommended_products').notNull().default(3),
  strictCatalogGrounding: boolean('strict_catalog_grounding').notNull().default(true),
  blockSuperstitiousClaims: boolean('block_superstitious_claims').notNull().default(true),
  updatedByUserId: uuid('updated_by_user_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiInteractionLogs = pgTable(
  'ai_interaction_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dayKeyIst: text('day_key_ist').notNull(), // YYYY-MM-DD in Asia/Kolkata
    mode: text('mode').notNull(), // 'gemini_grounded' | 'catalog_search_fallback' | 'guardrail_refusal' | 'upstream_error'
    modelName: text('model_name').notNull(),
    promptRedacted: text('prompt_redacted').notNull(), // Strictly PII-redacted before persistence
    promptInjectionDetected: boolean('prompt_injection_detected').notNull().default(false),
    superstitiousQueryFlagged: boolean('superstitious_query_flagged').notNull().default(false),
    recommendedProductIds: jsonb('recommended_product_ids').notNull(), // Active CatalogStore product IDs only
    strippedHallucinatedIds: jsonb('stripped_hallucinated_ids').notNull(), // Any non-existent or draft IDs stripped by server
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCostMinor: integer('estimated_cost_minor').notNull().default(0), // INR paise
    latencyMs: integer('latency_ms').notNull().default(0),
    status: text('status').notNull().default('ok'), // 'ok' | 'blocked' | 'fallback' | 'error'
    errorCode: text('error_code'),
    correlationId: text('correlation_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_ai_interaction_logs_day').on(table.dayKeyIst, table.createdAt),
    index('idx_ai_interaction_logs_mode').on(table.mode),
  ],
);

export const aiEvalRuns = pgTable(
  'ai_eval_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    triggeredByUserId: uuid('triggered_by_user_id'),
    totalCases: integer('total_cases').notNull(),
    passedCases: integer('passed_cases').notNull(),
    failedCases: integer('failed_cases').notNull(),
    resultsJson: jsonb('results_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_ai_eval_runs_created').on(table.createdAt)],
);

// ============================================================================
// Stage 12: Async CSV Accounting Reports & Private Export Vault Ledger
// ============================================================================

export const asyncExportJobs = pgTable(
  'async_export_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportType: text('report_type').notNull(), // 'gst_summary' | 'inventory_valuation' | 'order_fulfilment_ledger'
    status: text('status').notNull().default('queued'), // 'queued' | 'processing' | 'ready' | 'failed'
    rowCount: integer('row_count').notNull().default(0),
    fileName: text('file_name').notNull(),
    storageObjectKey: text('storage_object_key').notNull(), // strictly under exports/{reportType}/...
    storageMode: text('storage_mode').notNull().default('local_private_vault'), // 'b2_private_presigned' | 'local_private_vault'
    contentSha256: text('content_sha256'),
    byteSize: integer('byte_size').notNull().default(0),
    requestedByUserId: uuid('requested_by_user_id'),
    downloadCount: integer('download_count').notNull().default(0),
    lastDownloadedAt: timestamp('last_downloaded_at', { withTimezone: true }),
    errorMessage: text('error_message'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_async_export_jobs_type_status').on(table.reportType, table.status),
    index('idx_async_export_jobs_created').on(table.createdAt),
  ],
);


