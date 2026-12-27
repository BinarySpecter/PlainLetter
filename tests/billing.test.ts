import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Stripe from "stripe";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as billingGET } from "@/app/api/billing/route";
import { POST as checkoutPOST } from "@/app/api/billing/checkout/route";
import { POST as portalPOST } from "@/app/api/billing/portal/route";
import { POST as webhookPOST } from "@/app/api/stripe/webhook/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { createSessionToken, hashPassword } from "@/lib/auth";
import {
  BillingError,
  applyDemoPlanChange,
  applySubscriptionUpdate,
  billingSummary,
  buildCheckoutSessionParams,
  createCheckoutSession,
  createPortalSession,
  handleStripeEvent,
  PLAN_CATALOG,
} from "@/lib/billing";
import { resetRateLimits } from "@/lib/http";
import { store } from "@/lib/store";
import type { Family, User } from "@/lib/types";

let dataDir: string;
const savedEnv: Record<string, string | undefined> = {};
const envKeys = [
  "PL_DATA_DIR",
  "STORAGE_DRIVER",
  "BLOB_STORE_ID",
  "AUTH_SECRET",
  "DEMO_MODE",
  "BETA_MODE",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_MONTHLY",
  "STRIPE_PRICE_YEARLY",
  "APP_URL",
];

beforeAll(() => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
});

afterAll(() => {
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "pl-billing-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "billing-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_PRICE_MONTHLY;
  delete process.env.STRIPE_PRICE_YEARLY;
  process.env.APP_URL = "https://plainletter.test";
  resetRateLimits();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

function makeFamily(overrides: Partial<Family> = {}): Family {
  return {
    id: "family_1",
    name: "Test family",
    ownerId: "user_1",
    memberIds: ["user_1"],
    plan: "beta",
    billing: { status: "none", interval: null },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user_1",
    email: "owner@example.com",
    name: "Owner",
    passwordHash: "hash",
    salt: "salt",
    createdAt: "2026-01-01T00:00:00.000Z",
    familyId: "family_1",
    role: "owner",
    ...overrides,
  };
}

function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
  extraHeaders: Record<string, string> = {},
): NextRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "127.0.0.1",
    origin: "http://localhost:3000",
    ...extraHeaders,
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function plainRequest(
  path: string,
  method: string,
  cookie?: string,
  extraHeaders: Record<string, string> = {},
): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
    ...extraHeaders,
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers });
}

function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("set-cookie") || "";
  const match = setCookie.match(/pl_session=([^;]+)/);
  if (!match) throw new Error(`No session cookie in: ${setCookie}`);
  return `pl_session=${match[1]}`;
}

async function signup(email: string) {
  const response = await signupPOST(
    jsonRequest("/api/auth/signup", "POST", {
      name: "Test Person",
      email,
      password: "plain-password-123",
      consent: true,
    }),
  );
  expect(response.status).toBe(200);
  const data = await response.json();
  const user = (await store.get<User>("users", data.user.id))!;
  const family = (await store.get<Family>("families", data.user.familyId))!;
  return { cookie: sessionCookieFrom(response), user, family };
}

describe("billing catalog and summary", () => {
  it("exposes free and family plan catalog data and price display data", () => {
    expect(PLAN_CATALOG.free).toMatchObject({
      label: "Free",
      price: 0,
      monthly: 0,
      lettersPerMonth: 2,
      maxMembers: 1,
      languages: ["English", "Spanish"],
    });
    expect(PLAN_CATALOG.family).toMatchObject({
      label: "Family",
      monthly: 9.99,
      yearly: 59,
      maxMembers: 5,
      lettersPerMonth: Infinity,
      languages: "all",
      foundingPrice: true,
    });
  });

  it("summarizes plan, limits, interval, status, founding, and modes", () => {
    const family = makeFamily({
      plan: "family",
      billing: {
        status: "active",
        interval: "year",
        currentPeriodEnd: "2027-03-15T00:00:00.000Z",
        founding: true,
      },
    });
    const summary = billingSummary(family);
    expect(summary).toMatchObject({
      plan: "family",
      planLabel: "Family",
      interval: "year",
      status: "active",
      currentPeriodEnd: "2027-03-15T00:00:00.000Z",
      founding: true,
      stripeConfigured: false,
      demoMode: true,
    });
    expect(summary.limits.lettersPerMonth).toBe(Infinity);
    expect(summary.limits.maxMembers).toBe(5);

    process.env.STRIPE_SECRET_KEY = "sk_test_summary";
    const stripeSummary = billingSummary(family);
    expect(stripeSummary.stripeConfigured).toBe(true);
    expect(stripeSummary.demoMode).toBe(false);
  });
});

