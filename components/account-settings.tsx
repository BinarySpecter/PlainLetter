"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import styles from "./account-settings.module.css";

interface AccountSettingsProps {
  name: string;
  email: string;
  role: "owner" | "member";
  familyName: string;
  planLabel: string;
  storageLabel: string;
  demoMode: boolean;
  billingDemo: boolean;
  emailOutbox: boolean;
  isOwner: boolean;
}

export function AccountSettings(props: AccountSettingsProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirm }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.error || "Could not delete your account. Please try again.",
        );
      }
      window.location.assign("/");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not delete your account. Please try again.",
      );
      setDeleting(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className="page-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">
            Your account, family workspace, data export, and privacy choices.
          </p>
        </div>
      </div>

      <div className={styles.grid}>
        <section className="card" aria-labelledby="profile-title">
          <h2 id="profile-title" className="card-title">
            Profile
          </h2>
          <dl className={styles.rows}>
            <div className={styles.row}>
              <dt className={styles.rowLabel}>Name</dt>
              <dd className={styles.rowValue}>{props.name}</dd>
            </div>
            <div className={styles.row}>
              <dt className={styles.rowLabel}>Email</dt>
              <dd className={styles.rowValue}>{props.email}</dd>
            </div>
            <div className={styles.row}>
              <dt className={styles.rowLabel}>Role</dt>
              <dd className={styles.rowValue}>
                {props.role === "owner" ? "Family owner" : "Family member"}
              </dd>
            </div>
          </dl>
        </section>

        <section className="card" aria-labelledby="family-title">
          <h2 id="family-title" className="card-title">
            Family and plan
          </h2>
          <dl className={styles.rows}>
            <div className={styles.row}>
              <dt className={styles.rowLabel}>Family workspace</dt>
              <dd className={styles.rowValue}>{props.familyName}</dd>
            </div>
            <div className={styles.row}>
              <dt className={styles.rowLabel}>Current plan</dt>
              <dd className={styles.rowValue}>{props.planLabel}</dd>
            </div>
            <div className={styles.row}>
              <dt className={styles.rowLabel}>Storage</dt>
              <dd className={styles.rowValue}>{props.storageLabel}</dd>
            </div>
          </dl>
          <div className={styles.linkRow}>
            <Link className="btn btn-secondary btn-sm" href="/app/billing">
              Manage plan
            </Link>
          </div>
        </section>
      </div>

      <section className={styles.panel} aria-labelledby="modes-title">
        <h2 id="modes-title" className="card-title">
          App modes
        </h2>
        <ul className={styles.modeList}>
          <li>
            Demo mode: {props.demoMode ? "on" : "off"}
          </li>
          <li>
            Billing: {props.billingDemo ? "demo billing" : "Stripe connected"}
          </li>
          <li>
            Email: {props.emailOutbox ? "outbox (logged)" : "Resend delivery"}
          </li>
        </ul>
        {props.demoMode ? (
          <p className="note">
            Demo mode is on. Billing changes are simulated and email is logged
            in the outbox instead of sent.{" "}
            <Link href="/app/outbox">Open the outbox</Link>.
          </p>
        ) : null}
      </section>

      <section className="card" aria-labelledby="export-title">
        <h2 id="export-title" className="card-title">
          Your data
        </h2>
        <p className="card-text">
          Download a JSON copy of your account, family workspace, letters,
          summaries, deadlines, share link details, invites, and emails sent to
          you. Secrets and storage keys are not included.
        </p>
        <div className={styles.linkRow}>
          <a
            className="btn btn-secondary"
            href="/api/account/export"
            download
          >
            Export my data
          </a>
        </div>
        <div className={styles.securityBlock}>
          <h3 className={styles.subTitle}>Change password</h3>
          <p className="card-text">
            Need a new password? Use the forgot password page and we will email
            you a secure reset link.
          </p>
          <div className={styles.linkRow}>
            <Link className="btn btn-ghost btn-sm" href="/forgot-password">
              Reset password
            </Link>
          </div>
        </div>
      </section>

      <section
        className={`card ${styles.dangerCard}`}
        aria-labelledby="delete-account-title"
      >
        <h2 id="delete-account-title" className="card-title">
          Delete account
        </h2>
        <p className={styles.warning}>
          This deletes your account, letters, summaries, deadlines, and share
          links. This cannot be undone.
        </p>
        {props.isOwner ? (
          <p className="card-text">
            As the family owner, deleting your account also removes the family
            workspace and every letter stored in it.
          </p>
        ) : (
          <p className="card-text">
            Removing a member account keeps family letters for the family.
          </p>
        )}

        <form className={styles.form} onSubmit={handleDelete}>
          <div className="field">
            <label className="label" htmlFor="delete-password">
              Confirm your password
            </label>
            <input
              id="delete-password"
              name="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              disabled={deleting}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="delete-confirm">
              Type DELETE to confirm
            </label>
            <input
              id="delete-confirm"
              name="confirm"
              className="input"
              type="text"
              autoComplete="off"
              placeholder="DELETE"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
              disabled={deleting}
              aria-describedby="delete-help"
            />
            <p id="delete-help" className="help">
              This step protects your account from accidental deletion.
            </p>
          </div>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <div>
            <button
              type="submit"
              className={`btn btn-secondary ${styles.dangerButton}`}
              disabled={deleting}
            >
              {deleting ? "Deleting account..." : "Delete my account"}
            </button>
          </div>
        </form>
      </section>

      <p className="note">
        PlainLetter explains documents. It is not legal, medical, or tax
        advice.
      </p>
    </div>
  );
}
