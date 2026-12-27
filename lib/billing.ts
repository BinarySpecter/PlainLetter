import Stripe from "stripe";
import {
  billingMode,
  isBetaMode,
  isDemoMode,
} from "./config";
import { getPlanLimits, type PlanLimits } from "./plans";
import { store } from "./store";
import type { BillingInfo, Family, User } from "./types";

export { billingMode };

export const BILLING_PRICES = {
  monthly: 9.99,
  yearly: 59,
} as const;

export interface PlanCatalogEntry {
  id: "free" | "family";
  label: string;
  price: number;
  monthly: number;
  yearly: number;
  lettersPerMonth: number;
  maxMembers: number;
  languages: "all" | string[];
  features: string[];
  foundingPrice?: boolean;
}

export const PLAN_CATALOG: Record<"free" | "family", PlanCatalogEntry> = {
  free: {
    id: "free",
    label: "Free",
    price: 0,
    monthly: 0,
    yearly: 0,
    lettersPerMonth: 2,
    maxMembers: 1,
    languages: ["English", "Spanish"],
    features: [
      "2 letters per month",
      "1 family member",
      "English or Spanish summaries",
    ],
  },
  family: {
    id: "family",
    label: "Family",
    price: BILLING_PRICES.monthly,
    monthly: BILLING_PRICES.monthly,
    yearly: BILLING_PRICES.yearly,
    lettersPerMonth: Number.POSITIVE_INFINITY,
    maxMembers: 5,
    languages: "all",
    features: [
      "Unlimited letters",
      "Up to 5 family members",
      "All languages with read-aloud",
      "Deadline reminders and calendar files",
      "Shared summaries",
    ],
    foundingPrice: true,
  },
};

export class BillingError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(
    message: string,
    options: { status?: number; code?: string } = {},
  ) {
    super(message);
    this.name = "BillingError";
    this.status = options.status ?? 400;
    this.code = options.code ?? "billing";
  }
}

export interface BillingSummary {
  plan: Family["plan"];
  planLabel: string;
  limits: PlanLimits;
  interval: BillingInfo["interval"];
  status: BillingInfo["status"];
  currentPeriodEnd: string | null;
  founding: boolean;
  stripeConfigured: boolean;
  demoMode: boolean;
}

export function billingSummary(family: Family): BillingSummary {
  const limits = getPlanLimits(family.plan);
  const stripeConfigured = billingMode() === "stripe";
  return {
    plan: family.plan,
    planLabel: limits.label,
    limits,
    interval: family.billing.interval ?? null,
    status: family.billing.status ?? "none",
    currentPeriodEnd: family.billing.currentPeriodEnd ?? null,
    founding: Boolean(family.billing.founding),
    stripeConfigured,
    demoMode: !stripeConfigured,
  };
}

