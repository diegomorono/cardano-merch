/**
 * Pseudo-code Logical Map:
 * 1. Define canonical shipping method types ('standard' | 'express' and legacy UI 'Standard' | 'Express').
 * 2. Define NormalizedShippingRate representing a single row in the canonical shipping rate store.
 * 3. Define ShippingRateSnapshot representing a versioned, content-hashed collection of rates + sync metadata.
 * 4. Define ResolveShippingInput and ResolveShippingResult for the deterministic shipping resolver service.
 * 5. Define CountryShippingSummary for country/region comparison endpoints and UI modals.
 * 6. Define ShippingSyncHealth for /api/shipping/health and admin sync responses.
 */

export type CanonicalShippingMethod = "standard" | "express";
export type LegacyShippingMethodId = "Standard" | "Express";

export type ShippingSyncStatus = "IDLE" | "SYNCING" | "HEALTHY" | "DEGRADED" | "FAILED";
export type ShippingRateSource = "popcustoms_api" | "delivery_data_seed" | "static_fallback";

export interface NormalizedShippingRate {
  countryCode: string;
  regionCode: string;
  productCode: string;
  zoneName: string;
  manufacturer: string;
  shippingMethod: CanonicalShippingMethod;
  available: boolean;
  baseRateCents: number;
  perItemRateCents: number;
  freeShippingEnabled: boolean;
  freeShippingThresholdCents: number | null;
  currency: "USD";
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  sourceUpdatedAt: string | null;
}

export interface ShippingRateSnapshot {
  rateVersion: string;
  source: ShippingRateSource;
  status: ShippingSyncStatus;
  generatedAt: string;
  lastSyncedAt: string | null;
  remoteUpdatedAt?: string | null;
  rates: NormalizedShippingRate[];
}

export interface ShippingCartItemInput {
  sku: string;
  quantity: number;
  productCode?: string;
}

export interface ShippingDestinationInput {
  countryCode: string;
  regionCode?: string;
}

export interface ResolveShippingInput {
  destination: ShippingDestinationInput;
  items: ShippingCartItemInput[];
  subtotalUsd?: number;
}

export interface FreeShippingEvaluation {
  status: "qualified" | "threshold_not_met" | "not_available";
  qualified: boolean;
  thresholdUsd: number | null;
  amountRemainingUsd: number | null;
  reason: string;
}

export interface ResolvedShippingOption {
  id: LegacyShippingMethodId;
  method: CanonicalShippingMethod;
  name: string;
  cost: number;
  costCents: number;
  currency: "USD";
  estimated: string;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  description: string;
  isFree: boolean;
  freeShipping: FreeShippingEvaluation;
}

export interface ResolvedShippingMetadata {
  rateVersion: string;
  lastSyncedAt: string | null;
  source: ShippingRateSource;
  isFallback: boolean;
  isStale: boolean;
  itemCount: number;
  mixedSku: boolean;
  resolvedProductCodes: string[];
}

export interface ResolveShippingResult {
  destination: {
    countryCode: string;
    regionCode: string;
    zoneName: string;
    isCountryMapped: boolean;
  };
  options: ResolvedShippingOption[];
  freeShipping: FreeShippingEvaluation;
  metadata: ResolvedShippingMetadata;
}

export interface CountryShippingSummary {
  countryCode: string;
  countryName: string;
  zoneName: string;
  isCountryMapped: boolean;
  standardAvailable: boolean;
  freeStandardShipping: boolean;
  standardBaseRateUsd: number | null;
  standardPerItemUsd: number | null;
  freeShippingThresholdUsd: number | null;
  expressAvailable: boolean;
  expressBaseRateUsd: number | null;
  expressPerItemUsd: number | null;
  standardEstimatedDays: string;
  expressEstimatedDays: string;
}

export interface ShippingSyncHealth {
  status: ShippingSyncStatus;
  rateVersion: string;
  source: ShippingRateSource;
  totalRules: number;
  lastSyncedAt: string | null;
  remoteUpdatedAt?: string | null;
  isStale: boolean;
  lastError: string | null;
}

/**
 * Legacy-compatible ShippingOption interface consumed by existing UI components.
 */
export interface ShippingOption {
  id: LegacyShippingMethodId;
  name: string;
  cost: number;
  estimated: string;
  description: string;
  isFree?: boolean;
  freeShipping?: FreeShippingEvaluation;
}
