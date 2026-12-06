/**
 * Pseudo-code Logical Map:
 * 1. Import NextResponse, Stripe, productsCatalog, and resolveShippingQuote from @/lib/shipping.
 * 2. Validate request body (cart, shipping, requested shippingMethod).
 * 3. Calculate productsAmount strictly server-side from productsCatalog.
 * 4. Resolve shipping options server-side via resolveShippingQuote({ destination, items, subtotalUsd }).
 *    - Match requestedMethod or fall back deterministically to the first available option (Standard -> Express).
 *    - Never trust client-supplied shipping prices.
 * 5. Compute grandTotal in integer cents and create Stripe PaymentIntent with server-verified metadata.
 */

import { NextResponse } from "next/server";
import Stripe from "stripe";
import { productsCatalog } from "@/lib/catalog";
import { resolveShippingQuote } from "@/lib/shipping";

interface CartItem {
  sku: string;
  quantity: number;
}

interface ShippingForm {
  name: string;
  email: string;
  address: string;
  city: string;
  state: string;
  country_code: string;
  zip_code: string;
  phone_number: string;
}

interface CheckoutRequestBody {
  cart?: CartItem[];
  shipping?: ShippingForm;
  shippingMethod?: "Standard" | "Express";
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CheckoutRequestBody;
    const cart = body.cart || [];
    const shipping = body.shipping;
    const requestedMethod = body.shippingMethod === "Express" ? "Express" : "Standard";

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { message: "STRIPE CONFIGURATION ERROR: Secret key is missing." },
        { status: 500 }
      );
    }

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

    if (!cart || !cart.length) {
      return NextResponse.json(
        { message: "VALIDATION ERROR: Cart is empty." },
        { status: 400 }
      );
    }

    // 1. Calculate total product catalog amount securely on the server
    let productsAmount = 0;
    for (const item of cart) {
      const qty = Math.floor(Number(item.quantity || 0));
      if (!Number.isFinite(qty) || qty <= 0) {
        return NextResponse.json(
          { message: `VALIDATION ERROR: Invalid quantity for SKU ${item.sku}.` },
          { status: 400 }
        );
      }

      const match = productsCatalog
        .map((p) => {
          const variant = p.variants.find((v) => v.sku === item.sku);
          if (variant) {
            return variant.recommendPrice;
          }
          return null;
        })
        .find((x) => x !== null);

      if (match === undefined || match === null) {
        return NextResponse.json(
          { message: `VALIDATION ERROR: SKU ${item.sku} not found in catalog.` },
          { status: 400 }
        );
      }
      productsAmount += match * qty;
    }

    // 2. Resolve shipping cost deterministically on the server
    let shippingCost = 0;
    let resolvedMethod: "Standard" | "Express" = requestedMethod;
    let rateVersion = "static";

    if (shipping && shipping.country_code) {
      const quote = await resolveShippingQuote({
        destination: {
          countryCode: shipping.country_code,
          regionCode: shipping.state,
        },
        items: cart,
        subtotalUsd: productsAmount,
      });

      const chosen =
        quote.options.find((opt) => opt.id === requestedMethod) ??
        quote.options[0];

      if (!chosen) {
        return NextResponse.json(
          { message: "SHIPPING ERROR: No delivery options available for destination." },
          { status: 400 }
        );
      }

      shippingCost = chosen.cost;
      resolvedMethod = chosen.id;
      rateVersion = quote.metadata.rateVersion;
    }

    const grandTotalCents = Math.round((productsAmount + shippingCost) * 100);

    // 3. Create Stripe Payment Intent (unit in cents)
    const paymentIntent = await stripe.paymentIntents.create({
      amount: grandTotalCents,
      currency: "usd",
      metadata: {
        cart_data: JSON.stringify(cart.map((item) => ({ sku: item.sku, qty: item.quantity }))),
        shipping_method: resolvedMethod,
        shipping_cost: String(shippingCost),
        shipping_rate_version: rateVersion,
        shipping_name: shipping?.name || "",
        shipping_email: shipping?.email || "",
        shipping_address: shipping?.address || "",
        shipping_city: shipping?.city || "",
        shipping_state: shipping?.state || "",
        shipping_country_code: shipping?.country_code || "",
        shipping_zip_code: shipping?.zip_code || "",
        shipping_phone_number: shipping?.phone_number || "",
      },
    });

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      shippingCost,
      shippingMethod: resolvedMethod,
      rateVersion,
    });
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : "Payment intent creation failed";
    console.error("[Stripe Payment Intent Creation Failed]:", error);
    return NextResponse.json(
      { message: "Failed to initialize payment intent.", error: errorMsg },
      { status: 500 }
    );
  }
}
