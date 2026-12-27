import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return (
    <PlaceholderPage
      title="Settings"
      description="Your account, language preferences, data controls, and privacy choices."
      points={[
        "Choose your family's preferred language for summaries.",
        "Update your name, email, and password.",
        "Delete a letter or your account and see what is removed.",
      ]}
    />
  );
}