describe("demo plan changes", () => {
  const now = new Date("2026-03-15T12:00:00.000Z");

  it("switches to family monthly and yearly, free, and beta and saves", async () => {
    const family = makeFamily();
    await store.set("families", family.id, family);

    const monthly = await applyDemoPlanChange(
      family,
      { plan: "family", interval: "month" },
      now,
    );
    expect(monthly.plan).toBe("family");
    expect(monthly.billing).toMatchObject({
      status: "demo",
      interval: "month",
      currentPeriodEnd: "2026-04-15T12:00:00.000Z",
      founding: false,
    });
    expect((await store.get<Family>("families", family.id))?.plan).toBe("family");

    const yearly = await applyDemoPlanChange(
      monthly,
      { plan: "family", interval: "year" },
      now,
    );
    expect(yearly.billing).toMatchObject({
      status: "demo",
      interval: "year",
      currentPeriodEnd: "2027-03-15T12:00:00.000Z",
      founding: true,
    });

    const free = await applyDemoPlanChange(yearly, { plan: "free" }, now);
    expect(free.plan).toBe("free");
    expect(free.billing).toMatchObject({
      status: "none",
      interval: null,
      currentPeriodEnd: null,
      founding: false,
    });

    const beta = await applyDemoPlanChange(free, { plan: "beta" }, now);
    expect(beta.plan).toBe("beta");
    expect(beta.billing.status).toBe("demo");
    expect(beta.billing.interval).toBeNull();
  });

  it("rejects demo changes when beta mode is off or Stripe is connected", async () => {
    const family = makeFamily();
    await store.set("families", family.id, family);
    process.env.BETA_MODE = "false";
    try {
      await expect(
        applyDemoPlanChange(family, { plan: "beta" }),
      ).rejects.toMatchObject({ status: 400, code: "beta_disabled" });
    } finally {
      process.env.BETA_MODE = "true";
    }

    process.env.STRIPE_SECRET_KEY = "sk_test_mode";
    await expect(
      applyDemoPlanChange(family, { plan: "family", interval: "month" }),
    ).rejects.toMatchObject({ status: 400, code: "demo_unavailable" });
  });
});

describe("subscription updates", () => {
  it("maps active and trialing to family active and yearly to founding", () => {
    const family = makeFamily();
    const active = applySubscriptionUpdate(family, {
      id: "sub_1",
      status: "active",
      customer: "cus_1",
      current_period_end: 1_800_000_000,
      metadata: { interval: "year" },
      items: { data: [] },
    });
    expect(active.plan).toBe("family");
    expect(active.billing).toMatchObject({
      status: "active",
      interval: "year",
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      founding: true,
      currentPeriodEnd: new Date(1_800_000_000 * 1000).toISOString(),
    });

    const trialing = applySubscriptionUpdate(family, {
      id: "sub_2",
      status: "trialing",
      customer: { id: "cus_2" },
      items: {
        data: [{ price: { recurring: { interval: "month" } } }],
      },
    });
    expect(trialing.plan).toBe("family");
    expect(trialing.billing.status).toBe("active");
    expect(trialing.billing.interval).toBe("month");
    expect(trialing.billing.founding).toBe(false);
    expect(trialing.billing.stripeCustomerId).toBe("cus_2");
  });

  it("maps past_due to family past_due", () => {
    const family = makeFamily({ plan: "family" });
    const updated = applySubscriptionUpdate(family, {
      id: "sub_3",
      status: "past_due",
      customer: "cus_3",
      interval: "month",
      current_period_end: "2026-05-01T00:00:00.000Z",
    });
    expect(updated.plan).toBe("family");
    expect(updated.billing.status).toBe("past_due");
    expect(updated.billing.currentPeriodEnd).toBe("2026-05-01T00:00:00.000Z");
  });

  it("maps canceled, unpaid, and incomplete_expired to free canceled keeping period end", () => {
    const base = makeFamily({
      plan: "family",
      billing: {
        status: "active",
        interval: "year",
        currentPeriodEnd: "2026-12-31T00:00:00.000Z",
        founding: true,
        stripeCustomerId: "cus_4",
        stripeSubscriptionId: "sub_4",
      },
    });
    for (const status of ["canceled", "unpaid", "incomplete_expired"]) {
      const updated = applySubscriptionUpdate(base, {
        id: "sub_4",
        status,
        customer: "cus_4",
        interval: "year",
      });
      expect(updated.plan).toBe("free");
      expect(updated.billing.status).toBe("canceled");
      expect(updated.billing.interval).toBeNull();
      expect(updated.billing.currentPeriodEnd).toBe("2026-12-31T00:00:00.000Z");
      expect(updated.billing.founding).toBe(true);
    }
  });
});

