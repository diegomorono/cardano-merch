/**
 * Pseudo-code Logical Map:
 * 1. Import NextResponse and shipping resolver/store helpers.
 * 2. GET /api/shipping:
 *    - Parse optional ?country=XX and ?productCode=YYY query params.
 *    - Load active cached/DB/fallback rate snapshot.
 *    - Return single-country shipping summary + representative zone comparison + sync metadata.
 * 3. POST /api/shipping:
 *    - Parse { cart, country_code, region_code, subtotal } from JSON body.
 *    - Resolve cart-aware shipping options via resolveShippingQuote().
 *    - Return { options, destination, freeShipping, metadata }.
 */

import { NextResponse } from "next/server";
import { getActiveRateSnapshot, isTimestampStale } from "@/lib/shipping/rate-store";
import {
  buildCountryShippingSummary,
  listZoneShippingSummaries,
  resolveShippingQuote,
} from "@/lib/shipping/resolver";
import { ShippingCartItemInput } from "@/lib/shipping/types";

interface ShippingPostBody {
  cart?: ShippingCartItemInput[];
  country_code?: string;
  region_code?: string;
  subtotal?: number;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const country = searchParams.get("country") || "US";
    const productCode = searchParams.get("productCode") || "DEFAULT";

    const snapshot = await getActiveRateSnapshot();
    const summary = buildCountryShippingSummary(country, snapshot, productCode);
    const zones = listZoneShippingSummaries(snapshot);

    return NextResponse.json(
      {
        summary,
        zones,
        metadata: {
          rateVersion: snapshot.rateVersion,
          lastSyncedAt: snapshot.lastSyncedAt,
          source: snapshot.source,
          status: snapshot.status,
          isFallback: snapshot.source === "static_fallback",
          isStale: isTimestampStale(snapshot.lastSyncedAt),
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  } catch (error) {
    console.error("[Shipping Summary API Error]:", error);
    return NextResponse.json(
      { message: "Failed to load shipping summary." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ShippingPostBody;
    const cart = Array.isArray(body.cart) ? body.cart : [];
    const countryCode = typeof body.country_code === "string" ? body.country_code : "US";
    const regionCode = typeof body.region_code === "string" ? body.region_code : undefined;
    const subtotalUsd = typeof body.subtotal === "number" ? body.subtotal : undefined;

    const result = await resolveShippingQuote({
      destination: { countryCode, regionCode },
      items: cart,
      subtotalUsd,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[Shipping API Error]:", error);
    return NextResponse.json(
      { message: "Failed to resolve shipping options." },
      { status: 500 }
    );
  }
}
