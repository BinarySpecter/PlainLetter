import { emailProvider, isDemoMode } from "./config";
import { store } from "./store";
import type { EmailMessage, Family, Invite, User } from "./types";

export interface OutboxEmail {
  id: string;
  to: string;
  subject: string;
  text: string;
  kind: EmailMessage["kind"];
  status: EmailMessage["status"];
  provider: string;
  createdAt: string;
  sentAt: string | null;
  error: string | null;
}

export function outboxEnabled(): boolean {
  return isDemoMode() || emailProvider() === "outbox";
}

export async function allowedOutboxRecipients(
  user: User,
  family: Family,
  now: Date = new Date(),
): Promise<Set<string>> {
  const allowed = new Set<string>();
  if (user.email) allowed.add(user.email.toLowerCase());

  const users = await store.list<User>("users");
  for (const candidate of users) {
    if (!candidate.deletedAt && candidate.familyId === family.id && candidate.email) {
      allowed.add(candidate.email.toLowerCase());
    }
  }

  const invites = await store.list<Invite>("invites");
  for (const invite of invites) {
    if (invite.familyId !== family.id) continue;
    if (invite.acceptedAt) continue;
    const expiresAt = Date.parse(invite.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) continue;
    if (invite.email) allowed.add(invite.email.toLowerCase());
  }

  return allowed;
}

export async function listOutboxEmails(
  user: User,
  family: Family,
  now: Date = new Date(),
): Promise<OutboxEmail[]> {
  const allowed = await allowedOutboxRecipients(user, family, now);
  const emails = await store.list<EmailMessage>("emails");
  return emails
    .filter((email) => allowed.has(String(email.to || "").toLowerCase()))
    .sort((a, b) => {
      const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (timeDiff !== 0) return timeDiff;
      return b.id.localeCompare(a.id);
    })
    .slice(0, 100)
    .map((email) => ({
      id: email.id,
      to: email.to,
      subject: email.subject,
      text: email.text,
      kind: email.kind,
      status: email.status,
      provider: email.provider,
      createdAt: email.createdAt,
      sentAt: email.sentAt ?? null,
      error: email.error ?? null,
    }));
}
