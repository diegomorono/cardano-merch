/**
 * @jest-environment node
 */

import { productsCatalog } from "@/lib/catalog";
import { resolveShippingOptions } from "@/lib/shipping/resolver";
import {
  clearShippingRateCache,
  getActiveRateSnapshot,
  loadStaticFallbackSnapshot,
} from "@/lib/shipping/rate-store";
import { validatePopCustomsRateResponse } from "@/lib/shipping/schema";
import { syncShippingRates } from "@/lib/shipping/popcustoms-sync";
import { ShippingRateSnapshot } from "@/lib/shipping/types";
import { POST as syncPost } from "@/app/api/shipping/sync/route";
import { POST as shippingPost, GET as shippingGet } from "@/app/api/shipping/route";
import { GET as healthGet } from "@/app/api/shipping/health/route";
import { POST as checkoutPost } from "@/app/api/checkout/route";

// Mock Stripe so /api/checkout can be tested without live Stripe network calls
const mockPaymentIntentsCreate = jest.fn(async (params: Record<string, unknown>) => ({
  client_secret: "pi_test_secret_123",
  amount: params.amount,
  metadata: params.metadata,
}));

jest.mock("stripe", () => {
  return jest.fn().mockImplementation(() => ({
    paymentIntents: {
      create: mockPaymentIntentsCreate,
    },
  }));
});

function findSkuByCodePrefix(popcustomsId: string): string {
  const product = productsCatalog.find((p) => p.popcustomsId === popcustomsId);
  if (!product || product.variants.length === 0) {
    throw new Error(`Test fixture product ${popcustomsId} not found in catalog`);
  }
  return product.variants[0].sku;
}

// Ephemeral GC1211 fixture in test-file scope so lazy SKU index in resolver/popcustoms-sync includes 1013998
if (!productsCatalog.some((p) => p.popcustomsId === "1013998")) {
  productsCatalog.push({
    id: "pc-1013998-test-fixture",
    popcustomsId: "1013998",
    title: "Test Fixture Mug (14 oz)",
    description: "Test fixture",
    color: "Silver",
    colorHex: "#C0C7D2",
    category: "drinkware",
    eyebrow: "Test Fixture",
    era: "Genesis",
    fabricSpec: "Stainless Steel",
    specs: ["14oz Test Fixture"],
    images: [
      "/showroom/products/1013998-silver.webp",
      "https://pop-samples.oss-accelerate.aliyuncs.com/23551/GC1211/fixture.jpeg",
    ],
    variants: [{ sku: "W086JG2N-1", size: "Universal", color: "Silver", weight: 400, dropshippingPrice: 16.63, recommendPrice: 34.0 }],
  });
}

