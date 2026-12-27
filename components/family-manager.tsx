"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "./family-manager.module.css";

interface FamilyMemberItem {
  id: string;
  name: string;
  email: string;
  role: "owner" | "member";
}

interface InviteItem {
  id: string;
  email: string;
  role: "member";
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

interface FamilyManagerProps {
  familyName: string;
  planLabel: string;
  maxMembers: number;
  members: FamilyMemberItem[];
  initialInvites: InviteItem[];
  currentUserId: string;
  isOwner: boolean;
  demoMode: boolean;
  joined: boolean;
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

function errorFrom(data: unknown, fallback: string): string {
  if (
    data &&
    typeof data === "object" &&
    "error" in data &&
    typeof (data as { error?: unknown }).error === "string"
  ) {
    return (data as { error: string }).error;
  }
  return fallback;
}

export function FamilyManager({
  familyName,
  planLabel,
  maxMembers,
  members: initialMembers,
  initialInvites,
  currentUserId,
  isOwner,
  demoMode,
  joined,
}: FamilyManagerProps) {
  const [members, setMembers] = useState<FamilyMemberItem[]>(initialMembers);
  const [invites, setInvites] = useState<InviteItem[]>(initialInvites);
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteErrorUpgrade, setInviteErrorUpgrade] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [newInviteUrl, setNewInviteUrl] = useState<string | null>(null);
  const [newInviteEmail, setNewInviteEmail] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const atMemberLimit = members.length >= maxMembers;

