/**
 * Pseudo-code Logical Map:
 * 1. Implement fetchWithRetryAndTimeout() with AbortController timeout (8s) + exponential backoff + jitter on 429/5xx/network errors.
 * 2. Implement fetchRemoteQuotesUpdateTime() against GET https://i.popcustoms.com/api/v1/shipping_fee/abroad_quotes_update_time
 *    to skip redundant syncs when POPCustoms quotes have not changed.
 * 3. Implement cached POPCustoms JWT login helper (in-memory token TTL) without logging secrets.
 * 4. Implement fetchRatesViaPopCustomsBatchApi() calling POST https://i.popcustoms.com/api/v1/shipping_fee/batch
 *    with 1 representative SKU per catalog blank x 11 zone-representative countries (qty 1 & qty 2) in chunked batches (max 3 concurrent),
 *    then expanding verified zone rates across all ISO countries.
 * 5. Also support custom POPCUSTOMS_SHIPPING_API_URL feeds or local delivery_data_seed fallback.
 * 6. Validate all external POPCustoms API responses before persisting; on failure, recordSyncFailure() without wiping valid rates.
 */

import { productsCatalog } from "../catalog";
import countriesData from "../countries-data.json";
import deliveryData from "../delivery-data.json";
import { computeRatesContentHash, usdToCents, validateNormalizedRate, validatePopCustomsRateResponse } from "./schema";
import { buildSnapshotFromDeliveryData, CATALOG_PRODUCT_CODES, resolveZoneForCountry } from "./seed-normalizer";
import { getShippingSyncHealth, persistRateSnapshot, recordSyncFailure } from "./rate-store";
import { CanonicalShippingMethod, NormalizedShippingRate, ShippingRateSnapshot } from "./types";
import { parsePopCustomsQuotesXlsx } from "./xlsx-parser";

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 400;
const MAX_CONCURRENCY = 3;
const TOKEN_TTL_MS = 20 * 60 * 1000;
const BATCH_CHUNK_SIZE = 20;

const POPCUSTOMS_BASE_URL = "https://i.popcustoms.com/api/v1";

interface CachedToken {
  token: string;
  expiresAtMs: number;
}

const tokenCache = globalThis as unknown as {
  __popCustomsJwtCache?: CachedToken;
};

export interface SyncShippingRatesOptions {
  source?: "auto" | "popcustoms" | "seed";
  force?: boolean;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
}

export interface SyncShippingRatesResult {
  ok: boolean;
  status: "HEALTHY" | "DEGRADED" | "FAILED";
  source: "popcustoms_api" | "delivery_data_seed";
  rateVersion: string | null;
  remoteUpdatedAt?: string | null;
  skippedUnchanged?: boolean;
  changed: boolean;
  persistedToDb: boolean;
  totalRules: number;
  durationMs: number;
  error?: string;
}

function logStructured(level: "info" | "warn" | "error", event: string, meta: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    component: "popcustoms-shipping-sync",
    level,
    event,
    ...meta,
  };
  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else if (level === "warn") {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffWithJitter(attempt: number): number {
  const exp = BASE_BACKOFF_MS * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 250);
  return exp + jitter;
}

export async function fetchWithRetryAndTimeout(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.status === 429 || response.status >= 500) {
        if (attempt < MAX_RETRIES - 1) {
          const delayMs = computeBackoffWithJitter(attempt);
          logStructured("warn", "transient_http_retry", {
            status: response.status,
            attempt: attempt + 1,
            delayMs,
          });
          await sleep(delayMs);
          continue;
        }
      }

      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < MAX_RETRIES - 1) {
        const delayMs = computeBackoffWithJitter(attempt);
        logStructured("warn", "network_error_retry", {
          attempt: attempt + 1,
          delayMs,
          error: err instanceof Error ? err.message : String(err),
        });
        await sleep(delayMs);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Network request failed after retries.");
}