describe("Shipping Architecture: Resolver, Sync, Fallback & Server Integrity", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    clearShippingRateCache();
    process.env = { ...originalEnv };
    delete process.env.DATABASE_URL;
    delete process.env.POPCUSTOMS_SHIPPING_API_URL;
    delete process.env.POPCUSTOMS_ACCOUNT;
    delete process.env.POPCUSTOMS_PASSWORD;
    delete process.env.POPCUSTOMS_STORE_ID;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test("countries-data.json contains only valid unique ISO 3166-1 alpha-2 codes and all are mapped in fallback rates", async () => {
    const countries = (await import("@/lib/countries-data.json")).default;
    const snapshot = loadStaticFallbackSnapshot();
    const mappedSet = new Set(snapshot.rates.map((r) => r.countryCode));
    const seen = new Set<string>();

    expect(countries.length).toBe(188);
    for (const c of countries) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      expect(c.name.trim().length).toBeGreaterThan(0);
      expect(seen.has(c.code)).toBe(false);
      seen.add(c.code);
      expect(mappedSet.has(c.code)).toBe(true);
    }
  });

  test("resolves free standard shipping for US, EU, and JP, paid standard for MX/AU, and Express-only for Rest Of World", () => {
    const snapshot = loadStaticFallbackSnapshot();
    const mugSku = findSkuByCodePrefix("1013998"); // GC1211

    // 1. US -> Free Standard + Express ($24.26 for GC1211)
    const us = resolveShippingOptions(
      { destination: { countryCode: "US" }, items: [{ sku: mugSku, quantity: 1 }] },
      snapshot
    );
    expect(us.destination.isCountryMapped).toBe(true);
    expect(us.freeShipping.qualified).toBe(true);
    expect(us.freeShipping.status).toBe("qualified");
    const usStd = us.options.find((o) => o.id === "Standard");
    const usExp = us.options.find((o) => o.id === "Express");
    expect(usStd?.cost).toBe(0);
    expect(usStd?.isFree).toBe(true);
    expect(usExp?.cost).toBe(24.26);

    // 2. DE (Europe) -> Free Standard + Express ($30.76 for GC1211)
    const de = resolveShippingOptions(
      { destination: { countryCode: "DE" }, items: [{ sku: mugSku, quantity: 1 }] },
      snapshot
    );
    expect(de.freeShipping.qualified).toBe(true);
    expect(de.options.find((o) => o.id === "Standard")?.cost).toBe(0);
    expect(de.options.find((o) => o.id === "Express")?.cost).toBe(30.76);

    // 3. MX (Mexico) -> Paid Standard ($2.00 for GC1211) + Express ($28.26)
    const mx = resolveShippingOptions(
      { destination: { countryCode: "MX" }, items: [{ sku: mugSku, quantity: 1 }] },
      snapshot
    );
    expect(mx.freeShipping.qualified).toBe(false);
    expect(mx.options.find((o) => o.id === "Standard")?.cost).toBe(2);
    expect(mx.options.find((o) => o.id === "Express")?.cost).toBe(28.26);

    // 4. BR (Rest Of World) -> Standard unavailable, Express required ($89.26 for GC1211)
    const br = resolveShippingOptions(
      { destination: { countryCode: "BR" }, items: [{ sku: mugSku, quantity: 1 }] },
      snapshot
    );
    expect(br.freeShipping.status).toBe("not_available");
    expect(br.options.find((o) => o.id === "Standard")).toBeUndefined();
    expect(br.options.find((o) => o.id === "Express")?.cost).toBe(89.26);
  });

  test("resolves exact Spain (ES) shirt quotes: Standard $0.00 (8-15 days) and Express $30.20 (3-7 days)", () => {
    const snapshot = loadStaticFallbackSnapshot();
    const shirtProduct = productsCatalog.find((p) => p.garmentType === "shirt");
    if (!shirtProduct) throw new Error("Expected a shirt in catalog");
    const mensVariant = shirtProduct.variants.find((v) => v.fit === "Men") ?? shirtProduct.variants[0];
    const womensVariant = shirtProduct.variants.find((v) => v.fit === "Women") ?? shirtProduct.variants[0];

    for (const variant of [mensVariant, womensVariant]) {
      const es = resolveShippingOptions(
        { destination: { countryCode: "ES" }, items: [{ sku: variant.sku, quantity: 1 }] },
        snapshot
      );
      const std = es.options.find((o) => o.id === "Standard");
      const exp = es.options.find((o) => o.id === "Express");

      expect(std?.cost).toBe(0);
      expect(std?.estimated).toBe("8-15 Business Days");
      expect(exp?.cost).toBe(30.2);
      expect(exp?.estimated).toBe("3-7 Business Days");
    }
  });

  test("aggregates multi-item and mixed-SKU carts deterministically in integer cents", () => {
    const snapshot = loadStaticFallbackSnapshot();
    const hoodieProduct = productsCatalog.find((p) => p.garmentType === "hoodie");
    if (!hoodieProduct) throw new Error("Expected a hoodie in catalog");
    const hoodieSku = hoodieProduct.variants[0].sku; // GLD_C7
    const mugSku = findSkuByCodePrefix("1013998"); // GC1211

    // In US: GLD_C7 express = 24.99 base + 3.99 next; GC1211 express = 24.26 base + 4.26 next
    // Anchor = GLD_C7 (24.99) + additional GC1211 (4.26) = 29.25
    const mixedUs = resolveShippingOptions(
      {
        destination: { countryCode: "US" },
        items: [
          { sku: hoodieSku, quantity: 1 },
          { sku: mugSku, quantity: 1 },
        ],
      },
      snapshot
    );

    expect(mixedUs.metadata.mixedSku).toBe(true);
    expect(mixedUs.metadata.itemCount).toBe(2);
    expect(mixedUs.options.find((o) => o.id === "Standard")?.cost).toBe(0);
    expect(mixedUs.options.find((o) => o.id === "Express")?.cost).toBe(29.25);
  });

  test("handles threshold-based free shipping rules cleanly", () => {
    const customSnapshot: ShippingRateSnapshot = {
      rateVersion: "test-threshold-v1",
      source: "popcustoms_api",
      status: "HEALTHY",
      generatedAt: new Date().toISOString(),
      lastSyncedAt: new Date().toISOString(),
      rates: [
        {
          countryCode: "US",
          regionCode: "",
          productCode: "DEFAULT",
          zoneName: "United States",
          manufacturer: "pop",
          shippingMethod: "standard",
          available: true,
          baseRateCents: 600,
          perItemRateCents: 200,
          freeShippingEnabled: true,
          freeShippingThresholdCents: 7500,
          currency: "USD",
          estimatedDaysMin: 7,
          estimatedDaysMax: 12,
          sourceUpdatedAt: null,
        },
        {
          countryCode: "US",
          regionCode: "",
          productCode: "DEFAULT",
          zoneName: "United States",
          manufacturer: "pop",
          shippingMethod: "express",
          available: true,
          baseRateCents: 2100,
          perItemRateCents: 0,
          freeShippingEnabled: false,
          freeShippingThresholdCents: null,
          currency: "USD",
          estimatedDaysMin: 3,
          estimatedDaysMax: 5,
          sourceUpdatedAt: null,
        },
      ],
    };

    const below = resolveShippingOptions(
      {
        destination: { countryCode: "US" },
        items: [{ sku: "UNKNOWN-SKU-1", quantity: 1 }],
        subtotalUsd: 50,
      },
      customSnapshot
    );
    expect(below.freeShipping.status).toBe("threshold_not_met");
    expect(below.freeShipping.qualified).toBe(false);
    expect(below.freeShipping.amountRemainingUsd).toBe(25);
    expect(below.options.find((o) => o.id === "Standard")?.cost).toBe(6);

    const above = resolveShippingOptions(
      {
        destination: { countryCode: "US" },
        items: [{ sku: "UNKNOWN-SKU-1", quantity: 1 }],
        subtotalUsd: 80,
      },
      customSnapshot
    );
    expect(above.freeShipping.status).toBe("qualified");
    expect(above.freeShipping.qualified).toBe(true);
    expect(above.freeShipping.amountRemainingUsd).toBe(0);
    expect(above.options.find((o) => o.id === "Standard")?.cost).toBe(0);
  });

  test("falls back safely on unmapped/invalid country codes without returning $0 or NaN", () => {
    const snapshot = loadStaticFallbackSnapshot();
    const mugSku = findSkuByCodePrefix("1013998");

    const unmapped = resolveShippingOptions(
      { destination: { countryCode: "ZZ" }, items: [{ sku: mugSku, quantity: 1 }] },
      snapshot
    );

    expect(unmapped.destination.isCountryMapped).toBe(false);
    expect(unmapped.metadata.isFallback).toBe(true);
    expect(unmapped.options.find((o) => o.id === "Standard")).toBeUndefined();
    const exp = unmapped.options.find((o) => o.id === "Express");
    expect(exp).toBeDefined();
    expect(Number.isFinite(exp?.cost)).toBe(true);
    expect(exp!.cost).toBeGreaterThan(0);
  });

  test("validates external POPCustoms payloads and preserves active rates when sync fails", async () => {
    // 1. Reject malformed payload
    const bad = validatePopCustomsRateResponse({ data: [{ country_code: "INVALID", base_rate: -5 }] });
    expect(bad.ok).toBe(false);

    // 2. Seed cache first, then simulate failed live POPCustoms sync (HTTP 500)
    const initialSnap = await getActiveRateSnapshot();
    expect(initialSnap.rates.length).toBeGreaterThan(100);

    process.env.POPCUSTOMS_SHIPPING_API_URL = "https://mock.popcustoms.local/rates";
    const failingFetch = jest.fn(async () => new Response("Internal Error", { status: 500 })) as unknown as typeof fetch;

    const failResult = await syncShippingRates({
      source: "popcustoms",
      fetchImpl: failingFetch,
    });

    expect(failResult.ok).toBe(false);
    expect(failResult.status).toBe("DEGRADED");

    // Existing cached rates must remain intact
    const afterFailSnap = await getActiveRateSnapshot();
    expect(afterFailSnap.rateVersion).toBe(initialSnap.rateVersion);
    expect(afterFailSnap.rates.length).toBe(initialSnap.rates.length);
  });

  test("syncs via native POPCustoms login + shipping_fee/batch and skips unchanged remote timestamps", async () => {
    delete process.env.POPCUSTOMS_SHIPPING_API_URL;
    process.env.POPCUSTOMS_ACCOUNT = "merchant@example.com";
    process.env.POPCUSTOMS_PASSWORD = "secret";

    const mockFetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/abroad_quotes_update_time")) {
        return new Response(JSON.stringify({ data: { update_time: "2026-12-07 12:04:04" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (u.endsWith("/login")) {
        return new Response(JSON.stringify({ data: { token: "jwt-test-token" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (u.endsWith("/shipping_fee/batch")) {
        const body = JSON.parse(String(init?.body || "{}")) as {
          batch?: Array<{ id: string; country_code: string; skus: Array<{ quantity: number }> }>;
        };
        const results = (body.batch ?? []).map((item) => {
          const qty = item.skus[0]?.quantity ?? 1;
          const isRow = item.country_code === "BR";
          const quotes = isRow
            ? [{ shipping_method: "express", shipping_fee: 86.7 + (qty - 1) * 10, delivery_time: "3-7 days" }]
            : [
                { shipping_method: "standard", shipping_fee: 0, delivery_time: "8-15 days" },
                { shipping_method: "express", shipping_fee: 30.2, delivery_time: "3-7 days" },
              ];
          return { id: item.id, quotes };
        });
        return new Response(JSON.stringify({ data: results }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const firstSync = await syncShippingRates({ source: "popcustoms", fetchImpl: mockFetch });
    expect(firstSync.ok).toBe(true);
    expect(firstSync.source).toBe("popcustoms_api");
    expect(firstSync.remoteUpdatedAt).toBe("2026-12-07 12:04:04");
    expect(firstSync.totalRules).toBeGreaterThan(100);

    // Second run with same remote update_time skips batch API calls
    const callsBeforeSecond = (mockFetch as unknown as jest.Mock).mock.calls.length;
    const secondSync = await syncShippingRates({ source: "popcustoms", fetchImpl: mockFetch });
    expect(secondSync.ok).toBe(true);
    expect(secondSync.skippedUnchanged).toBe(true);
    const callsAfterSecond = (mockFetch as unknown as jest.Mock).mock.calls.length;
    expect(callsAfterSecond - callsBeforeSecond).toBe(1); // Only abroad_quotes_update_time checked
  });

  test("supports credential-free self-evolving sync via POPCustoms abroad_quotes/v2 XLSX", async () => {
    delete process.env.POPCUSTOMS_SHIPPING_API_URL;
    delete process.env.POPCUSTOMS_ACCOUNT;
    delete process.env.POPCUSTOMS_PASSWORD;

    const fs = await import("fs");
    const path = await import("path");
    const { deflateRawSync } = await import("zlib");

    // Build a minimal valid ZIP containing xl/worksheets/sheet1.xml with real POPCustoms rows
    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row><c t="inlineStr"><is><t>manufacturer: pop</t></is></c></row>
<row><c t="inlineStr"><is><t>shipping zone: United States</t></is></c><c t="inlineStr"><is><t>countries: US</t></is></c></row>
<row><c t="inlineStr"><is><t>shipping zone: Europe</t></is></c><c t="inlineStr"><is><t>countries: GB,ES,DE,FR,IT</t></is></c></row>
<row><c t="inlineStr"><is><t>shipping zone: Rest Of World</t></is></c><c t="inlineStr"><is><t>countries: BR</t></is></c></row>
<row><c t="inlineStr"><is><t>product code</t></is></c></row>
<row><c t="inlineStr"><is><t>GLD_C5-W</t></is></c><c t="inlineStr"><is><t>Women Tee</t></is></c><c t="inlineStr"><is><t>pop</t></is></c><c t="inlineStr"><is><t>United States</t></is></c><c t="inlineStr"><is><t>standard</t></is></c><c><v>0.00</v></c><c><v>0.00</v></c><c t="inlineStr"><is><t>express</t></is></c><c><v>20.70</v></c><c><v>0.00</v></c></row>
<row><c t="inlineStr"><is><t>Europe</t></is></c><c t="inlineStr"><is><t>standard</t></is></c><c><v>0.00</v></c><c><v>0.00</v></c><c t="inlineStr"><is><t>express</t></is></c><c><v>30.20</v></c><c><v>0.00</v></c></row>
<row><c t="inlineStr"><is><t>Rest Of World</t></is></c><c t="inlineStr"><is><t>standard</t></is></c><c><v>0.00</v></c><c><v>0.00</v></c><c t="inlineStr"><is><t>express</t></is></c><c><v>86.70</v></c><c><v>0.00</v></c></row>
</sheetData></worksheet>`;

    const nameBuf = Buffer.from("xl/worksheets/sheet1.xml", "utf8");
    const xmlBuf = Buffer.from(sheetXml, "utf8");
    const compBuf = deflateRawSync(xmlBuf);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(xmlBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(localHeader, 30);

    const centralOffset = localHeader.length + compBuf.length;
    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(xmlBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(0, 42);
    nameBuf.copy(centralHeader, 46);

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(centralHeader.length, 12);
    eocd.writeUInt32LE(centralOffset, 16);

    const zipBuffer = Buffer.concat([localHeader, compBuf, centralHeader, eocd]);
    expect(fs.existsSync(path.join(process.cwd(), "src/lib/shipping/xlsx-parser.ts"))).toBe(true);

    const mockFetch = jest.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/abroad_quotes_update_time")) {
        return new Response(JSON.stringify({ data: { update_time: "2026-12-16 21:00:00" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (u.endsWith("/abroad_quotes/v2")) {
        return new Response(zipBuffer, {
          status: 200,
          headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await syncShippingRates({ source: "auto", fetchImpl: mockFetch });
    expect(result.ok).toBe(true);
    expect(result.source).toBe("popcustoms_api");
    expect(result.remoteUpdatedAt).toBe("2026-12-16 21:00:00");
    expect(result.totalRules).toBeGreaterThan(100);
  });

  test("enforces auth on /api/shipping/sync and exposes health & summary endpoints", async () => {
    // Fail closed when secrets are missing
    delete process.env.CRON_SECRET;
    delete process.env.ADMIN_API_SECRET;
    const unconfiguredRes = await syncPost(
      new Request("http://localhost/api/shipping/sync", { method: "POST" })
    );
    expect(unconfiguredRes.status).toBe(503);

    // Reject wrong secret
    process.env.CRON_SECRET = "super-secret-cron";
    const unauthorizedRes = await syncPost(
      new Request("http://localhost/api/shipping/sync", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret" },
      })
    );
    expect(unauthorizedRes.status).toBe(401);

    // Allow valid secret with seed dryRun
    const authorizedRes = await syncPost(
      new Request("http://localhost/api/shipping/sync", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-cron" },
        body: JSON.stringify({ source: "seed", dryRun: true }),
      })
    );
    expect(authorizedRes.status).toBe(200);
    const syncJson = await authorizedRes.json();
    expect(syncJson.ok).toBe(true);
    expect(syncJson.totalRules).toBeGreaterThan(100);

    // Health and Summary GET/POST
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);

    const summaryRes = await shippingGet(new Request("http://localhost/api/shipping?country=US"));
    expect(summaryRes.status).toBe(200);
    const summaryJson = await summaryRes.json();
    expect(summaryJson.summary.freeStandardShipping).toBe(true);

    const mugSku = findSkuByCodePrefix("1013998");
    const quoteRes = await shippingPost(
      new Request("http://localhost/api/shipping", {
        method: "POST",
        body: JSON.stringify({ cart: [{ sku: mugSku, quantity: 1 }], country_code: "DE" }),
      })
    );
    expect(quoteRes.status).toBe(200);
    const quoteJson = await quoteRes.json();
    expect(quoteJson.freeShipping.qualified).toBe(true);
  });

  test("computes checkout shipping server-side and ignores client-tampered prices", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_mock_key";
    const mugSku = findSkuByCodePrefix("1013998"); // $34.00 mug, GC1211

    // Request Standard for BR (Rest Of World where Standard is unavailable) + attempt fake shippingCost
    const res = await checkoutPost(
      new Request("http://localhost/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cart: [{ sku: mugSku, quantity: 1 }],
          shippingMethod: "Standard",
          shippingCost: 0, // tampered client field must be ignored
          shipping: {
            name: "Ada Lovelace",
            email: "ada@example.com",
            address: "100 Main St",
            city: "Sao Paulo",
            state: "SP",
            country_code: "BR",
            zip_code: "01000-000",
            phone_number: "+5511999999999",
          },
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    // BR Express for GC1211 is $89.26; product is $34.00 => total = $123.26 (12326 cents)
    expect(json.shippingMethod).toBe("Express");
    expect(json.shippingCost).toBe(89.26);
    expect(mockPaymentIntentsCreate).toHaveBeenCalledTimes(1);
    const stripeArgs = mockPaymentIntentsCreate.mock.calls[0][0] as { amount: number };
    expect(stripeArgs.amount).toBe(12326);
  });
});
