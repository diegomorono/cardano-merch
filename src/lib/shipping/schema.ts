/**
 * Pseudo-code Logical Map:
 * 1. Provide a runtime-safe SHA-256 hex digest helper (Web Crypto first, Node crypto fallback for Jest jsdom).
 * 2. Define strict type guards and runtime validators for:
 *    - ISO 3166-1 alpha-2 country codes & ROW sentinel.
 *    - Finite non-negative integer cents and estimated delivery day bounds.
 *    - External POPCustoms REST rate records (flat array or { data: [...] } envelope).
 *    - POPCustoms delivery-data matrix format ({ manufacturerZones, products }).
 *    - NormalizedShippingRate[] and ShippingRateSnapshot before any DB/cache overwrite.
 * 3. Export computeRatesContentHash to detect whether normalized rates actually changed.
 */

import {
  CanonicalShippingMethod,
  NormalizedShippingRate,
  ShippingRateSnapshot,
  ShippingRateSource,
  ShippingSyncStatus,
} from "./types";

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  errors: string[];
}

export interface PopCustomsRemoteRateRecord {
  country_code: string;
  region_code?: string;
  product_code?: string;
  zone_name?: string;
  manufacturer?: string;
  shipping_method: string;
  available?: boolean;
  base_rate: number;
  per_item_rate?: number;
  free_shipping_enabled?: boolean;
  free_shipping_threshold?: number | null;
  currency?: string;
  estimated_days_min?: number;
  estimated_days_max?: number;
  updated_at?: string | null;
}

const VALID_METHODS: readonly CanonicalShippingMethod[] = ["standard", "express"];
const VALID_SOURCES: readonly ShippingRateSource[] = [
  "popcustoms_api",
  "delivery_data_seed",
  "static_fallback",
];
const VALID_STATUSES: readonly ShippingSyncStatus[] = [
  "IDLE",
  "SYNCING",
  "HEALTHY",
  "DEGRADED",
  "FAILED",
];

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function isFiniteNonNegativeNumber(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val) && val >= 0;
}

function isValidCountryCode(code: unknown): code is string {
  if (typeof code !== "string") return false;
  const trimmed = code.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(trimmed) || trimmed === "ROW";
}

export function usdToCents(usd: number): number {
  if (!Number.isFinite(usd) || usd < 0) return 0;
  return Math.round(usd * 100);
}

export function centsToUsd(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  // Fallback for Node test environments where globalThis.crypto.subtle is unavailable
  const nodeCrypto = await import("crypto");
  return nodeCrypto.createHash("sha256").update(input).digest("hex");
}

export function canonicalizeRateForHash(rate: NormalizedShippingRate): string {
  return [
    rate.countryCode.toUpperCase(),
    rate.regionCode.toUpperCase(),
    rate.productCode.toUpperCase(),
    rate.shippingMethod,
    rate.available ? "1" : "0",
    String(rate.baseRateCents),
    String(rate.perItemRateCents),
    rate.freeShippingEnabled ? "1" : "0",
    rate.freeShippingThresholdCents === null ? "null" : String(rate.freeShippingThresholdCents),
    rate.currency,
    String(rate.estimatedDaysMin),
    String(rate.estimatedDaysMax),
  ].join("|");
}

export async function computeRatesContentHash(rates: NormalizedShippingRate[]): Promise<string> {
  const sorted = [...rates].map(canonicalizeRateForHash).sort();
  return sha256Hex(sorted.join("\n"));
}

