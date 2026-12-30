/**
 * Pseudo-code Logical Map:
 * 1. Import NextResponse, productsCatalog, resolveShippingQuote, and submitOrderToPopCustoms.
 * 2. Validate cart SKUs and quantities against productsCatalog (server-side).
 * 3. Re-compute shipping option and cost server-side via resolveShippingQuote().
 * 4. If POPCUSTOMS_TEST_MODE === "true", log mock payload with server-verified shippingMethod and return mock success.
 * 5. Otherwise dispatch to submitOrderToPopCustoms with server-verified shippingMethod.
 */

import { NextResponse } from "next/server";
import Stripe from "stripe";
import { productsCatalog } from "@/lib/catalog";
import { submitOrderToPopCustoms, CartItem, ShippingData } from "@/lib/popcustoms";
import { resolveShippingQuote } from "@/lib/shipping";

interface OrdersRequestBody {
  cart?: CartItem[];
  shipping?: ShippingData;
  shippingMethod?: "Standard" | "Express";
  paymentIntentId?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as OrdersRequestBody;
    const cart = body.cart || [];
    const shipping = body.shipping;
    const requestedMethod = body.shippingMethod === "Express" ? "Express" : "Standard";
    const orderNumber = `ADA-${Date.now()}`;

    if (!shipping) {
      return NextResponse.json(
        { message: "VALIDATION ERROR: Shipping data is missing." },
        { status: 400 }
      );
    }

    if (!cart.length) {
      return NextResponse.json(
        { message: "VALIDATION ERROR: Cart is empty." },
        { status: 400 }
      );
    }

    // Fail-closed payment verification: require a succeeded Stripe PaymentIntent
    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { message: "STRIPE CONFIGURATION ERROR: Secret key is missing." },
        { status: 500 }
      );
    }
    if (!body.paymentIntentId || !body.paymentIntentId.startsWith("pi_")) {
      return NextResponse.json(
        { message: "UNAUTHORIZED: Verified Stripe paymentIntentId is required." },
        { status: 402 }
      );
    }
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const intent = await stripe.paymentIntents.retrieve(body.paymentIntentId);
    if (intent.status !== "succeeded") {
      return NextResponse.json(
        { message: `PAYMENT REQUIRED: PaymentIntent status is '${intent.status}'.` },
        { status: 402 }
      );
    }

    let subtotalUsd = 0;
    for (const item of cart) {
      const qty = Math.floor(Number(item.quantity || 0));
      if (!Number.isFinite(qty) || qty <= 0) {
        return NextResponse.json(
          { message: `VALIDATION ERROR: Invalid quantity for SKU ${item.sku}.` },
          { status: 400 }
        );
      }

      const variant = productsCatalog
        .flatMap((p) => p.variants)
        .find((v) => v.sku === item.sku);

      if (!variant) {
        return NextResponse.json(
          { message: `VALIDATION ERROR: SKU ${item.sku} not found in catalog.` },
          { status: 400 }
        );
      }
      subtotalUsd += variant.recommendPrice * qty;
    }

    const quote = await resolveShippingQuote({
      destination: {
        countryCode: shipping.country_code || "US",
        regionCode: shipping.state,
      },
      items: cart,
      subtotalUsd,
    });

    const chosenOption =
      quote.options.find((opt) => opt.id === requestedMethod) ?? quote.options[0];
    const resolvedMethod = chosenOption ? chosenOption.id : "Express";

    // Check if POPCustoms test mode is enabled
    if (process.env.POPCUSTOMS_TEST_MODE === "true") {
      const cleanLineItems = cart.map((item) => ({
        sku: (item.sku || "").trim(),
        quantity: Number(item.quantity || 1),
      }));

      const popCustomsPayload = {
        order_number: orderNumber,
        line_items: cleanLineItems,
        shipping_method: resolvedMethod,
        shipping_address: {
          name: (shipping.name || "").trim(),
          address: (shipping.address || "").trim(),
          phone_number: (shipping.phone_number || "").replace(/[^\d+]/g, ""),
          city: (shipping.city || "").trim(),
          state: (shipping.state || "").trim(),
          country_code: (shipping.country_code || "US").toUpperCase().trim(),
          zip_code: (shipping.zip_code || "").trim(),
          email: (shipping.email || "").trim(),
        },
      };

      console.log("[POPCustoms Mock Request Payload]:", JSON.stringify(popCustomsPayload, null, 2));

      return NextResponse.json(
        {
          success: true,
          order_number: orderNumber,
          tracking_number: "TEST-TRK-9999",
          shippingMethod: resolvedMethod,
          shippingCost: chosenOption ? chosenOption.cost : 0,
          message: "MOCK FULFILLMENT SUCCESSFUL (TEST MODE)",
        },
        { status: 200 }
      );
    }

    const result = await submitOrderToPopCustoms(cart, shipping, orderNumber, resolvedMethod);

    return NextResponse.json(
      {
        success: true,
        order_number: orderNumber,
        shippingMethod: resolvedMethod,
        shippingCost: chosenOption ? chosenOption.cost : 0,
        gatewayData: result,
      },
      { status: 200 }
    );
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : "Internal Processing Failure";
    console.error("[Orders Route Fatal Error]:", error);
    return NextResponse.json(
      { message: errorMsg },
      { status: 500 }
    );
  }
}