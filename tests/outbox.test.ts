import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { GET as outboxGET } from "@/app/api/outbox/route";
import { resetRateLimits } from "@/lib/http";
import { listOutboxEmails } from "@/lib/outbox";
import { store } from "@/lib/store";
import type { EmailMessage, Family, Invite, User } from "@/lib/types";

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
  dataDir = await mkdtemp(join(tmpdir(), "pl-outbox-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "outbox-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.RESEND_API_KEY;
  resetRateLimits();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
): NextRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "127.0.0.1",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
}

function plainRequest(path: string, cookie?: string): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("set-cookie") || "";
  const match = setCookie.match(/pl_session=([^;]+)/);
  if (!match) throw new Error(`No session cookie in: ${setCookie}`);
  return `pl_session=${match[1]}`;
}

function makeFamily(id: string, ownerId: string): Family {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id,
    name: `${id} family`,
    ownerId,
    memberIds: [ownerId],
    plan: "beta",
    billing: { status: "demo", interval: null },
    createdAt: now,
    updatedAt: now,
  };
}

function makeUser(
  id: string,
  email: string,
  familyId: string,
  extra: Partial<User> = {},
): User {
  return {
    id,
    email,
    name: id,
    passwordHash: "hash",
    salt: "salt",
    createdAt: "2026-01-01T00:00:00.000Z",
    familyId,
    role: "member",
    ...extra,
  };
}

function makeEmail(
  id: string,
  to: string,
  createdAt: string,
  extra: Partial<EmailMessage> = {},
): EmailMessage {
  return {
    id,
    to,
    subject: `Subject ${id}`,
    text: `Text ${id}`,
    html: null,
    kind: "other",
    status: "logged",
    provider: "outbox",
    createdAt,
    sentAt: null,
    error: null,
    ...extra,
  };
}

