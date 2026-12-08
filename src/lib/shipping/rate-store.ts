/**
 * Pseudo-code Logical Map:
 * 1. Import Drizzle schema tables, eq, and fallback-shipping-rates.json.
 * 2. Implement getDbSafely() that returns null if DATABASE_URL is unset or DB init fails.
 * 3. Maintain an in-memory TTL + stale-while-revalidate cache (5m fresh, 60m stale, 24h sync staleness).
 * 4. Implement loadFallbackSnapshot() validated via validateShippingRateSnapshot().
 * 5. Implement getActiveRateSnapshot():
 *    - Serve fresh in-memory cache immediately.
 *    - Serve stale cache while triggering deduplicated background refresh.
 *    - Query shipping_sync_state + shipping_rates from Postgres; fall back to static snapshot on empty/error.
 * 6. Implement persistRateSnapshot(snapshot):
 *    - Validate snapshot before any write.
 *    - Skip shipping_rates upsert if rateVersion matches current DB rateVersion (content_hash diffing).
 *    - Upsert in batches inside a DB transaction if rateVersion changed.
 *    - Update in-memory cache.
 * 7. Implement recordSyncFailure(errorMessage) that updates shipping_sync_state without wiping valid rates.
 */

import { eq, sql } from "drizzle-orm";
import fallbackSnapshotRaw from "./fallback-shipping-rates.json";
import { validateShippingRateSnapshot } from "./schema";
import {
  NormalizedShippingRate,
  ShippingRateSnapshot,
  ShippingRateSource,
  ShippingSyncHealth,
  ShippingSyncStatus,
} from "./types";
import { shippingRates, shippingSyncState } from "@/lib/db/schema";

export const GLOBAL_SYNC_STATE_ID = "popcustoms_global";
const FRESH_TTL_MS = 5 * 60 * 1000; // 5 minutes
const STALE_TTL_MS = 60 * 60 * 1000; // 60 minutes
const SYNC_STALE_THRESHOLD_MS = 26 * 60 * 60 * 1000; // 26 hours (daily cron + buffer)
const BACKGROUND_SYNC_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes between auto-heal attempts
const UPSERT_BATCH_SIZE = 400;

interface CachedEntry {
  snapshot: ShippingRateSnapshot;
  fetchedAtMs: number;
}

const globalCache = globalThis as unknown as {
  __cardanoShippingCache?: CachedEntry;
  __cardanoShippingInflight?: Promise<ShippingRateSnapshot>;
  __cardanoLastAutoSyncAttemptMs?: number;
  __cardanoAutoSyncInflight?: Promise<void>;
};

export function clearShippingRateCache(): void {
  globalCache.__cardanoShippingCache = undefined;
  globalCache.__cardanoShippingInflight = undefined;
  globalCache.__cardanoLastAutoSyncAttemptMs = undefined;
  globalCache.__cardanoAutoSyncInflight = undefined;
}

