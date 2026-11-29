import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Stage 1 Foundation Tables
 * Subsequent stages add Identity, Catalogue, Inventory, Cart, Orders,
 * Payments, Fulfilment, Support, Reviews, CMS, AI, and Kafka Outbox/Inbox.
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
