import { timingSafeEqual } from "node:crypto";
import { getAppUrl } from "./config";
import { sendEmail } from "./email";
import { cleanupExpiredLetters } from "./letters";
import { store } from "./store";
import type { Deadline, Letter, ShareLink, User } from "./types";

const DISCLAIMER =
  "PlainLetter explains documents. It is not legal, medical, or tax advice.";

export function authorizeCron(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const authorization = request.headers.get("authorization") || "";
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const headerSecret = request.headers.get("x-cron-secret")?.trim();
  const provided = bearer || headerSecret;
  if (!provided) return false;

  const expectedBuffer = Buffer.from(expected, "utf8");
  const providedBuffer = Buffer.from(provided, "utf8");
  if (expectedBuffer.length !== providedBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, providedBuffer);
}

export type ReminderThreshold = "threeDay" | "oneDay" | "due";

export interface ReminderResult {
  deadlineId: string;
  threshold: ReminderThreshold;
  recipients: string[];
}

export interface RunRemindersResult {
  ok: true;
  checked: number;
  sent: number;
  reminders: ReminderResult[];
}

function utcDayNumber(date: Date): number {
  return Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) /
      86_400_000,
  );
}

function deadlineDayNumber(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [year, month, day] = date.split("-").map((part) => Number(part));
  const value = new Date(Date.UTC(year, month - 1, day));
  if (
    value.getUTCFullYear() !== year ||
    value.getUTCMonth() !== month - 1 ||
    value.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(value.getTime() / 86_400_000);
}

function thresholdForDays(daysUntil: number): ReminderThreshold | null {
  if (daysUntil === 0) return "due";
  if (daysUntil === 1) return "oneDay";
  if (daysUntil >= 2 && daysUntil <= 3) return "threeDay";
  return null;
}

function buildReminderText(input: {
  deadline: Deadline;
  letter: Letter;
  appUrl: string;
}): string {
  const { deadline, letter, appUrl } = input;
  const link = letter
    ? `${appUrl}/app/letters/${deadline.letterId}`
    : `${appUrl}/app/deadlines`;
  const documentType = letter.letterType || letter.fileName || "Your letter";
  return [
    "PlainLetter deadline reminder",
    "",
    `Deadline: ${deadline.title}`,
    `Date: ${deadline.date}`,
    `Document: ${documentType}`,
    "",
    `Open it here: ${link}`,
    "",
    DISCLAIMER,
  ].join("\n");
}

export async function runReminders(
  now: Date = new Date(),
): Promise<RunRemindersResult> {
  const deadlines = await store.list<Deadline>("deadlines");
  const letters = await store.list<Letter>("letters");
  const users = await store.list<User>("users");
  const letterById = new Map(letters.map((letter) => [letter.id, letter]));
  const today = utcDayNumber(now);
  const nowIso = now.toISOString();
  const appUrl = getAppUrl();

  let sent = 0;
  const reminders: ReminderResult[] = [];

  for (const deadline of deadlines) {
    if (deadline.done) continue;
    const letter = letterById.get(deadline.letterId);
    if (!letter || letter.deletedAt) continue;

    const dayNumber = deadlineDayNumber(deadline.date);
    if (dayNumber === null) continue;
    const daysUntil = dayNumber - today;
    const threshold = thresholdForDays(daysUntil);
    if (!threshold) continue;
    if (deadline.remindersSent?.[threshold]) continue;

    const recipients = users
      .filter(
        (candidate) =>
          !candidate.deletedAt && candidate.familyId === deadline.familyId,
      )
      .map((candidate) => candidate.email)
      .filter((email): email is string => Boolean(email));
    if (recipients.length === 0) continue;

    const subject = `Deadline reminder: ${deadline.title} (${deadline.date})`;
    const text = buildReminderText({ deadline, letter, appUrl });

    let delivered = 0;
    for (const recipient of recipients) {
      const record = await sendEmail({
        to: recipient,
        subject,
        text,
        kind: "reminder",
        appUrl,
      });
      if (record.status === "logged" || record.status === "sent") {
        delivered += 1;
      }
    }

    const updated: Deadline = {
      ...deadline,
      remindersSent: {
        ...deadline.remindersSent,
        [threshold]: true,
      },
      updatedAt: nowIso,
    };
    await store.set("deadlines", updated.id, updated);
    sent += delivered;
    reminders.push({
      deadlineId: deadline.id,
      threshold,
      recipients,
    });
  }

  return {
    ok: true,
    checked: deadlines.length,
    sent,
    reminders,
  };
}

export async function runCleanup(
  now: Date = new Date(),
): Promise<{ ok: true; deleted: number }> {
  const deleted = await cleanupExpiredLetters(now);
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const shareLinks = await store.list<ShareLink>("shareLinks");
  for (const link of shareLinks) {
    if (link.revokedAt) continue;
    const expiresAt = link.expiresAt ? Date.parse(link.expiresAt) : NaN;
    if (!Number.isFinite(expiresAt) || expiresAt > nowMs) continue;
    const revoked: ShareLink = { ...link, revokedAt: nowIso };
    await store.set("shareLinks", revoked.id, revoked);
  }

  return { ok: true, deleted };
}
