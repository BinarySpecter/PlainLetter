import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = {
  title: "Deadlines",
};

export default function DeadlinesPage() {
  return (
    <PlaceholderPage
      title="Deadlines"
      description="Every deadline pulled from your letters, with calendar dates and reminders."
      points={[
        "A combined calendar of letter deadlines for your family.",
        "Mark deadlines done and see what is coming up next.",
        "Email reminders before a deadline arrives.",
      ]}
    />
  );
}