async function fetchRemoteQuotesUpdateTime(fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchWithRetryAndTimeout(
      `${POPCUSTOMS_BASE_URL}/shipping_fee/abroad_quotes_update_time`,
      { method: "GET", headers: { Accept: "application/json" } },
      fetchImpl,
      5000
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: { update_time?: string } };
    const t = json?.data?.update_time;
    return typeof t === "string" && t.trim().length > 0 ? t.trim() : null;
  } catch {
    return null;
  }
}

async function getPopCustomsJwtToken(fetchImpl: typeof fetch): Promise<string> {
  const now = Date.now();
  if (tokenCache.__popCustomsJwtCache && tokenCache.__popCustomsJwtCache.expiresAtMs > now) {
    return tokenCache.__popCustomsJwtCache.token;
  }

  const account = (process.env.POPCUSTOMS_ACCOUNT || "").trim();
  const password = (process.env.POPCUSTOMS_PASSWORD || "").trim();
  if (!account || !password) {
    throw new Error("Missing POPCUSTOMS_ACCOUNT or POPCUSTOMS_PASSWORD for POPCustoms auth.");
  }

  const res = await fetchWithRetryAndTimeout(
    `${POPCUSTOMS_BASE_URL}/login`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ account, password }),
    },
    fetchImpl
  );

  if (!res.ok) {
    throw new Error(`POPCustoms login failed with HTTP ${res.status}`);
  }

  const body = (await res.json()) as { data?: { token?: string } };
  const token = body?.data?.token;
  if (!token) {
    throw new Error("POPCustoms login response missing JWT token.");
  }

  tokenCache.__popCustomsJwtCache = {
    token,
    expiresAtMs: now + TOKEN_TTL_MS,
  };

  return token;
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

function getRepresentativeSkuPerProductCode(): Array<{ productCode: string; sku: string }> {
  const byCode = new Map<string, string>();
  for (const product of productsCatalog) {
    const candidateUrls = [
      ...(product.images ?? []),
      ...Object.values(product.colorImages ?? {}).flat(),
      ...Object.values(product.fitColorImages ?? {}).flatMap((m) => Object.values(m).flat()),
    ];
    let baseCode = "DEFAULT";
    for (const u of candidateUrls) {
      const m = u.match(/\/23551\/([^/]+)\//);
      if (m?.[1]) {
        baseCode = m[1];
        break;
      }
    }
    for (const v of product.variants) {
      let code = baseCode;
      if (v.fit === "Women" && baseCode === "GLD_C5-M") code = "GLD_C5-W";
      if (v.fit === "Men" && baseCode === "GLD_C5-W") code = "GLD_C5-M";
      if (!byCode.has(code)) {
        byCode.set(code, v.sku);
      }
    }
  }
  return Array.from(byCode.entries()).map(([productCode, sku]) => ({ productCode, sku }));
}

interface PopCustomsQuoteEntry {
  shipping_method?: string;
  type?: string;
  shipping_fee?: number | string;
  cost?: number | string;
  price?: number | string;
  first_item?: number | string;
  additional_item?: number | string;
  delivery_time?: string;
  min_days?: number;
  max_days?: number;
}

function parseDeliveryWindow(
  quote: PopCustomsQuoteEntry,
  method: CanonicalShippingMethod
): { min: number; max: number } {
  if (
    typeof quote.min_days === "number" &&
    typeof quote.max_days === "number" &&
    quote.min_days > 0 &&
    quote.max_days >= quote.min_days
  ) {
    return { min: quote.min_days, max: quote.max_days };
  }
  if (typeof quote.delivery_time === "string") {
    const m = quote.delivery_time.match(/(\d+)\s*[-–]\s*(\d+)/);
    if (m) {
      const min = Number(m[1]);
      const max = Number(m[2]);
      if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min) {
        return { min, max };
      }
    }
  }
  return method === "standard" ? { min: 8, max: 15 } : { min: 3, max: 7 };
}

