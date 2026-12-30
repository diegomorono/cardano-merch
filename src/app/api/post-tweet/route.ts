/**
 * Pseudo-code Logical Map:
 * 1. Enforce server-only authorization using ADMIN_API_SECRET (fail-closed 503 if unconfigured, 401 on mismatch).
 * 2. Parse and validate JSON payload ({ productId?, sku?, customText?, dryRun?, includeUrl? }).
 * 3. Resolve matching Product from productsCatalog when productId or sku is provided.
 * 4. Compose tweet copy from customText or product.creativeBrief.socialHeadline / product summary + canonical URL.
 * 5. Run anti-slop, PII exclusion (email regex), and X weighted character length (<= 280) validation gates.
 * 6. If dryRun === true, return preview payload without network dispatch.
 * 7. Otherwise authenticate with X OAuth 2.0 User Context (X_OAUTH2_ACCESS_TOKEN + optional auto-refresh via
 *    X_OAUTH2_REFRESH_TOKEN/X_CLIENT_ID/X_CLIENT_SECRET), or fallback to legacy OAuth 1.0a if configured,
 *    upload optional image/video media via X API v2 (/2/media/upload/*), and POST to https://api.x.com/2/tweets.
 */

import { NextResponse } from "next/server";
import { productsCatalog, Product } from "@/lib/catalog";

interface PostTweetRequestBody {
  productId?: string;
  sku?: string;
  customText?: string;
  dryRun?: boolean;
  includeUrl?: boolean;
  mediaBase64?: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
}

const DEFAULT_BASE_URL = "https://cardano-merch.vercel.app";
const X_TWEETS_ENDPOINT = "https://api.x.com/2/tweets";
const X_OAUTH2_TOKEN_ENDPOINT = "https://api.x.com/2/oauth2/token";
const X_V2_MEDIA_UPLOAD_ENDPOINT = "https://api.x.com/2/media/upload";
const X_MEDIA_UPLOAD_ENDPOINT = "https://upload.twitter.com/1.1/media/upload.json";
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

async function refreshOAuth2AccessToken(): Promise<string | null> {
  const clientId = (process.env.X_CLIENT_ID || "").trim();
  const clientSecret = (process.env.X_CLIENT_SECRET || "").trim();
  const refreshToken = (process.env.X_OAUTH2_REFRESH_TOKEN || "").trim();
  if (!clientId || !clientSecret || !refreshToken) return null;

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  const res = await fetch(X_OAUTH2_TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; refresh_token?: string };
  if (data.access_token) {
    process.env.X_OAUTH2_ACCESS_TOKEN = data.access_token;
  }
  if (data.refresh_token) {
    process.env.X_OAUTH2_REFRESH_TOKEN = data.refresh_token;
  }
  return data.access_token ?? null;
}

