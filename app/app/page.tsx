import type { Metadata } from "next";
import Link from "next/link";
import {
  getCurrentFamily,
  requireUser,
} from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import {
  canAddFamilyMember,
  canSendLetter,
  countLettersThisMonth,
  getPlanLimits,
} from "@/lib/plans";
import { store, storeDriver } from "@/lib/store";
import type { Letter } from "@/lib/types";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const user = await requireUser("/app");
  const family = await getCurrentFamily(user);
  if (!family) return null;

  const letters = await store.list<Letter>("letters");
  const usedThisMonth = countLettersThisMonth(letters, family.id);
  const letterQuota = canSendLetter(family, usedThisMonth);
  const memberQuota = canAddFamilyMember(family);
  const limits = getPlanLimits(family.plan);
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const demoOn = isDemoMode();
  const driver = storeDriver();
  const unlimitedLetters = !Number.isFinite(limits.lettersPerMonth);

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
              <li>Languages: {limits.languages === "all" ? "All supported" : limits.languages.join(", ")}</li>
            </ul>
          </section>
        </div>

        <section className="card card-warm">
          <h2 className="card-title">Send your first letter</h2>
          <p className="card-text">
            In the next update you will upload a photo or PDF of a bill,
            insurance notice, or official letter. PlainLetter will pull out
            what it means, the deadline, and the next step in your family&apos;s
            language.
          </p>
          <div className="page-actions" style={{ marginTop: 16 }}>
            <Link className="btn btn-primary btn-sm" href="/app/new">
              Send a letter
            </Link>
            <Link className="btn btn-secondary btn-sm" href="/app/family">
              Invite family
            </Link>
          </div>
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
