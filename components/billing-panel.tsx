"use client";

import { useState } from "react";
import type { BillingInfo, PlanId } from "@/lib/types";
import styles from "./billing-panel.module.css";

interface BillingPanelProps {
  familyName: string;
  plan: PlanId;
  planLabel: string;
  status: BillingInfo["status"];
  interval: "month" | "year" | null;
  currentPeriodEnd: string | null;
  founding: boolean;
  demoMode: boolean;
  stripeConfigured: boolean;
  beta: boolean;
  isOwner: boolean;
  hasStripeCustomer: boolean;
  lettersThisMonth: number;
  lettersPerMonth: number | null;
  membersUsed: number;
  maxMembers: number;
  languagesLabel: string;
  prices: { monthly: number; yearly: number };
  checkoutResult: "success" | "canceled" | null;
}

function formatDate(value: string | null): string {
  if (!value) return "Not set";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

function statusLabel(status: BillingInfo["status"]): string {
  if (status === "active") return "Active";
  if (status === "past_due") return "Payment past due";
  if (status === "canceled") return "Canceled";
  if (status === "demo") return "Demo";
  return "No subscription";
}

function intervalLabel(interval: "month" | "year" | null): string {
  if (interval === "year") return "Yearly";
  if (interval === "month") return "Monthly";
  return "None";
}

export function BillingPanel(props: BillingPanelProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function request(
    key: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null> {
    setBusy(key);
    setError(null);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      const data = (await response.json().catch(() => null)) as
        | (Record<string, unknown> & { ok?: boolean; error?: string })
        | null;
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Something went wrong. Please try again.");
      }
      return data;
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Something went wrong. Please try again.",
      );
      setBusy(null);
      return null;
    }
  }

  async function handleCheckout(interval: "month" | "year") {
    const data = await request(
      `checkout-${interval}`,
      "/api/billing/checkout",
      { interval },
    );
    if (!data) return;
    if (typeof data.url === "string" && data.url) {
      window.location.assign(data.url);
      return;
    }
    window.location.reload();
  }

  async function handleDemo(plan: "family" | "free" | "beta") {
    const body =
      plan === "family"
        ? { plan: "family", interval: "month" as const }
        : { plan };
    const data = await request(`demo-${plan}`, "/api/billing/checkout", body);
    if (data) window.location.reload();
  }

  async function handlePortal() {
    const data = await request("portal", "/api/billing/portal", {});
    if (!data) return;
    if (typeof data.url === "string" && data.url) {
      window.location.assign(data.url);
    }
  }

  const busyNow = busy !== null;

  return (
    <div className={styles.wrap}>
      <div className="page-head">
        <div>
          <h1 className="page-title">Billing</h1>
          <p className="page-sub">
            Compare plans, manage your family subscription, and see what your
            plan includes.
          </p>
        </div>
      </div>

      {props.checkoutResult === "success" ? (
        <p className={styles.notice} role="status">
          Checkout complete. Your plan will update shortly.
        </p>
      ) : null}
      {props.checkoutResult === "canceled" ? (
        <p className={styles.notice} role="status">
          Checkout canceled. No charge was made.
        </p>
      ) : null}

      <section className="card" aria-labelledby="current-plan-title">
        <div className={styles.currentHead}>
          <div>
            <h2 id="current-plan-title" className="card-title">
              Current plan
            </h2>
            <p className={styles.planName}>{props.planLabel}</p>
            <p className="card-text">
              Workspace: {props.familyName}
            </p>
          </div>
          <div className="status-row">
            <span className="badge badge-accent">{props.planLabel}</span>
            <span className="badge">{statusLabel(props.status)}</span>
            {props.founding ? (
              <span className="badge badge-accent">Founding price</span>
            ) : null}
          </div>
        </div>

        <dl className={styles.detailGrid}>
          <div className={styles.detailItem}>
            <dt className={styles.label}>Billing status</dt>
            <dd className={styles.value}>{statusLabel(props.status)}</dd>
          </div>
          <div className={styles.detailItem}>
            <dt className={styles.label}>Billing interval</dt>
            <dd className={styles.value}>{intervalLabel(props.interval)}</dd>
          </div>
          <div className={styles.detailItem}>
            <dt className={styles.label}>Current period ends</dt>
            <dd className={styles.value}>
              {formatDate(props.currentPeriodEnd)}
            </dd>
          </div>
          <div className={styles.detailItem}>
            <dt className={styles.label}>Letters this month</dt>
            <dd className={styles.value}>
              {props.lettersThisMonth} /{" "}
              {props.lettersPerMonth === null
                ? "Unlimited"
                : props.lettersPerMonth}
            </dd>
          </div>
          <div className={styles.detailItem}>
            <dt className={styles.label}>Family members</dt>
            <dd className={styles.value}>
              {props.membersUsed} / {props.maxMembers}
            </dd>
          </div>
          <div className={styles.detailItem}>
            <dt className={styles.label}>Languages</dt>
            <dd className={styles.value}>{props.languagesLabel}</dd>
          </div>
        </dl>

        <div className={styles.actions}>
          {props.stripeConfigured && props.hasStripeCustomer ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handlePortal}
              disabled={busyNow || !props.isOwner}
            >
              {busy === "portal" ? "Opening portal..." : "Manage billing"}
            </button>
          ) : null}
          {!props.isOwner ? (
            <p className={styles.ownerNote}>
              Only the family owner can change the plan.
            </p>
          ) : null}
        </div>
      </section>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.plans}>
        <section
          className={styles.planCard}
          aria-labelledby="free-plan-title"
        >
          <div className={styles.planTop}>
            <div>
              <h2 id="free-plan-title" className={styles.planName}>
                Free
              </h2>
              <p className={styles.price}>
                $0 <span className={styles.priceUnit}>forever</span>
              </p>
            </div>
            {props.plan === "free" ? (
              <span className="badge badge-accent">Current plan</span>
            ) : null}
          </div>
          <p className="card-text">
            Start with the basics for one person.
          </p>
          <ul className={styles.featureList}>
            <li>2 letters per month</li>
            <li>1 family member</li>
            <li>English or Spanish summaries</li>
          </ul>
        </section>

        <section
          className={`${styles.planCard} ${styles.planCardFeatured}`}
          aria-labelledby="family-plan-title"
        >
          <div className={styles.planTop}>
            <div>
              <h2 id="family-plan-title" className={styles.planName}>
                Family
              </h2>
              <p className={styles.price}>
                ${props.prices.monthly.toFixed(2)}
                <span className={styles.priceUnit}> / month</span>
              </p>
              <p className={styles.priceAlt}>
                or ${props.prices.yearly} per year
              </p>
            </div>
            {props.plan === "family" ? (
              <span className="badge badge-accent">Current plan</span>
            ) : null}
          </div>
          <p className="card-text">
            For households that share paperwork and deadlines.
          </p>
          <ul className={styles.featureList}>
            <li>Unlimited letters</li>
            <li>Up to 5 family members</li>
            <li>All languages with read-aloud</li>
            <li>Deadline reminders and calendar files</li>
            <li>Shared summaries</li>
          </ul>
          <p className={styles.foundingNote}>
            Founding price for beta users: ${props.prices.monthly.toFixed(2)} a
            month or ${props.prices.yearly} a year.
          </p>
          <div className={styles.actions}>
            {props.isOwner ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleCheckout("month")}
                  disabled={busyNow}
                >
                  {busy === "checkout-month"
                    ? "Starting checkout..."
                    : "Upgrade monthly"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleCheckout("year")}
                  disabled={busyNow}
                >
                  {busy === "checkout-year"
                    ? "Starting checkout..."
                    : "Upgrade yearly"}
                </button>
              </>
            ) : null}
          </div>
        </section>
      </div>

      <p className={styles.betaNote}>
        Free while we test. Plans launch later. Beta users lock in the founding
        price.
      </p>

      {props.demoMode ? (
        <section className={styles.demoBox} aria-labelledby="demo-billing-title">
          <h2 id="demo-billing-title" className={styles.noteTitle}>
            Demo billing: no card is charged.
          </h2>
          <p>
            Stripe is not connected. Plan switches apply right away so you can
            test the full experience.
          </p>
          {props.isOwner ? (
            <div className={styles.actions}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => handleDemo("family")}
                disabled={busyNow}
              >
                {busy === "demo-family"
                  ? "Switching..."
                  : "Switch to Family (demo)"}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDemo("free")}
                disabled={busyNow}
              >
                {busy === "demo-free"
                  ? "Switching..."
                  : "Switch to Free (demo)"}
              </button>
              {props.beta ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleDemo("beta")}
                  disabled={busyNow}
                >
                  {busy === "demo-beta"
                    ? "Switching..."
                    : "Reset to Beta (demo)"}
                </button>
              ) : null}
            </div>
          ) : (
            <p className={styles.ownerNote}>
              Only the family owner can change the plan.
            </p>
          )}
        </section>
      ) : null}

      <p className="note">
        PlainLetter explains documents. It is not legal, medical, or tax
        advice.
      </p>
    </div>
  );
}
