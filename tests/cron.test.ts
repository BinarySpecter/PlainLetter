import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as remindersGET, POST as remindersPOST } from "@/app/api/cron/reminders/route";
import { GET as cleanupGET, POST as cleanupPOST } from "@/app/api/cron/cleanup/route";
import { authorizeCron, runCleanup, runReminders } from "@/lib/cron";
import { readUpload, saveUpload } from "@/lib/files";
import { resetRateLimits } from "@/lib/http";
import { store } from "@/lib/store";
import type {
  Deadline,
  DeletionEvent,
  EmailMessage,
  Family,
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
  "CRON_SECRET",
  "APP_URL",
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
  dataDir = await mkdtemp(join(tmpdir(), "pl-cron-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "cron-test-secret";
  delete process.env.CRON_SECRET;
  process.env.APP_URL = "https://plainletter.test";
  delete process.env.RESEND_API_KEY;
  resetRateLimits();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

function cronRequest(
  path: string,
  method = "GET",
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers,
  });
}

function makeFamily(id: string, ownerId: string, memberIds: string[]): Family {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id,
    name: `${id} family`,
    ownerId,
    memberIds,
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

function makeLetter(
  id: string,
  familyId: string,
  extra: Partial<Letter> = {},
): Letter {
  const now = "2026-03-01T00:00:00.000Z";
  return {
    id,
    ownerId: "u1_owner",
    familyId,
    fileName: "notice.pdf",
    mimeType: "application/pdf",
    size: 10,
    storageKey: "",
    sourceText: "IRS notice text",
    sourceKind: "pdf",
    letterType: "IRS tax notice",
    whose: "Myself",
    language: "English",
    status: "ready",
    error: null,
    summaryId: null,
    createdAt: now,
    updatedAt: now,
    deleteAt: "2026-03-31T00:00:00.000Z",
    deletedAt: null,
    ...extra,
  };
}

function makeDeadline(
  id: string,
  letterId: string,
  familyId: string,
  date: string,
  extra: Partial<Deadline> = {},
): Deadline {
  const now = "2026-03-01T00:00:00.000Z";
  return {
    id,
    letterId,
    ownerId: "u1_owner",
    familyId,
    title: `Deadline ${id}`,
    date,
    done: false,
    remindersSent: {},
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

describe("cron authorization", () => {
  it("authorizes only a matching CRON_SECRET bearer header", () => {
    expect(authorizeCron(cronRequest("/api/cron/reminders"))).toBe(false);
    process.env.CRON_SECRET = "test-cron";
    expect(
      authorizeCron(
        cronRequest("/api/cron/reminders", "GET", {
          authorization: "Bearer wrong",
        }),
      ),
    ).toBe(false);
    expect(
      authorizeCron(
        cronRequest("/api/cron/reminders", "GET", {
          authorization: "Bearer test-cron",
        }),
      ),
    ).toBe(true);
    expect(
      authorizeCron(
        cronRequest("/api/cron/reminders", "GET", {
          "x-cron-secret": "test-cron",
        }),
      ),
    ).toBe(true);
  });

  it("returns 503 when the secret is missing and 401 for bad or missing headers", async () => {
    expect((await remindersGET(cronRequest("/api/cron/reminders"))).status).toBe(503);
    expect((await cleanupPOST(cronRequest("/api/cron/cleanup", "POST"))).status).toBe(503);

    process.env.CRON_SECRET = "test-cron";
    expect((await remindersGET(cronRequest("/api/cron/reminders"))).status).toBe(401);
    expect(
      (
        await cleanupPOST(
          cronRequest("/api/cron/cleanup", "POST", {
            authorization: "Bearer nope",
          }),
        )
      ).status,
    ).toBe(401);

    const okReminders = await remindersPOST(
      cronRequest("/api/cron/reminders", "POST", {
        authorization: "Bearer test-cron",
      }),
    );
    expect(okReminders.status).toBe(200);
    expect(await okReminders.json()).toEqual({
      ok: true,
      checked: 0,
      sent: 0,
      reminders: [],
    });

    const okCleanup = await cleanupGET(
      cronRequest("/api/cron/cleanup", "GET", {
        authorization: "Bearer test-cron",
      }),
    );
    expect(okCleanup.status).toBe(200);
    expect(await okCleanup.json()).toEqual({ ok: true, deleted: 0 });
  });
});

describe("runReminders", () => {
  const now = new Date("2026-03-15T12:00:00.000Z");

  it("sends three day, one day, and due reminders once to family members only", async () => {
    await store.set(
      "families",
      "f1",
      makeFamily("f1", "u1_owner", ["u1_owner", "u2_member"]),
    );
    await store.set(
      "families",
      "f2",
      makeFamily("f2", "u4_other", ["u4_other"]),
    );
    await store.set(
      "users",
      "u1_owner",
      makeUser("u1_owner", "owner@example.com", "f1", { role: "owner" }),
    );
    await store.set(
      "users",
      "u2_member",
      makeUser("u2_member", "member@example.com", "f1"),
    );
    await store.set(
      "users",
      "u3_deleted",
      makeUser("u3_deleted", "deleted@example.com", "f1", {
        deletedAt: "2026-02-01T00:00:00.000Z",
      }),
    );
    await store.set(
      "users",
      "u4_other",
      makeUser("u4_other", "other@example.com", "f2", { role: "owner" }),
    );
    await store.set("letters", "l1", makeLetter("l1", "f1"));
    await store.set(
      "letters",
      "l_deleted",
      makeLetter("l_deleted", "f1", {
        deletedAt: "2026-03-02T00:00:00.000Z",
      }),
    );

    const deadlines: Deadline[] = [
      makeDeadline("d_due", "l1", "f1", "2026-03-15", {
        title: "IRS payment",
      }),
      makeDeadline("d_one", "l1", "f1", "2026-03-16", {
        title: "Hospital bill",
      }),
      makeDeadline("d_two", "l1", "f1", "2026-03-17", {
        title: "Two days",
      }),
      makeDeadline("d_three", "l1", "f1", "2026-03-18", {
        title: "Three days",
      }),
      makeDeadline("d_four", "l1", "f1", "2026-03-19", {
        title: "Four days",
      }),
      makeDeadline("d_past", "l1", "f1", "2026-03-14", {
        title: "Past due",
      }),
      makeDeadline("d_done", "l1", "f1", "2026-03-15", {
        title: "Already done",
        done: true,
      }),
      makeDeadline("d_already", "l1", "f1", "2026-03-16", {
        title: "Already reminded",
        remindersSent: { oneDay: true },
      }),
      makeDeadline("d_missing", "l_missing", "f1", "2026-03-15", {
        title: "No letter",
      }),
      makeDeadline("d_deleted_letter", "l_deleted", "f1", "2026-03-15", {
        title: "Deleted letter",
      }),
    ];
    for (const deadline of deadlines) {
      await store.set("deadlines", deadline.id, deadline);
    }

    const result = await runReminders(now);
    expect(result.ok).toBe(true);
    expect(result.checked).toBe(deadlines.length);
    expect(result.sent).toBe(8);
    expect(result.reminders).toHaveLength(4);
    expect(
      result.reminders
        .map((item) => [item.deadlineId, item.threshold])
        .sort((a, b) => a[0].localeCompare(b[0])),
    ).toEqual([
      ["d_due", "due"],
      ["d_one", "oneDay"],
      ["d_three", "threeDay"],
      ["d_two", "threeDay"],
    ]);
    for (const reminder of result.reminders) {
      expect(reminder.recipients.sort()).toEqual([
        "member@example.com",
        "owner@example.com",
      ]);
    }

    const emails = await store.list<EmailMessage>("emails");
    expect(emails).toHaveLength(8);
    expect(emails.every((email) => email.kind === "reminder")).toBe(true);
    expect(emails.every((email) => email.status === "logged")).toBe(true);
    const recipients = new Set(emails.map((email) => email.to));
    expect(recipients).toEqual(
      new Set(["owner@example.com", "member@example.com"]),
    );
    const dueEmail = emails.find(
      (email) => email.subject === "Deadline reminder: IRS payment (2026-03-15)",
    );
    expect(dueEmail).toBeTruthy();
    expect(dueEmail?.text).toContain("IRS payment");
    expect(dueEmail?.text).toContain("2026-03-15");
    expect(dueEmail?.text).toContain("IRS tax notice");
    expect(dueEmail?.text).toContain(
      "https://plainletter.test/app/letters/l1",
    );
    expect(dueEmail?.text).toContain(
      "PlainLetter explains documents. It is not legal, medical, or tax advice.",
    );

    const storedDue = await store.get<Deadline>("deadlines", "d_due");
    expect(storedDue?.remindersSent.due).toBe(true);
    expect(storedDue?.updatedAt).toBe(now.toISOString());
    const storedOne = await store.get<Deadline>("deadlines", "d_one");
    expect(storedOne?.remindersSent.oneDay).toBe(true);
    const storedTwo = await store.get<Deadline>("deadlines", "d_two");
    expect(storedTwo?.remindersSent.threeDay).toBe(true);
    const storedThree = await store.get<Deadline>("deadlines", "d_three");
    expect(storedThree?.remindersSent.threeDay).toBe(true);
    for (const skipped of [
      "d_four",
      "d_past",
      "d_done",
      "d_already",
      "d_missing",
      "d_deleted_letter",
    ]) {
      const stored = await store.get<Deadline>("deadlines", skipped);
      expect(stored?.remindersSent).toEqual(
        skipped === "d_already" ? { oneDay: true } : {},
      );
    }

    const secondRun = await runReminders(now);
    expect(secondRun.sent).toBe(0);
    expect(secondRun.reminders).toEqual([]);
    expect(await store.list<EmailMessage>("emails")).toHaveLength(8);
  });
});

describe("runCleanup", () => {
  it("deletes expired letters with their uploads and related records and revokes expired share links", async () => {
    const now = new Date("2026-03-15T00:00:00.000Z");
    await store.set("families", "f1", makeFamily("f1", "u1_owner", ["u1_owner"]));
    const storageKey = await saveUpload(
      "l_expired",
      new Uint8Array([1, 2, 3]),
      "image/png",
    );
    await store.set(
      "letters",
      "l_expired",
      makeLetter("l_expired", "f1", {
        deleteAt: "2026-03-01T00:00:00.000Z",
        storageKey,
      }),
    );
    await store.set(
      "letters",
      "l_active",
      makeLetter("l_active", "f1", {
        deleteAt: "2026-04-15T00:00:00.000Z",
      }),
    );
    const summary: SummaryRecord = {
      id: "s_expired",
      letterId: "l_expired",
      ownerId: "u1_owner",
      familyId: "f1",
      data: {} as SummaryRecord["data"],
      provider: "demo",
      model: "demo",
      createdAt: "2026-03-01T00:00:00.000Z",
    };
    await store.set("summaries", summary.id, summary);
    await store.set(
      "deadlines",
      "d_expired",
      makeDeadline("d_expired", "l_expired", "f1", "2026-03-20"),
    );
    const linkExpired: ShareLink = {
      id: "sh_expired",
      tokenHash: "hash1",
      letterId: "l_expired",
      summaryId: "s_expired",
      createdBy: "u1_owner",
      familyId: "f1",
      createdAt: "2026-03-01T00:00:00.000Z",
    };
    await store.set("shareLinks", linkExpired.id, linkExpired);
    const linkActiveExpired: ShareLink = {
      id: "sh_active_expired",
      tokenHash: "hash2",
      letterId: "l_active",
      summaryId: "s_active",
      createdBy: "u1_owner",
      familyId: "f1",
      createdAt: "2026-03-01T00:00:00.000Z",
      expiresAt: "2026-03-10T00:00:00.000Z",
    };
    await store.set("shareLinks", linkActiveExpired.id, linkActiveExpired);

    const result = await runCleanup(now);
    expect(result).toEqual({ ok: true, deleted: 1 });
    expect(await store.get<Letter>("letters", "l_expired")).toBeNull();
    expect(await store.get<Letter>("letters", "l_active")).not.toBeNull();
    expect(await store.get<SummaryRecord>("summaries", "s_expired")).toBeNull();
    expect(await store.get<Deadline>("deadlines", "d_expired")).toBeNull();
    expect(await store.get<ShareLink>("shareLinks", "sh_expired")).toBeNull();
    expect(await readUpload(storageKey)).toBeNull();

    const expiredLink = await store.get<ShareLink>(
      "shareLinks",
      "sh_active_expired",
    );
    expect(expiredLink?.revokedAt).toBe(now.toISOString());

    const deletions = await store.list<DeletionEvent>("deletions");
    expect(deletions).toHaveLength(1);
    expect(deletions[0]).toMatchObject({
      kind: "letter",
      targetId: "l_expired",
      actor: "system",
      reason: "30-day cleanup",
    });
  });
});