function addInterval(now: Date, interval: "month" | "year"): string {
  const next = new Date(now.getTime());
  if (interval === "year") {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next.toISOString();
}

export type DemoPlanChangeInput =
  | { plan: "family"; interval: "month" | "year" }
  | { plan: "free" }
  | { plan: "beta" };

export async function applyDemoPlanChange(
  family: Family,
  input: DemoPlanChangeInput,
  now: Date = new Date(),
): Promise<Family> {
  if (billingMode() !== "demo") {
    throw new BillingError(
      "Demo plan changes are only available when Stripe is not connected.",
      { status: 400, code: "demo_unavailable" },
    );
  }
  if (!isDemoMode()) {
    throw new BillingError("Demo mode is disabled.", {
      status: 403,
      code: "demo_disabled",
    });
  }

  const nowIso = now.toISOString();
  let plan: Family["plan"];
  let billing: BillingInfo;

  if (input.plan === "family") {
    plan = "family";
    billing = {
      ...family.billing,
      status: "demo",
      interval: input.interval,
      currentPeriodEnd: addInterval(now, input.interval),
      founding: input.interval === "year",
      updatedAt: nowIso,
    };
  } else if (input.plan === "free") {
    plan = "free";
    billing = {
      ...family.billing,
      status: "none",
      interval: null,
      currentPeriodEnd: null,
      founding: false,
      updatedAt: nowIso,
    };
  } else if (input.plan === "beta") {
    if (!isBetaMode()) {
      throw new BillingError("Beta mode is off.", {
        status: 400,
        code: "beta_disabled",
      });
    }
    plan = "beta";
    billing = {
      ...family.billing,
      status: "demo",
      interval: null,
      currentPeriodEnd: null,
      founding: false,
      updatedAt: nowIso,
    };
  } else {
    throw new BillingError("Choose a plan to switch to.", {
      status: 400,
      code: "validation",
    });
  }

  const updated: Family = {
    ...family,
    plan,
    billing,
    updatedAt: nowIso,
  };
  await store.set("families", updated.id, updated);
  return updated;
}

export interface CheckoutSessionParamsInput {
  family: Family;
  user: User;
  interval: "month" | "year";
  origin: string;
  priceMonthly?: string | null;
  priceYearly?: string | null;
}

export function buildCheckoutSessionParams(
  input: CheckoutSessionParamsInput,
): Record<string, unknown> {
  const origin = input.origin.replace(/\/+$/, "");
  const interval = input.interval === "year" ? "year" : "month";
  const priceMonthly =
    input.priceMonthly ?? process.env.STRIPE_PRICE_MONTHLY?.trim();
  const priceYearly =
    input.priceYearly ?? process.env.STRIPE_PRICE_YEARLY?.trim();
  const priceId = interval === "year" ? priceYearly : priceMonthly;
  const metadata = {
    familyId: input.family.id,
    userId: input.user.id,
    interval,
  };
  const lineItem = priceId
    ? { price: priceId, quantity: 1 }
    : {
        price_data: {
          currency: "usd",
          product_data: { name: "PlainLetter Family" },
          unit_amount: interval === "year" ? 5900 : 999,
          recurring: { interval },
        },
        quantity: 1,
      };

  return {
    mode: "subscription",
    line_items: [lineItem],
    customer_email: input.user.email,
    client_reference_id: input.family.id,
    metadata,
    subscription_data: { metadata },
    success_url: `${origin}/app/billing?checkout=success`,
    cancel_url: `${origin}/app/billing?checkout=canceled`,
  };
}

export async function createCheckoutSession(input: {
  family: Family;
  user: User;
  interval: "month" | "year";
  origin: string;
  now?: Date;
}): Promise<string> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (billingMode() !== "stripe" || !secretKey) {
    throw new BillingError("Stripe is not configured.", {
      status: 400,
      code: "stripe_unavailable",
    });
  }
  const stripe = new Stripe(secretKey);
  const params = buildCheckoutSessionParams({
    family: input.family,
    user: input.user,
    interval: input.interval,
    origin: input.origin,
  });
  const session = await stripe.checkout.sessions.create(
    params as unknown as Stripe.Checkout.SessionCreateParams,
  );
  if (!session.url) {
    throw new BillingError("Could not start checkout. Please try again.", {
      status: 502,
      code: "checkout_failed",
    });
  }
  return session.url;
}

export async function createPortalSession(input: {
  family: Family;
  origin: string;
}): Promise<string> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (billingMode() !== "stripe" || !secretKey) {
    throw new BillingError(
      "Billing portal is available when Stripe is connected.",
      { status: 400, code: "stripe_unavailable" },
    );
  }
  const customer = input.family.billing.stripeCustomerId;
  if (!customer) {
    throw new BillingError("No billing account is linked yet.", {
      status: 400,
      code: "no_customer",
    });
  }
  const origin = input.origin.replace(/\/+$/, "");
  const stripe = new Stripe(secretKey);
  const session = await stripe.billingPortal.sessions.create({
    customer,
    return_url: `${origin}/app/billing`,
  });
  if (!session.url) {
    throw new BillingError("Could not open the billing portal.", {
      status: 502,
      code: "portal_failed",
    });
  }
  return session.url;
}

