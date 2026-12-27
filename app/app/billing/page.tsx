import type { Metadata } from "next";
import { BillingPanel } from "@/components/billing-panel";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import { BILLING_PRICES, billingSummary } from "@/lib/billing";
import { isBetaMode } from "@/lib/config";
import { countLettersThisMonth, getPlanLimits } from "@/lib/plans";
import { store } from "@/lib/store";
import type { Letter } from "@/lib/types";

export const metadata: Metadata = {
  title: "Billing",
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string | string[] }>;
}) {
  const user = await requireUser("/app/billing");
  const family = await getCurrentFamily(user);
  if (!family) return null;

  const params = await searchParams;
  const rawCheckout = Array.isArray(params.checkout)
    ? params.checkout[0]
    : params.checkout;
  const checkoutResult =
    rawCheckout === "success" || rawCheckout === "canceled"
      ? rawCheckout
      : null;

  const summary = billingSummary(family);
  const limits = getPlanLimits(family.plan);
  const allLetters = await store.list<Letter>("letters");
  const lettersThisMonth = countLettersThisMonth(allLetters, family.id);

  return (
    <BillingPanel
      familyName={family.name}
      plan={family.plan}
      planLabel={summary.planLabel}
      status={summary.status}
      interval={summary.interval}
      currentPeriodEnd={summary.currentPeriodEnd}
      founding={summary.founding}
      demoMode={summary.demoMode}
      stripeConfigured={summary.stripeConfigured}
      beta={isBetaMode()}
      isOwner={family.ownerId === user.id}
      hasStripeCustomer={Boolean(family.billing.stripeCustomerId)}
      lettersThisMonth={lettersThisMonth}
      lettersPerMonth={
        Number.isFinite(limits.lettersPerMonth) ? limits.lettersPerMonth : null
      }
      membersUsed={family.memberIds.length}
      maxMembers={limits.maxMembers}
      languagesLabel={
        limits.languages === "all"
          ? "All supported languages"
          : limits.languages.join(", ")
      }
      prices={{
        monthly: BILLING_PRICES.monthly,
        yearly: BILLING_PRICES.yearly,
      }}
      checkoutResult={checkoutResult}
    />
  );
}
