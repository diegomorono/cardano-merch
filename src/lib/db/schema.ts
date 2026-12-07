/**
 * Pseudo-code Logical Map:
 * 1. Import Drizzle pg-core table, column, enum, index, and uniqueIndex builders.
 * 2. Preserve existing 'midnight_escrow_status' enum and 'loyalty_escrow' table.
 * 3. Define 'shipping_method' enum ('standard', 'express') and 'shipping_sync_status' enum ('IDLE', 'SYNCING', 'HEALTHY', 'DEGRADED', 'FAILED').
 * 4. Define 'shipping_rates' table storing normalized POPCustoms rates by (country_code, region_code, product_code, shipping_method)
 *    with integer cents, free shipping flags/thresholds, estimated delivery windows, content_hash, and timestamps.
 * 5. Attach B-tree indexes on country_code, last_synced_at, and a unique composite index on (country_code, region_code, product_code, shipping_method).
 * 6. Define 'shipping_sync_state' table tracking rate_version, status, source, total_rules, last_synced_at, and last_error.
 */

import {
  pgTable,
  uuid,
  text,
  integer,
  pgEnum,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Define the enum type for Midnight escrow status
export const escrowStatusEnum = pgEnum('midnight_escrow_status', ['PENDING', 'CLAIMED', 'FORFEITED']);

// Define the enum types for shipping rates and sync state
export const shippingMethodEnum = pgEnum('shipping_method', ['standard', 'express']);
export const shippingSyncStatusEnum = pgEnum('shipping_sync_status', [
  'IDLE',
  'SYNCING',
  'HEALTHY',
  'DEGRADED',
  'FAILED',
]);

// Define the loyalty_escrow table
export const loyaltyEscrow = pgTable('loyalty_escrow', {
  id: uuid('id').primaryKey().defaultRandom(),
  stripeOrderId: text('stripe_order_id').unique().notNull(),
  cartValueUsd: integer('cart_value_usd').notNull(),
  midnightEscrowStatus: escrowStatusEnum('midnight_escrow_status').default('PENDING').notNull(),
  premiumNftEligible: boolean('premium_nft_eligible').default(false).notNull(),
  customerEmail: text('customer_email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => {
  return [
    index('customer_email_idx').on(table.customerEmail),
    index('created_at_idx').on(table.createdAt),
  ];
});

// Normalized shipping rate table keyed by country, region, product blank code, and method
export const shippingRates = pgTable('shipping_rates', {
  id: uuid('id').primaryKey().defaultRandom(),
  countryCode: text('country_code').notNull(),
  regionCode: text('region_code').default('').notNull(),
  productCode: text('product_code').default('DEFAULT').notNull(),
  zoneName: text('zone_name').notNull(),
  manufacturer: text('manufacturer').default('pop').notNull(),
  shippingMethod: shippingMethodEnum('shipping_method').notNull(),
  available: boolean('available').default(true).notNull(),
  baseRateCents: integer('base_rate_cents').notNull(),
  perItemRateCents: integer('per_item_rate_cents').default(0).notNull(),
  freeShippingEnabled: boolean('free_shipping_enabled').default(false).notNull(),
  freeShippingThresholdCents: integer('free_shipping_threshold_cents'),
  currency: text('currency').default('USD').notNull(),
  estimatedDaysMin: integer('estimated_days_min').notNull(),
  estimatedDaysMax: integer('estimated_days_max').notNull(),
  contentHash: text('content_hash').notNull(),
  sourceUpdatedAt: timestamp('source_updated_at', { withTimezone: true }),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => {
  return [
    uniqueIndex('shipping_rates_unique_key_idx').on(
      table.countryCode,
      table.regionCode,
      table.productCode,
      table.shippingMethod
    ),
    index('shipping_rates_country_idx').on(table.countryCode),
    index('shipping_rates_product_idx').on(table.productCode),
    index('shipping_rates_last_synced_idx').on(table.lastSyncedAt),
  ];
});

// Singleton/keyed sync metadata table for versioned rate snapshots and health checks
export const shippingSyncState = pgTable('shipping_sync_state', {
  id: text('id').primaryKey(),
  rateVersion: text('rate_version').notNull(),
  status: shippingSyncStatusEnum('status').default('IDLE').notNull(),
  source: text('source').notNull(),
  totalRules: integer('total_rules').default(0).notNull(),
  remoteUpdatedAt: text('remote_updated_at'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  lastError: text('last_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