describe("checkout and portal helpers", () => {
  const family = makeFamily();
  const user = makeUser();

  it("builds inline monthly and yearly checkout parameters", () => {
    const monthly = buildCheckoutSessionParams({
      family,
      user,
      interval: "month",
      origin: "https://plainletter.test/",
    }) as Record<string, any>;
    expect(monthly.mode).toBe("subscription");
    expect(monthly.customer_email).toBe("owner@example.com");
    expect(monthly.client_reference_id).toBe("family_1");
    expect(monthly.metadata).toEqual({
      familyId: "family_1",
      userId: "user_1",
      interval: "month",
    });
    expect(monthly.subscription_data.metadata).toEqual(monthly.metadata);
    expect(monthly.line_items[0]).toEqual({
      price_data: {
        currency: "usd",
        product_data: { name: "PlainLetter Family" },
        unit_amount: 999,
        recurring: { interval: "month" },
      },
      quantity: 1,
    });
    expect(monthly.success_url).toBe(
      "https://plainletter.test/app/billing?checkout=success",
    );
    expect(monthly.cancel_url).toBe(
      "https://plainletter.test/app/billing?checkout=canceled",
    );

    const yearly = buildCheckoutSessionParams({
      family,
      user,
      interval: "year",
      origin: "https://plainletter.test",
    }) as Record<string, any>;
    expect(yearly.line_items[0].price_data.unit_amount).toBe(5900);
    expect(yearly.line_items[0].price_data.recurring.interval).toBe("year");
    expect(yearly.metadata.interval).toBe("year");
  });

  it("uses configured Stripe price IDs when present", () => {
    process.env.STRIPE_PRICE_MONTHLY = "price_month";
    process.env.STRIPE_PRICE_YEARLY = "price_year";
    const monthly = buildCheckoutSessionParams({
      family,
      user,
      interval: "month",
      origin: "https://plainletter.test",
    }) as Record<string, any>;
    expect(monthly.line_items[0]).toEqual({ price: "price_month", quantity: 1 });
    const yearly = buildCheckoutSessionParams({
      family,
      user,
      interval: "year",
      origin: "https://plainletter.test",
    }) as Record<string, any>;
    expect(yearly.line_items[0]).toEqual({ price: "price_year", quantity: 1 });
  });

  it("requires Stripe and a customer for checkout and portal sessions", async () => {
    await expect(
      createCheckoutSession({
        family,
        user,
        interval: "month",
        origin: "https://plainletter.test",
      }),
    ).rejects.toBeInstanceOf(BillingError);
    await expect(
      createPortalSession({ family, origin: "https://plainletter.test" }),
    ).rejects.toBeInstanceOf(BillingError);
  });
});

