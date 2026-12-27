import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = {
  title: "Billing",
};

export default function BillingPage() {
  return (
    <PlaceholderPage
      title="Billing"
      description="Manage your plan, founding offer, and payment details."
      points={[
        "Compare the Free, Family, and Beta plans.",
        "Start or cancel a monthly or yearly subscription.",
        "Download receipts and update your billing details.",
      ]}
    />
  );
}
