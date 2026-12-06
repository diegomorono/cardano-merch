/**
 * Pseudo-code Logical Map:
 * 1. Authorize request using CRON_SECRET or ADMIN_API_SECRET via constant-time comparison (fail-closed 503 if neither set, 401 on mismatch).
 * 2. Support both GET (Vercel Cron) and POST (manual/admin re-sync with optional { source, force, dryRun }).
 * 3. Execute syncShippingRates() and return structured status + rateVersion + metrics.
 */

import { NextResponse } from "next/server";
import { syncShippingRates } from "@/lib/shipping/popcustoms-sync";

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function authorizeSyncRequest(req: Request): NextResponse | null {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  const adminSecret = (process.env.ADMIN_API_SECRET || "").trim();

  if (!cronSecret && !adminSecret) {
    return NextResponse.json(
      { message: "CONFIGURATION ERROR: CRON_SECRET or ADMIN_API_SECRET must be configured." },
      { status: 503 }
    );
  }

  const authHeader = (req.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerSecret = (req.headers.get("x-cron-secret") || "").trim();
  const candidate = bearerToken || headerSecret;

  if (!candidate) {
    return NextResponse.json({ message: "UNAUTHORIZED: Missing sync secret." }, { status: 401 });
  }

  const matchesCron = cronSecret ? constantTimeEquals(candidate, cronSecret) : false;
  const matchesAdmin = adminSecret ? constantTimeEquals(candidate, adminSecret) : false;

  if (!matchesCron && !matchesAdmin) {
    return NextResponse.json({ message: "UNAUTHORIZED: Invalid sync secret." }, { status: 401 });
  }

  return null;
}

export async function GET(req: Request) {
  const authError = authorizeSyncRequest(req);
  if (authError) return authError;

  const result = await syncShippingRates({ source: "auto" });
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}

interface SyncPostBody {
  source?: "auto" | "popcustoms" | "seed";
  force?: boolean;
  dryRun?: boolean;
}

export async function POST(req: Request) {
  const authError = authorizeSyncRequest(req);
  if (authError) return authError;

  let body: SyncPostBody = {};
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      body = JSON.parse(text) as SyncPostBody;
    }
  } catch {
    return NextResponse.json({ message: "VALIDATION ERROR: Invalid JSON body." }, { status: 400 });
  }

  const result = await syncShippingRates({
    source: body.source ?? "auto",
    force: Boolean(body.force),
    dryRun: Boolean(body.dryRun),
  });

  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
