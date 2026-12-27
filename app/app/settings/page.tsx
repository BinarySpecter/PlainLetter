import type { Metadata } from "next";
import { AccountSettings } from "@/components/account-settings";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import { billingMode } from "@/lib/billing";
import { emailProvider, isDemoMode } from "@/lib/config";
import { getPlanLimits } from "@/lib/plans";
import { storeDriver } from "@/lib/store";

export const metadata: Metadata = {
  title: "Settings",
};

export default async function SettingsPage() {
  const user = await requireUser("/app/settings");
  const family = await getCurrentFamily(user);
  if (!family) return null;

  return (
    <AccountSettings
      name={user.name}
      email={user.email}
      role={user.role}
      familyName={family.name}
      planLabel={getPlanLimits(family.plan).label}
      storageLabel={
        storeDriver() === "blob"
          ? "Vercel Blob (private)"
          : "Local filesystem"
      }
      demoMode={isDemoMode()}
      billingDemo={billingMode() === "demo"}
      emailOutbox={emailProvider() === "outbox"}
      isOwner={family.ownerId === user.id}
    />
  );
}
