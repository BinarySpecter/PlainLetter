import type { Metadata } from "next";
import { LetterUploadForm } from "@/components/letter-upload-form";
import { requireUser } from "@/lib/auth";
import { aiProvider } from "@/lib/config";

export const metadata: Metadata = {
  title: "Send a letter",
};

export default async function NewLetterPage() {
  await requireUser("/app/new");
  const demoMode = aiProvider() === "demo";

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">Send a letter</h1>
          <p className="page-sub">
            Upload a bill, notice, or letter, paste the text, or try a sample.
            PlainLetter will explain it in plain words, show the deadline, and
            list the next steps.
          </p>
        </div>
      </div>
      <LetterUploadForm demoMode={demoMode} />
    </div>
  );
}
