/**
 * Pseudo-code Logical Map:
 * 1. Enforce server-only authorization using ADMIN_API_SECRET (fail-closed 503 if unconfigured, 401 on mismatch).
 * 2. Parse and validate JSON payload ({ productId?, sku?, customText?, dryRun?, includeUrl? }).
 * 3. Resolve matching Product from productsCatalog when productId or sku is provided.
 * 4. Compose tweet copy from customText or product.creativeBrief.socialHeadline / product summary + canonical URL.
 * 5. Run anti-slop, PII exclusion (email regex), and X weighted character length (<= 280) validation gates.
 * 6. If dryRun === true, return preview payload without network dispatch.
 * 7. Otherwise verify X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET, sign OAuth 1.0a HMAC-SHA1 header
 *    via Web Crypto API (crypto.subtle), POST to https://api.twitter.com/2/tweets, and return result.
 */

import { NextResponse } from "next/server";
import { productsCatalog, Product } from "@/lib/catalog";

interface PostTweetRequestBody {
  productId?: string;
  sku?: string;
  customText?: string;
  dryRun?: boolean;
  includeUrl?: boolean;
}

const DEFAULT_BASE_URL = "https://cardano-merch.vercel.app";
const X_TWEETS_ENDPOINT = "https://api.twitter.com/2/tweets";
const X_URL_WEIGHTED_LENGTH = 23;

const BANNED_SLOP_PATTERNS: readonly RegExp[] = [
  /physical cryptographic monuments/i,
  /before the block time runs out/i,
  /\b(delve|tapestry|testament|beacon|game-changer|unleash)\b/i,
];

const EMAIL_PII_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function resolveProduct(productId?: string, sku?: string): Product | undefined {
  if (productId) {
    const cleanId = productId.trim().toLowerCase();
    const byId = productsCatalog.find(
      (p) =>
        p.id.toLowerCase() === cleanId ||
        (p.popcustomsId?.toLowerCase() ?? "") === cleanId
    );
    if (byId) return byId;
  }

  if (sku) {
    const cleanSku = sku.trim().toLowerCase();
    return productsCatalog.find((p) =>
      p.variants.some((v) => v.sku.toLowerCase() === cleanSku)
    );
  }

  return undefined;
}

function computeWeightedTweetLength(text: string): number {
  const urlRegex = /https?:\/\/[^\s]+/gi;
  let weighted = text.length;
  const matches = text.match(urlRegex) ?? [];
  for (const url of matches) {
    weighted = weighted - url.length + X_URL_WEIGHTED_LENGTH;
  }
  return weighted;
}

function buildTweetText(
  product: Product | undefined,
  customText: string | undefined,
  includeUrl: boolean
): string {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const productUrl = product ? `${baseUrl}/productos/${product.id}` : "";

  const rawBody = (
    customText?.trim() ||
    product?.creativeBrief?.socialHeadline?.trim() ||
    (product ? `${product.title}. ${product.fabricSpec}.` : "")
  ).trim();

  if (!rawBody) return "";
  if (!includeUrl || !productUrl || rawBody.includes(productUrl)) {
    return rawBody;
  }

  return `${rawBody}\n\n${productUrl}`;
}

function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signHmacSha1Base64(key: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  const binary = Array.from(new Uint8Array(signature), (b) => String.fromCharCode(b)).join("");
  return btoa(binary);
}

async function buildOAuth1Header(
  method: string,
  url: string,
  consumerKey: string,
  consumerSecret: string,
  accessToken: string,
  accessSecret: string
): Promise<string> {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: generateNonce(),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: accessToken,
    oauth_version: "1.0",
  };

  const sortedParams = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join("&");

  const signatureBase = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(sortedParams),
  ].join("&");

  const signingKey = `${percentEncode(consumerSecret)}&${percentEncode(accessSecret)}`;
  oauthParams.oauth_signature = await signHmacSha1Base64(signingKey, signatureBase);

  const headerParts = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(oauthParams[k])}"`)
    .join(", ");

  return `OAuth ${headerParts}`;
}