describe("Stripe webhook handling", () => {
  it("handles checkout.session.completed, subscription updates, cancellation, and payment failure", async () => {
    const now = "2026-03-01T00:00:00.000Z";
    const family = makeFamily({
      id: "family_wh",
      plan: "beta",
      billing: { status: "none", interval: null, updatedAt: now },
    });
    await store.set("families", family.id, family);

    await handleStripeEvent({
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_1",
          metadata: { familyId: "family_wh", userId: "user_1", interval: "year" },
          client_reference_id: "family_wh",
          customer: "cus_wh",
          subscription: null,
        },
      },
    });
    let stored = await store.get<Family>("families", family.id);
    expect(stored?.plan).toBe("family");
    expect(stored?.billing).toMatchObject({
      status: "active",
      interval: "year",
      founding: true,
      stripeCustomerId: "cus_wh",
      currentPeriodEnd: null,
    });

    await handleStripeEvent({
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_wh",
          status: "active",
          customer: "cus_wh",
          current_period_end: 1_800_000_000,
          metadata: { familyId: "family_wh", interval: "month" },
        },
      },
    });
    stored = await store.get<Family>("families", family.id);
    expect(stored?.plan).toBe("family");
    expect(stored?.billing.status).toBe("active");
    expect(stored?.billing.interval).toBe("month");
    expect(stored?.billing.founding).toBe(false);
    expect(stored?.billing.stripeSubscriptionId).toBe("sub_wh");
    expect(stored?.billing.currentPeriodEnd).toBe(
      new Date(1_800_000_000 * 1000).toISOString(),
    );

    await handleStripeEvent({
      type: "invoice.payment_failed",
      data: { object: { id: "in_1", customer: "cus_wh" } },
    });
    stored = await store.get<Family>("families", family.id);
    expect(stored?.billing.status).toBe("past_due");
    expect(stored?.plan).toBe("family");

    // Subscription event without metadata is found by subscription id.
    await handleStripeEvent({
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_wh",
          status: "active",
          customer: "cus_wh",
          current_period_end: 1_900_000_000,
          metadata: {},
          items: { data: [{ price: { recurring: { interval: "year" } } }] },
        },
      },
    });
    stored = await store.get<Family>("families", family.id);
    expect(stored?.billing.status).toBe("active");
    expect(stored?.billing.interval).toBe("year");
    expect(stored?.billing.founding).toBe(true);

    const periodBeforeCancel = stored?.billing.currentPeriodEnd;
    await handleStripeEvent({
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_wh",
          status: "canceled",
          customer: "cus_wh",
          metadata: {},
        },
      },
    });
    stored = await store.get<Family>("families", family.id);
    expect(stored?.plan).toBe("free");
    expect(stored?.billing.status).toBe("canceled");
    expect(stored?.billing.interval).toBeNull();
    expect(stored?.billing.currentPeriodEnd).toBe(periodBeforeCancel);
  });
});

