import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as accountDELETE } from "@/app/api/account/route";
import { GET as exportGET } from "@/app/api/account/export/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { AccountError, deleteAccount, exportAccountData } from "@/lib/account";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { readUpload, saveUpload } from "@/lib/files";
import { resetRateLimits } from "@/lib/http";
import { store } from "@/lib/store";
import type {
  Deadline,
  DeletionEvent,
  EmailMessage,
  Family,
  Invite,
  Letter,
  ShareLink,
  SummaryRecord,
  User,
} from "@/lib/types";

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
  dataDir = await mkdtemp(join(tmpdir(), "pl-account-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "account-test-secret";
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
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function plainRequest(
  path: string,
  method: string,
  cookie?: string,
): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers });
}

function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("set-cookie") || "";
  const match = setCookie.match(/pl_session=([^;]+)/);
  if (!match) throw new Error(`No session cookie in: ${setCookie}`);
  return `pl_session=${match[1]}`;
}

function makeFamily(overrides: Partial<Family> = {}): Family {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id: "f1",
    name: "Test family",
    ownerId: "u1",
    memberIds: ["u1"],
    plan: "family",
    billing: {
      status: "active",
      interval: "year",
      currentPeriodEnd: "2027-01-01T00:00:00.000Z",
      stripeCustomerId: "cus_secret",
      stripeSubscriptionId: "sub_secret",
      founding: true,
      updatedAt: now,
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeUser(overrides: Partial<User> = {}): User {
  const { salt, hash } = hashPassword("correct-password-123");
  return {
    id: "u1",
    email: "owner@example.com",
    name: "Owner Person",
    passwordHash: hash,
    salt,
    createdAt: "2026-01-01T00:00:00.000Z",
    familyId: "f1",
    role: "owner",
    ...overrides,
  };
}

function makeLetter(
  id: string,
  familyId: string,
  extra: Partial<Letter> = {},
): Letter {
  const now = "2026-03-01T00:00:00.000Z";
  return {
    id,
    ownerId: "u1",
    familyId,
    fileName: "notice.pdf",
    mimeType: "application/pdf",
    size: 10,
    storageKey: "",
    sourceText: "My letter text",
    sourceKind: "pdf",
    letterType: "IRS tax notice",
    whose: "Myself",
    language: "English",
    status: "ready",
    error: null,
    summaryId: "s1",
    createdAt: now,
    updatedAt: now,
    deleteAt: "2026-03-31T00:00:00.000Z",
    deletedAt: null,
    ...extra,
  };
}

function makeSummary(
  id: string,
  letterId: string,
  familyId: string,
): SummaryRecord {
  return {
    id,
    letterId,
    ownerId: "u1",
    familyId,
    data: {
      document_type: "IRS CP2000 notice",
      issuer: "IRS",
      issuer_contact: { name: "IRS", phone: null, reference_numbers: [] },
      verdict: "This is an IRS notice.",
      what_it_means: "It asks for a response.",
      urgency: "medium",
      urgent_review: false,
      urgent_reason: null,
      money: {
        amount_due: 100,
        currency: "USD",
        amount_paid: null,
        amount_disputed: null,
        notes: null,
      },
      deadline: {
        date: "2026-03-20",
        date_text: null,
        consequence_if_missed: null,
      },
      next_steps: ["Respond"],
      documents_needed: [],
      warnings: [],
      rights_or_options: [],
      source_quotes: [],
      uncertainties: [],
      confidence: 0.9,
      language: "English",
    },
    provider: "demo",
    model: "demo",
    feedback: null,
    createdAt: "2026-03-01T00:00:00.000Z",
  };
}

function makeDeadline(
  id: string,
  letterId: string,
  familyId: string,
): Deadline {
  return {
    id,
    letterId,
    ownerId: "u1",
    familyId,
    title: "Respond to notice",
    date: "2026-03-20",
    done: false,
    remindersSent: {},
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  };
}

function makeEmail(
  id: string,
  to: string,
  extra: Partial<EmailMessage> = {},
): EmailMessage {
  return {
    id,
    to,
    subject: `Subject ${id}`,
    text: `Body ${id}`,
    html: null,
    kind: "summary",
    status: "logged",
    provider: "outbox",
    createdAt: "2026-03-01T00:00:00.000Z",
    sentAt: null,
    error: null,
    ...extra,
  };
}

async function seedFullFamily() {
  const owner = makeUser();
  const member = makeUser({
    id: "u2",
    email: "member@example.com",
    name: "Member Person",
    role: "member",
  });
  const family = makeFamily({ memberIds: ["u1", "u2"] });
  await store.set("users", owner.id, owner);
  await store.set("users", member.id, member);
  await store.set("families", family.id, family);

  const storageKey = await saveUpload(
    "l1",
    new Uint8Array([1, 2, 3]),
    "image/png",
  );
  const letter = makeLetter("l1", family.id, { storageKey });
  await store.set("letters", "l1", letter);
  await store.set("summaries", "s1", makeSummary("s1", "l1", family.id));
  await store.set("deadlines", "d1", makeDeadline("d1", "l1", family.id));
  const shareLink: ShareLink = {
    id: "sh1",
    tokenHash: "secret-token-hash",
    letterId: "l1",
    summaryId: "s1",
    createdBy: "u1",
    familyId: family.id,
    createdAt: "2026-03-01T00:00:00.000Z",
    expiresAt: "2026-04-01T00:00:00.000Z",
    revokedAt: null,
  };
  await store.set("shareLinks", shareLink.id, shareLink);
  const invite: Invite = {
    id: "inv1",
    tokenHash: "invite-token-hash",
    familyId: family.id,
    email: "invitee@example.com",
    invitedBy: "u1",
    role: "member",
    createdAt: "2026-03-01T00:00:00.000Z",
    expiresAt: "2026-03-10T00:00:00.000Z",
    acceptedAt: null,
  };
  await store.set("invites", invite.id, invite);
  await store.set("emails", "em_owner", makeEmail("em_owner", "owner@example.com", { text: "hello owner" }));
  await store.set("emails", "em_member", makeEmail("em_member", "member@example.com", { text: "hello member" }));
  await store.set(
    "emails",
    "em_invitee",
    makeEmail("em_invitee", "invitee@example.com", { kind: "invite" }),
  );
  await store.set(
    "emails",
    "em_other",
    makeEmail("em_other", "other@example.com", { text: "other body" }),
  );
  return { owner, member, family, storageKey };
}

describe("exportAccountData", () => {
  it("exports user family data without secrets, storage keys, or raw token hashes", async () => {
    const { owner, family } = await seedFullFamily();
    await store.set(
      "families",
      "f_other",
      makeFamily({ id: "f_other", ownerId: "u9", memberIds: ["u9"] }),
    );
    await store.set(
      "users",
      "u9",
      makeUser({ id: "u9", email: "other-owner@example.com", familyId: "f_other" }),
    );
    await store.set(
      "letters",
      "l_other",
      makeLetter("l_other", "f_other", { ownerId: "u9" }),
    );
    await store.set(
      "emails",
      "em_other_family",
      makeEmail("em_other_family", "someone-else@example.com", {
        text: "another family body",
      }),
    );

    const exported = await exportAccountData(owner, family);
    expect(exported.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(exported.disclaimer).toContain("not legal, medical, or tax advice");
    expect(exported.account).toMatchObject({
      id: "u1",
      name: "Owner Person",
      email: "owner@example.com",
      role: "owner",
    });
    expect(exported.family).toMatchObject({
      id: "f1",
      name: "Test family",
      plan: "family",
      billing: {
        status: "active",
        interval: "year",
        currentPeriodEnd: "2027-01-01T00:00:00.000Z",
        founding: true,
      },
    });
    expect(exported.letters).toHaveLength(1);
    expect(exported.letters[0]).toMatchObject({
      id: "l1",
      sourceText: "My letter text",
      letterType: "IRS tax notice",
    });
    expect(exported.letters[0].summary?.id).toBe("s1");
    expect(exported.letters[0].summary?.data.document_type).toBe(
      "IRS CP2000 notice",
    );
    expect(exported.letters[0].deadlines).toHaveLength(1);
    expect(exported.deadlines.map((deadline) => deadline.id)).toEqual(["d1"]);
    expect(exported.shareLinks).toHaveLength(1);
    expect(exported.shareLinks[0]).not.toHaveProperty("tokenHash");
    expect(exported.invites).toHaveLength(1);
    expect(exported.invites[0]).toMatchObject({
      email: "invitee@example.com",
      acceptedAt: null,
    });
    expect(exported.invites[0]).not.toHaveProperty("tokenHash");
    expect(exported.emails).toHaveLength(1);
    expect(exported.emails[0]).toMatchObject({
      id: "em_owner",
      to: "owner@example.com",
    });

    const serialized = JSON.stringify(exported);
    for (const forbidden of [
      "passwordHash",
      "salt",
      "storageKey",
      "tokenHash",
      "secret-token-hash",
      "invite-token-hash",
      "cus_secret",
      "sub_secret",
      "uploads/l1",
      "hello member",
      "another family body",
      "l_other",
      "em_other_family",
      owner.passwordHash,
      owner.salt,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(serialized).toContain("hello owner");
  });
});

describe("deleteAccount", () => {
  it("rejects wrong password and wrong confirmation without changing data", async () => {
    const { owner, family } = await seedFullFamily();

    await expect(
      deleteAccount({
        user: owner,
        family,
        password: "wrong-password",
        confirm: "DELETE",
      }),
    ).rejects.toMatchObject({ status: 400, code: "password" });

    await expect(
      deleteAccount({
        user: owner,
        family,
        password: "correct-password-123",
        confirm: "delete now",
      }),
    ).rejects.toBeInstanceOf(AccountError);

    await expect(
      deleteAccount({
        user: owner,
        family,
        password: "correct-password-123",
        confirm: "delete now",
      }),
    ).rejects.toMatchObject({ status: 400, code: "confirm" });

    expect(await store.get<Family>("families", family.id)).not.toBeNull();
    expect(await store.get<User>("users", owner.id)).not.toBeNull();
    expect(await store.get<Letter>("letters", "l1")).not.toBeNull();
  });

  it("deletes the owner family, letters, files, summaries, deadlines, share links, invites, emails, and logs", async () => {
    const { owner, family, storageKey } = await seedFullFamily();
    await store.set(
      "families",
      "f_other",
      makeFamily({ id: "f_other", ownerId: "u9", memberIds: ["u9"] }),
    );
    await store.set(
      "emails",
      "em_other_family",
      makeEmail("em_other_family", "someone@example.com"),
    );

    const result = await deleteAccount({
      user: owner,
      family,
      password: "correct-password-123",
      confirm: "  delete ",
    });
    expect(result).toEqual({ ok: true });

    expect(await store.get<Family>("families", family.id)).toBeNull();
    expect(await store.get<User>("users", owner.id)).toBeNull();
    expect(await store.get<Letter>("letters", "l1")).toBeNull();
    expect(await store.get<SummaryRecord>("summaries", "s1")).toBeNull();
    expect(await store.get<Deadline>("deadlines", "d1")).toBeNull();
    expect(await store.get<ShareLink>("shareLinks", "sh1")).toBeNull();
    expect(await store.get<Invite>("invites", "inv1")).toBeNull();
    expect(await readUpload(storageKey)).toBeNull();
    expect(await store.get<EmailMessage>("emails", "em_owner")).toBeNull();
    expect(await store.get<EmailMessage>("emails", "em_member")).toBeNull();
    expect(await store.get<EmailMessage>("emails", "em_invitee")).toBeNull();
    expect(await store.get<EmailMessage>("emails", "em_other")).not.toBeNull();
    expect(
      await store.get<EmailMessage>("emails", "em_other_family"),
    ).not.toBeNull();
    expect(
      await store.get<Family>("families", "f_other"),
    ).not.toBeNull();

    const deletions = await store.list<DeletionEvent>("deletions");
    const accountEvent = deletions.find((event) => event.kind === "account");
    expect(accountEvent).toMatchObject({
      targetId: "u1",
      actor: "u1",
      reason: "account deletion",
    });
    const letterEvent = deletions.find((event) => event.kind === "letter");
    expect(letterEvent).toMatchObject({
      targetId: "l1",
      actor: "u1",
      reason: "account deletion",
    });
  });

  it("removes only the member account and keeps family letters and data intact", async () => {
    const { owner, member, family, storageKey } = await seedFullFamily();

    const result = await deleteAccount({
      user: member,
      family,
      password: "correct-password-123",
      confirm: "DELETE",
    });
    expect(result).toEqual({ ok: true });

    expect(await store.get<User>("users", member.id)).toBeNull();
    expect(await store.get<User>("users", owner.id)).not.toBeNull();
    const storedFamily = await store.get<Family>("families", family.id);
    expect(storedFamily?.memberIds).toEqual(["u1"]);
    expect(storedFamily?.ownerId).toBe("u1");
    expect(await store.get<Letter>("letters", "l1")).not.toBeNull();
    expect(await store.get<SummaryRecord>("summaries", "s1")).not.toBeNull();
    expect(await store.get<Deadline>("deadlines", "d1")).not.toBeNull();
    expect(await store.get<ShareLink>("shareLinks", "sh1")).not.toBeNull();
    expect(await store.get<Invite>("invites", "inv1")).not.toBeNull();
    expect(await readUpload(storageKey)).not.toBeNull();
    expect(await store.get<EmailMessage>("emails", "em_member")).toBeNull();
    expect(await store.get<EmailMessage>("emails", "em_owner")).not.toBeNull();

    const deletions = await store.list<DeletionEvent>("deletions");
    expect(deletions).toHaveLength(1);
    expect(deletions[0]).toMatchObject({
      kind: "account",
      targetId: "u2",
      actor: "u2",
      reason: "account deletion",
    });
  });

  it("verifies the new password hash can still be checked with auth helpers", async () => {
    const { owner } = await seedFullFamily();
    expect(
      verifyPassword(
        "correct-password-123",
        owner.salt,
        owner.passwordHash,
      ),
    ).toBe(true);
  });
});

describe("account API routes", () => {
  it("downloads an export as an attachment with a dated filename", async () => {
    expect(
      (await exportGET(plainRequest("/api/account/export", "GET"))).status,
    ).toBe(401);

    const signup = await signupPOST(
      jsonRequest("/api/auth/signup", "POST", {
        name: "Export Person",
        email: "export@example.com",
        password: "plain-password-123",
        consent: true,
      }),
    );
    expect(signup.status).toBe(200);
    const cookie = sessionCookieFrom(signup);

    const response = await exportGET(
      plainRequest("/api/account/export", "GET", cookie),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="plainletter-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const data = await response.json();
    expect(data.account.email).toBe("export@example.com");
    expect(data.letters).toEqual([]);
    expect(JSON.stringify(data)).not.toContain("passwordHash");
    expect(JSON.stringify(data)).not.toContain("salt");
  });

  it("deletes the account with confirmation, clears the session cookie, and rejects bad input", async () => {
    const signup = await signupPOST(
      jsonRequest("/api/auth/signup", "POST", {
        name: "Delete Person",
        email: "delete@example.com",
        password: "plain-password-123",
        consent: true,
      }),
    );
    expect(signup.status).toBe(200);
    const signupData = await signup.json();
    const cookie = sessionCookieFrom(signup);

    const unauthorized = await accountDELETE(
      plainRequest("/api/account", "DELETE"),
    );
    expect(unauthorized.status).toBe(401);

    const wrongPassword = await accountDELETE(
      jsonRequest(
        "/api/account",
        "DELETE",
        { password: "wrong-password", confirm: "DELETE" },
        cookie,
      ),
    );
    expect(wrongPassword.status).toBe(400);
    const wrongPasswordData = await wrongPassword.json();
    expect(wrongPasswordData.ok).toBe(false);
    expect(wrongPasswordData.code).toBe("password");

    const wrongConfirm = await accountDELETE(
      jsonRequest(
        "/api/account",
        "DELETE",
        { password: "plain-password-123", confirm: "nope" },
        cookie,
      ),
    );
    expect(wrongConfirm.status).toBe(400);
    expect((await wrongConfirm.json()).code).toBe("confirm");

    const success = await accountDELETE(
      jsonRequest(
        "/api/account",
        "DELETE",
        { password: "plain-password-123", confirm: "DELETE" },
        cookie,
      ),
    );
    expect(success.status).toBe(200);
    expect(await success.json()).toEqual({ ok: true });
    const setCookie = success.headers.get("set-cookie") || "";
    expect(setCookie).toContain("pl_session=");
    expect(setCookie.toLowerCase()).toContain("max-age=0");

    expect(await store.get<User>("users", signupData.user.id)).toBeNull();
    expect(
      await store.get<Family>("families", signupData.user.familyId),
    ).toBeNull();
    const afterDelete = await exportGET(
      plainRequest("/api/account/export", "GET", cookie),
    );
    expect(afterDelete.status).toBe(401);
  });
});