export async function POST(req: Request) {
  const adminSecret = (process.env.ADMIN_API_SECRET || "").trim();
  if (!adminSecret) {
    return NextResponse.json(
      { message: "CONFIGURATION ERROR: ADMIN_API_SECRET is not configured." },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerSecret = (req.headers.get("x-admin-secret") || "").trim();
  const suppliedSecret = bearerToken || headerSecret;

  if (!suppliedSecret || !constantTimeEquals(suppliedSecret, adminSecret)) {
    return NextResponse.json({ message: "UNAUTHORIZED: Invalid admin credentials." }, { status: 401 });
  }

  let body: PostTweetRequestBody;
  try {
    body = (await req.json()) as PostTweetRequestBody;
  } catch {
    return NextResponse.json({ message: "VALIDATION ERROR: Invalid JSON body." }, { status: 400 });
  }

  const product = resolveProduct(body.productId, body.sku);
  if ((body.productId || body.sku) && !product) {
    return NextResponse.json(
      { message: "NOT FOUND: Referenced productId or sku does not exist in catalog." },
      { status: 404 }
    );
  }

  const includeUrl = body.includeUrl !== false;
  const tweetText = buildTweetText(product, body.customText, includeUrl);

  if (!tweetText) {
    return NextResponse.json(
      { message: "VALIDATION ERROR: Provide customText or a valid productId/sku." },
      { status: 400 }
    );
  }

  if (EMAIL_PII_PATTERN.test(tweetText)) {
    return NextResponse.json(
      { message: "PRIVACY GUARDRAIL: Customer PII/email patterns are prohibited in social posts." },
      { status: 422 }
    );
  }

  for (const slopPattern of BANNED_SLOP_PATTERNS) {
    if (slopPattern.test(tweetText)) {
      return NextResponse.json(
        { message: "BRAND VOICE GUARDRAIL: Tweet text contains banned AI-slop boilerplate." },
        { status: 422 }
      );
    }
  }

  const weightedLength = computeWeightedTweetLength(tweetText);
  if (weightedLength > 280) {
    return NextResponse.json(
      {
        message: `VALIDATION ERROR: Weighted tweet length (${weightedLength}) exceeds 280 characters.`,
        weightedLength,
      },
      { status: 422 }
    );
  }

  if (body.dryRun === true) {
    return NextResponse.json(
      {
        ok: true,
        dryRun: true,
        text: tweetText,
        weightedLength,
        productId: product?.id ?? null,
      },
      { status: 200 }
    );
  }

  const consumerKey = (process.env.X_API_KEY || "").trim();
  const consumerSecret = (process.env.X_API_SECRET || "").trim();
  const accessToken = (process.env.X_ACCESS_TOKEN || "").trim();
  const accessSecret = (process.env.X_ACCESS_SECRET || "").trim();

  if (!consumerKey || !consumerSecret || !accessToken || !accessSecret) {
    return NextResponse.json(
      { message: "CONFIGURATION ERROR: X API v2 OAuth credentials are missing." },
      { status: 503 }
    );
  }

  try {
    const authorization = await buildOAuth1Header(
      "POST",
      X_TWEETS_ENDPOINT,
      consumerKey,
      consumerSecret,
      accessToken,
      accessSecret
    );

    const xRes = await fetch(X_TWEETS_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: tweetText }),
    });

    const responseData = (await xRes.json()) as Record<string, unknown>;
    if (!xRes.ok) {
      console.error("[X API v2 Dispatch Failed]:", responseData);
      return NextResponse.json(
        { message: "X API v2 rejected tweet payload.", details: responseData },
        { status: xRes.status }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        dryRun: false,
        text: tweetText,
        weightedLength,
        productId: product?.id ?? null,
        tweet: responseData,
      },
      { status: 201 }
    );
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Failed to publish tweet";
    console.error("[Post Tweet Error]:", error);
    return NextResponse.json({ message: errMsg }, { status: 500 });
  }
}
