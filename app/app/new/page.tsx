import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = {
  title: "Send a letter",
};

export default function NewLetterPage() {
  return (
    <PlaceholderPage
      title="Send a letter"
      description="Upload a bill, notice, or letter and get a plain summary, deadline, and next step."
      points={[
        "Upload a PDF or photo, or paste the text of a letter.",
        "Tell us whose letter it is and the language your family prefers.",
        "Read a plain summary with source quotes, warnings, and next steps.",
      ]}
    />
  );
}
