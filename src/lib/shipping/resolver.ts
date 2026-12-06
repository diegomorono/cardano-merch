/**
 * Pseudo-code Logical Map:
 * 1. Build a lazy SKU -> { productCode, priceCents } lookup index from productsCatalog.
 * 2. Implement lookupRate() matching (countryCode, regionCode, productCode, shippingMethod) with deterministic fallback chain:
 *    (country, region, product) -> (country, '', product) -> (country, region, 'DEFAULT') -> (country, '', 'DEFAULT') -> ('ROW', '', product) -> ('ROW', '', 'DEFAULT').
 * 3. Implement aggregateMethodCost() using integer-cent anchor-base + additional-per-item math for single and mixed-SKU carts.
 * 4. Implement pure resolveShippingOptions(input, snapshot, nowMs?) returning options, freeShipping status, destination, and metadata.
 * 5. Implement async resolveShippingQuote(input) loading the active snapshot from rate-store.
 * 6. Implement getCountryShippingSummary() and listZoneShippingSummaries() for storefront info & API comparison.
 */

import { productsCatalog } from "../catalog";
import countriesData from "../countries-data.json";
import { centsToUsd, usdToCents } from "./schema";
import { getActiveRateSnapshot, isTimestampStale } from "./rate-store";
import {
  CanonicalShippingMethod,
  CountryShippingSummary,
  FreeShippingEvaluation,
  NormalizedShippingRate,
  ResolvedShippingOption,
  ResolveShippingInput,
  ResolveShippingResult,
  ShippingRateSnapshot,
} from "./types";

interface SkuCatalogMeta {
  productCode: string;
  priceCents: number;
}

let cachedSkuIndex: Map<string, SkuCatalogMeta> | null = null;