async function getDbSafely() {
  if (!process.env.DATABASE_URL) {
    return null;
  }
  try {
    const mod = await import("@/lib/db/drizzle");
    return mod.db;
  } catch (err) {
    console.warn("[ShippingRateStore] Database unavailable, using fallback:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

async function ensureShippingTablesExist(db: NonNullable<Awaited<ReturnType<typeof getDbSafely>>>): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE shipping_method AS ENUM ('standard', 'express');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE shipping_sync_status AS ENUM ('IDLE', 'SYNCING', 'HEALTHY', 'DEGRADED', 'FAILED');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS shipping_rates (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      country_code text NOT NULL,
      region_code text NOT NULL DEFAULT '',
      product_code text NOT NULL DEFAULT 'DEFAULT',
      zone_name text NOT NULL,
      manufacturer text NOT NULL DEFAULT 'pop',
      shipping_method shipping_method NOT NULL,
      available boolean NOT NULL DEFAULT true,
      base_rate_cents integer NOT NULL,
      per_item_rate_cents integer NOT NULL DEFAULT 0,
      free_shipping_enabled boolean NOT NULL DEFAULT false,
      free_shipping_threshold_cents integer,
      currency text NOT NULL DEFAULT 'USD',
      estimated_days_min integer NOT NULL,
      estimated_days_max integer NOT NULL,
      content_hash text NOT NULL,
      source_updated_at timestamptz,
      last_synced_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS shipping_rates_unique_key_idx
    ON shipping_rates (country_code, region_code, product_code, shipping_method);
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS shipping_rates_country_idx ON shipping_rates (country_code);
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS shipping_rates_product_idx ON shipping_rates (product_code);
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS shipping_rates_last_synced_idx ON shipping_rates (last_synced_at);
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS shipping_sync_state (
      id text PRIMARY KEY,
      rate_version text NOT NULL,
      status shipping_sync_status NOT NULL DEFAULT 'IDLE',
      source text NOT NULL,
      total_rules integer NOT NULL DEFAULT 0,
      remote_updated_at text,
      last_synced_at timestamptz,
      last_error text,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

function triggerBackgroundSyncIfNeeded(snapshot: ShippingRateSnapshot, dbWasEmpty: boolean): void {
  // Keep unit tests deterministic unless explicitly testing sync
  if (process.env.JEST_WORKER_ID) return;

  const hasLiveConfig =
    Boolean((process.env.POPCUSTOMS_SHIPPING_API_URL || "").trim()) ||
    (Boolean((process.env.POPCUSTOMS_ACCOUNT || "").trim()) &&
      Boolean((process.env.POPCUSTOMS_PASSWORD || "").trim()));
  if (!hasLiveConfig) return;

  const needsSync = dbWasEmpty || isTimestampStale(snapshot.lastSyncedAt);
  if (!needsSync) return;

  const now = Date.now();
  const lastAttempt = globalCache.__cardanoLastAutoSyncAttemptMs ?? 0;
  if (now - lastAttempt < BACKGROUND_SYNC_COOLDOWN_MS || globalCache.__cardanoAutoSyncInflight) {
    return;
  }

  globalCache.__cardanoLastAutoSyncAttemptMs = now;
  globalCache.__cardanoAutoSyncInflight = import("./popcustoms-sync")
    .then(({ syncShippingRates }) => syncShippingRates({ source: "auto" }))
    .then(() => undefined)
    .catch((err) => {
      console.warn(
        "[ShippingRateStore] Background auto-sync failed (retaining fallback/cached rates):",
        err instanceof Error ? err.message : String(err)
      );
    })
    .finally(() => {
      globalCache.__cardanoAutoSyncInflight = undefined;
    });
}

export function loadStaticFallbackSnapshot(): ShippingRateSnapshot {
  const validated = validateShippingRateSnapshot(fallbackSnapshotRaw);
  if (!validated.ok || !validated.data) {
    throw new Error(`Static fallback snapshot is invalid: ${validated.errors.join("; ")}`);
  }
  return validated.data;
}

export function isTimestampStale(lastSyncedAt: string | null, nowMs = Date.now()): boolean {
  if (!lastSyncedAt) return true;
  const parsed = Date.parse(lastSyncedAt);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed > SYNC_STALE_THRESHOLD_MS;
}

async function loadSnapshotFromDatabase(): Promise<ShippingRateSnapshot | null> {
  const db = await getDbSafely();
  if (!db) return null;

  try {
    let stateRows;
    let rateRows;
    try {
      [stateRows, rateRows] = await Promise.all([
        db
          .select()
          .from(shippingSyncState)
          .where(eq(shippingSyncState.id, GLOBAL_SYNC_STATE_ID))
          .limit(1),
        db.select().from(shippingRates),
      ]);
    } catch (queryErr) {
      const msg = queryErr instanceof Error ? queryErr.message : String(queryErr);
      if (msg.includes("does not exist") || msg.includes("42P01")) {
        await ensureShippingTablesExist(db);
        return null;
      }
      throw queryErr;
    }

    if (!rateRows || rateRows.length === 0) {
      return null;
    }

    const state = stateRows[0];
    const normalized: NormalizedShippingRate[] = rateRows.map((row) => ({
      countryCode: row.countryCode,
      regionCode: row.regionCode,
      productCode: row.productCode,
      zoneName: row.zoneName,
      manufacturer: row.manufacturer,
      shippingMethod: row.shippingMethod,
      available: row.available,
      baseRateCents: row.baseRateCents,
      perItemRateCents: row.perItemRateCents,
      freeShippingEnabled: row.freeShippingEnabled,
      freeShippingThresholdCents: row.freeShippingThresholdCents,
      currency: "USD",
      estimatedDaysMin: row.estimatedDaysMin,
      estimatedDaysMax: row.estimatedDaysMax,
      sourceUpdatedAt: row.sourceUpdatedAt ? row.sourceUpdatedAt.toISOString() : null,
    }));

    const candidate: ShippingRateSnapshot = {
      rateVersion: state?.rateVersion ?? "db-unversioned",
      source: (state?.source as ShippingRateSource) ?? "popcustoms_api",
      status: (state?.status as ShippingSyncStatus) ?? "HEALTHY",
      generatedAt: state?.updatedAt ? state.updatedAt.toISOString() : new Date().toISOString(),
      lastSyncedAt: state?.lastSyncedAt ? state.lastSyncedAt.toISOString() : null,
      remoteUpdatedAt: state?.remoteUpdatedAt ?? null,
      rates: normalized,
    };

    const validated = validateShippingRateSnapshot(candidate);
    if (!validated.ok || !validated.data) {
      console.error("[ShippingRateStore] DB snapshot failed validation:", validated.errors);
      return null;
    }

    return validated.data;
  } catch (err) {
    console.warn(
      "[ShippingRateStore] Failed reading shipping rates from DB:",
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

async function refreshCache(): Promise<ShippingRateSnapshot> {
  if (globalCache.__cardanoShippingInflight) {
    return globalCache.__cardanoShippingInflight;
  }

  const promise = (async () => {
    const dbSnapshot = await loadSnapshotFromDatabase();
    const snapshot = dbSnapshot ?? loadStaticFallbackSnapshot();
    globalCache.__cardanoShippingCache = {
      snapshot,
      fetchedAtMs: Date.now(),
    };
    triggerBackgroundSyncIfNeeded(snapshot, dbSnapshot === null);
    return snapshot;
  })().finally(() => {
    globalCache.__cardanoShippingInflight = undefined;
  });

  globalCache.__cardanoShippingInflight = promise;
  return promise;
}

export async function getActiveRateSnapshot(): Promise<ShippingRateSnapshot> {
  const now = Date.now();
  const cached = globalCache.__cardanoShippingCache;

  if (cached) {
    const age = now - cached.fetchedAtMs;
    if (age < FRESH_TTL_MS) {
      return cached.snapshot;
    }
    if (age < STALE_TTL_MS) {
      // Stale-while-revalidate: serve immediately and refresh in background
      void refreshCache();
      return cached.snapshot;
    }
  }

  return refreshCache();
}

export interface PersistResult {
  persistedToDb: boolean;
  changed: boolean;
  rateVersion: string;
  totalRules: number;
}

export async function persistRateSnapshot(
  snapshot: ShippingRateSnapshot,
  options: { force?: boolean } = {}
): Promise<PersistResult> {
  const validated = validateShippingRateSnapshot(snapshot);
  if (!validated.ok || !validated.data) {
    throw new Error(`Refusing to persist invalid rate snapshot: ${validated.errors.join("; ")}`);
  }

  const validSnapshot = validated.data;
  const db = await getDbSafely();
  const now = new Date();

  if (!db) {
    globalCache.__cardanoShippingCache = {
      snapshot: validSnapshot,
      fetchedAtMs: Date.now(),
    };
    return {
      persistedToDb: false,
      changed: true,
      rateVersion: validSnapshot.rateVersion,
      totalRules: validSnapshot.rates.length,
    };
  }

  let existingStates: Array<{ rateVersion: string; remoteUpdatedAt: string | null }> = [];
  try {
    existingStates = await db
      .select()
      .from(shippingSyncState)
      .where(eq(shippingSyncState.id, GLOBAL_SYNC_STATE_ID))
      .limit(1);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("does not exist") || msg.includes("42P01")) {
      await ensureShippingTablesExist(db);
      existingStates = [];
    } else {
      throw err;
    }
  }

  const existingVersion = existingStates[0]?.rateVersion;
  const changed = Boolean(options.force) || existingVersion !== validSnapshot.rateVersion;
  const remoteUpdatedAt = validSnapshot.remoteUpdatedAt ?? existingStates[0]?.remoteUpdatedAt ?? null;

  if (!changed) {
    // Content hash unchanged: skip expensive bulk writes, only bump lastSyncedAt
    await db
      .insert(shippingSyncState)
      .values({
        id: GLOBAL_SYNC_STATE_ID,
        rateVersion: validSnapshot.rateVersion,
        status: "HEALTHY",
        source: validSnapshot.source,
        totalRules: validSnapshot.rates.length,
        remoteUpdatedAt,
        lastSyncedAt: now,
        lastError: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: shippingSyncState.id,
        set: {
          status: "HEALTHY",
          source: validSnapshot.source,
          totalRules: validSnapshot.rates.length,
          remoteUpdatedAt,
          lastSyncedAt: now,
          lastError: null,
          updatedAt: now,
        },
      });

    globalCache.__cardanoShippingCache = {
      snapshot: { ...validSnapshot, status: "HEALTHY", lastSyncedAt: now.toISOString() },
      fetchedAtMs: Date.now(),
    };

    return {
      persistedToDb: true,
      changed: false,
      rateVersion: validSnapshot.rateVersion,
      totalRules: validSnapshot.rates.length,
    };
  }

  // Transactional batched upsert so partial failures never corrupt active rates
  await db.transaction(async (tx) => {
    for (let i = 0; i < validSnapshot.rates.length; i += UPSERT_BATCH_SIZE) {
      const batch = validSnapshot.rates.slice(i, i + UPSERT_BATCH_SIZE).map((r) => ({
        countryCode: r.countryCode,
        regionCode: r.regionCode,
        productCode: r.productCode,
        zoneName: r.zoneName,
        manufacturer: r.manufacturer,
        shippingMethod: r.shippingMethod,
        available: r.available,
        baseRateCents: r.baseRateCents,
        perItemRateCents: r.perItemRateCents,
        freeShippingEnabled: r.freeShippingEnabled,
        freeShippingThresholdCents: r.freeShippingThresholdCents,
        currency: r.currency,
        estimatedDaysMin: r.estimatedDaysMin,
        estimatedDaysMax: r.estimatedDaysMax,
        contentHash: validSnapshot.rateVersion,
        sourceUpdatedAt: r.sourceUpdatedAt ? new Date(r.sourceUpdatedAt) : null,
        lastSyncedAt: now,
      }));

      await tx
        .insert(shippingRates)
        .values(batch)
        .onConflictDoUpdate({
          target: [
            shippingRates.countryCode,
            shippingRates.regionCode,
            shippingRates.productCode,
            shippingRates.shippingMethod,
          ],
          set: {
            zoneName: sql`excluded.zone_name`,
            manufacturer: sql`excluded.manufacturer`,
            available: sql`excluded.available`,
            baseRateCents: sql`excluded.base_rate_cents`,
            perItemRateCents: sql`excluded.per_item_rate_cents`,
            freeShippingEnabled: sql`excluded.free_shipping_enabled`,
            freeShippingThresholdCents: sql`excluded.free_shipping_threshold_cents`,
            currency: sql`excluded.currency`,
            estimatedDaysMin: sql`excluded.estimated_days_min`,
            estimatedDaysMax: sql`excluded.estimated_days_max`,
            contentHash: sql`excluded.content_hash`,
            sourceUpdatedAt: sql`excluded.source_updated_at`,
            lastSyncedAt: sql`excluded.last_synced_at`,
          },
        });
    }

    await tx
      .insert(shippingSyncState)
      .values({
        id: GLOBAL_SYNC_STATE_ID,
        rateVersion: validSnapshot.rateVersion,
        status: "HEALTHY",
        source: validSnapshot.source,
        totalRules: validSnapshot.rates.length,
        remoteUpdatedAt,
        lastSyncedAt: now,
        lastError: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: shippingSyncState.id,
        set: {
          rateVersion: validSnapshot.rateVersion,
          status: "HEALTHY",
          source: validSnapshot.source,
          totalRules: validSnapshot.rates.length,
          remoteUpdatedAt,
          lastSyncedAt: now,
          lastError: null,
          updatedAt: now,
        },
      });
  });

  globalCache.__cardanoShippingCache = {
    snapshot: { ...validSnapshot, status: "HEALTHY", lastSyncedAt: now.toISOString() },
    fetchedAtMs: Date.now(),
  };

  return {
    persistedToDb: true,
    changed: true,
    rateVersion: validSnapshot.rateVersion,
    totalRules: validSnapshot.rates.length,
  };
}

export async function recordSyncFailure(errorMessage: string): Promise<void> {
  const db = await getDbSafely();
  if (!db) return;

  const now = new Date();
  const existing = await db
    .select()
    .from(shippingSyncState)
    .where(eq(shippingSyncState.id, GLOBAL_SYNC_STATE_ID))
    .limit(1);

  const hasExistingValid = Boolean(existing[0]?.rateVersion);
  const nextStatus: ShippingSyncStatus = hasExistingValid ? "DEGRADED" : "FAILED";

  await db
    .insert(shippingSyncState)
    .values({
      id: GLOBAL_SYNC_STATE_ID,
      rateVersion: existing[0]?.rateVersion ?? "none",
      status: nextStatus,
      source: existing[0]?.source ?? "static_fallback",
      totalRules: existing[0]?.totalRules ?? 0,
      lastSyncedAt: existing[0]?.lastSyncedAt ?? null,
      lastError: errorMessage.slice(0, 500),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: shippingSyncState.id,
      set: {
        status: nextStatus,
        lastError: errorMessage.slice(0, 500),
        updatedAt: now,
      },
    });
}

export async function getShippingSyncHealth(): Promise<ShippingSyncHealth> {
  const db = await getDbSafely();
  if (db) {
    try {
      const rows = await db
        .select()
        .from(shippingSyncState)
        .where(eq(shippingSyncState.id, GLOBAL_SYNC_STATE_ID))
        .limit(1);
      if (rows[0]) {
        const lastSyncedAt = rows[0].lastSyncedAt ? rows[0].lastSyncedAt.toISOString() : null;
        return {
          status: rows[0].status,
          rateVersion: rows[0].rateVersion,
          source: rows[0].source as ShippingRateSource,
          totalRules: rows[0].totalRules,
          lastSyncedAt,
          remoteUpdatedAt: rows[0].remoteUpdatedAt ?? null,
          isStale: isTimestampStale(lastSyncedAt),
          lastError: rows[0].lastError ?? null,
        };
      }
    } catch (err) {
      console.warn(
        "[ShippingRateStore] Health query failed, falling back:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  const snapshot = await getActiveRateSnapshot();
  return {
    status: snapshot.status,
    rateVersion: snapshot.rateVersion,
    source: snapshot.source,
    totalRules: snapshot.rates.length,
    lastSyncedAt: snapshot.lastSyncedAt,
    remoteUpdatedAt: snapshot.remoteUpdatedAt ?? null,
    isStale: isTimestampStale(snapshot.lastSyncedAt),
    lastError: null,
  };
}