describe("billing API routes", () => {
  it("returns plan, limits, usage, prices, and modes for the signed in family", async () => {
    const unauthorized = await billingGET(plainRequest("/api/billing", "GET"));
    expect(unauthorized.status).toBe(401);

    const { cookie } = await signup("billing-get@example.com");
    const response = await billingGET(
      plainRequest("/api/billing", "GET", cookie),
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(data.billingMode).toBe("demo");
    expect(data.plan).toBe("beta");
    expect(data.limits.maxMembers).toBe(5);
    expect(data.limits.lettersPerMonth).toBe(25);
    expect(data.usage).toEqual({
      lettersThisMonth: 0,
      maxMembers: 5,
      membersUsed: 1,
    });
    expect(data.prices).toEqual({ monthly: 9.99, yearly: 59 });
    expect(data.beta).toBe(true);
    expect(data.billing.status).toBe("none");
  });

  it("switches plans in demo mode for the owner and rejects members", async () => {
    const unauthorized = await checkoutPOST(
      jsonRequest("/api/billing/checkout", "POST", { plan: "family" }),
    );
    expect(unauthorized.status).toBe(401);

    const owner = await signup("billing-owner@example.com");
    const upgrade = await checkoutPOST(
      jsonRequest(
        "/api/billing/checkout",
        "POST",
        { plan: "family", interval: "year" },
        owner.cookie,
      ),
    );
    expect(upgrade.status).toBe(200);
    const upgradeData = await upgrade.json();
    expect(upgradeData).toMatchObject({
      ok: true,
      demo: true,
      plan: "family",
    });
    let stored = await store.get<Family>("families", owner.family.id);
    expect(stored?.plan).toBe("family");
    expect(stored?.billing).toMatchObject({
      status: "demo",
      interval: "year",
      founding: true,
    });

    const downgrade = await checkoutPOST(
      jsonRequest(
        "/api/billing/checkout",
        "POST",
        { plan: "free" },
        owner.cookie,
      ),
    );
    expect(downgrade.status).toBe(200);
    stored = await store.get<Family>("families", owner.family.id);
    expect(stored?.plan).toBe("free");
    expect(stored?.billing).toMatchObject({
      status: "none",
      interval: null,
      founding: false,
    });

    const resetBeta = await checkoutPOST(
      jsonRequest(
        "/api/billing/checkout",
        "POST",
        { plan: "beta" },
        owner.cookie,
      ),
    );
    expect(resetBeta.status).toBe(200);
    stored = await store.get<Family>("families", owner.family.id);
    expect(stored?.plan).toBe("beta");

    const { salt, hash } = hashPassword("member-password-123");
    const member: User = {
      id: "billing-member",
      email: "billing-member@example.com",
      name: "Member",
      passwordHash: hash,
      salt,
      createdAt: new Date().toISOString(),
      familyId: owner.family.id,
      role: "member",
    };
    await store.set("users", member.id, member);
    await store.set("families", owner.family.id, {
      ...stored!,
      memberIds: [...stored!.memberIds, member.id],
    });
    const memberCookie = `pl_session=${createSessionToken(member.id)}`;
    const forbidden = await checkoutPOST(
      jsonRequest(
        "/api/billing/checkout",
        "POST",
        { plan: "family", interval: "month" },
        memberCookie,
      ),
    );
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json()).error).toBe(
      "Only the family owner can change the plan.",
    );

    const invalid = await checkoutPOST(
      jsonRequest(
        "/api/billing/checkout",
        "POST",
        { interval: "week" },
        owner.cookie,
      ),
    );
    expect(invalid.status).toBe(400);
  });

  it("rejects demo checkout when demo mode is disabled", async () => {
    const owner = await signup("billing-nodemo@example.com");
    process.env.DEMO_MODE = "false";
    try {
      const response = await checkoutPOST(
        jsonRequest(
          "/api/billing/checkout",
          "POST",
          { plan: "family", interval: "month" },
          owner.cookie,
        ),
      );
      expect(response.status).toBe(400);
    } finally {
      process.env.DEMO_MODE = "true";
    }
  });

  it("returns a clear error for the demo billing portal", async () => {
    const owner = await signup("billing-portal@example.com");
    const response = await portalPOST(
      jsonRequest("/api/billing/portal", "POST", {}, owner.cookie),
    );
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe(
      "Billing portal is available when Stripe is connected.",
    );
  });

  it("verifies Stripe webhook signatures and applies checkout events", async () => {
    const missing = await webhookPOST(
      jsonRequest("/api/stripe/webhook", "POST", {}),
    );
    expect(missing.status).toBe(503);

    process.env.STRIPE_SECRET_KEY = "sk_test_webhook";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
    const owner = await signup("billing-webhook@example.com");

    const invalid = await webhookPOST(
      jsonRequest("/api/stripe/webhook", "POST", { type: "test" }, undefined, {
        "stripe-signature": "invalid",
      }),
    );
    expect(invalid.status).toBe(400);

    const payload = JSON.stringify({
      id: "evt_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test",
          metadata: {
            familyId: owner.family.id,
            userId: owner.user.id,
            interval: "year",
          },
          client_reference_id: owner.family.id,
          customer: "cus_checkout",
          subscription: null,
        },
      },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET,
    });
    const response = await webhookPOST(
      new NextRequest("http://localhost:3000/api/stripe/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": signature,
        },
        body: payload,
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    const stored = await store.get<Family>("families", owner.family.id);
    expect(stored?.plan).toBe("family");
    expect(stored?.billing).toMatchObject({
      status: "active",
      interval: "year",
      founding: true,
      stripeCustomerId: "cus_checkout",
      currentPeriodEnd: null,
    });
  });
});