export function validateNormalizedRate(raw: unknown, index = 0): ValidationResult<NormalizedShippingRate> {
  if (!isPlainObject(raw)) {
    return { ok: false, errors: [`Rate[${index}] must be an object.`] };
  }

  const errors: string[] = [];

  if (!isValidCountryCode(raw.countryCode)) {
    errors.push(`Rate[${index}].countryCode invalid: ${String(raw.countryCode)}`);
  }
  if (typeof raw.regionCode !== "string") {
    errors.push(`Rate[${index}].regionCode must be a string.`);
  }
  if (typeof raw.productCode !== "string" || raw.productCode.trim().length === 0) {
    errors.push(`Rate[${index}].productCode must be a non-empty string.`);
  }
  if (typeof raw.zoneName !== "string" || raw.zoneName.trim().length === 0) {
    errors.push(`Rate[${index}].zoneName must be a non-empty string.`);
  }
  if (typeof raw.manufacturer !== "string" || raw.manufacturer.trim().length === 0) {
    errors.push(`Rate[${index}].manufacturer must be a non-empty string.`);
  }
  if (!VALID_METHODS.includes(raw.shippingMethod as CanonicalShippingMethod)) {
    errors.push(`Rate[${index}].shippingMethod invalid: ${String(raw.shippingMethod)}`);
  }
  if (typeof raw.available !== "boolean") {
    errors.push(`Rate[${index}].available must be a boolean.`);
  }
  if (!isFiniteNonNegativeNumber(raw.baseRateCents) || !Number.isInteger(raw.baseRateCents)) {
    errors.push(`Rate[${index}].baseRateCents must be a non-negative integer.`);
  }
  if (!isFiniteNonNegativeNumber(raw.perItemRateCents) || !Number.isInteger(raw.perItemRateCents)) {
    errors.push(`Rate[${index}].perItemRateCents must be a non-negative integer.`);
  }
  if (typeof raw.freeShippingEnabled !== "boolean") {
    errors.push(`Rate[${index}].freeShippingEnabled must be a boolean.`);
  }
  if (
    raw.freeShippingThresholdCents !== null &&
    (!isFiniteNonNegativeNumber(raw.freeShippingThresholdCents) ||
      !Number.isInteger(raw.freeShippingThresholdCents))
  ) {
    errors.push(`Rate[${index}].freeShippingThresholdCents must be null or a non-negative integer.`);
  }
  if (raw.currency !== "USD") {
    errors.push(`Rate[${index}].currency must be USD.`);
  }
  if (
    !isFiniteNonNegativeNumber(raw.estimatedDaysMin) ||
    !Number.isInteger(raw.estimatedDaysMin) ||
    !isFiniteNonNegativeNumber(raw.estimatedDaysMax) ||
    !Number.isInteger(raw.estimatedDaysMax) ||
    (raw.estimatedDaysMin as number) > (raw.estimatedDaysMax as number)
  ) {
    errors.push(`Rate[${index}] estimatedDaysMin/Max invalid.`);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      countryCode: (raw.countryCode as string).trim().toUpperCase(),
      regionCode: (raw.regionCode as string).trim().toUpperCase(),
      productCode: (raw.productCode as string).trim(),
      zoneName: (raw.zoneName as string).trim(),
      manufacturer: (raw.manufacturer as string).trim(),
      shippingMethod: raw.shippingMethod as CanonicalShippingMethod,
      available: raw.available as boolean,
      baseRateCents: raw.baseRateCents as number,
      perItemRateCents: raw.perItemRateCents as number,
      freeShippingEnabled: raw.freeShippingEnabled as boolean,
      freeShippingThresholdCents: raw.freeShippingThresholdCents as number | null,
      currency: "USD",
      estimatedDaysMin: raw.estimatedDaysMin as number,
      estimatedDaysMax: raw.estimatedDaysMax as number,
      sourceUpdatedAt: typeof raw.sourceUpdatedAt === "string" ? raw.sourceUpdatedAt : null,
    },
    errors: [],
  };
}

export function validateShippingRateSnapshot(raw: unknown): ValidationResult<ShippingRateSnapshot> {
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["Snapshot must be a JSON object."] };
  }

  const errors: string[] = [];
  if (typeof raw.rateVersion !== "string" || raw.rateVersion.trim().length === 0) {
    errors.push("Snapshot.rateVersion must be a non-empty string.");
  }
  if (!VALID_SOURCES.includes(raw.source as ShippingRateSource)) {
    errors.push(`Snapshot.source invalid: ${String(raw.source)}`);
  }
  if (!VALID_STATUSES.includes(raw.status as ShippingSyncStatus)) {
    errors.push(`Snapshot.status invalid: ${String(raw.status)}`);
  }
  if (!Array.isArray(raw.rates) || raw.rates.length === 0) {
    errors.push("Snapshot.rates must be a non-empty array.");
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const validatedRates: NormalizedShippingRate[] = [];
  const rawRates = raw.rates as unknown[];
  for (let i = 0; i < rawRates.length; i++) {
    const res = validateNormalizedRate(rawRates[i], i);
    if (!res.ok || !res.data) {
      return { ok: false, errors: res.errors };
    }
    validatedRates.push(res.data);
  }

  return {
    ok: true,
    data: {
      rateVersion: (raw.rateVersion as string).trim(),
      source: raw.source as ShippingRateSource,
      status: raw.status as ShippingSyncStatus,
      generatedAt:
        typeof raw.generatedAt === "string" ? raw.generatedAt : new Date().toISOString(),
      lastSyncedAt: typeof raw.lastSyncedAt === "string" ? raw.lastSyncedAt : null,
      remoteUpdatedAt: typeof raw.remoteUpdatedAt === "string" ? raw.remoteUpdatedAt : null,
      rates: validatedRates,
    },
    errors: [],
  };
}

