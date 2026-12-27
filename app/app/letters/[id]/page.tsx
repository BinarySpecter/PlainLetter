import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteLetterButton } from "@/components/delete-letter-button";
import { FeedbackButtons } from "@/components/feedback-buttons";
import { ReadAloud } from "@/components/read-aloud";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import { getLetterBundle } from "@/lib/letters";
import { DISCLAIMER } from "@/lib/options";
import type { LetterSummary } from "@/lib/types";
import styles from "./summary.module.css";

export const metadata: Metadata = {
  title: "Letter summary",
};

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

interface PageProps {
  params: Promise<{ id: string }>;
}

function formatDate(value: string): string {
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

function formatMoney(amount: number | null, currency: string | null): string {
  if (amount === null || amount === undefined) return "Not stated";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

function humanizeField(field: string): string {
  return field.replace(/[._]+/g, " ").trim() || "letter text";
}

function statusLabel(status: string): string {
  if (status === "ready") return "Ready";
  if (status === "failed") return "Could not read";
  if (status === "processing") return "Reading";
  return "Queued";
}

function buildReadAloudText(summary: LetterSummary): string {
  const parts: string[] = [
    summary.document_type,
    summary.verdict,
    summary.what_it_means,
  ];
  if (summary.urgent_review) {
    parts.push(
      summary.urgent_reason ||
        "This letter needs attention right away. Contact legal aid or the number on the letter.",
    );
  }
  if (summary.money.amount_due !== null) {
    parts.push(
      `Amount due: ${formatMoney(summary.money.amount_due, summary.money.currency)}.`,
    );
  }
  if (summary.deadline.date) {
    parts.push(
      `Deadline: ${summary.deadline.date_text || summary.deadline.date}.`,
    );
  } else if (summary.deadline.date_text) {
    parts.push(summary.deadline.date_text);
  }
  if (summary.next_steps.length > 0) {
    parts.push("Next steps:");
    summary.next_steps.forEach((step, index) => {
      parts.push(`${index + 1}. ${step}`);
    });
  }
  if (summary.warnings.length > 0) {
    parts.push("Warnings:");
    summary.warnings.forEach((warning) => parts.push(warning));
  }
  parts.push(DISCLAIMER);
  return parts.join(" ");
}

export default async function LetterSummaryPage({ params }: PageProps) {
  const { id } = await params;
  const user = await requireUser(`/app/letters/${id}`);
  const family = await getCurrentFamily(user);
  if (!family || !ID_PATTERN.test(id)) notFound();

  const bundle = await getLetterBundle(id, family.id);
  if (!bundle) notFound();
  const { letter, summary, deadlines } = bundle;

  if (letter.status === "failed") {
    return (
      <div className={styles.page}>
        <div className={styles.topRow}>
          <Link className={styles.back} href="/app">
            Back to dashboard
          </Link>
        </div>
        <section className={`card ${styles.failedCard}`}>
          <div className="status-row">
            <span className="badge">Could not read</span>
          </div>
          <h1 className="page-title">We could not read this letter</h1>
          <p className="card-text">
            {letter.error ||
              "Something got in the way while reading this letter. You can try again or paste the text instead."}
          </p>
          <div className={styles.failedActions}>
            <Link className="btn btn-primary" href="/app/new">
              Try again
            </Link>
            <DeleteLetterButton letterId={letter.id} />
          </div>
        </section>
        <p className="note">{DISCLAIMER}</p>
      </div>
    );
  }

  if (letter.status === "processing" || letter.status === "queued") {
    return (
      <div className={styles.page}>
        <div className={styles.topRow}>
          <Link className={styles.back} href="/app">
            Back to dashboard
          </Link>
        </div>
        <section className={`card ${styles.failedCard}`}>
          <div className="status-row">
            <span className="badge badge-accent">Reading</span>
          </div>
          <h1 className="page-title">We are still reading this letter</h1>
          <p className="card-text">
            Check back in a moment. Your summary will appear on this page.
          </p>
          <div className={styles.failedActions}>
            <Link className="btn btn-secondary" href={`/app/letters/${letter.id}`}>
              Refresh
            </Link>
            <DeleteLetterButton letterId={letter.id} />
          </div>
        </section>
        <p className="note">{DISCLAIMER}</p>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className={styles.page}>
        <div className={styles.topRow}>
          <Link className={styles.back} href="/app">
            Back to dashboard
          </Link>
        </div>
        <section className={`card ${styles.failedCard}`}>
          <h1 className="page-title">This summary is not ready</h1>
          <p className="card-text">
            We do not have a summary for this letter yet. You can try sending
            it again.
          </p>
          <div className={styles.failedActions}>
            <Link className="btn btn-primary" href="/app/new">
              Try again
            </Link>
            <DeleteLetterButton letterId={letter.id} />
          </div>
        </section>
        <p className="note">{DISCLAIMER}</p>
      </div>
    );
  }

  const data = summary.data;
  const lowConfidence = data.confidence < 0.6;
  const confidencePercent = Math.round(Math.max(0, Math.min(1, data.confidence)) * 100);
  const deadlineRecord = deadlines[0] ?? null;
  const hasMoney =
    data.money.amount_due !== null ||
    data.money.amount_paid !== null ||
    data.money.amount_disputed !== null ||
    Boolean(data.money.notes);
  const readAloudText = buildReadAloudText(data);

  return (
    <div className={styles.page}>
      <div className={styles.topRow}>
        <Link className={styles.back} href="/app">
          Back to dashboard
        </Link>
        <DeleteLetterButton letterId={letter.id} />
      </div>

      <div className="page-head">
        <div>
          <div className="status-row" style={{ marginBottom: 10 }}>
            <span className="badge badge-accent">{statusLabel(letter.status)}</span>
            <span className="badge">{data.language}</span>
            {data.urgent_review ? (
              <span className="badge" style={{ color: "var(--error)" }}>
                Needs urgent review
              </span>
            ) : null}
          </div>
          <h1 className="page-title">{data.document_type}</h1>
          <p className="metaLine">
            {letter.fileName} / For: {letter.whose} / Added {formatDate(letter.createdAt)}
          </p>
        </div>
      </div>

      {data.urgent_review ? (
        <section className={styles.urgentBanner} role="alert">
          <h2 className={styles.urgentTitle}>This needs attention right away</h2>
          <p className={styles.urgentText}>
            Contact a lawyer, legal aid, or the emergency number on the letter
            right away. If someone is in danger, call 911. Do not wait.
          </p>
          {data.urgent_reason ? (
            <p className={styles.urgentReason}>{data.urgent_reason}</p>
          ) : null}
        </section>
      ) : null}

      <ReadAloud text={readAloudText} language={data.language} />

      <section className={`card ${styles.summaryCard}`} aria-labelledby="verdict-title">
        <h2 id="verdict-title" className={styles.sectionTitle}>
          The short answer
        </h2>
        <p className={styles.verdict}>{data.verdict}</p>
        <h2 className={styles.sectionTitle}>What it means</h2>
        <p className={styles.meaning}>{data.what_it_means}</p>
        {data.issuer || data.issuer_contact.phone || data.issuer_contact.reference_numbers.length > 0 ? (
          <div className={styles.detail}>
            <span className={styles.detailLabel}>Sender and details</span>
            {data.issuer ? (
              <span className={styles.detailValue}>{data.issuer}</span>
            ) : null}
            {data.issuer_contact.phone ? (
              <span className={styles.detailText}>Phone: {data.issuer_contact.phone}</span>
            ) : null}
            {data.issuer_contact.reference_numbers.length > 0 ? (
              <span className={styles.detailText}>
                Reference numbers: {data.issuer_contact.reference_numbers.join(", ")}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      <div className={styles.gridTwo}>
        <section className={`card ${styles.cardStack}`} aria-labelledby="money-title">
          <h2 id="money-title" className={styles.sectionTitle}>
            Money
          </h2>
          {hasMoney ? (
            <>
              {data.money.amount_due !== null ? (
                <div className={styles.detail}>
                  <span className={styles.detailLabel}>Amount due</span>
                  <span className={styles.detailValue}>
                    {formatMoney(data.money.amount_due, data.money.currency)}
                  </span>
                </div>
              ) : null}
              {data.money.amount_paid !== null ? (
                <div className={styles.detail}>
                  <span className={styles.detailLabel}>Amount paid</span>
                  <span className={styles.detailValue}>
                    {formatMoney(data.money.amount_paid, data.money.currency)}
                  </span>
                </div>
              ) : null}
              {data.money.amount_disputed !== null ? (
                <div className={styles.detail}>
                  <span className={styles.detailLabel}>Amount in question</span>
                  <span className={styles.detailValue}>
                    {formatMoney(data.money.amount_disputed, data.money.currency)}
                  </span>
                </div>
              ) : null}
              {data.money.notes ? (
                <p className={styles.detailText}>{data.money.notes}</p>
              ) : null}
            </>
          ) : (
            <p className={styles.detailText}>No amount was found in this letter.</p>
          )}
        </section>

        <section className={`card ${styles.cardStack}`} aria-labelledby="deadline-title">
          <h2 id="deadline-title" className={styles.sectionTitle}>
            Deadline
          </h2>
          {data.deadline.date ? (
            <div className={styles.detail}>
              <span className={styles.detailLabel}>Date</span>
              <span className={styles.detailValue}>
                <time dateTime={data.deadline.date}>
                  {formatDeadlineDate(data.deadline.date)}
                </time>
              </span>
              {data.deadline.date_text ? (
                <span className={styles.detailText}>{data.deadline.date_text}</span>
              ) : null}
            </div>
          ) : (
            <p className={styles.detailText}>
              {data.deadline.date_text || "No deadline found in the letter."}
            </p>
          )}
          {data.deadline.consequence_if_missed ? (
            <p className={styles.detailText}>
              If it is missed: {data.deadline.consequence_if_missed}
            </p>
          ) : null}
          {deadlineRecord ? (
            <a
              className={styles.calendarLink}
              href={`/api/deadlines/${deadlineRecord.id}/ics`}
            >
              Add to calendar (.ics)
            </a>
          ) : null}
        </section>
      </div>

      <section className={`card ${styles.cardStack}`} aria-labelledby="steps-title">
        <h2 id="steps-title" className={styles.sectionTitle}>
          Next steps
        </h2>
        <ol className={styles.list}>
          {data.next_steps.map((step, index) => (
            <li key={`${index}-${step.slice(0, 24)}`}>{step}</li>
          ))}
        </ol>
      </section>

      <div className={styles.gridTwo}>
        <section className={`card ${styles.cardStack}`} aria-labelledby="docs-title">
          <h2 id="docs-title" className={styles.sectionTitle}>
            Documents needed
          </h2>
          {data.documents_needed.length > 0 ? (
            <ul className={styles.plainList}>
              {data.documents_needed.map((item, index) => (
                <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className={styles.detailText}>No documents are listed in this letter.</p>
          )}
        </section>

        <section className={`card ${styles.cardStack}`} aria-labelledby="rights-title">
          <h2 id="rights-title" className={styles.sectionTitle}>
            Rights and options
          </h2>
          {data.rights_or_options.length > 0 ? (
            <ul className={styles.plainList}>
              {data.rights_or_options.map((item, index) => (
                <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className={styles.detailText}>No options are listed in this letter.</p>
          )}
        </section>
      </div>

      <section className={`card ${styles.cardStack}`} aria-labelledby="warnings-title">
        <h2 id="warnings-title" className={styles.sectionTitle}>
          Warnings
        </h2>
        {data.warnings.length > 0 ? (
          <ul className={`${styles.plainList} ${styles.warningList}`}>
            {data.warnings.map((warning, index) => (
              <li key={`${index}-${warning.slice(0, 24)}`}>{warning}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.detailText}>No warnings were noted for this letter.</p>
        )}
      </section>

      <section className={`card ${styles.cardStack}`} aria-labelledby="quotes-title">
        <h2 id="quotes-title" className={styles.sectionTitle}>
          From the letter
        </h2>
        {data.source_quotes.length > 0 ? (
          <div className={styles.quoteList}>
            {data.source_quotes.map((quote, index) => (
              <blockquote
                key={`${index}-${quote.quote.slice(0, 24)}`}
                className={styles.quote}
              >
                <p className={styles.quoteText}>&ldquo;{quote.quote}&rdquo;</p>
                <cite className={styles.quoteCite}>
                  {humanizeField(quote.field)}
                  {quote.page !== null ? `, page ${quote.page}` : ""}
                </cite>
              </blockquote>
            ))}
          </div>
        ) : (
          <p className={styles.detailText}>
            No source quotes were found to check this summary against the letter.
          </p>
        )}
      </section>

      <section className={`card ${styles.cardStack}`} aria-labelledby="uncertainty-title">
        <h2 id="uncertainty-title" className={styles.sectionTitle}>
          Uncertainties
        </h2>
        {data.uncertainties.length > 0 ? (
          <ul className={styles.plainList}>
            {data.uncertainties.map((item, index) => (
              <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.detailText}>No uncertainties were noted.</p>
        )}
        <div className={styles.confidenceRow}>
          <span className={`badge ${lowConfidence ? styles.badgeLow : ""}`}>
            {lowConfidence
              ? `Low confidence: ${confidencePercent}%`
              : `Confidence: ${confidencePercent}%`}
          </span>
          <div
            className={styles.bar}
            role="meter"
            aria-label="Summary confidence"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={confidencePercent}
          >
            <div
              className={`${styles.barFill} ${lowConfidence ? styles.barFillLow : ""}`}
              style={{ width: `${confidencePercent}%` }}
            />
          </div>
        </div>
        {lowConfidence ? (
          <p className={styles.detailText}>
            Some details may be unclear. Check the original letter before acting.
          </p>
        ) : null}
      </section>

      <section className={`card ${styles.cardStack}`} aria-label="Feedback">
        <FeedbackButtons
          summaryId={summary.id}
          initialFeedback={summary.feedback ?? null}
        />
      </section>

      <section
        className={`card ${styles.sharePlaceholder}`}
        aria-labelledby="share-title"
      >
        <h2 id="share-title" className={styles.sectionTitle}>
          Share this summary
        </h2>
        <p className="card-text">
          Share controls for family members will be added in the next update.
        </p>
      </section>

      <p className="note">{DISCLAIMER}</p>
    </div>
  );
}