  const handleInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inviting) return;
    setInviteError(null);
    setInviteErrorUpgrade(false);
    setInviteNotice(null);
    setActionError(null);
    setActionNotice(null);
    if (!email.trim()) {
      setInviteError("Enter an email address to invite.");
      return;
    }
    setInviting(true);
    setCopyState("idle");
    try {
      const response = await fetch("/api/family/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        code?: string;
        upgradePath?: string;
        invite?: InviteItem;
        emailStatus?: string;
        url?: string;
      } | null;
      if (!response.ok || !data?.ok || !data.invite) {
        setInviteError(
          errorFrom(
            data,
            "We could not send this invite right now. Please try again.",
          ),
        );
        if (
          data?.code === "member_limit" ||
          response.status === 403 ||
          Boolean(data?.upgradePath)
        ) {
          setInviteErrorUpgrade(true);
        }
        return;
      }
      setInvites((current) => [
        data.invite!,
        ...current.filter((item) => item.id !== data.invite!.id),
      ]);
      setEmail("");
      setNewInviteUrl(data.url || null);
      setNewInviteEmail(data.invite.email);
      if (data.emailStatus === "sent") {
        setInviteNotice(`Invite email sent to ${data.invite.email}.`);
      } else if (data.emailStatus === "logged") {
        setInviteNotice(
          `Invite created for ${data.invite.email}. Invite email logged in the demo outbox.`,
        );
      } else {
        setInviteNotice(
          `Invite created for ${data.invite.email}, but the email could not be sent. Copy the link below and share it directly.`,
        );
      }
    } catch {
      setInviteError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setInviting(false);
    }
  };

  const handleCopy = async () => {
    if (!newInviteUrl) return;
    try {
      await navigator.clipboard.writeText(newInviteUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    }
  };

  const handleRemove = async (member: FamilyMemberItem) => {
    if (removingId) return;
    const confirmed = window.confirm(
      `Remove ${member.name} from ${familyName}? Their account will move to a new solo workspace and they will lose access to this family's letters.`,
    );
    if (!confirmed) return;
    setRemovingId(member.id);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await fetch(`/api/family/members/${member.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setActionError(
          errorFrom(
            data,
            "We could not remove this member right now. Please try again.",
          ),
        );
        return;
      }
      setMembers((current) =>
        current.filter((item) => item.id !== member.id),
      );
      setActionNotice(`${member.name} was removed from the family workspace.`);
    } catch {
      setActionError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className={styles.wrap}>
      {joined ? (
        <p className={styles.successBanner} role="status">
          You joined the family workspace. Everyone here can now see the
          family&apos;s letters and deadlines.
        </p>
      ) : null}

      <section className={`card ${styles.overview}`} aria-labelledby="family-title">
        <div className={styles.overviewHead}>
          <div>
            <div className="status-row">
              <span className="badge badge-accent">{planLabel} plan</span>
            </div>
            <h2 id="family-title" className={styles.familyName}>
              {familyName}
            </h2>
          </div>
          <div className={styles.seats} aria-label="Family seats used">
            <span className={styles.seatsValue}>
              {members.length} / {maxMembers}
            </span>
            <span className={styles.seatsLabel}>seats used</span>
          </div>
        </div>
        {!isOwner ? (
          <p className="note">
            Only the family owner can invite or remove members. You can still
            view this family&apos;s letters, deadlines, and summaries.
          </p>
        ) : null}
      </section>

      <section className={`card ${styles.section}`} aria-labelledby="members-title">
        <div className={styles.sectionHead}>
          <h2 id="members-title" className={styles.sectionTitle}>
            Members
          </h2>
          <span className={styles.count}>{members.length}</span>
        </div>
        <ul className={styles.memberList}>
          {members.map((member) => {
            const isSelf = member.id === currentUserId;
            const showRemove = isOwner && !isSelf && member.role !== "owner";
            return (
              <li key={member.id} className={styles.memberItem}>
                <div className={styles.memberInfo}>
                  <div className={styles.memberTop}>
                    <span className={styles.memberName}>
                      {member.name}
                      {isSelf ? " (you)" : ""}
                    </span>
                    <span
                      className={`badge ${
                        member.role === "owner" ? "badge-accent" : ""
                      }`}
                    >
                      {member.role === "owner" ? "Owner" : "Member"}
                    </span>
                  </div>
                  <span className={styles.memberEmail}>{member.email}</span>
                </div>
                {showRemove ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleRemove(member)}
                    disabled={removingId === member.id}
                  >
                    {removingId === member.id ? "Removing..." : "Remove"}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
        {actionError ? (
          <p className="error-text" role="alert">
            {actionError}
          </p>
        ) : null}
        {actionNotice ? (
          <p className={styles.notice} role="status">
            {actionNotice}
          </p>
        ) : null}
      </section>

      {isOwner ? (
        <section className={`card ${styles.section}`} aria-labelledby="invite-title">
          <div className={styles.sectionHead}>
            <h2 id="invite-title" className={styles.sectionTitle}>
              Invite a family member
            </h2>
          </div>
          <p className={styles.hint}>
            They will get an email with a link to join this workspace. The
            invite expires in 7 days.
          </p>
          {atMemberLimit ? (
            <p className={styles.limitNote}>
              Your family workspace is at its member limit ({maxMembers}).{" "}
              <Link href="/app/billing">See plans to add more people</Link>.
            </p>
          ) : null}
          <form className={styles.inviteForm} onSubmit={handleInvite} noValidate>
            <div className={styles.inviteRow}>
              <div className={styles.emailField}>
                <label className="label" htmlFor="invite-email">
                  Email address
                </label>
                <input
                  id="invite-email"
                  className="input"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  name="email"
                  placeholder="relative@example.com"
                  maxLength={254}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setInviteError(null);
                    setInviteErrorUpgrade(false);
                  }}
                  aria-invalid={inviteError ? true : undefined}
                  disabled={inviting || atMemberLimit}
                  required
                />
              </div>
              <button
                type="submit"
                className={`btn btn-primary ${styles.inviteButton}`}
                disabled={inviting || atMemberLimit}
              >
                {inviting ? "Sending invite..." : "Invite member"}
              </button>
            </div>
            {inviteError ? (
              <p className="error-text" role="alert">
                {inviteError}
                {inviteErrorUpgrade ? (
                  <>
                    {" "}
                    <Link href="/app/billing">See plans</Link>
                  </>
                ) : null}
              </p>
            ) : null}
          </form>

          {inviteNotice ? (
            <p className={styles.notice} role="status">
              {inviteNotice}
              {demoMode ? " Demo mode uses the local outbox." : ""}
            </p>
          ) : null}

          {newInviteUrl ? (
            <div className={styles.inviteUrlBox}>
              <label className="label" htmlFor="new-invite-url">
                Invite link for {newInviteEmail || "your family member"}
              </label>
              <div className={styles.copyRow}>
                <input
                  ref={urlInputRef}
                  id="new-invite-url"
                  className={`input ${styles.urlInput}`}
                  type="text"
                  readOnly
                  value={newInviteUrl}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleCopy}
                >
                  {copyState === "copied" ? "Copied" : "Copy link"}
                </button>
              </div>
              <p className={styles.copyStatus} aria-live="polite">
                {copyState === "copied"
                  ? "Invite link copied to your clipboard."
                  : copyState === "failed"
                    ? "Could not copy automatically. Select the link and copy it."
                    : "This link works for the invited email address and expires in 7 days."}
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={`card ${styles.section}`} aria-labelledby="pending-title">
        <div className={styles.sectionHead}>
          <h2 id="pending-title" className={styles.sectionTitle}>
            Pending invites
          </h2>
          <span className={styles.count}>{invites.length}</span>
        </div>
        {invites.length === 0 ? (
          <p className={styles.hint}>No pending invites.</p>
        ) : (
          <ul className={styles.inviteList}>
            {invites.map((invite) => (
              <li key={invite.id} className={styles.inviteItem}>
                <div className={styles.inviteInfo}>
                  <span className={styles.inviteEmail}>{invite.email}</span>
                  <span className={styles.inviteMeta}>
                    Invited {formatDate(invite.createdAt)} / Expires{" "}
                    {formatDate(invite.expiresAt)}
                  </span>
                </div>
                <span className="badge">Pending</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="note">
        Family members can view this family&apos;s letters, deadlines, and
        summaries. Letters are set to be deleted 30 days after upload.
        PlainLetter explains documents. It is not legal, medical, or tax
        advice.
      </p>
    </div>
  );
}
