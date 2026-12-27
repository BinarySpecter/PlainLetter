import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { BillingError, billingMode, createPortalSession } from "@/lib/billing";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
} from "@/lib/http";
import { requestOrigin } from "@/lib/url";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const limit = rateLimit(`billing-portal:${clientIp(request)}`, 30);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  if (family.ownerId !== user.id) {
    return errorJson("Only the family owner can change the plan.", 403);
  }

  if (billingMode() !== "stripe") {
    return errorJson(
      "Billing portal is available when Stripe is connected.",
      400,
    );
  }

  if (!family.billing.stripeCustomerId) {
    return errorJson("No billing account is linked yet.", 400);
  }

  try {
    const url = await createPortalSession({
      family,
      origin: requestOrigin(request),
    });
    return json({ ok: true, url });
  } catch (error) {
    if (error instanceof BillingError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    return errorJson("Could not open the billing portal.", 502);
  }
}