export interface SubscriptionUpdateInput {
  id?: string | null;
  status?: string | null;
  customer?: string | { id?: string | null } | null;
  current_period_end?: number | string | null;
  canceled_at?: number | string | null;
  interval?: "month" | "year" | null;
  metadata?: Record<string, string | undefined> | null;
  items?: {
    data?: Array<{
      price?: { recurring?: { interval?: string | null } | null } | null;
      plan?: { interval?: string | null } | null;
    }>;
  } | null;
}

function parseInterval(value: unknown): "month" | "year" | null {
  return value === "month" || value === "year" ? value : null;
}

function deriveInterval(
  update: SubscriptionUpdateInput,
): "month" | "year" | null {
  const explicit = parseInterval(update.interval);
  if (explicit) return explicit;
  const fromMetadata = parseInterval(update.metadata?.interval);
  if (fromMetadata) return fromMetadata;
  const item = update.items?.data?.[0];
  return (
    parseInterval(item?.price?.recurring?.interval) ??
    parseInterval(item?.plan?.interval)
  );
}

function parsePeriodEnd(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return new Date(value * 1000).toISOString();
  }
  if (typeof value === "string") {
    if (/^\d+$/.test(value)) {
      const asNumber = Number(value);
      if (Number.isFinite(asNumber)) {
        return new Date(asNumber * 1000).toISOString();
      }
    }
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return null;
}

function customerIdFrom(value: unknown): string | null {
  if (typeof value === "string" && value) return value;
  if (value && typeof value === "object") {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && id) return id;
  }
  return null;
}

function subscriptionIdFrom(update: SubscriptionUpdateInput): string | null {
  return typeof update.id === "string" && update.id ? update.id : null;
}

export function applySubscriptionUpdate(
  family: Family,
  update: SubscriptionUpdateInput,
  now: Date = new Date(),
): Family {
  const status = (update.status ?? "").toLowerCase();
  const existing = family.billing;
  const nowIso = now.toISOString();
  const customerId =
    customerIdFrom(update.customer) ?? existing.stripeCustomerId ?? null;
  const subscriptionId =
    subscriptionIdFrom(update) ?? existing.stripeSubscriptionId ?? null;
  const derivedInterval = deriveInterval(update);
  const parsedPeriodEnd = parsePeriodEnd(update.current_period_end);

  let plan: Family["plan"] = family.plan;
  let billing: BillingInfo = { ...existing, updatedAt: nowIso };

  if (status === "active" || status === "trialing") {
    const interval = derivedInterval ?? existing.interval ?? null;
    plan = "family";
    billing = {
      ...billing,
      status: "active",
      interval,
      currentPeriodEnd: parsedPeriodEnd ?? existing.currentPeriodEnd ?? null,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      founding:
        interval === "year"
          ? true
          : interval === "month"
            ? false
            : Boolean(existing.founding),
    };
  } else if (status === "past_due") {
    const interval = derivedInterval ?? existing.interval ?? null;
    plan = "family";
    billing = {
      ...billing,
      status: "past_due",
      interval,
      currentPeriodEnd: parsedPeriodEnd ?? existing.currentPeriodEnd ?? null,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      founding:
        interval === "year"
          ? true
          : interval === "month"
            ? false
            : Boolean(existing.founding),
    };
  } else if (
    status === "canceled" ||
    status === "unpaid" ||
    status === "incomplete_expired"
  ) {
    plan = "free";
    billing = {
      ...billing,
      status: "canceled",
      interval: null,
      currentPeriodEnd:
        existing.currentPeriodEnd ?? parsedPeriodEnd ?? null,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      founding: Boolean(existing.founding),
    };
  } else {
    billing = {
      ...billing,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
    };
  }

  return {
    ...family,
    plan,
    billing,
    updatedAt: nowIso,
  };
}

