import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { getFamilyLetters } from "@/lib/letters";
import {
  canAddFamilyMember,
  canSendLetter,
  countLettersThisMonth,
  getPlanLimits,
} from "@/lib/plans";
import { store, storeDriver } from "@/lib/store";
import type { Letter, SummaryRecord } from "@/lib/types";
import styles from "./dashboard.module.css";

export const metadata: Metadata = {
  title: "Dashboard",
};

function formatDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDeadlineDate(value: string): string {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function statusBadgeClass(status: Letter["status"]): string {
  if (status === "ready") return "badge badge-accent";
  if (status === "failed") return `badge ${styles.failedBadge}`;
  return "badge";
}

function statusText(status: Letter["status"]): string {
  if (status === "ready") return "Ready";
  if (status === "failed") return "Could not read";
  if (status === "processing") return "Reading";
  return "Queued";
}

export default async function DashboardPage() {
  const user = await requireUser("/app");
  const family = await getCurrentFamily(user);
  if (!family) return null;

  const allLetters = await store.list<Letter>("letters");
  const familyLetters = await getFamilyLetters(family.id);
  const usedThisMonth = countLettersThisMonth(allLetters, family.id);
  const letterQuota = canSendLetter(family, usedThisMonth);
  const memberQuota = canAddFamilyMember(family);
  const limits = getPlanLimits(family.plan);
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const demoOn = isDemoMode();
  const driver = storeDriver();
  const unlimitedLetters = !Number.isFinite(limits.lettersPerMonth);

  const lettersWithSummaries = await Promise.all(
    familyLetters.map(async (letter) => {
      let summary: SummaryRecord | null = null;
      if (letter.summaryId) {
        const candidate = await store.get<SummaryRecord>(
          "summaries",
          letter.summaryId,
        );
        if (candidate && candidate.familyId === family.id) {
          summary = candidate;
        }
      }
      return { letter, summary };
    }),
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="status-row" style={{ marginBottom: 10 }}>
            <span className="badge badge-accent">{limits.label} plan</span>
            {demoOn ? <span className="badge">Demo mode</span> : null}
          </div>
          <h1 className="page-title">Hello, {firstName}</h1>
          <p className="page-sub">
            This is your family workspace for letters, deadlines, and next
            steps. Upload a bill or notice and PlainLetter will make it clear.
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-primary" href="/app/new">
            Send a letter
          </Link>
          <Link className="btn btn-secondary" href="/app/deadlines">
            View deadlines
          </Link>
        </div>
      </div>

      <div className="section-stack">
        <div className="grid">
          <section className="card" aria-labelledby="usage-title">
            <h2 id="usage-title" className="card-title">
              Letters this month
            </h2>
            <p className="metric" style={{ marginTop: 12 }}>
              {usedThisMonth}
              <span className="metric-sub">
                {" "}
                / {unlimitedLetters ? "Unlimited" : limits.lettersPerMonth}
              </span>
            </p>
            <p className="card-text">
              {unlimitedLetters
                ? "Your plan includes unlimited letter summaries."
                : letterQuota.allowed
                  ? `You can send ${letterQuota.remaining} more this month.`
                  : "You have reached this month's limit."}
            </p>
          </section>

          <section className="card" aria-labelledby="members-title">
            <h2 id="members-title" className="card-title">
              Family members
            </h2>
            <p className="metric" style={{ marginTop: 12 }}>
              {memberQuota.used}
              <span className="metric-sub"> / {limits.maxMembers}</span>
            </p>
            <p className="card-text">
              {memberQuota.allowed
                ? `You can add ${memberQuota.remaining} more ${
                    memberQuota.remaining === 1 ? "person" : "people"
                  } on this plan.`
                : "Your family workspace is at its member limit."}
            </p>
          </section>

          <section className="card" aria-labelledby="status-title">
            <h2 id="status-title" className="card-title">
              Workspace status
            </h2>
            <ul className="list-plain" style={{ marginTop: 12 }}>
              <li>
                Storage: {driver === "blob" ? "Vercel Blob (private)" : "local filesystem"}
              </li>
              <li>Demo fallbacks: {demoOn ? "on" : "off"}</li>
              <li>
                Languages: {limits.languages === "all" ? "All supported" : limits.languages.join(", ")}
              </li>
            </ul>
          </section>
        </div>

        <section className={styles.lettersSection} aria-labelledby="letters-title">
          <div className={styles.sectionHead}>
            <h2 id="letters-title" className={styles.sectionTitle}>
              Your letters
            </h2>
            {familyLetters.length > 0 ? (
              <span className={styles.sectionCount}>
                {familyLetters.length} {familyLetters.length === 1 ? "letter" : "letters"}
              </span>
            ) : null}
          </div>

          {lettersWithSummaries.length === 0 ? (
            <div className={`card card-warm ${styles.emptyState}`}>
              <h3 className="card-title">No letters yet</h3>
              <p className="card-text">
                Send a letter by uploading a PDF or photo, pasting the text, or
                trying a sample IRS notice, hospital bill, or USCIS request.
              </p>
              <div className={styles.emptyActions}>
                <Link className="btn btn-primary btn-sm" href="/app/new">
                  Send a letter
                </Link>
                <Link className="btn btn-secondary btn-sm" href="/app/new">
                  Try a sample letter
                </Link>
              </div>
            </div>
          ) : (
            <ul className={styles.letterList}>
              {lettersWithSummaries.map(({ letter, summary }) => {
                const data = summary?.data ?? null;
                const title = data?.document_type
                  ? data.document_type
                  : letter.letterType && letter.letterType !== "Not sure"
                    ? letter.letterType
                    : letter.fileName;
                const deadlineLabel = data?.deadline.date
                  ? formatDeadlineDate(data.deadline.date)
                  : data?.deadline.date_text || "No deadline found";
                return (
                  <li key={letter.id} className={`card ${styles.letterItem}`}>
                    <div className={styles.letterTop}>
                      <h3 className={styles.letterTitle}>{title}</h3>
                      <div className="status-row">
                        {data?.urgent_review ? (
                          <span className={`badge ${styles.urgentBadge}`}>
                            Needs urgent review
                          </span>
                        ) : null}
                        <span className={statusBadgeClass(letter.status)}>
                          {statusText(letter.status)}
                        </span>
                      </div>
                    </div>
                    <div className={styles.letterMeta}>
                      <span>{letter.fileName}</span>
                      <span>For: {letter.whose}</span>
                      <span>Added {formatDay(letter.createdAt)}</span>
                      <span>Delete by {formatDay(letter.deleteAt)}</span>
                    </div>
                    {data ? (
                      <p className={styles.letterVerdict}>{data.verdict}</p>
                    ) : letter.status === "failed" ? (
                      <p className={styles.letterVerdict}>
                        {letter.error || "We could not read this letter. Try again or paste the text."}
                      </p>
                    ) : (
                      <p className={styles.letterVerdict}>
                        We are still reading this letter.
                      </p>
                    )}
                    <div className={styles.letterFooter}>
                      <span
                        className={`${styles.deadline} ${
                          data?.deadline.date ? "" : styles.deadlineMuted
                        }`}
                      >
                        {data?.deadline.date
                          ? `Deadline: ${deadlineLabel}`
                          : letter.status === "ready"
                            ? deadlineLabel
                            : "Deadline: checking"}
                      </span>
                      <Link
                        className={styles.linkButton}
                        href={`/app/letters/${letter.id}`}
                      >
                        View summary
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <p className="note">
          PlainLetter explains documents and is not legal, medical, or tax
          advice. Every letter is set to be deleted 30 days after upload by
          default.
        </p>
      </div>
    </div>
  );
}
