/**
 * Pseudo-code Logical Map:
 * 1. Validate cart and shipping inputs.
 * 2. Compute line items and subtotal strictly from productsCatalog (server-side).
 * 3. Resolve shipping quote server-side via resolveShippingQuote() and append Shipping line item if > 0.
 * 4. Create Stripe Checkout Session with server-verified shipping_method, shipping_cost, and rate_version in metadata.
 */

import { NextResponse } from "next/server";
import Stripe from "stripe";
import { productsCatalog } from "@/lib/catalog";
import { resolveShippingQuote } from "@/lib/shipping";

interface CartItemInput {
  sku: string;
  quantity: number;
}

interface ShippingDataInput {
  name: string;
  email: string;
  address: string;
  city: string;
  state: string;
  country_code: string;
  zip_code: string;
  phone_number: string;
}

interface CheckoutSessionRequestBody {
  cart?: CartItemInput[];
  shipping?: ShippingDataInput;
  shippingMethod?: "Standard" | "Express";
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CheckoutSessionRequestBody;
    const cart: CartItemInput[] = body.cart || [];
    const shipping = body.shipping;
    const requestedMethod = body.shippingMethod === "Express" ? "Express" : "Standard";

    if (!shipping) {
      return NextResponse.json(
        { message: "VALIDATION ERROR: Shipping data is missing." },
        { status: 400 }
      );
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { message: "STRIPE CONFIGURATION ERROR: Secret key is missing." },
        { status: 500 }
      );
    }

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

    if (!cart.length) {
      return NextResponse.json(
        { message: "VALIDATION ERROR: Cart is empty." },
        { status: 400 }
      );
    }

    // Resolve details and verify pricing to avoid client tampering
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];
    const validatedCartDetails: Array<{ sku: string; quantity: number; title: string; price: number }> = [];
    let productsSubtotalUsd = 0;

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
            return {
              title: `${p.title} (${variant.size})`,
              price: variant.recommendPrice,
              sku: variant.sku,
            };
          }
          return null;
        })
        .find((x) => x !== null);

      if (!match) {
        return NextResponse.json(
          { message: `VALIDATION ERROR: SKU ${item.sku} not found in catalog.` },
          { status: 400 }
        );
      }

      productsSubtotalUsd += match.price * qty;

      lineItems.push({
        price_data: {
          currency: "usd",
          product_data: {
            name: match.title,
            metadata: {
              sku: match.sku,
            },
          },
          unit_amount: Math.round(match.price * 100),
        },
        quantity: qty,
      });

      validatedCartDetails.push({
        sku: match.sku,
        quantity: qty,
        title: match.title,
        price: match.price,
      });
    }

    // Server-side shipping calculation
    const shippingQuote = await resolveShippingQuote({
      destination: {
        countryCode: shipping.country_code,
        regionCode: shipping.state,
      },
      items: validatedCartDetails.map((d) => ({ sku: d.sku, quantity: d.quantity })),
      subtotalUsd: productsSubtotalUsd,
    });

    const chosenOption =
      shippingQuote.options.find((opt) => opt.id === requestedMethod) ??
      shippingQuote.options[0];

    if (!chosenOption) {
      return NextResponse.json(
        { message: "SHIPPING ERROR: No delivery options available for destination." },
        { status: 400 }
      );
    }

    if (chosenOption.costCents > 0) {
      lineItems.push({
        price_data: {
          currency: "usd",
          product_data: {
            name: `${chosenOption.name} (${shippingQuote.destination.zoneName})`,
          },
          unit_amount: chosenOption.costCents,
        },
        quantity: 1,
      });
    }

    const orderNumber = `ADA-${Date.now()}`;
    const cartMetadataString = JSON.stringify(
      validatedCartDetails.map((item) => ({ sku: item.sku, qty: item.quantity }))
    );

    const origin = req.headers.get("origin") || "http://localhost:3000";

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout`,
      customer_email: shipping.email,
      metadata: {
        order_number: orderNumber,
        cart_data: cartMetadataString,
        shipping_method: chosenOption.id,
        shipping_cost: String(chosenOption.cost),
        shipping_rate_version: shippingQuote.metadata.rateVersion,
        shipping_name: shipping.name,
        shipping_email: shipping.email,
        shipping_address: shipping.address,
        shipping_city: shipping.city,
        shipping_state: shipping.state || "",
        shipping_country_code: shipping.country_code,
        shipping_zip_code: shipping.zip_code,
        shipping_phone_number: shipping.phone_number || "",
      },
    };

    const session = await stripe.checkout.sessions.create(sessionParams);

    return NextResponse.json({
      url: session.url,
      order_number: orderNumber,
      shippingCost: chosenOption.cost,
      shippingMethod: chosenOption.id,
    });
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : "Session creation failed";
    console.error("[Stripe Session Creation Failed]:", error);
    return NextResponse.json(
      { message: "Failed to initialize Stripe Checkout Session.", error: errorMsg },
      { status: 500 }
    );
  }
}
