/**
 * Pseudo-code Logical Map:
 * 1. Import NextResponse and getShippingSyncHealth.
 * 2. Handle GET /api/shipping/health:
 *    - Return { status, rateVersion, source, totalRules, lastSyncedAt, isStale, lastError }.
 *    - Return HTTP 200 if HEALTHY/IDLE, or 200 with degraded flag so uptime monitors can inspect body.
 */

import { NextResponse } from "next/server";
import { getShippingSyncHealth } from "@/lib/shipping/rate-store";

export async function GET() {
  try {
    const health = await getShippingSyncHealth();
    return NextResponse.json(health, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[Shipping Health API Error]:", error);
    return NextResponse.json(
      {
        status: "FAILED",
        error: "Unable to query shipping sync health.",
      },
      { status: 500 }
    );
  }
}
