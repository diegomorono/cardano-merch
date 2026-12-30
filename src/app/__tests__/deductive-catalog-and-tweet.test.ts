/**
 * @jest-environment node
 */

/**
 * Pseudo-code Logical Map:
 * 1. Validate backward-compatible ProductCreativeBrief schema extensions across productsCatalog.
 * 2. Test GET /api/products default full catalog return and ?category= / ?id= query filtering.
 * 3. Test POST /api/post-tweet fail-closed configuration check (503 when ADMIN_API_SECRET missing)
 *    and unauthorized rejection (401 when bearer secret mismatches).
 * 4. Test POST /api/post-tweet guardrails (422 on customer PII email, banned AI-slop phrase, or >280 weighted chars).
 * 5. Test POST /api/post-tweet dryRun: true preview composing clean copy and canonical product URL.
 */

import { GET as getProducts } from "../api/products/route";
import { POST as postTweet } from "../api/post-tweet/route";
import { productsCatalog, ProductCreativeBrief } from "@/lib/catalog";

describe("Deductive Catalog Schema & X Distribution API", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.ADMIN_API_SECRET;
    delete process.env.X_API_KEY;
    delete process.env.X_API_SECRET;
    delete process.env.X_ACCESS_TOKEN;
    delete process.env.X_ACCESS_SECRET;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test("1. ProductCreativeBrief optional interface aligns cleanly with productsCatalog", () => {
    const sampleBrief: ProductCreativeBrief = {
      collection: "Protocol Defiance",
      visualStyle: "Bold Vector Geometry",
      loreAnchor: "Shelley Zero-Slashing Liquid Staking",
      storyHook: "An armored phoenix breaking unlocked shackles to celebrate yield without lockups.",
      artDirection: "Bold Vector Geometry: solid opaque crimson, gold, cobalt heraldic explosion",
      emotionalAxis: "contrarian-edge",
      placementZone: "back-statement",
      wearabilityContext: "Heavyweight black streetwear hoodie engineered for instant 3-meter rear impact.",
      socialHeadline: "Your stake stays liquid. No lockups, no validator slashing, pressed on 285 GSM cotton.",
    };

    expect(sampleBrief.emotionalAxis).toBe("contrarian-edge");
    expect(sampleBrief.visualStyle).toBe("Bold Vector Geometry");
    expect(sampleBrief.loreAnchor).toBe("Shelley Zero-Slashing Liquid Staking");
    expect(productsCatalog.length).toBeGreaterThanOrEqual(18);
    expect(productsCatalog[0].variants.length).toBeGreaterThan(0);

    const retro: ProductCreativeBrief = {
      visualStyle: "Dithered Retro-Futurism",
      loreAnchor: "Basho Mithril Light Client Proofs",
      emotionalAxis: "intellectual-craft",
    };
    expect(retro.visualStyle).toBe("Dithered Retro-Futurism");

    const comic: ProductCreativeBrief = {
      visualStyle: "High-Contrast Comic Ink",
      loreAnchor: "Snek Community Folklore",
      emotionalAxis: "cultural-wit",
    };
    expect(comic.visualStyle).toBe("High-Contrast Comic Ink");

    const boldAxis: ProductCreativeBrief = {
      emotionalAxis: "bold-statement",
    };
    expect(boldAxis.emotionalAxis).toBe("bold-statement");
    expect(productsCatalog.length).toBeGreaterThanOrEqual(18);
    expect(productsCatalog[0].variants.length).toBeGreaterThan(0);
  });

  test("2. GET /api/products supports default array response and query filters", async () => {
    const fullRes = await getProducts();
    expect(fullRes.status).toBe(200);
    const fullJson = (await fullRes.json()) as typeof productsCatalog;
    expect(fullJson.length).toBe(productsCatalog.length);

    const clothingRes = await getProducts(
      new Request("http://localhost:3000/api/products?category=clothing")
    );
    const clothingJson = (await clothingRes.json()) as typeof productsCatalog;
    expect(clothingJson.length).toBeGreaterThan(0);
    expect(clothingJson.every((p) => p.category === "clothing")).toBe(true);

    const byIdRes = await getProducts(
      new Request("http://localhost:3000/api/products?id=pc-967738-wyoming-bison-stencil")
    );
    const byIdJson = (await byIdRes.json()) as typeof productsCatalog;
    expect(byIdJson).toHaveLength(1);
    expect(byIdJson[0].id).toBe("pc-967738-wyoming-bison-stencil");
  });

  test("3. POST /api/post-tweet fails closed when secret is missing or mismatched", async () => {
    const unconfiguredRes = await postTweet(
      new Request("http://localhost:3000/api/post-tweet", {
        method: "POST",
        body: JSON.stringify({ productId: "pc-967738-wyoming-bison-stencil", dryRun: true }),
      })
    );
    expect(unconfiguredRes.status).toBe(503);

    process.env.ADMIN_API_SECRET = "test-secret-123";
    const unauthorizedRes = await postTweet(
      new Request("http://localhost:3000/api/post-tweet", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret" },
        body: JSON.stringify({ productId: "pc-967738-wyoming-bison-stencil", dryRun: true }),
      })
    );
    expect(unauthorizedRes.status).toBe(401);
  });

  test("4. POST /api/post-tweet enforces PII, anti-slop, and 280-char guardrails", async () => {
    process.env.ADMIN_API_SECRET = "test-secret-123";

    const piiRes = await postTweet(
      new Request("http://localhost:3000/api/post-tweet", {
        method: "POST",
        headers: { Authorization: "Bearer test-secret-123" },
        body: JSON.stringify({
          customText: "Order shipped to buyer@example.com today",
          dryRun: true,
        }),
      })
    );
    expect(piiRes.status).toBe(422);

    const slopRes = await postTweet(
      new Request("http://localhost:3000/api/post-tweet", {
        method: "POST",
        headers: { Authorization: "Bearer test-secret-123" },
        body: JSON.stringify({
          customText: "Secure your place in ledger history before the block time runs out.",
          dryRun: true,
        }),
      })
    );
    expect(slopRes.status).toBe(422);

    const longRes = await postTweet(
      new Request("http://localhost:3000/api/post-tweet", {
        method: "POST",
        headers: { Authorization: "Bearer test-secret-123" },
        body: JSON.stringify({
          customText: "a".repeat(285),
          includeUrl: false,
          dryRun: true,
        }),
      })
    );
    expect(longRes.status).toBe(422);
  });

  test("5. POST /api/post-tweet dryRun composes clean post with canonical product URL", async () => {
    process.env.ADMIN_API_SECRET = "test-secret-123";

    const res = await postTweet(
      new Request("http://localhost:3000/api/post-tweet", {
        method: "POST",
        headers: { Authorization: "Bearer test-secret-123" },
        body: JSON.stringify({
          productId: "pc-967738-wyoming-bison-stencil",
          customText: "Wyoming Bison heavyweight tee built for 100% genesis uptime.",
          dryRun: true,
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      dryRun: boolean;
      text: string;
      weightedLength: number;
      productId: string;
    };
    expect(data.ok).toBe(true);
    expect(data.dryRun).toBe(true);
    expect(data.productId).toBe("pc-967738-wyoming-bison-stencil");
    expect(data.text).toContain("https://cardano-merch.vercel.app/productos/pc-967738-wyoming-bison-stencil");
    expect(data.weightedLength).toBeLessThanOrEqual(280);
  });
});
