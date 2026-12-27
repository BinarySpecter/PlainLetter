import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = {
  title: "Family",
};

export default function FamilyPage() {
  return (
    <PlaceholderPage
      title="Family"
      description="Share the paperwork load with siblings, relatives, and caregivers you trust."
      points={[
        "Invite family members by email and manage who can view letters.",
        "See your plan member limit and upgrade when you need more seats.",
        "Share a single letter with a secure, expiring link.",
      ]}
    />
  );
}
