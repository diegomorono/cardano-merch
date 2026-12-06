/**
 * Pseudo-code Logical Map:
 * 1. Implement fetchWithRetryAndTimeout() with AbortController timeout (8s) + exponential backoff + jitter on 429/5xx/network errors.
 * 2. Implement cached POPCustoms JWT login helper (in-memory token TTL) without logging secrets.
 * 3. Implement concurrency-limited batch runner (max 3 concurrent requests) for paginated/per-product POPCustoms rate queries.
 * 4. Validate all external POPCustoms API responses with validatePopCustomsRateResponse() before accepting.
 * 5. Compute SHA-256 contentHash and persist via persistRateSnapshot() (which skips DB writes if unchanged).
 * 6. On partial/total sync failure, call recordSyncFailure() and return structured failure result WITHOUT wiping existing good rates.
 */

import { computeRatesContentHash } from "./schema";
import { validatePopCustomsRateResponse } from "./schema";
import { buildSnapshotFromDeliveryData, CATALOG_PRODUCT_CODES } from "./seed-normalizer";
import { persistRateSnapshot, recordSyncFailure } from "./rate-store";
import { NormalizedShippingRate, ShippingRateSnapshot } from "./types";

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 400;
const MAX_CONCURRENCY = 3;
const TOKEN_TTL_MS = 20 * 60 * 1000;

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
    "https://i.popcustoms.com/api/v1/login",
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

async function fetchRatesFromPopCustomsApi(
  fetchImpl: typeof fetch
): Promise<NormalizedShippingRate[]> {
  const customEndpoint = (process.env.POPCUSTOMS_SHIPPING_API_URL || "").trim();
  const storeId = (process.env.POPCUSTOMS_STORE_ID || "").replace(/['"\s]/g, "").trim();

  // If an explicit feed/endpoint URL is provided, query it (supports bearer auth if credentials exist)
  const hasCredentials =
    Boolean((process.env.POPCUSTOMS_ACCOUNT || "").trim()) &&
    Boolean((process.env.POPCUSTOMS_PASSWORD || "").trim());

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (hasCredentials) {
    const token = await getPopCustomsJwtToken(fetchImpl);
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (customEndpoint) {
    // Support either a single bulk endpoint or a {productCode} template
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

  if (!storeId || !hasCredentials) {
    throw new Error("POPCustoms shipping API credentials or POPCUSTOMS_SHIPPING_API_URL not configured.");
  }

  // Default assumed POPCustoms store shipping-rates endpoint
  const defaultUrl = `https://i.popcustoms.com/api/v1/stores/${encodeURIComponent(storeId)}/shipping-rates`;
  const res = await fetchWithRetryAndTimeout(defaultUrl, { method: "GET", headers }, fetchImpl);
  if (!res.ok) {
    throw new Error(`POPCustoms default shipping endpoint returned HTTP ${res.status}`);
  }
  const json: unknown = await res.json();
  const validated = validatePopCustomsRateResponse(json);
  if (!validated.ok || !validated.data) {
    throw new Error(`Invalid POPCustoms rate payload: ${validated.errors.join("; ")}`);
  }
  return validated.data;
}

export async function syncShippingRates(
  options: SyncShippingRatesOptions = {}
): Promise<SyncShippingRatesResult> {
  const startedAt = Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const requestedSource = options.source ?? "auto";

  const hasLiveConfig =
    Boolean((process.env.POPCUSTOMS_SHIPPING_API_URL || "").trim()) ||
    (Boolean((process.env.POPCUSTOMS_ACCOUNT || "").trim()) &&
      Boolean((process.env.POPCUSTOMS_PASSWORD || "").trim()) &&
      Boolean((process.env.POPCUSTOMS_STORE_ID || "").trim()));

  const useLivePopCustoms =
    requestedSource === "popcustoms" || (requestedSource === "auto" && hasLiveConfig);

  try {
    let snapshot: ShippingRateSnapshot;

    if (useLivePopCustoms) {
      const normalizedRates = await fetchRatesFromPopCustomsApi(fetchImpl);
      const rateVersion = await computeRatesContentHash(normalizedRates);
      const nowIso = new Date().toISOString();

      snapshot = {
        rateVersion,
        source: "popcustoms_api",
        status: "HEALTHY",
        generatedAt: nowIso,
        lastSyncedAt: nowIso,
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
