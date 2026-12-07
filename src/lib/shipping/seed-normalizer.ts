/**
 * Pseudo-code Logical Map:
 * 1. Import deliveryData and countriesData + schema helpers.
 * 2. Define CATALOG_PRODUCT_CODES covering all Cardano Merch blanks + DEFAULT benchmark ('YF61').
 * 3. Map each ISO country code from countriesData to its POPCustoms zone in manufacturerZones['pop'] (or 'Rest Of World').
 * 4. For each (countryCode, productCode), emit normalized 'standard' and 'express' rates:
 *    - Handle 'Rest Of World' standard=0 as unavailable (available: false).
 *    - Handle 'GLD_C5-M' express=0 by inheriting DEFAULT ('YF61') express rate so express is never erroneously $0.
 *    - Convert all USD figures to integer cents.
 * 5. Compute contentHash -> return a validated ShippingRateSnapshot.
 */

import deliveryData from "../delivery-data.json";
import countriesData from "../countries-data.json";
import { computeRatesContentHash, usdToCents } from "./schema";
import { NormalizedShippingRate, ShippingRateSnapshot } from "./types";

export const CATALOG_PRODUCT_CODES = [
  "DEFAULT",
  "GLD_C7",
  "GLD_C5-M",
  "GLD_C5-W",
  "GC1211",
  "JJ98",
  "JJ133",
  "V",
  "YF61",
] as const;

interface RawZoneRate {
  standard_first?: number;
  standard_next?: number;
  express_first?: number;
  express_next?: number;
}

interface RawDeliveryData {
  manufacturerZones?: Record<string, Array<{ zone: string; countries: string[] }>>;
  products?: Record<
    string,
    {
      code?: string;
      name?: string;
      manufacturer?: string;
      rates?: Record<string, RawZoneRate>;
    }
  >;
}

const DEFAULT_BENCHMARK_CODE = "YF61";

export function resolveZoneForCountry(
  countryCode: string,
  zones: Array<{ zone: string; countries: string[] }>
): { zoneName: string; isCountryMapped: boolean } {
  const upper = countryCode.trim().toUpperCase();
  for (const z of zones) {
    if (Array.isArray(z.countries) && z.countries.includes(upper)) {
      return { zoneName: z.zone, isCountryMapped: true };
    }
  }
  return { zoneName: "Rest Of World", isCountryMapped: false };
}

export async function buildSnapshotFromDeliveryData(
  source: "delivery_data_seed" | "static_fallback" = "static_fallback"
): Promise<ShippingRateSnapshot> {
  const raw = deliveryData as unknown as RawDeliveryData;
  const zones = raw.manufacturerZones?.["pop"] ?? [];
  const products = raw.products ?? {};
  const defaultProductRates = products[DEFAULT_BENCHMARK_CODE]?.rates ?? {};

  // Collect all ISO countries from countries-data.json plus ROW fallback sentinel
  const countryCodes = new Set<string>(
    countriesData.map((c) => c.code.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c))
  );
  countryCodes.add("ROW");

  const rates: NormalizedShippingRate[] = [];
  const nowIso = new Date().toISOString();

  for (const countryCode of Array.from(countryCodes).sort()) {
    const { zoneName } =
      countryCode === "ROW"
        ? { zoneName: "Rest Of World" }
        : resolveZoneForCountry(countryCode, zones);

    for (const productCode of CATALOG_PRODUCT_CODES) {
      const lookupCode = productCode === "DEFAULT" ? DEFAULT_BENCHMARK_CODE : productCode;
      const productEntry = products[lookupCode];
      const zoneRates =
        productEntry?.rates?.[zoneName] ??
        productEntry?.rates?.["Rest Of World"] ??
        defaultProductRates[zoneName] ??
        defaultProductRates["Rest Of World"] ??
        {};

      const defaultZoneRates =
        defaultProductRates[zoneName] ?? defaultProductRates["Rest Of World"] ?? {};
      const womensTeeZoneRates =
        products["GLD_C5-W"]?.rates?.[zoneName] ??
        products["GLD_C5-W"]?.rates?.["Rest Of World"] ??
        {};

      // Standard shipping normalization
      const stdFirst = Number(zoneRates.standard_first ?? 0);
      const stdNext = Number(zoneRates.standard_next ?? 0);
      const isRowZeroStandard = zoneName === "Rest Of World" && stdFirst === 0 && stdNext === 0;
      const standardAvailable = !isRowZeroStandard;
      const standardBaseCents = standardAvailable ? usdToCents(stdFirst) : 0;
      const standardPerItemCents = standardAvailable ? usdToCents(stdNext) : 0;
      const freeShippingEnabled =
        standardAvailable && standardBaseCents === 0 && standardPerItemCents === 0;

      rates.push({
        countryCode,
        regionCode: "",
        productCode,
        zoneName,
        manufacturer: productEntry?.manufacturer ?? "pop",
        shippingMethod: "standard",
        available: standardAvailable,
        baseRateCents: standardBaseCents,
        perItemRateCents: standardPerItemCents,
        freeShippingEnabled,
        freeShippingThresholdCents: null,
        currency: "USD",
        estimatedDaysMin: 8,
        estimatedDaysMax: 15,
        sourceUpdatedAt: null,
      });

      // Express shipping normalization:
      // For GLD_C5-M (missing express in delivery-data.json), inherit GLD_C5-W cotton tee rates first, then DEFAULT.
      let expFirst = Number(zoneRates.express_first ?? 0);
      let expNext = Number(zoneRates.express_next ?? 0);
      if (expFirst === 0 && expNext === 0) {
        if (productCode === "GLD_C5-M" && Number(womensTeeZoneRates.express_first ?? 0) > 0) {
          expFirst = Number(womensTeeZoneRates.express_first ?? 0);
          expNext = Number(womensTeeZoneRates.express_next ?? 0);
        } else {
          expFirst = Number(defaultZoneRates.express_first ?? 25);
          expNext = Number(defaultZoneRates.express_next ?? 0);
        }
      }

      rates.push({
        countryCode,
        regionCode: "",
        productCode,
        zoneName,
        manufacturer: productEntry?.manufacturer ?? "pop",
        shippingMethod: "express",
        available: true,
        baseRateCents: usdToCents(expFirst),
        perItemRateCents: usdToCents(expNext),
        freeShippingEnabled: false,
        freeShippingThresholdCents: null,
        currency: "USD",
        estimatedDaysMin: 3,
        estimatedDaysMax: 7,
        sourceUpdatedAt: null,
      });
    }
  }

  const rateVersion = await computeRatesContentHash(rates);

  return {
    rateVersion,
    source,
    status: source === "static_fallback" ? "IDLE" : "HEALTHY",
    generatedAt: nowIso,
    lastSyncedAt: source === "static_fallback" ? null : nowIso,
    rates,
  };
}
