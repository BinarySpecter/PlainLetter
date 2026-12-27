import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "./auth";
import { getAppUrl } from "./config";
import { sendEmail } from "./email";
import { store } from "./store";
import type { ResetRecord, User } from "./types";

const DISCLAIMER =
  "PlainLetter explains documents. It is not legal, medical, or tax advice.";
const RESET_TTL_MS = 30 * 60 * 1000;

export class ResetError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, options: { status?: number; code?: string } = {}) {
    super(message);
    this.name = "ResetError";
    this.status = options.status ?? 400;
    this.code = options.code ?? "reset";
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createResetToken(
  email: string,
  options: { origin?: string; now?: Date } = {},
): Promise<{ ok: true }> {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return { ok: true };

  const users = await store.list<User>("users");
  const user = users.find(
    (candidate) =>
      !candidate.deletedAt &&
      String(candidate.email || "").toLowerCase() === normalized,
  );
  if (!user) return { ok: true };

  const now = options.now ?? new Date();
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + RESET_TTL_MS).toISOString();
  const record: ResetRecord = {
    id: `r_${randomUUID()}`,
    tokenHash,
    userId: user.id,
    email: user.email,
    createdAt,
    expiresAt,
    usedAt: null,
  };
  await store.set("resets", record.id, record);

  const baseUrl = (options.origin || getAppUrl()).replace(/\/+$/, "");
  const link = `${baseUrl}/reset-password?token=${token}`;
  const text = [
    "Hi,",
    "",
    "We received a request to reset your PlainLetter password.",
    "",
    `Reset your password: ${link}`,
    "",
    "This link expires in 30 minutes. If you did not ask for this, you can ignore this email.",
    "",
    DISCLAIMER,
  ].join("\n");

  try {
    await sendEmail({
      to: user.email,
      subject: "Reset your PlainLetter password",
      text,
      kind: "reset",
      appUrl: baseUrl,
    });
  } catch {
    // Requesting a reset should not reveal account state or fail loudly.
  }

  return { ok: true };
}

export async function consumeResetToken(
  token: string,
  newPassword: string,
  now: Date = new Date(),
): Promise<User> {
  if (typeof token !== "string" || !token.trim()) {
    throw new ResetError("This reset link is invalid or has expired.", {
      status: 400,
      code: "token",
    });
  }
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new ResetError("Password must be at least 8 characters.", {
      status: 400,
      code: "password",
    });
  }
  if (newPassword.length > 200) {
    throw new ResetError("Password is too long.", {
      status: 400,
      code: "password",
    });
  }

  const tokenHash = hashToken(token);
  const resets = await store.list<ResetRecord>("resets");
  const record = resets.find(
    (candidate) =>
      candidate.tokenHash === tokenHash &&
      !candidate.usedAt &&
      Date.parse(candidate.expiresAt) > now.getTime(),
  );
  if (!record) {
    throw new ResetError("This reset link is invalid or has expired.", {
      status: 400,
      code: "token",
    });
  }

  const user = await store.get<User>("users", record.userId);
  if (!user || user.deletedAt) {
    throw new ResetError("This reset link is invalid or has expired.", {
      status: 400,
      code: "token",
    });
  }

  const { salt, hash } = hashPassword(newPassword);
  const updatedUser: User = {
    ...user,
    salt,
    passwordHash: hash,
  };
  await store.set("users", updatedUser.id, updatedUser);

  const nowIso = now.toISOString();
  const usedRecord: ResetRecord = {
    ...record,
    usedAt: nowIso,
  };
  await store.set("resets", usedRecord.id, usedRecord);

  const remaining = await store.list<ResetRecord>("resets");
  for (const candidate of remaining) {
    if (candidate.userId === user.id && candidate.id !== usedRecord.id) {
      await store.delete("resets", candidate.id);
    }
  }

  return updatedUser;
}
