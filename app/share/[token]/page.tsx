import type { Metadata } from "next";
import Link from "next/link";
import { ReadAloud } from "@/components/read-aloud";
import { DISCLAIMER } from "@/lib/options";
import { getShareByToken, type PublicShareSummary } from "@/lib/share";
import styles from "./share-view.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shared PlainLetter summary",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ token: string }>;
}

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

function buildReadAloudText(summary: PublicShareSummary): string {
  const parts: string[] = [
    summary.documentType,
    summary.verdict,
    summary.whatItMeans,
  ];
  if (summary.urgentReview) {
    parts.push(
      summary.urgentReason ||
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
  if (summary.nextSteps.length > 0) {
    parts.push("Next steps:");
    summary.nextSteps.forEach((step, index) => {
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

function BrandHeader() {
  return (
    <header className={styles.header}>
      <Link className={styles.brand} href="/" aria-label="PlainLetter home">
        <img
          className={styles.mark}
          src="/favicon.svg"
          width={32}
          height={32}
          alt=""
        />
        <span className={styles.brandName}>PlainLetter</span>
      </Link>
      <div className={styles.headerBadges}>
        <span className="badge badge-accent">Shared summary</span>
        <span className="badge">Shared with you</span>
      </div>
    </header>
  );
}

export default async function SharedSummaryPage({ params }: PageProps) {
  const { token } = await params;
  const share = await getShareByToken(token);

  if (!share) {
    return (
      <main className={styles.shell}>
        <div className={styles.inactiveContainer}>
          <BrandHeader />
          <section className={`card ${styles.inactiveCard}`}>
            <h1 className="auth-title">This share link is no longer active</h1>
            <p className="auth-sub">
              It may have expired or been revoked by the person who shared it.
              Ask them for a new link if you still need to see the summary.
            </p>
            <div className={styles.inactiveActions}>
              <Link className="btn btn-primary" href="/">
                Go to PlainLetter
              </Link>
            </div>
          </section>
          <p className={styles.footNote}>{DISCLAIMER}</p>
        </div>
      </main>
    );
  }

  const data = share;
  const lowConfidence = data.confidence < 0.6;
  const confidencePercent = Math.round(
    Math.max(0, Math.min(1, data.confidence)) * 100,
  );
  const hasMoney =
    data.money.amount_due !== null ||
    data.money.amount_paid !== null ||
    data.money.amount_disputed !== null ||
    Boolean(data.money.notes);
  const readAloudText = buildReadAloudText(data);
  const expiryText = data.expiresAt
    ? `This link expires on ${formatDeadlineDate(data.expiresAt.slice(0, 10))}. Ask the person who shared it to revoke it if needed.`
    : "Ask the person who shared this summary to revoke it if needed.";

  return (
    <main className={styles.shell}>
      <div className={styles.container}>
        <BrandHeader />

        <div className={styles.intro}>
          <h1 className="page-title">{data.documentType}</h1>
          <p className={styles.meta}>
            Shared summary / Added {formatDay(data.createdAt)}
          </p>
        </div>

        {data.urgentReview ? (
          <section className={styles.urgentBanner} role="alert">
            <h2 className={styles.urgentTitle}>This needs attention right away</h2>
            <p className={styles.urgentText}>
              Contact a lawyer, legal aid, or the emergency number on the letter
              right away. If someone is in danger, call 911. Do not wait.
            </p>
            {data.urgentReason ? (
              <p className={styles.urgentReason}>{data.urgentReason}</p>
            ) : null}
          </section>
        ) : null}

        <ReadAloud text={readAloudText} language={data.language} />

        <section
          className={`card ${styles.cardStack}`}
          aria-labelledby="verdict-title"
        >
          <h2 id="verdict-title" className={styles.sectionTitle}>
            The short answer
          </h2>
          <p className={styles.verdict}>{data.verdict}</p>
          <h2 className={styles.sectionTitle}>What it means</h2>
          <p className={styles.meaning}>{data.whatItMeans}</p>
        </section>

        <div className={styles.gridTwo}>
          <section
            className={`card ${styles.cardStack}`}
            aria-labelledby="money-title"
          >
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
                      {formatMoney(
                        data.money.amount_disputed,
                        data.money.currency,
                      )}
                    </span>
                  </div>
                ) : null}
                {data.money.notes ? (
                  <p className={styles.detailText}>{data.money.notes}</p>
                ) : null}
              </>
            ) : (
              <p className={styles.detailText}>
                No amount was found in this letter.
              </p>
            )}
          </section>

          <section
            className={`card ${styles.cardStack}`}
            aria-labelledby="deadline-title"
          >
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
                  <span className={styles.detailText}>
                    {data.deadline.date_text}
                  </span>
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
          </section>
        </div>

        <section
          className={`card ${styles.cardStack}`}
          aria-labelledby="steps-title"
        >
          <h2 id="steps-title" className={styles.sectionTitle}>
            Next steps
          </h2>
          {data.nextSteps.length > 0 ? (
            <ol className={styles.list}>
              {data.nextSteps.map((step, index) => (
                <li key={`${index}-${step.slice(0, 24)}`}>{step}</li>
              ))}
            </ol>
          ) : (
            <p className={styles.detailText}>No next steps were listed.</p>
          )}
        </section>

        <div className={styles.gridTwo}>
          <section
            className={`card ${styles.cardStack}`}
            aria-labelledby="docs-title"
          >
            <h2 id="docs-title" className={styles.sectionTitle}>
              Documents needed
            </h2>
            {data.documentsNeeded.length > 0 ? (
              <ul className={styles.plainList}>
                {data.documentsNeeded.map((item, index) => (
                  <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className={styles.detailText}>
                No documents are listed in this letter.
              </p>
            )}
          </section>

          <section
            className={`card ${styles.cardStack}`}
            aria-labelledby="rights-title"
          >
            <h2 id="rights-title" className={styles.sectionTitle}>
              Rights and options
            </h2>
            {data.rightsOrOptions.length > 0 ? (
              <ul className={styles.plainList}>
                {data.rightsOrOptions.map((item, index) => (
                  <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className={styles.detailText}>
                No options are listed in this letter.
              </p>
            )}
          </section>
        </div>

        <section
          className={`card ${styles.cardStack}`}
          aria-labelledby="warnings-title"
        >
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
            <p className={styles.detailText}>
              No warnings were noted for this letter.
            </p>
          )}
        </section>

        <section
          className={`card ${styles.cardStack}`}
          aria-labelledby="quotes-title"
        >
          <h2 id="quotes-title" className={styles.sectionTitle}>
            From the letter
          </h2>
          {data.sourceQuotes.length > 0 ? (
            <div className={styles.quoteList}>
              {data.sourceQuotes.map((quote, index) => (
                <blockquote
                  key={`${index}-${quote.quote.slice(0, 24)}`}
                  className={styles.quote}
                >
                  <p className={styles.quoteText}>
                    &ldquo;{quote.quote}&rdquo;
                  </p>
                  <cite className={styles.quoteCite}>
                    {humanizeField(quote.field)}
                    {quote.page !== null ? `, page ${quote.page}` : ""}
                  </cite>
                </blockquote>
              ))}
            </div>
          ) : (
            <p className={styles.detailText}>
              No source quotes were found to check this summary against the
              letter.
            </p>
          )}
        </section>

        <section
          className={`card ${styles.cardStack}`}
          aria-labelledby="uncertainty-title"
        >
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
          {lowConfidence ? (
            <>
              <div className={styles.confidenceRow}>
                <span className={`badge ${styles.badgeLow}`}>
                  Low confidence: {confidencePercent}%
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
                    className={`${styles.barFill} ${styles.barFillLow}`}
                    style={{ width: `${confidencePercent}%` }}
                  />
                </div>
              </div>
              <p className={styles.detailText}>
                Some details may be unclear. Check the original letter before
                acting.
              </p>
            </>
          ) : null}
        </section>

        <footer className={styles.footer}>
          <p className={styles.expiry}>{expiryText}</p>
          <p className="note">{DISCLAIMER}</p>
          <p className={styles.footNote}>
            Shared with PlainLetter. PlainLetter explains documents; it does not
            replace the original letter or professional advice.
          </p>
        </footer>
      </div>
    </main>
  );
}
