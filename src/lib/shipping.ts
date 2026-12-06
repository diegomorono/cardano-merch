/**
 * Pseudo-code Logical Map:
 * 1. Re-export canonical shipping types, resolver, rate-store, and sync utilities from ./shipping/*.
 * 2. Provide backward-compatible synchronous helpers (getShippingZoneAndRates, getShippingOptions, calculateShippingCost)
 *    backed by the deterministic resolver and static/cached snapshot.
 * 3. Provide async resolveShippingQuote() for server routes requiring live DB/cache resolution.
 */

import { loadStaticFallbackSnapshot } from "./shipping/rate-store";
import { resolveShippingOptions, resolveShippingQuote, buildCountryShippingSummary, listZoneShippingSummaries } from "./shipping/resolver";
import type {
  ShippingOption,
  ResolveShippingInput,
  ResolveShippingResult,
  ResolvedShippingMetadata,
  CountryShippingSummary,
  ShippingSyncHealth,
  FreeShippingEvaluation,
  ResolvedShippingOption,
} from "./shipping/types";

export type {
  ShippingOption,
  ResolveShippingInput,
  ResolveShippingResult,
  ResolvedShippingMetadata,
  CountryShippingSummary,
  ShippingSyncHealth,
  FreeShippingEvaluation,
  ResolvedShippingOption,
};

export {
  resolveShippingOptions,
  resolveShippingQuote,
  buildCountryShippingSummary,
  listZoneShippingSummaries,
};

export interface CartItem {
  sku: string;
  quantity: number;
}

/**
 * Synchronous helper backed by the validated static fallback snapshot.
 * Server routes should prefer async `resolveShippingQuote()` to read live DB/cached rates.
 */
export function getShippingZoneAndRates(countryCode: string) {
  const snapshot = loadStaticFallbackSnapshot();
  const summary = buildCountryShippingSummary(countryCode, snapshot);
  return {
    zone: summary.zoneName,
    rates: {
      standardAvailable: summary.standardAvailable,
      standardFirst: summary.standardBaseRateUsd ?? 0,
      standardNext: summary.standardPerItemUsd ?? 0,
      expressAvailable: summary.expressAvailable,
      expressFirst: summary.expressBaseRateUsd ?? 0,
      expressNext: summary.expressPerItemUsd ?? 0,
    },
  };
}

export function getShippingOptions(cart: CartItem[], countryCode: string): ShippingOption[] {
  if (!cart || cart.length === 0) return [];
  const snapshot = loadStaticFallbackSnapshot();
  const resolved = resolveShippingOptions(
    {
      destination: { countryCode },
      items: cart,
    },
    snapshot
  );
  return resolved.options.map((opt) => ({
    id: opt.id,
    name: opt.name,
    cost: opt.cost,
    estimated: opt.estimated,
    description: opt.description,
    isFree: opt.isFree,
    freeShipping: opt.freeShipping,
  }));
}

export function calculateShippingCost(
  cart: CartItem[],
  countryCode: string,
  method: "Standard" | "Express"
): number {
  const options = getShippingOptions(cart, countryCode);
  const matched = options.find((opt) => opt.id === method);
  if (matched) return matched.cost;

  const expressOption = options.find((opt) => opt.id === "Express");
  return expressOption ? expressOption.cost : 0;
}