/**
 * Validates and normalizes an external POPCustoms REST shipping-rates payload.
 * Accepts either `{ data: PopCustomsRemoteRateRecord[] }` or `PopCustomsRemoteRateRecord[]`.
 */
export function validatePopCustomsRateResponse(
  payload: unknown
): ValidationResult<NormalizedShippingRate[]> {
  let records: unknown;
  if (Array.isArray(payload)) {
    records = payload;
  } else if (isPlainObject(payload) && Array.isArray(payload.data)) {
    records = payload.data;
  } else {
    return {
      ok: false,
      errors: ["POPCustoms rate response must be an array or an object with a 'data' array."],
    };
  }

  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, errors: ["POPCustoms rate response contains zero rate records."] };
  }

  const normalized: NormalizedShippingRate[] = [];
  const errors: string[] = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!isPlainObject(rec)) {
      errors.push(`Record[${i}] is not an object.`);
      continue;
    }

    if (!isValidCountryCode(rec.country_code)) {
      errors.push(`Record[${i}].country_code invalid: ${String(rec.country_code)}`);
      continue;
    }

    const rawMethod = typeof rec.shipping_method === "string" ? rec.shipping_method.trim().toLowerCase() : "";
    if (rawMethod !== "standard" && rawMethod !== "express") {
      errors.push(`Record[${i}].shipping_method invalid: ${String(rec.shipping_method)}`);
      continue;
    }

    if (!isFiniteNonNegativeNumber(rec.base_rate)) {
      errors.push(`Record[${i}].base_rate must be a non-negative finite number.`);
      continue;
    }

    const perItemRate = rec.per_item_rate === undefined ? 0 : rec.per_item_rate;
    if (!isFiniteNonNegativeNumber(perItemRate)) {
      errors.push(`Record[${i}].per_item_rate must be a non-negative finite number.`);
      continue;
    }

    const available = rec.available === undefined ? true : Boolean(rec.available);
    const baseRateCents = usdToCents(rec.base_rate);
    const perItemRateCents = usdToCents(perItemRate);
    const freeEnabled =
      typeof rec.free_shipping_enabled === "boolean"
        ? rec.free_shipping_enabled
        : rawMethod === "standard" && available && baseRateCents === 0 && perItemRateCents === 0;

    let thresholdCents: number | null = null;
    if (rec.free_shipping_threshold !== undefined && rec.free_shipping_threshold !== null) {
      if (!isFiniteNonNegativeNumber(rec.free_shipping_threshold)) {
        errors.push(`Record[${i}].free_shipping_threshold must be a non-negative finite number.`);
        continue;
      }
      thresholdCents = usdToCents(rec.free_shipping_threshold);
    }

    const defaultMin = rawMethod === "standard" ? 8 : 3;
    const defaultMax = rawMethod === "standard" ? 15 : 7;
    const minDays =
      isFiniteNonNegativeNumber(rec.estimated_days_min) && Number.isInteger(rec.estimated_days_min)
        ? rec.estimated_days_min
        : defaultMin;
    const maxDays =
      isFiniteNonNegativeNumber(rec.estimated_days_max) && Number.isInteger(rec.estimated_days_max)
        ? rec.estimated_days_max
        : Math.max(minDays, defaultMax);

    normalized.push({
      countryCode: rec.country_code.trim().toUpperCase(),
      regionCode: typeof rec.region_code === "string" ? rec.region_code.trim().toUpperCase() : "",
      productCode:
        typeof rec.product_code === "string" && rec.product_code.trim().length > 0
          ? rec.product_code.trim()
          : "DEFAULT",
      zoneName:
        typeof rec.zone_name === "string" && rec.zone_name.trim().length > 0
          ? rec.zone_name.trim()
          : rec.country_code.trim().toUpperCase(),
      manufacturer:
        typeof rec.manufacturer === "string" && rec.manufacturer.trim().length > 0
          ? rec.manufacturer.trim()
          : "pop",
      shippingMethod: rawMethod,
      available,
      baseRateCents,
      perItemRateCents,
      freeShippingEnabled: freeEnabled,
      freeShippingThresholdCents: thresholdCents,
      currency: "USD",
      estimatedDaysMin: minDays,
      estimatedDaysMax: maxDays,
      sourceUpdatedAt: typeof rec.updated_at === "string" ? rec.updated_at : null,
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data: normalized, errors: [] };
}