function extractPopCustomsCodeFromUrls(urls: string[]): string | null {
  for (const url of urls) {
    const match = url.match(/\/23551\/([^/]+)\//);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

function getSkuIndex(): Map<string, SkuCatalogMeta> {
  if (cachedSkuIndex) return cachedSkuIndex;

  const map = new Map<string, SkuCatalogMeta>();
  for (const product of productsCatalog) {
    const candidateUrls: string[] = [...(product.images ?? [])];
    if (product.colorImages) {
      for (const arr of Object.values(product.colorImages)) {
        candidateUrls.push(...arr);
      }
    }
    if (product.fitColorImages) {
      for (const colorMap of Object.values(product.fitColorImages)) {
        for (const arr of Object.values(colorMap)) {
          candidateUrls.push(...arr);
        }
      }
    }
    const baseCode = extractPopCustomsCodeFromUrls(candidateUrls) ?? "DEFAULT";

    for (const variant of product.variants) {
      // Men vs Women fit share GLD_C5-M / GLD_C5-W when applicable
      let variantCode = baseCode;
      if (variant.fit === "Women" && baseCode === "GLD_C5-M") {
        variantCode = "GLD_C5-W";
      } else if (variant.fit === "Men" && baseCode === "GLD_C5-W") {
        variantCode = "GLD_C5-M";
      }

      map.set(variant.sku.toUpperCase(), {
        productCode: variantCode,
        priceCents: usdToCents(variant.recommendPrice),
      });
    }
  }

  cachedSkuIndex = map;
  return map;
}

function buildRateMap(rates: NormalizedShippingRate[]): {
  byKey: Map<string, NormalizedShippingRate>;
  mappedCountries: Set<string>;
} {
  const byKey = new Map<string, NormalizedShippingRate>();
  const mappedCountries = new Set<string>();

  for (const r of rates) {
    const cc = r.countryCode.toUpperCase();
    const rc = r.regionCode.toUpperCase();
    const pc = r.productCode.toUpperCase();
    const key = `${cc}|${rc}|${pc}|${r.shippingMethod}`;
    byKey.set(key, r);
    if (cc !== "ROW") {
      mappedCountries.add(cc);
    }
  }

  return { byKey, mappedCountries };
}

function lookupRate(
  byKey: Map<string, NormalizedShippingRate>,
  countryCode: string,
  regionCode: string,
  productCode: string,
  method: CanonicalShippingMethod
): NormalizedShippingRate | null {
  const cc = countryCode.toUpperCase();
  const rc = regionCode.toUpperCase();
  const pc = productCode.toUpperCase();

  const candidates = [
    `${cc}|${rc}|${pc}|${method}`,
    `${cc}||${pc}|${method}`,
    `${cc}|${rc}|DEFAULT|${method}`,
    `${cc}||DEFAULT|${method}`,
    `ROW||${pc}|${method}`,
    `ROW||DEFAULT|${method}`,
  ];

  for (const key of candidates) {
    const found = byKey.get(key);
    if (found) return found;
  }
  return null;
}

interface ItemRateEntry {
  quantity: number;
  rate: NormalizedShippingRate;
}

function aggregateMethodCostCents(
  entries: ItemRateEntry[],
  subtotalCents: number
): {
  available: boolean;
  costCents: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  freeShipping: FreeShippingEvaluation;
} | null {
  if (entries.length === 0) return null;

  // If any item in the shipment cannot use this method, the combined shipment cannot use it
  const unavailableEntry = entries.find((e) => !e.rate.available);
  if (unavailableEntry) {
    const zone = unavailableEntry.rate.zoneName;
    return {
      available: false,
      costCents: 0,
      estimatedDaysMin: unavailableEntry.rate.estimatedDaysMin,
      estimatedDaysMax: unavailableEntry.rate.estimatedDaysMax,
      freeShipping: {
        status: "not_available",
        qualified: false,
        thresholdUsd: null,
        amountRemainingUsd: null,
        reason: `Standard shipping is not available for ${zone}; Express delivery required.`,
      },
    };
  }

  const estimatedDaysMin = Math.max(...entries.map((e) => e.rate.estimatedDaysMin));
  const estimatedDaysMax = Math.max(...entries.map((e) => e.rate.estimatedDaysMax));
  const method = entries[0].rate.shippingMethod;
  const zoneName = entries[0].rate.zoneName;

  // Check threshold-based free shipping (if any applicable rate defines a threshold)
  const thresholds = entries
    .map((e) => e.rate.freeShippingThresholdCents)
    .filter((t): t is number => t !== null);
  const maxThresholdCents = thresholds.length > 0 ? Math.max(...thresholds) : null;

  const allFreeUnconditional = entries.every(
    (e) =>
      e.rate.freeShippingEnabled &&
      e.rate.freeShippingThresholdCents === null &&
      e.rate.baseRateCents === 0 &&
      e.rate.perItemRateCents === 0
  );

  if (method === "standard" && allFreeUnconditional) {
    return {
      available: true,
      costCents: 0,
      estimatedDaysMin,
      estimatedDaysMax,
      freeShipping: {
        status: "qualified",
        qualified: true,
        thresholdUsd: null,
        amountRemainingUsd: 0,
        reason: `Free Standard Shipping included for ${zoneName}.`,
      },
    };
  }

  if (method === "standard" && maxThresholdCents !== null) {
    if (subtotalCents >= maxThresholdCents) {
      return {
        available: true,
        costCents: 0,
        estimatedDaysMin,
        estimatedDaysMax,
        freeShipping: {
          status: "qualified",
          qualified: true,
          thresholdUsd: centsToUsd(maxThresholdCents),
          amountRemainingUsd: 0,
          reason: `Free Standard Shipping unlocked (order meets $${centsToUsd(maxThresholdCents).toFixed(2)} minimum).`,
        },
      };
    }
  }

  // Anchor-base + additional-per-item aggregation:
  // Pick the item with the highest baseRateCents as the primary package anchor.
  let anchorIdx = 0;
  for (let i = 1; i < entries.length; i++) {
    if (entries[i].rate.baseRateCents > entries[anchorIdx].rate.baseRateCents) {
      anchorIdx = i;
    }
  }

  let totalCents = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (i === anchorIdx) {
      totalCents += entry.rate.baseRateCents + Math.max(0, entry.quantity - 1) * entry.rate.perItemRateCents;
    } else {
      totalCents += entry.quantity * entry.rate.perItemRateCents;
    }
  }

  const freeEval: FreeShippingEvaluation =
    method === "standard" && maxThresholdCents !== null
      ? {
          status: "threshold_not_met",
          qualified: false,
          thresholdUsd: centsToUsd(maxThresholdCents),
          amountRemainingUsd: centsToUsd(Math.max(0, maxThresholdCents - subtotalCents)),
          reason: `Add $${centsToUsd(Math.max(0, maxThresholdCents - subtotalCents)).toFixed(2)} more to unlock Free Standard Shipping.`,
        }
      : {
          status: "not_available",
          qualified: false,
          thresholdUsd: null,
          amountRemainingUsd: null,
          reason:
            method === "standard"
              ? `Standard shipping for ${zoneName} is $${centsToUsd(totalCents).toFixed(2)}.`
              : "Express shipping is a paid expedited service.",
        };

  return {
    available: true,
    costCents: totalCents,
    estimatedDaysMin,
    estimatedDaysMax,
    freeShipping: freeEval,
  };
}

/**
 * Pure, deterministic shipping resolver. Single source of truth for UI and server checkout.
 */
export function resolveShippingOptions(
  input: ResolveShippingInput,
  snapshot: ShippingRateSnapshot,
  nowMs = Date.now()
): ResolveShippingResult {
  const rawCountry = (input.destination.countryCode || "").trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "ROW";
  const regionCode = (input.destination.regionCode || "").trim().toUpperCase();

  const { byKey, mappedCountries } = buildRateMap(snapshot.rates);
  const isCountryMapped = countryCode !== "ROW" && mappedCountries.has(countryCode);

  const validItems = (input.items ?? []).filter(
    (item) => typeof item.sku === "string" && item.sku.trim().length > 0 && Number(item.quantity) > 0
  );

  const skuIndex = getSkuIndex();
  const resolvedProductCodes = new Set<string>();
  let computedSubtotalCents = 0;

  const normalizedItems = validItems.map((item) => {
    const qty = Math.max(1, Math.floor(Number(item.quantity)));
    const meta = skuIndex.get(item.sku.trim().toUpperCase());
    const productCode = item.productCode?.trim() || meta?.productCode || "DEFAULT";
    resolvedProductCodes.add(productCode);
    computedSubtotalCents += (meta?.priceCents ?? 0) * qty;
    return { sku: item.sku.trim(), quantity: qty, productCode };
  });

  const subtotalCents =
    typeof input.subtotalUsd === "number" && Number.isFinite(input.subtotalUsd) && input.subtotalUsd >= 0
      ? usdToCents(input.subtotalUsd)
      : computedSubtotalCents;

  const itemCount = normalizedItems.reduce((sum, i) => sum + i.quantity, 0);
  const mixedSku = new Set(normalizedItems.map((i) => i.sku.toUpperCase())).size > 1;

  // Determine destination zone name even if cart is empty
  const probeRate =
    lookupRate(byKey, countryCode, regionCode, "DEFAULT", "express") ??
    lookupRate(byKey, countryCode, regionCode, "DEFAULT", "standard");
  const zoneName = probeRate?.zoneName ?? "Rest Of World";

  const isFallback = snapshot.source === "static_fallback" || !isCountryMapped;
  const isStale = isTimestampStale(snapshot.lastSyncedAt, nowMs);

  if (normalizedItems.length === 0) {
    const stdProbe = lookupRate(byKey, countryCode, regionCode, "DEFAULT", "standard");
    const emptyFreeEval: FreeShippingEvaluation = stdProbe?.available && stdProbe.freeShippingEnabled
      ? {
          status: "qualified",
          qualified: true,
          thresholdUsd: stdProbe.freeShippingThresholdCents !== null ? centsToUsd(stdProbe.freeShippingThresholdCents) : null,
          amountRemainingUsd: stdProbe.freeShippingThresholdCents !== null ? centsToUsd(stdProbe.freeShippingThresholdCents) : 0,
          reason: `Free Standard Shipping available for ${zoneName}.`,
        }
      : {
          status: "not_available",
          qualified: false,
          thresholdUsd: null,
          amountRemainingUsd: null,
          reason: stdProbe?.available
            ? `Paid Standard Shipping applies for ${zoneName}.`
            : `Standard Shipping unavailable for ${zoneName}; Express required.`,
        };

    return {
      destination: { countryCode, regionCode, zoneName, isCountryMapped },
      options: [],
      freeShipping: emptyFreeEval,
      metadata: {
        rateVersion: snapshot.rateVersion,
        lastSyncedAt: snapshot.lastSyncedAt,
        source: snapshot.source,
        isFallback,
        isStale,
        itemCount: 0,
        mixedSku: false,
        resolvedProductCodes: [],
      },
    };
  }

  const standardEntries: ItemRateEntry[] = [];
  const expressEntries: ItemRateEntry[] = [];

  for (const item of normalizedItems) {
    const stdRate = lookupRate(byKey, countryCode, regionCode, item.productCode, "standard");
    if (stdRate) standardEntries.push({ quantity: item.quantity, rate: stdRate });

    const expRate = lookupRate(byKey, countryCode, regionCode, item.productCode, "express");
    if (expRate) expressEntries.push({ quantity: item.quantity, rate: expRate });
  }

  const stdAgg = aggregateMethodCostCents(standardEntries, subtotalCents);
  const expAgg = aggregateMethodCostCents(expressEntries, subtotalCents);

  const options: ResolvedShippingOption[] = [];

  if (stdAgg && stdAgg.available) {
    const costUsd = centsToUsd(stdAgg.costCents);
    options.push({
      id: "Standard",
      method: "standard",
      name: "Standard Delivery",
      cost: costUsd,
      costCents: stdAgg.costCents,
      currency: "USD",
      estimated: `${stdAgg.estimatedDaysMin}-${stdAgg.estimatedDaysMax} Business Days`,
      estimatedDaysMin: stdAgg.estimatedDaysMin,
      estimatedDaysMax: stdAgg.estimatedDaysMax,
      description:
        costUsd === 0 ? "Free Standard Delivery" : `Standard Delivery ($${costUsd.toFixed(2)})`,
      isFree: stdAgg.costCents === 0,
      freeShipping: stdAgg.freeShipping,
    });
  }

  if (expAgg && expAgg.available) {
    const costUsd = centsToUsd(expAgg.costCents);
    options.push({
      id: "Express",
      method: "express",
      name: "Express Delivery",
      cost: costUsd,
      costCents: expAgg.costCents,
      currency: "USD",
      estimated: `${expAgg.estimatedDaysMin}-${expAgg.estimatedDaysMax} Business Days`,
      estimatedDaysMin: expAgg.estimatedDaysMin,
      estimatedDaysMax: expAgg.estimatedDaysMax,
      description: `Express Delivery ($${costUsd.toFixed(2)})`,
      isFree: false,
      freeShipping: expAgg.freeShipping,
    });
  }

  const topLevelFreeShipping: FreeShippingEvaluation = stdAgg
    ? stdAgg.freeShipping
    : {
        status: "not_available",
        qualified: false,
        thresholdUsd: null,
        amountRemainingUsd: null,
        reason: `Standard shipping is not available for ${zoneName}.`,
      };

  return {
    destination: {
      countryCode,
      regionCode,
      zoneName,
      isCountryMapped,
    },
    options,
    freeShipping: topLevelFreeShipping,
    metadata: {
      rateVersion: snapshot.rateVersion,
      lastSyncedAt: snapshot.lastSyncedAt,
      source: snapshot.source,
      isFallback,
      isStale,
      itemCount,
      mixedSku,
      resolvedProductCodes: Array.from(resolvedProductCodes),
    },
  };
}

/**
 * Async single-entry-point resolver backed by the cached/DB/fallback rate store.
 */
export async function resolveShippingQuote(
  input: ResolveShippingInput
): Promise<ResolveShippingResult> {
  const snapshot = await getActiveRateSnapshot();
  return resolveShippingOptions(input, snapshot);
}

/**
 * Returns a single-country shipping summary & comparison (Standard free/paid vs Express).
 */
export function buildCountryShippingSummary(
  countryCode: string,
  snapshot: ShippingRateSnapshot,
  productCode = "DEFAULT"
): CountryShippingSummary {
  const rawCode = (countryCode || "US").trim().toUpperCase();
  const normalizedCode = /^[A-Z]{2}$/.test(rawCode) ? rawCode : "ROW";
  const { byKey, mappedCountries } = buildRateMap(snapshot.rates);
  const isCountryMapped = normalizedCode !== "ROW" && mappedCountries.has(normalizedCode);

  const std = lookupRate(byKey, normalizedCode, "", productCode, "standard");
  const exp = lookupRate(byKey, normalizedCode, "", productCode, "express");

  const countryEntry = countriesData.find((c) => c.code.toUpperCase() === normalizedCode);
  const zoneName = std?.zoneName ?? exp?.zoneName ?? "Rest Of World";

  return {
    countryCode: normalizedCode,
    countryName: countryEntry?.name ?? (normalizedCode === "ROW" ? "Rest of World" : normalizedCode),
    zoneName,
    isCountryMapped,
    standardAvailable: Boolean(std?.available),
    freeStandardShipping: Boolean(std?.available && std.freeShippingEnabled && std.baseRateCents === 0),
    standardBaseRateUsd: std?.available ? centsToUsd(std.baseRateCents) : null,
    standardPerItemUsd: std?.available ? centsToUsd(std.perItemRateCents) : null,
    freeShippingThresholdUsd:
      std?.freeShippingThresholdCents !== null && std?.freeShippingThresholdCents !== undefined
        ? centsToUsd(std.freeShippingThresholdCents)
        : null,
    expressAvailable: Boolean(exp?.available),
    expressBaseRateUsd: exp?.available ? centsToUsd(exp.baseRateCents) : null,
    expressPerItemUsd: exp?.available ? centsToUsd(exp.perItemRateCents) : null,
    standardEstimatedDays: std
      ? `${std.estimatedDaysMin}-${std.estimatedDaysMax} Business Days`
      : "Unavailable",
    expressEstimatedDays: exp
      ? `${exp.estimatedDaysMin}-${exp.estimatedDaysMax} Business Days`
      : "Unavailable",
  };
}

export function listZoneShippingSummaries(
  snapshot: ShippingRateSnapshot
): CountryShippingSummary[] {
  // Representative ISO country for each POPCustoms zone for concise comparison
  const representativeCountries = ["US", "CA", "GB", "DE", "AT", "JP", "CN", "AU", "AE", "MX", "IN", "BR"];
  return representativeCountries.map((code) => buildCountryShippingSummary(code, snapshot));
}