export interface StripeEventLike {
  id?: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

function objectMetadata(
  object: Record<string, unknown>,
): Record<string, string | undefined> {
  const raw = object.metadata;
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (typeof value === "string") result[key] = value;
    else if (value === null || value === undefined) result[key] = undefined;
    else result[key] = String(value);
  }
  return result;
}

const FAMILY_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export async function handleStripeEvent(
  event: StripeEventLike,
): Promise<{ processed: true }> {
  if (!event || typeof event.type !== "string" || !event.data?.object) {
    return { processed: true };
  }
  const object = event.data.object;
  const metadata = objectMetadata(object);

  if (event.type === "checkout.session.completed") {
    const rawFamilyId =
      metadata.familyId ??
      (typeof object.client_reference_id === "string"
        ? object.client_reference_id
        : null);
    if (!rawFamilyId || !FAMILY_ID_PATTERN.test(rawFamilyId)) {
      return { processed: true };
    }
    const family = await store.get<Family>("families", rawFamilyId);
    if (!family) return { processed: true };

    const customerId = customerIdFrom(object.customer);
    const subscriptionId = customerIdFrom(object.subscription);
    let interval = parseInterval(metadata.interval);
    let currentPeriodEnd: string | null = null;

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (subscriptionId && secretKey) {
      try {
        const stripe = new Stripe(secretKey);
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const subscriptionObject = subscription as unknown as Record<
          string,
          unknown
        >;
        currentPeriodEnd = parsePeriodEnd(
          subscriptionObject.current_period_end,
        );
        if (!interval) {
          interval = deriveInterval(
            subscription as unknown as SubscriptionUpdateInput,
          );
        }
      } catch {
        currentPeriodEnd = null;
      }
    }

    const nowIso = new Date().toISOString();
    const updated: Family = {
      ...family,
      plan: "family",
      billing: {
        ...family.billing,
        status: "active",
        interval: interval ?? null,
        currentPeriodEnd,
        stripeCustomerId:
          customerId ?? family.billing.stripeCustomerId ?? null,
        stripeSubscriptionId:
          subscriptionId ?? family.billing.stripeSubscriptionId ?? null,
        founding: interval === "year",
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };
    await store.set("families", updated.id, updated);
    return { processed: true };
  }

  if (
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    let family: Family | null = null;
    const rawFamilyId = metadata.familyId;
    if (rawFamilyId && FAMILY_ID_PATTERN.test(rawFamilyId)) {
      family = await store.get<Family>("families", rawFamilyId);
    }
    if (!family) {
      const families = await store.list<Family>("families");
      const subId =
        typeof object.id === "string" && object.id ? object.id : null;
      const custId = customerIdFrom(object.customer);
      family =
        families.find(
          (candidate) =>
            (subId && candidate.billing.stripeSubscriptionId === subId) ||
            (custId && candidate.billing.stripeCustomerId === custId),
        ) ?? null;
    }
    if (!family) return { processed: true };

    const update = {
      ...object,
      status:
        event.type === "customer.subscription.deleted"
          ? "canceled"
          : object.status,
    } as unknown as SubscriptionUpdateInput;
    const updated = applySubscriptionUpdate(family, update);
    await store.set("families", updated.id, updated);
    return { processed: true };
  }

  if (event.type === "invoice.payment_failed") {
    const customer = customerIdFrom(object.customer);
    if (!customer) return { processed: true };
    const families = await store.list<Family>("families");
    const family = families.find(
      (candidate) => candidate.billing.stripeCustomerId === customer,
    );
    if (!family) return { processed: true };
    const nowIso = new Date().toISOString();
    const updated: Family = {
      ...family,
      billing: {
        ...family.billing,
        status: "past_due",
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };
    await store.set("families", updated.id, updated);
    return { processed: true };
  }

  return { processed: true };
}