describe("outbox filtering", () => {
  it("lists only emails to family members and pending unexpired invites, newest first", async () => {
    const now = new Date("2026-03-15T12:00:00.000Z");
    await store.set("families", "f1", makeFamily("f1", "u1_owner"));
    await store.set("families", "f2", makeFamily("f2", "u4_other"));
    const owner = makeUser("u1_owner", "owner@example.com", "f1", {
      role: "owner",
    });
    await store.set("users", owner.id, owner);
    await store.set(
      "users",
      "u2_member",
      makeUser("u2_member", "member@example.com", "f1"),
    );
    await store.set(
      "users",
      "u3_gone",
      makeUser("u3_gone", "gone@example.com", "f1", {
        deletedAt: "2026-02-01T00:00:00.000Z",
      }),
    );
    await store.set(
      "users",
      "u4_other",
      makeUser("u4_other", "other@example.com", "f2", { role: "owner" }),
    );

    const invites: Invite[] = [
      {
        id: "inv_pending",
        tokenHash: "hash1",
        familyId: "f1",
        email: "invitee@example.com",
        invitedBy: "u1_owner",
        role: "member",
        createdAt: "2026-03-10T00:00:00.000Z",
        expiresAt: "2026-03-20T00:00:00.000Z",
      },
      {
        id: "inv_accepted",
        tokenHash: "hash2",
        familyId: "f1",
        email: "accepted@example.com",
        invitedBy: "u1_owner",
        role: "member",
        createdAt: "2026-03-01T00:00:00.000Z",
        expiresAt: "2026-03-20T00:00:00.000Z",
        acceptedAt: "2026-03-02T00:00:00.000Z",
      },
      {
        id: "inv_expired",
        tokenHash: "hash3",
        familyId: "f1",
        email: "expired@example.com",
        invitedBy: "u1_owner",
        role: "member",
        createdAt: "2026-03-01T00:00:00.000Z",
        expiresAt: "2026-03-10T00:00:00.000Z",
      },
      {
        id: "inv_other",
        tokenHash: "hash4",
        familyId: "f2",
        email: "otherinvite@example.com",
        invitedBy: "u4_other",
        role: "member",
        createdAt: "2026-03-01T00:00:00.000Z",
        expiresAt: "2026-03-20T00:00:00.000Z",
      },
    ];
    for (const invite of invites) {
      await store.set("invites", invite.id, invite);
    }

    const emails: EmailMessage[] = [
      makeEmail("em_owner", "owner@example.com", "2026-03-01T10:00:00.000Z", {
        kind: "summary",
      }),
      makeEmail("em_member", "member@example.com", "2026-03-02T10:00:00.000Z", {
        kind: "reminder",
      }),
      makeEmail("em_invite", "invitee@example.com", "2026-03-03T10:00:00.000Z", {
        kind: "invite",
        html: "<b>invite html</b>",
      }),
      makeEmail("em_upper", "Owner@Example.com", "2026-03-04T10:00:00.000Z"),
      makeEmail("em_gone", "gone@example.com", "2026-03-05T10:00:00.000Z"),
      makeEmail("em_other", "other@example.com", "2026-03-06T10:00:00.000Z"),
      makeEmail("em_accepted", "accepted@example.com", "2026-03-07T10:00:00.000Z"),
      makeEmail("em_expired", "expired@example.com", "2026-03-08T10:00:00.000Z"),
      makeEmail(
        "em_otherinvite",
        "otherinvite@example.com",
        "2026-03-09T10:00:00.000Z",
      ),
    ];
    for (const email of emails) {
      await store.set("emails", email.id, email);
    }

    const family = (await store.get<Family>("families", "f1"))!;
    const listed = await listOutboxEmails(owner, family, now);
    expect(listed.map((email) => email.id)).toEqual([
      "em_upper",
      "em_invite",
      "em_member",
      "em_owner",
    ]);
    expect(listed[0]).not.toHaveProperty("html");
    expect(JSON.stringify(listed)).not.toContain("invite html");
    for (const email of listed) {
      expect(email).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          to: expect.any(String),
          subject: expect.any(String),
          text: expect.any(String),
          kind: expect.any(String),
          status: expect.any(String),
          provider: expect.any(String),
          createdAt: expect.any(String),
        }),
      );
      expect(Object.keys(email).sort()).toEqual(
        [
          "createdAt",
          "error",
          "id",
          "kind",
          "provider",
          "sentAt",
          "status",
          "subject",
          "text",
          "to",
        ].sort(),
      );
    }
  });
});

describe("outbox API route", () => {
  it("requires auth and gates access by demo or outbox mode", async () => {
    expect((await outboxGET(plainRequest("/api/outbox"))).status).toBe(401);

    const response = await signupPOST(
      jsonRequest("/api/auth/signup", "POST", {
        name: "Outbox Person",
        email: "outbox@example.com",
        password: "plain-password-123",
        consent: true,
      }),
    );
    expect(response.status).toBe(200);
    const signupData = await response.json();
    const cookie = sessionCookieFrom(response);

    await store.set(
      "emails",
      "em_self",
      makeEmail("em_self", "outbox@example.com", "2026-03-01T10:00:00.000Z"),
    );
    await store.set(
      "emails",
      "em_other",
      makeEmail("em_other", "stranger@example.com", "2026-03-02T10:00:00.000Z"),
    );

    const demoResponse = await outboxGET(plainRequest("/api/outbox", cookie));
    expect(demoResponse.status).toBe(200);
    const demoData = await demoResponse.json();
    expect(demoData.ok).toBe(true);
    expect(demoData.emails.map((email: { id: string }) => email.id)).toEqual([
      "em_self",
    ]);

    process.env.DEMO_MODE = "false";
    try {
      const outboxMode = await outboxGET(plainRequest("/api/outbox", cookie));
      expect(outboxMode.status).toBe(200);

      process.env.RESEND_API_KEY = "re_test_key";
      const resendMode = await outboxGET(plainRequest("/api/outbox", cookie));
      expect(resendMode.status).toBe(403);
    } finally {
      delete process.env.RESEND_API_KEY;
      process.env.DEMO_MODE = "true";
    }

    expect(signupData.user.email).toBe("outbox@example.com");
  });
});
