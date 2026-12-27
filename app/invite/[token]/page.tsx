import type { Metadata } from "next";
import Link from "next/link";
import { AcceptInviteButton } from "@/components/accept-invite-button";
import { LogoutButton } from "@/components/logout-button";
import { getCurrentUser } from "@/lib/auth";
import { getInvitePreview } from "@/lib/family";
import { DISCLAIMER } from "@/lib/options";
import styles from "./invite.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Family invite",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ token: string }>;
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

function statusCopy(status: string): { title: string; body: string } {
  if (status === "accepted") {
    return {
      title: "This invite has already been used",
      body: "This invitation was already accepted. If you are signed in, open your family workspace to see the members.",
    };
  }
  if (status === "expired") {
    return {
      title: "This invite has expired",
      body: "Invites last 7 days. Ask the family owner to send you a new invite and try again.",
    };
  }
  return {
    title: "This invite link is not valid",
    body: "Check that you copied the whole link, or ask the family owner to send a new invite.",
  };
}

export default async function InvitePage({ params }: PageProps) {
  const { token } = await params;
  const [preview, user] = await Promise.all([
    getInvitePreview(token),
    getCurrentUser(),
  ]);

  const invitePath = `/invite/${token}`;

  return (
    <main className={styles.shell}>
      <Link className={styles.brand} href="/" aria-label="PlainLetter home">
        <img
          className={styles.mark}
          src="/favicon.svg"
          width={36}
          height={36}
          alt=""
        />
        <span className={styles.brandName}>PlainLetter</span>
      </Link>

      {preview.status !== "valid" || !preview.familyName || !preview.email ? (
        <section
          className={`card ${styles.card}`}
          aria-labelledby="invite-title"
        >
          <span className="badge">Family invite</span>
          <h1 id="invite-title" className={styles.title}>
            {statusCopy(preview.status).title}
          </h1>
          <p className={styles.sub}>{statusCopy(preview.status).body}</p>
          <div className={styles.actions}>
            {user ? (
              <Link className="btn btn-primary" href="/app">
                Open your dashboard
              </Link>
            ) : (
              <Link className="btn btn-primary" href="/login">
                Sign in
              </Link>
            )}
            <Link className="btn btn-secondary" href="/">
              Go home
            </Link>
          </div>
        </section>
      ) : (
        <section
          className={`card ${styles.card}`}
          aria-labelledby="invite-title"
        >
          <span className="badge badge-accent">Family invite</span>
          <h1 id="invite-title" className={styles.title}>
            {preview.inviterName
              ? `${preview.inviterName} invited you to join ${preview.familyName}`
              : `You are invited to join ${preview.familyName}`}
          </h1>
          <p className={styles.sub}>
            This invite is for <strong>{preview.email}</strong>.
            {preview.expiresAt
              ? ` It expires on ${formatDeadlineDate(preview.expiresAt.slice(0, 10))}.`
              : ""}
          </p>

          {!user ? (
            <>
              <p className={styles.body}>
                Sign in or create an account with {preview.email} to accept the
                invite. Once you join, you can see this family&apos;s letters,
                deadlines, and next steps.
              </p>
              <div className={styles.actions}>
                <Link
                  className="btn btn-primary"
                  href={`/login?next=${encodeURIComponent(invitePath)}`}
                >
                  Sign in to accept
                </Link>
                <Link
                  className="btn btn-secondary"
                  href={`/signup?next=${encodeURIComponent(invitePath)}`}
                >
                  Create an account
                </Link>
              </div>
            </>
          ) : user.email.toLowerCase() !== preview.email.toLowerCase() ? (
            <>
              <p className="error-text" role="alert">
                This invite is for {preview.email}. You are signed in as{" "}
                {user.email}.
              </p>
              <p className={styles.body}>
                Sign out, then open this invite link again and sign in with the
                invited email address.
              </p>
              <div className={styles.actions}>
                <LogoutButton />
                <Link className="btn btn-ghost" href="/app/family">
                  Back to your family
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className={styles.body}>
                You are signed in as {user.email}. Joining adds you to the
                family workspace so you can see its letters, deadlines, and
                summaries.
              </p>
              <AcceptInviteButton token={token} />
            </>
          )}
        </section>
      )}

      <p className={styles.foot}>{DISCLAIMER}</p>
    </main>
  );
}
