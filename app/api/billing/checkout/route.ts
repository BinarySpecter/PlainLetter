import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import {
  BillingError,
  applyDemoPlanChange,
  billingMode,
  createCheckoutSession,
  type DemoPlanChangeInput,
} from "@/lib/billing";
import { isBetaMode, isDemoMode } from "@/lib/config";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { requestOrigin } from "@/lib/url";

export const runtime = "nodejs";

interface CheckoutBody {
  plan?: unknown;
  interval?: unknown;
}

export async function POST(request: NextRequest) {
  const limit = rateLimit(`billing-checkout:${clientIp(request)}`, 30);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  if (family.ownerId !== user.id) {
    return errorJson("Only the family owner can change the plan.", 403);
  }

  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;
  const body =
    parsedBody.data && typeof parsedBody.data === "object"
      ? (parsedBody.data as CheckoutBody)
      : {};

  const mode = billingMode();
  const origin = requestOrigin(request);

  if (mode === "stripe") {
    if (body.interval !== "month" && body.interval !== "year") {
      return errorJson("Choose monthly or yearly billing.", 400, {
        field: "interval",
      });
    }
    try {
      const url = await createCheckoutSession({
        family,
        user,
        interval: body.interval,
        origin,
      });
      return json({ ok: true, url });
    } catch (error) {
      if (error instanceof BillingError) {
        return errorJson(error.message, error.status, { code: error.code });
      }
      return errorJson(
        "Could not start checkout. Please try again.",
        502,
      );
    }
  }

  if (!isDemoMode()) {
    return errorJson(
      "Billing is not configured. Add Stripe keys to enable checkout.",
      400,
    );
  }

  let change: DemoPlanChangeInput | null = null;
  if (body.plan === "free") {
    change = { plan: "free" };
  } else if (body.plan === "beta" && isBetaMode()) {
    change = { plan: "beta" };
  } else if (body.plan === "family" || body.interval !== undefined) {
    if (
      body.interval !== undefined &&
      body.interval !== "month" &&
      body.interval !== "year"
    ) {
      return errorJson("Choose monthly or yearly billing.", 400, {
        field: "interval",
      });
    }
    const interval = body.interval === "year" ? "year" : "month";
    change = { plan: "family", interval };
  }

  if (!change) {
    return errorJson("Choose a plan to switch to.", 400, {
      field: "plan",
    });
  }

  try {
    const updated = await applyDemoPlanChange(family, change);
    return json({
      ok: true,
      demo: true,
      plan: updated.plan,
      billing: updated.billing,
    });
  } catch (error) {
    if (error instanceof BillingError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    return errorJson("Could not change the plan. Please try again.", 500);
  }
}
