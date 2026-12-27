import Stripe from "stripe";
import { NextRequest } from "next/server";
import { handleStripeEvent, type StripeEventLike } from "@/lib/billing";
import { errorJson, json } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secretKey || !webhookSecret) {
    return errorJson("Stripe webhook is not configured.", 503);
  }

  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature") || "";

  let event: Stripe.Event;
  try {
    const stripe = new Stripe(secretKey);
    event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      webhookSecret,
    );
  } catch {
    return errorJson("Invalid webhook signature.", 400);
  }

  await handleStripeEvent(event as unknown as StripeEventLike);
  return json({ received: true });
}
