import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as forgotPOST } from "@/app/api/auth/forgot/route";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as resetPOST } from "@/app/api/auth/reset/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { resetRateLimits } from "@/lib/http";
import { consumeResetToken, createResetToken } from "@/lib/reset";
import { store } from "@/lib/store";
import type { EmailMessage, ResetRecord, User } from "@/lib/types";

let dataDir: string;
const savedEnv: Record<string, string | undefined> = {};
const envKeys = [
  "PL_DATA_DIR",
  "STORAGE_DRIVER",
  "BLOB_STORE_ID",
  "AUTH_SECRET",
  "DEMO_MODE",
  "BETA_MODE",
  "RESEND_API_KEY",
  "APP_URL",
];

beforeAll(() => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
});

afterAll(() => {
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "pl-reset-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "reset-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.RESEND_API_KEY;
  process.env.APP_URL = "https://plainletter.test";
  resetRateLimits();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

function jsonRequest(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "127.0.0.1",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("set-cookie") || "";
  const match = setCookie.match(/pl_session=([^;]+)/);
  if (!match) throw new Error(`No session cookie in: ${setCookie}`);
  return `pl_session=${match[1]}`;
}

function tokenFromEmail(email: EmailMessage | undefined): string {
  expect(email).toBeTruthy();
  const match = email?.text.match(/\/reset-password\?token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error("No reset token in email");
  return match[1];
}

async function seedUser(email = "owner@example.com"): Promise<User> {
  const { salt, hash } = hashPassword("old-password-123");
  const user: User = {
    id: "u_reset",
    email,
    name: "Reset Person",
    passwordHash: hash,
    salt,
    createdAt: "2026-01-01T00:00:00.000Z",
    familyId: "f_reset",
    role: "owner",
  };
  await store.set("users", user.id, user);
  await store.set("families", "f_reset", {
    id: "f_reset",
    name: "Reset family",
    ownerId: user.id,
    memberIds: [user.id],
    plan: "beta",
    billing: { status: "demo", interval: null },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  return user;
}

describe("password reset tokens", () => {
  it("creates a hashed reset token, logs a reset email, and always returns ok", async () => {
    const now = new Date("2026-03-15T12:00:00.000Z");
    const user = await seedUser();

    const unknown = await createResetToken("nobody@example.com", {
      origin: "https://other.test",
      now,
    });
    expect(unknown).toEqual({ ok: true });
    expect(await store.list("resets")).toHaveLength(0);
    expect(await store.list<EmailMessage>("emails")).toHaveLength(0);

    const result = await createResetToken("OWNER@EXAMPLE.COM", {
      origin: "https://plainletter.test",
      now,
    });
    expect(result).toEqual({ ok: true });
    const resets = await store.list<ResetRecord>("resets");
    expect(resets).toHaveLength(1);
    const record = resets[0];
    expect(record).toMatchObject({
      userId: user.id,
      email: user.email,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000).toISOString(),
      usedAt: null,
    });
    expect(JSON.stringify(record)).not.toContain("password");

    const emails = await store.list<EmailMessage>("emails");
    expect(emails).toHaveLength(1);
    const email = emails[0];
    expect(email.kind).toBe("reset");
    expect(email.status).toBe("logged");
    expect(email.to).toBe("owner@example.com");
    expect(email.subject).toBe("Reset your PlainLetter password");
    expect(email.text).toContain("This link expires in 30 minutes.");
    expect(email.text).toContain("https://plainletter.test/reset-password?token=");
    expect(email.text).toContain(
      "PlainLetter explains documents. It is not legal, medical, or tax advice.",
    );
    expect(email.text).not.toContain(user.passwordHash);
    expect(JSON.stringify(record)).not.toContain("reset-password?token=");

    const token = tokenFromEmail(email);
    expect(token.length).toBeGreaterThan(30);
    expect(record.tokenHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(record.tokenHash).not.toBe(token);
  });

  it("consumes a token once, updates the password, and deletes other tokens", async () => {
    const now = new Date("2026-03-15T12:00:00.000Z");
    const user = await seedUser();
    await createResetToken(user.email, { now });
    await new Promise((resolve) => setTimeout(resolve, 2));
    await createResetToken(user.email, { now: new Date(now.getTime() + 1000) });
    const emails = (await store.list<EmailMessage>("emails")).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    expect(emails).toHaveLength(2);
    const token = tokenFromEmail(emails[0]);

    await expect(
      consumeResetToken(token, "short", now),
    ).rejects.toMatchObject({ status: 400, code: "password" });

    const updated = await consumeResetToken(
      token,
      "new-password-456",
      new Date(now.getTime() + 60_000),
    );
    expect(updated.id).toBe(user.id);
    expect(
      verifyPassword("new-password-456", updated.salt, updated.passwordHash),
    ).toBe(true);
    expect(
      verifyPassword("old-password-123", updated.salt, updated.passwordHash),
    ).toBe(false);
    const storedUser = await store.get<User>("users", user.id);
    expect(
      verifyPassword(
        "new-password-456",
        storedUser!.salt,
        storedUser!.passwordHash,
      ),
    ).toBe(true);

    const remaining = await store.list<ResetRecord>("resets");
    expect(remaining).toHaveLength(1);
    expect(remaining[0].usedAt).toBe(
      new Date(now.getTime() + 60_000).toISOString(),
    );

    await expect(
      consumeResetToken(token, "another-password-789", now),
    ).rejects.toMatchObject({ status: 400, code: "token" });
  });

  it("rejects invalid and expired tokens and deleted users", async () => {
    const now = new Date("2026-03-15T12:00:00.000Z");
    const user = await seedUser();

    await expect(
      consumeResetToken("not-a-real-token", "new-password-456", now),
    ).rejects.toMatchObject({ status: 400, code: "token" });

    await createResetToken(user.email, { now });
    const emails = await store.list<EmailMessage>("emails");
    const token = tokenFromEmail(emails[0]);
    const resets = await store.list<ResetRecord>("resets");
    await store.set("resets", resets[0].id, {
      ...resets[0],
      expiresAt: new Date(now.getTime() - 1000).toISOString(),
    });
    await expect(
      consumeResetToken(token, "new-password-456", now),
    ).rejects.toMatchObject({ status: 400, code: "token" });

    await createResetToken(user.email, { now });
    const allEmails = await store.list<EmailMessage>("emails");
    const fresh = allEmails.find(
      (email) => tokenFromEmail(email) !== token,
    );
    const freshToken = tokenFromEmail(fresh);
    await store.set("users", user.id, {
      ...user,
      deletedAt: "2026-03-14T00:00:00.000Z",
    });
    await expect(
      consumeResetToken(freshToken, "new-password-456", now),
    ).rejects.toMatchObject({ status: 400, code: "token" });
  });
});

describe("forgot and reset API routes", () => {
  it("forgot always returns ok and logs a reset email with the request origin", async () => {
    const signup = await signupPOST(
      jsonRequest("/api/auth/signup", {
        name: "Reset API",
        email: "reset-api@example.com",
        password: "plain-password-123",
        consent: true,
      }),
    );
    expect(signup.status).toBe(200);
    const signupData = await signup.json();
    expect(signupData.user.email).toBe("reset-api@example.com");

    const existing = await forgotPOST(
      jsonRequest(
        "/api/auth/forgot",
        { email: "reset-api@example.com" },
        {
          "x-forwarded-proto": "https",
          "x-forwarded-host": "app.example.test",
        },
      ),
    );
    expect(existing.status).toBe(200);
    expect(await existing.json()).toEqual({ ok: true });

    const missing = await forgotPOST(
      jsonRequest("/api/auth/forgot", { email: "nobody@example.com" }),
    );
    expect(missing.status).toBe(200);
    expect(await missing.json()).toEqual({ ok: true });

    const emails = await store.list<EmailMessage>("emails");
    expect(emails).toHaveLength(1);
    expect(emails[0].kind).toBe("reset");
    expect(emails[0].to).toBe("reset-api@example.com");
    expect(emails[0].text).toContain(
      "https://app.example.test/reset-password?token=",
    );

    const invalid = await forgotPOST(
      jsonRequest("/api/auth/forgot", { email: "not-an-email" }),
    );
    expect(invalid.status).toBe(400);
  });

  it("resets the password through the API and rejects reuse and short passwords", async () => {
    const signup = await signupPOST(
      jsonRequest("/api/auth/signup", {
        name: "Reset Flow",
        email: "reset-flow@example.com",
        password: "plain-password-123",
        consent: true,
      }),
    );
    expect(signup.status).toBe(200);
    sessionCookieFrom(signup);

    const forgot = await forgotPOST(
      jsonRequest("/api/auth/forgot", { email: "reset-flow@example.com" }),
    );
    expect(forgot.status).toBe(200);
    const emails = await store.list<EmailMessage>("emails");
    const token = tokenFromEmail(emails[0]);

    const short = await resetPOST(
      jsonRequest("/api/auth/reset", { token, password: "short" }),
    );
    expect(short.status).toBe(400);
    const shortData = await short.json();
    expect(shortData.ok).toBe(false);
    expect(shortData.code).toBe("password");

    const badToken = await resetPOST(
      jsonRequest("/api/auth/reset", {
        token: "wrong-token",
        password: "new-password-456",
      }),
    );
    expect(badToken.status).toBe(400);

    const reset = await resetPOST(
      jsonRequest("/api/auth/reset", {
        token,
        password: "new-password-456",
      }),
    );
    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ ok: true });

    const oldLogin = await loginPOST(
      jsonRequest("/api/auth/login", {
        email: "reset-flow@example.com",
        password: "plain-password-123",
      }),
    );
    expect(oldLogin.status).toBe(401);

    const newLogin = await loginPOST(
      jsonRequest("/api/auth/login", {
        email: "reset-flow@example.com",
        password: "new-password-456",
      }),
    );
    expect(newLogin.status).toBe(200);
    expect((await newLogin.json()).ok).toBe(true);

    const reuse = await resetPOST(
      jsonRequest("/api/auth/reset", {
        token,
        password: "another-password-789",
      }),
    );
    expect(reuse.status).toBe(400);
    expect((await reuse.json()).ok).toBe(false);
  });
});
