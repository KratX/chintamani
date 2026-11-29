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