function parseQuoteCostUsd(quote: PopCustomsQuoteEntry): number | null {
  const raw = quote.shipping_fee ?? quote.cost ?? quote.price ?? quote.first_item;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === "string") {
    const parsed = Number(raw.replace(/[^0-9.]/g, ""));
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

async function fetchRatesViaPopCustomsBatchApi(
  fetchImpl: typeof fetch,
  remoteUpdatedAt: string | null
): Promise<NormalizedShippingRate[]> {
  const token = await getPopCustomsJwtToken(fetchImpl);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };

  const repSkus = getRepresentativeSkuPerProductCode();
  const rawZones = (deliveryData as unknown as {
    manufacturerZones?: Record<string, Array<{ zone: string; countries: string[] }>>;
  }).manufacturerZones?.["pop"] ?? [];

  const zoneProbes: Array<{ zoneName: string; probeCountry: string }> = [
    ...rawZones
      .filter((z) => Array.isArray(z.countries) && z.countries.length > 0)
      .map((z) => ({ zoneName: z.zone, probeCountry: z.countries[0] })),
    { zoneName: "Rest Of World", probeCountry: "BR" },
  ];

  // Build qty=1 and qty=2 probe items for each (zone, productCode)
  interface BatchProbeItem {
    id: string;
    country_code: string;
    skus: Array<{ sku: string; quantity: number }>;
  }
  const probeItems: BatchProbeItem[] = [];
  for (const zp of zoneProbes) {
    for (const rep of repSkus) {
      probeItems.push({
        id: `${zp.zoneName}|${rep.productCode}|1`,
        country_code: zp.probeCountry,
        skus: [{ sku: rep.sku, quantity: 1 }],
      });
      probeItems.push({
        id: `${zp.zoneName}|${rep.productCode}|2`,
        country_code: zp.probeCountry,
        skus: [{ sku: rep.sku, quantity: 2 }],
      });
    }
  }

  const chunks: BatchProbeItem[][] = [];
  for (let i = 0; i < probeItems.length; i += BATCH_CHUNK_SIZE) {
    chunks.push(probeItems.slice(i, i + BATCH_CHUNK_SIZE));
  }

  const chunkResponses = await runWithConcurrency(chunks, MAX_CONCURRENCY, async (batch) => {
    const res = await fetchWithRetryAndTimeout(
      `${POPCUSTOMS_BASE_URL}/shipping_fee/batch`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ batch }),
      },
      fetchImpl
    );
    if (!res.ok) {
      throw new Error(`POPCustoms batch shipping endpoint returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      data?: Array<{ id?: string; quotes?: PopCustomsQuoteEntry[] }> | Record<string, { quotes?: PopCustomsQuoteEntry[] }>;
    };
    return json.data;
  });

  // Collect quotes keyed by `${zoneName}|${productCode}|${qty}`
  const quotesByProbeId = new Map<string, PopCustomsQuoteEntry[]>();
  for (const data of chunkResponses) {
    if (Array.isArray(data)) {
      for (const item of data) {
        if (item?.id && Array.isArray(item.quotes)) {
          quotesByProbeId.set(item.id, item.quotes);
        }
      }
    } else if (data && typeof data === "object") {
      for (const [id, item] of Object.entries(data)) {
        if (item && Array.isArray(item.quotes)) {
          quotesByProbeId.set(id, item.quotes);
        }
      }
    }
  }

  if (quotesByProbeId.size === 0) {
    throw new Error("POPCustoms batch response returned zero valid quote entries.");
  }

  // Build zone+product -> method rate lookup
  const zoneProductMethod = new Map<
    string,
    {
      available: boolean;
      baseRateCents: number;
      perItemRateCents: number;
      minDays: number;
      maxDays: number;
    }
  >();

  for (const zp of zoneProbes) {
    for (const rep of repSkus) {
      const q1List = quotesByProbeId.get(`${zp.zoneName}|${rep.productCode}|1`) ?? [];
      const q2List = quotesByProbeId.get(`${zp.zoneName}|${rep.productCode}|2`) ?? [];

      for (const method of ["standard", "express"] as const) {
        const match1 = q1List.find(
          (q) => (q.shipping_method ?? q.type ?? "").toLowerCase() === method
        );
        const match2 = q2List.find(
          (q) => (q.shipping_method ?? q.type ?? "").toLowerCase() === method
        );

        if (!match1) {
          zoneProductMethod.set(`${zp.zoneName}|${rep.productCode}|${method}`, {
            available: false,
            baseRateCents: 0,
            perItemRateCents: 0,
            minDays: method === "standard" ? 8 : 3,
            maxDays: method === "standard" ? 15 : 7,
          });
          continue;
        }

        const cost1 = parseQuoteCostUsd(match1);
        if (cost1 === null) continue;
        const cost2 = match2 ? parseQuoteCostUsd(match2) : null;
        const baseRateCents = usdToCents(cost1);
        const perItemRateCents =
          match1.additional_item !== undefined
            ? usdToCents(Number(match1.additional_item) || 0)
            : cost2 !== null && cost2 >= cost1
              ? usdToCents(cost2 - cost1)
              : 0;
        const { min, max } = parseDeliveryWindow(match1, method);

        zoneProductMethod.set(`${zp.zoneName}|${rep.productCode}|${method}`, {
          available: true,
          baseRateCents,
          perItemRateCents,
          minDays: min,
          maxDays: max,
        });
      }
    }
  }

  // Expand verified live zone rates across all ISO countries + ROW
  const countryCodes = new Set<string>(
    countriesData.map((c) => c.code.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c))
  );
  countryCodes.add("ROW");

  const normalized: NormalizedShippingRate[] = [];
  for (const countryCode of Array.from(countryCodes).sort()) {
    const { zoneName } =
      countryCode === "ROW"
        ? { zoneName: "Rest Of World" }
        : resolveZoneForCountry(countryCode, rawZones);

    for (const rep of repSkus) {
      for (const method of ["standard", "express"] as const) {
        const resolved = zoneProductMethod.get(`${zoneName}|${rep.productCode}|${method}`);
        if (!resolved) continue;

        const candidate: NormalizedShippingRate = {
          countryCode,
          regionCode: "",
          productCode: rep.productCode,
          zoneName,
          manufacturer: "pop",
          shippingMethod: method,
          available: resolved.available,
          baseRateCents: resolved.baseRateCents,
          perItemRateCents: resolved.perItemRateCents,
          freeShippingEnabled:
            method === "standard" &&
            resolved.available &&
            resolved.baseRateCents === 0 &&
            resolved.perItemRateCents === 0,
          freeShippingThresholdCents: null,
          currency: "USD",
          estimatedDaysMin: resolved.minDays,
          estimatedDaysMax: resolved.maxDays,
          sourceUpdatedAt: remoteUpdatedAt,
        };

        const check = validateNormalizedRate(candidate, normalized.length);
        if (!check.ok || !check.data) {
          throw new Error(`Normalized batch rate invalid: ${check.errors.join("; ")}`);
        }
        normalized.push(check.data);
      }
    }
  }

  // Ensure DEFAULT fallback entries exist for every country
  for (const countryCode of Array.from(countryCodes).sort()) {
    const { zoneName } =
      countryCode === "ROW"
        ? { zoneName: "Rest Of World" }
        : resolveZoneForCountry(countryCode, rawZones);
    const fallbackCode = repSkus[0]?.productCode ?? "GLD_C5-W";
    for (const method of ["standard", "express"] as const) {
      const resolved = zoneProductMethod.get(`${zoneName}|${fallbackCode}|${method}`);
      if (!resolved) continue;
      normalized.push({
        countryCode,
        regionCode: "",
        productCode: "DEFAULT",
        zoneName,
        manufacturer: "pop",
        shippingMethod: method,
        available: resolved.available,
        baseRateCents: resolved.baseRateCents,
        perItemRateCents: resolved.perItemRateCents,
        freeShippingEnabled:
          method === "standard" &&
          resolved.available &&
          resolved.baseRateCents === 0 &&
          resolved.perItemRateCents === 0,
        freeShippingThresholdCents: null,
        currency: "USD",
        estimatedDaysMin: resolved.minDays,
        estimatedDaysMax: resolved.maxDays,
        sourceUpdatedAt: remoteUpdatedAt,
      });
    }
  }

  return normalized;
}

async function fetchRatesViaPublicAbroadQuotesXlsx(
  fetchImpl: typeof fetch,
  remoteUpdatedAt: string | null
): Promise<NormalizedShippingRate[]> {
  const res = await fetchWithRetryAndTimeout(
    `${POPCUSTOMS_BASE_URL}/shipping_fee/basic_categories/0/abroad_quotes/v2`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "*/*",
      },
      body: JSON.stringify({
        manufacturer_ids: [1],
        zones: [
          "United States",
          "Canada",
          "Mexico",
          "Europe",
          "Rest of Europe",
          "Oceania",
          "Middle East",
          "JP",
          "Asia",
          "Rest Of World",
          "CN",
        ],
        category_name: "All",
      }),
    },
    fetchImpl,
    15000
  );

  if (!res.ok) {
    throw new Error(`POPCustoms abroad_quotes/v2 endpoint returned HTTP ${res.status}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return parsePopCustomsQuotesXlsx(buffer, remoteUpdatedAt);
}

async function fetchRatesFromPopCustomsApi(
  fetchImpl: typeof fetch,
  remoteUpdatedAt: string | null
): Promise<NormalizedShippingRate[]> {
  const customEndpoint = (process.env.POPCUSTOMS_SHIPPING_API_URL || "").trim();
  const hasCredentials =
    Boolean((process.env.POPCUSTOMS_ACCOUNT || "").trim()) &&
    Boolean((process.env.POPCUSTOMS_PASSWORD || "").trim());

  if (customEndpoint) {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (hasCredentials) {
      const token = await getPopCustomsJwtToken(fetchImpl);
      headers["Authorization"] = `Bearer ${token}`;
    }

    if (customEndpoint.includes("{productCode}")) {
      const productCodes = CATALOG_PRODUCT_CODES.filter((c) => c !== "DEFAULT");
      const batches = await runWithConcurrency(productCodes, MAX_CONCURRENCY, async (code) => {
        const url = customEndpoint.replace("{productCode}", encodeURIComponent(code));
        const res = await fetchWithRetryAndTimeout(url, { method: "GET", headers }, fetchImpl);
        if (!res.ok) {
          throw new Error(`POPCustoms shipping endpoint returned HTTP ${res.status} for ${code}`);
        }
        const json: unknown = await res.json();
        const validated = validatePopCustomsRateResponse(json);
        if (!validated.ok || !validated.data) {
          throw new Error(`Invalid rate payload for ${code}: ${validated.errors.join("; ")}`);
        }
        return validated.data;
      });
      return batches.flat();
    }

    const res = await fetchWithRetryAndTimeout(
      customEndpoint,
      { method: "GET", headers },
      fetchImpl
    );
    if (!res.ok) {
      throw new Error(`POPCustoms shipping endpoint returned HTTP ${res.status}`);
    }
    const json: unknown = await res.json();
    const validated = validatePopCustomsRateResponse(json);
    if (!validated.ok || !validated.data) {
      throw new Error(`Invalid POPCustoms rate payload: ${validated.errors.join("; ")}`);
    }
    return validated.data;
  }

  if (hasCredentials) {
    return fetchRatesViaPopCustomsBatchApi(fetchImpl, remoteUpdatedAt);
  }

  // Credential-free self-evolving sync via POPCustoms public abroad_quotes/v2 spreadsheet endpoint
  return fetchRatesViaPublicAbroadQuotesXlsx(fetchImpl, remoteUpdatedAt);
}

export async function syncShippingRates(
  options: SyncShippingRatesOptions = {}
): Promise<SyncShippingRatesResult> {
  const startedAt = Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const requestedSource = options.source ?? "auto";

  const useLivePopCustoms = requestedSource !== "seed";

  try {
    let remoteUpdatedAt: string | null = null;
    if (useLivePopCustoms) {
      remoteUpdatedAt = await fetchRemoteQuotesUpdateTime(fetchImpl);
      if (!options.force && !options.dryRun && remoteUpdatedAt) {
        const health = await getShippingSyncHealth().catch(() => null);
        if (
          health &&
          health.status === "HEALTHY" &&
          health.source === "popcustoms_api" &&
          health.remoteUpdatedAt === remoteUpdatedAt
        ) {
          logStructured("info", "shipping_sync_skipped_unchanged_remote_timestamp", {
            remoteUpdatedAt,
            rateVersion: health.rateVersion,
            durationMs: Date.now() - startedAt,
          });
          return {
            ok: true,
            status: "HEALTHY",
            source: "popcustoms_api",
            rateVersion: health.rateVersion,
            remoteUpdatedAt,
            skippedUnchanged: true,
            changed: false,
            persistedToDb: false,
            totalRules: health.totalRules,
            durationMs: Date.now() - startedAt,
          };
        }
      }
    }

    let snapshot: ShippingRateSnapshot;

    if (useLivePopCustoms) {
      const normalizedRates = await fetchRatesFromPopCustomsApi(fetchImpl, remoteUpdatedAt);
      const rateVersion = await computeRatesContentHash(normalizedRates);
      const nowIso = new Date().toISOString();

      snapshot = {
        rateVersion,
        source: "popcustoms_api",
        status: "HEALTHY",
        generatedAt: nowIso,
        lastSyncedAt: nowIso,
        remoteUpdatedAt,
        rates: normalizedRates,
      };
    } else {
      snapshot = await buildSnapshotFromDeliveryData("delivery_data_seed");
    }

    if (options.dryRun) {
      return {
        ok: true,
        status: "HEALTHY",
        source: snapshot.source === "popcustoms_api" ? "popcustoms_api" : "delivery_data_seed",
        rateVersion: snapshot.rateVersion,
        remoteUpdatedAt,
        changed: true,
        persistedToDb: false,
        totalRules: snapshot.rates.length,
        durationMs: Date.now() - startedAt,
      };
    }

    const persistRes = await persistRateSnapshot(snapshot, { force: options.force });
    logStructured("info", "shipping_sync_completed", {
      source: snapshot.source,
      rateVersion: persistRes.rateVersion,
      remoteUpdatedAt,
      changed: persistRes.changed,
      persistedToDb: persistRes.persistedToDb,
      totalRules: persistRes.totalRules,
      durationMs: Date.now() - startedAt,
    });

    return {
      ok: true,
      status: "HEALTHY",
      source: snapshot.source === "popcustoms_api" ? "popcustoms_api" : "delivery_data_seed",
      rateVersion: persistRes.rateVersion,
      remoteUpdatedAt,
      changed: persistRes.changed,
      persistedToDb: persistRes.persistedToDb,
      totalRules: persistRes.totalRules,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    logStructured("error", "shipping_sync_failed", {
      requestedSource,
      error: errorMessage,
      durationMs: Date.now() - startedAt,
    });

    await recordSyncFailure(errorMessage).catch(() => undefined);

    return {
      ok: false,
      status: "DEGRADED",
      source: useLivePopCustoms ? "popcustoms_api" : "delivery_data_seed",
      rateVersion: null,
      changed: false,
      persistedToDb: false,
      totalRules: 0,
      durationMs: Date.now() - startedAt,
      error: errorMessage,
    };
  }
}
