import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import {
  BILLING_PRICES,
  billingMode,
  billingSummary,
} from "@/lib/billing";
import { isBetaMode } from "@/lib/config";
import { json } from "@/lib/http";
import { countLettersThisMonth, getPlanLimits } from "@/lib/plans";
import { store } from "@/lib/store";
import type { Letter } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;

  const { family } = auth;
  const allLetters = await store.list<Letter>("letters");
  const lettersThisMonth = countLettersThisMonth(allLetters, family.id);
  const limits = getPlanLimits(family.plan);
  const summary = billingSummary(family);

  return json({
    ok: true,
    billingMode: billingMode(),
    plan: family.plan,
    limits,
    usage: {
      lettersThisMonth,
      maxMembers: limits.maxMembers,
      membersUsed: family.memberIds.length,
    },
    billing: family.billing,
    summary,
    prices: {
      monthly: BILLING_PRICES.monthly,
      yearly: BILLING_PRICES.yearly,
    },
    beta: isBetaMode(),
  });
}
