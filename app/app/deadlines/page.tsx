import type { Metadata } from "next";
import Link from "next/link";
import { DeadlineManager } from "@/components/deadline-manager";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import {
  getFamilyDeadlines,
  resolveLetterDocType,
} from "@/lib/deadlines";
import { getFamilyLetters } from "@/lib/letters";

export const metadata: Metadata = {
  title: "Deadlines",
};

export default async function DeadlinesPage() {
  const user = await requireUser("/app/deadlines");
  const family = await getCurrentFamily(user);
  if (!family) return null;

  const deadlines = await getFamilyDeadlines(family.id);
  const letters = await getFamilyLetters(family.id);
  const letterOptions = await Promise.all(
    letters.map(async (letter) => {
      const docType = await resolveLetterDocType(letter.id, family.id);
      return {
        id: letter.id,
        label: docType || letter.fileName,
      };
    }),
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">Deadlines</h1>
          <p className="page-sub">
            Every date that matters from your family&apos;s letters, plus
            anything you add yourself. Add a deadline to your calendar and mark
            it done when it is handled.
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-primary" href="/app/new">
            Send a letter
          </Link>
        </div>
      </div>
      <div className="section-stack">
        <DeadlineManager
          initialDeadlines={deadlines}
          letters={letterOptions}
          today={today}
        />
      </div>
    </div>
  );
}