async function uploadMediaV2WithOAuth2(
  mediaBuffer: Buffer,
  mediaType: "image/png" | "image/jpeg" | "video/mp4",
  mediaCategory: "tweet_image" | "tweet_video",
  bearerToken: string
): Promise<string> {
  // 1. Initialize
  const initRes = await fetch(`${X_V2_MEDIA_UPLOAD_ENDPOINT}/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      total_bytes: mediaBuffer.byteLength,
      media_type: mediaType,
      media_category: mediaCategory,
    }),
  });
  const initJson = (await initRes.json()) as { data?: { id?: string }; id?: string; media_id_string?: string };
  const mediaId = initJson.data?.id || initJson.id || initJson.media_id_string;
  if (!initRes.ok || !mediaId) {
    throw new Error(`X v2 Media Initialize failed (${initRes.status}): ${JSON.stringify(initJson)}`);
  }

  // 2. Append in <=4MB binary chunks
  const chunkSize = 4 * 1024 * 1024;
  let segmentIndex = 0;
  for (let offset = 0; offset < mediaBuffer.byteLength; offset += chunkSize) {
    const chunk = mediaBuffer.subarray(offset, Math.min(offset + chunkSize, mediaBuffer.byteLength));
    const appendForm = new FormData();
    appendForm.append("media", new Blob([new Uint8Array(chunk)], { type: mediaType }), "media");
    appendForm.append("segment_index", String(segmentIndex));

    const appendRes = await fetch(`${X_V2_MEDIA_UPLOAD_ENDPOINT}/${encodeURIComponent(mediaId)}/append`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearerToken}` },
      body: appendForm,
    });
    if (!appendRes.ok) {
      const errText = await appendRes.text();
      throw new Error(`X v2 Media Append failed at segment ${segmentIndex} (${appendRes.status}): ${errText}`);
    }
    segmentIndex++;
  }

  // 3. Finalize
  const finRes = await fetch(`${X_V2_MEDIA_UPLOAD_ENDPOINT}/${encodeURIComponent(mediaId)}/finalize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
    },
  });
  const finJson = (await finRes.json()) as {
    data?: { processing_info?: { state: string; check_after_secs?: number } };
    processing_info?: { state: string; check_after_secs?: number };
  };
  if (!finRes.ok) {
    throw new Error(`X v2 Media Finalize failed (${finRes.status}): ${JSON.stringify(finJson)}`);
  }

  // 4. Poll status for video processing
  let proc = finJson.data?.processing_info || finJson.processing_info;
  let attempts = 0;
  while (proc && (proc.state === "pending" || proc.state === "in_progress") && attempts < 12) {
    const waitMs = Math.min((proc.check_after_secs ?? 2) * 1000, 5000);
    await new Promise((r) => setTimeout(r, waitMs));
    const statusRes = await fetch(
      `${X_V2_MEDIA_UPLOAD_ENDPOINT}?command=STATUS&media_id=${encodeURIComponent(mediaId)}`,
      { headers: { Authorization: `Bearer ${bearerToken}` } }
    );
    const statusJson = (await statusRes.json()) as {
      data?: { processing_info?: { state: string; check_after_secs?: number } };
      processing_info?: { state: string; check_after_secs?: number };
    };
    proc = statusJson.data?.processing_info || statusJson.processing_info;
    attempts++;
  }

  if (proc?.state === "failed") {
    throw new Error(`X v2 Video processing failed: ${JSON.stringify(proc)}`);
  }

  return mediaId;
}

async function uploadVideoChunkedToX(
  videoBuffer: Buffer,
  consumerKey: string,
  consumerSecret: string,
  accessToken: string,
  accessSecret: string
): Promise<string> {
  // 1. INIT
  const initAuth = await buildOAuth1Header("POST", X_MEDIA_UPLOAD_ENDPOINT, consumerKey, consumerSecret, accessToken, accessSecret);
  const initForm = new FormData();
  initForm.append("command", "INIT");
  initForm.append("total_bytes", String(videoBuffer.byteLength));
  initForm.append("media_type", "video/mp4");
  initForm.append("media_category", "tweet_video");

  const initRes = await fetch(X_MEDIA_UPLOAD_ENDPOINT, {
    method: "POST",
    headers: { Authorization: initAuth },
    body: initForm,
  });
  const initData = (await initRes.json()) as { media_id_string?: string };
  if (!initRes.ok || !initData.media_id_string) {
    throw new Error(`X Video INIT failed (${initRes.status}): ${JSON.stringify(initData)}`);
  }
  const mediaId = initData.media_id_string;

  // 2. APPEND (4MB chunks)
  const chunkSize = 4 * 1024 * 1024;
  let segmentIndex = 0;
  for (let offset = 0; offset < videoBuffer.byteLength; offset += chunkSize) {
    const chunk = videoBuffer.subarray(offset, Math.min(offset + chunkSize, videoBuffer.byteLength));
    const appendAuth = await buildOAuth1Header("POST", X_MEDIA_UPLOAD_ENDPOINT, consumerKey, consumerSecret, accessToken, accessSecret);
    const appendForm = new FormData();
    appendForm.append("command", "APPEND");
    appendForm.append("media_id", mediaId);
    appendForm.append("segment_index", String(segmentIndex));
    appendForm.append("media_data", chunk.toString("base64"));

    const appendRes = await fetch(X_MEDIA_UPLOAD_ENDPOINT, {
      method: "POST",
      headers: { Authorization: appendAuth },
      body: appendForm,
    });
    if (!appendRes.ok) {
      throw new Error(`X Video APPEND failed at segment ${segmentIndex} (${appendRes.status})`);
    }
    segmentIndex++;
  }

  // 3. FINALIZE
  const finAuth = await buildOAuth1Header("POST", X_MEDIA_UPLOAD_ENDPOINT, consumerKey, consumerSecret, accessToken, accessSecret);
  const finForm = new FormData();
  finForm.append("command", "FINALIZE");
  finForm.append("media_id", mediaId);

  const finRes = await fetch(X_MEDIA_UPLOAD_ENDPOINT, {
    method: "POST",
    headers: { Authorization: finAuth },
    body: finForm,
  });
  const finData = (await finRes.json()) as { processing_info?: { state: string; check_after_secs?: number } };
  if (!finRes.ok) {
    throw new Error(`X Video FINALIZE failed (${finRes.status}): ${JSON.stringify(finData)}`);
  }

  // 4. STATUS polling if async processing
  let proc = finData.processing_info;
  let attempts = 0;
  while (proc && (proc.state === "pending" || proc.state === "in_progress") && attempts < 10) {
    const waitMs = Math.min((proc.check_after_secs ?? 2) * 1000, 5000);
    await new Promise((r) => setTimeout(r, waitMs));
    const statusUrl = `${X_MEDIA_UPLOAD_ENDPOINT}?command=STATUS&media_id=${encodeURIComponent(mediaId)}`;
    const statusAuth = await buildOAuth1Header("GET", statusUrl, consumerKey, consumerSecret, accessToken, accessSecret);
    const statusRes = await fetch(statusUrl, { headers: { Authorization: statusAuth } });
    const statusData = (await statusRes.json()) as { processing_info?: { state: string; check_after_secs?: number } };
    proc = statusData.processing_info;
    attempts++;
  }

  if (proc?.state === "failed") {
    throw new Error(`X Video processing failed: ${JSON.stringify(proc)}`);
  }

  return mediaId;
}

async function uploadMediaToX(
  mediaBase64: string,
  consumerKey: string,
  consumerSecret: string,
  accessToken: string,
  accessSecret: string
): Promise<string> {
  const cleanBase64 = mediaBase64.replace(/^data:image\/\w+;base64,/, "");
  const authorization = await buildOAuth1Header(
    "POST",
    X_MEDIA_UPLOAD_ENDPOINT,
    consumerKey,
    consumerSecret,
    accessToken,
    accessSecret
  );
  const form = new FormData();
  form.append("media_data", cleanBase64);

  const res = await fetch(X_MEDIA_UPLOAD_ENDPOINT, {
    method: "POST",
    headers: { Authorization: authorization },
    body: form,
  });
  const data = (await res.json()) as { media_id_string?: string; error?: string };
  if (!res.ok || !data.media_id_string) {
    throw new Error(`X Media Upload failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data.media_id_string;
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

  let oauth2Token = (process.env.X_OAUTH2_ACCESS_TOKEN || "").trim();
  const consumerKey = (process.env.X_API_KEY || "").trim();
  const consumerSecret = (process.env.X_API_SECRET || "").trim();
  const accessToken = (process.env.X_ACCESS_TOKEN || "").trim();
  const accessSecret = (process.env.X_ACCESS_SECRET || "").trim();

  const hasOAuth2 = Boolean(oauth2Token || (process.env.X_OAUTH2_REFRESH_TOKEN && process.env.X_CLIENT_ID));
  const hasOAuth1 = Boolean(consumerKey && consumerSecret && accessToken && accessSecret);

  if (!hasOAuth2 && !hasOAuth1) {
    return NextResponse.json(
      { message: "CONFIGURATION ERROR: X API v2 OAuth credentials are missing." },
      { status: 503 }
    );
  }

  try {
    let mediaId: string | undefined;
    const isVideo = body.mediaType === "video" || Boolean(body.mediaUrl?.toLowerCase().endsWith(".mp4"));
    let resolvedBase64 = body.mediaBase64?.trim();
    let videoBuffer: Buffer | undefined;

    if (!resolvedBase64 && body.mediaUrl?.trim()) {
      const mediaRes = await fetch(body.mediaUrl.trim());
      if (!mediaRes.ok) {
        return NextResponse.json(
          { message: `Failed to fetch mediaUrl (${mediaRes.status}).` },
          { status: 400 }
        );
      }
      const arrBuf = await mediaRes.arrayBuffer();
      videoBuffer = Buffer.from(arrBuf);
      if (!isVideo) {
        resolvedBase64 = videoBuffer.toString("base64");
      }
    } else if (resolvedBase64 && isVideo) {
      videoBuffer = Buffer.from(resolvedBase64.replace(/^data:video\/\w+;base64,/, ""), "base64");
    }

    if (hasOAuth2) {
      if (!oauth2Token) {
        oauth2Token = (await refreshOAuth2AccessToken()) || "";
      }

      if (isVideo && videoBuffer) {
        try {
          mediaId = await uploadMediaV2WithOAuth2(videoBuffer, "video/mp4", "tweet_video", oauth2Token);
        } catch (err) {
          const fresh = await refreshOAuth2AccessToken();
          if (!fresh) throw err;
          oauth2Token = fresh;
          mediaId = await uploadMediaV2WithOAuth2(videoBuffer, "video/mp4", "tweet_video", oauth2Token);
        }
      } else if (resolvedBase64) {
        const cleanB64 = resolvedBase64.replace(/^data:image\/\w+;base64,/, "");
        const imgBuf = Buffer.from(cleanB64, "base64");
        const imgMime = resolvedBase64.startsWith("data:image/jpeg") ? "image/jpeg" : "image/png";
        try {
          mediaId = await uploadMediaV2WithOAuth2(imgBuf, imgMime, "tweet_image", oauth2Token);
        } catch (err) {
          const fresh = await refreshOAuth2AccessToken();
          if (!fresh) throw err;
          oauth2Token = fresh;
          mediaId = await uploadMediaV2WithOAuth2(imgBuf, imgMime, "tweet_image", oauth2Token);
        }
      }
    } else {
      if (isVideo && videoBuffer) {
        mediaId = await uploadVideoChunkedToX(
          videoBuffer,
          consumerKey,
          consumerSecret,
          accessToken,
          accessSecret
        );
      } else if (resolvedBase64) {
        mediaId = await uploadMediaToX(
          resolvedBase64,
          consumerKey,
          consumerSecret,
          accessToken,
          accessSecret
        );
      }
    }

    const tweetPayload: { text: string; media?: { media_ids: string[] } } = {
      text: tweetText,
    };
    if (mediaId) {
      tweetPayload.media = { media_ids: [mediaId] };
    }

    let authorization = hasOAuth2
      ? `Bearer ${oauth2Token}`
      : await buildOAuth1Header("POST", X_TWEETS_ENDPOINT, consumerKey, consumerSecret, accessToken, accessSecret);

    let xRes = await fetch(X_TWEETS_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(tweetPayload),
    });

    if (hasOAuth2 && xRes.status === 401) {
      const fresh = await refreshOAuth2AccessToken();
      if (fresh) {
        oauth2Token = fresh;
        authorization = `Bearer ${oauth2Token}`;
        xRes = await fetch(X_TWEETS_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(tweetPayload),
        });
      }
    }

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
