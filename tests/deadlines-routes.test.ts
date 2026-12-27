import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import {
  DELETE as deadlineDELETE,
  PATCH as deadlinePATCH,
} from "@/app/api/deadlines/[id]/route";
import { GET as deadlineIcsGET } from "@/app/api/deadlines/[id]/ics/route";
import {
  GET as deadlinesGET,
  POST as deadlinesPOST,
} from "@/app/api/deadlines/route";
import { POST as lettersPOST } from "@/app/api/letters/route";
import { resetRateLimits } from "@/lib/http";
import { store } from "@/lib/store";
import type { Deadline, Letter } from "@/lib/types";

let dataDir: string;
const savedEnv: Record<string, string | undefined> = {};
const envKeys = [
  "PL_DATA_DIR",
  "STORAGE_DRIVER",
  "BLOB_STORE_ID",
  "AUTH_SECRET",
  "DEMO_MODE",
  "BETA_MODE",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "RESEND_API_KEY",
  "APP_URL",
];

beforeAll(() => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "deadline-routes-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.APP_URL;
});

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "pl-deadlines-"));
  process.env.PL_DATA_DIR = dataDir;
  resetRateLimits();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

afterAll(() => {
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

function sessionCookieFrom(response: Response): string {
  const setCookie = response.headers.get("set-cookie") || "";
  const match = setCookie.match(/pl_session=([^;]+)/);
  if (!match) throw new Error(`No session cookie in: ${setCookie}`);
  return `pl_session=${match[1]}`;
}

function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
  baseUrl = "http://localhost:3000",
): NextRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "127.0.0.1",
    origin: baseUrl,
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`${baseUrl}${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
}

function plainRequest(
  path: string,
  method: string,
  cookie?: string,
): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
    origin: "http://localhost:3000",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers });
}

async function signup(
  email: string,
  name = "Test Person",
): Promise<{ cookie: string; userId: string; familyId: string }> {
  const response = await signupPOST(
    jsonRequest("/api/auth/signup", "POST", {
      name,
      email,
      password: "plain-password-123",
      consent: true,
    }),
  );
  expect(response.status).toBe(200);
  const data = await response.json();
  return {
    cookie: sessionCookieFrom(response),
    userId: data.user.id,
    familyId: data.user.familyId,
  };
}

async function createSampleLetter(
  cookie: string,
): Promise<{ letter: { id: string }; summary: { id: string; data: { document_type: string } } }> {
  const response = await lettersPOST(
    jsonRequest("/api/letters", "POST", {
      sampleId: "irs-cp2000",
      whose: "Myself",
      letterType: "Tax notice",
      language: "English",
      consent: true,
    }, cookie),
  );
  expect(response.status).toBe(201);
  return response.json();
}

describe("deadline API routes", () => {
  it("lists deadlines sorted by date with linked document types and sanitized fields", async () => {
    const user = await signup("owner@example.com", "Maria Lopez");
    const sample = await createSampleLetter(user.cookie);

    const listResponse = await deadlinesGET(
      plainRequest("/api/deadlines", "GET", user.cookie),
    );
    expect(listResponse.status).toBe(200);
    const list = await listResponse.json();
    expect(list.ok).toBe(true);
    expect(Array.isArray(list.deadlines)).toBe(true);
    expect(list.deadlines.length).toBe(1);
    const auto = list.deadlines[0];
    expect(auto.letterId).toBe(sample.letter.id);
    expect(auto.letterDocType).toBe(sample.summary.data.document_type);
    expect(auto.done).toBe(false);
    expect(auto.title).toContain(sample.summary.data.document_type);
    expect(auto.sourceText).toBeUndefined();
    expect(auto.storageKey).toBeUndefined();
    expect(auto.ownerId).toBeUndefined();
    expect(auto.familyId).toBeUndefined();
    expect(JSON.stringify(list)).not.toContain("sourceText");
    expect(JSON.stringify(list)).not.toContain("storageKey");

    const single = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Mail the response",
        date: "2035-01-10",
        timeText: "before 4 PM",
        letterId: sample.letter.id,
      }, user.cookie),
    );
    expect(single.status).toBe(201);
    const singleData = await single.json();
    expect(singleData.deadline.title).toBe("Mail the response");
    expect(singleData.deadline.date).toBe("2035-01-10");
    expect(singleData.deadline.timeText).toBe("before 4 PM");
    expect(singleData.deadline.letterDocType).toBe(
      sample.summary.data.document_type,
    );

    const earlier = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Call the billing office",
        date: "2025-01-02",
      }, user.cookie),
    );
    expect(earlier.status).toBe(201);
    const earlierData = await earlier.json();
    expect(earlierData.deadline.timeText).toBeNull();
    expect(earlierData.deadline.letterId).toBe("");
    expect(earlierData.deadline.letterDocType).toBeNull();

    const again = await (await deadlinesGET(
      plainRequest("/api/deadlines", "GET", user.cookie),
    )).json();
    const dates = again.deadlines.map((item: { date: string }) => item.date);
    expect(dates).toEqual([...dates].sort((a, b) => a.localeCompare(b)));
    expect(again.deadlines[0].date).toBe("2025-01-02");
    expect(again.deadlines[again.deadlines.length - 1].date).toBe("2035-01-10");
  });

  it("creates, updates, resets reminders when the date changes, and deletes deadlines", async () => {
    const user = await signup("editor@example.com");
    const createdResponse = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Send proof of income",
        date: "2030-06-15",
        timeText: "5:00 PM",
      }, user.cookie),
    );
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()).deadline;
    expect(created.remindersSent).toEqual({});
    expect(created.done).toBe(false);

    const stored = await store.get<Deadline>("deadlines", created.id);
    expect(stored).not.toBeNull();
    await store.set("deadlines", created.id, {
      ...stored!,
      remindersSent: { threeDay: true, oneDay: true },
    });

    const doneResponse = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${created.id}`, "PATCH", { done: true }, user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(doneResponse.status).toBe(200);
    const doneData = (await doneResponse.json()).deadline;
    expect(doneData.done).toBe(true);
    expect(doneData.remindersSent).toEqual({ threeDay: true, oneDay: true });

    const titleResponse = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${created.id}`, "PATCH", {
        title: "Send proof and a copy",
        timeText: null,
      }, user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(titleResponse.status).toBe(200);
    const titleData = (await titleResponse.json()).deadline;
    expect(titleData.title).toBe("Send proof and a copy");
    expect(titleData.timeText).toBeNull();
    expect(titleData.remindersSent).toEqual({ threeDay: true, oneDay: true });

    const dateResponse = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${created.id}`, "PATCH", {
        date: "2030-07-01",
      }, user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(dateResponse.status).toBe(200);
    const dateData = (await dateResponse.json()).deadline;
    expect(dateData.date).toBe("2030-07-01");
    expect(dateData.remindersSent).toEqual({});
    expect(dateData.done).toBe(true);

    const sameDate = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${created.id}`, "PATCH", {
        date: "2030-07-01",
      }, user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(sameDate.status).toBe(200);

    const badDate = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${created.id}`, "PATCH", {
        date: "2030-02-31",
      }, user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(badDate.status).toBe(400);
    expect((await badDate.json()).field).toBe("date");

    const empty = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${created.id}`, "PATCH", {}, user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(empty.status).toBe(400);

    const remove = await deadlineDELETE(
      plainRequest(`/api/deadlines/${created.id}`, "DELETE", user.cookie),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(remove.status).toBe(200);
    expect(await remove.json()).toEqual({ ok: true });
    expect(await store.get<Deadline>("deadlines", created.id)).toBeNull();
  });

  it("validates deadline input and linked letter ownership", async () => {
    const user = await signup("validator@example.com");
    const other = await signup("other@example.com");
    const otherSample = await createSampleLetter(other.cookie);

    const badDate = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Bad date",
        date: "2030-02-30",
      }, user.cookie),
    );
    expect(badDate.status).toBe(400);
    expect((await badDate.json()).field).toBe("date");

    const missingTitle = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "   ",
        date: "2030-03-01",
      }, user.cookie),
    );
    expect(missingTitle.status).toBe(400);
    expect((await missingTitle.json()).field).toBe("title");

    const badJson = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", "{not json", user.cookie),
    );
    expect(badJson.status).toBe(400);

    const foreignLetter = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Use another family's letter",
        date: "2030-03-01",
        letterId: otherSample.letter.id,
      }, user.cookie),
    );
    expect(foreignLetter.status).toBe(404);

    const missingLetter = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Missing letter",
        date: "2030-03-01",
        letterId: "l_does_not_exist",
      }, user.cookie),
    );
    expect(missingLetter.status).toBe(404);

    const badPattern = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Bad letter id",
        date: "2030-03-01",
        letterId: "../escape",
      }, user.cookie),
    );
    expect(badPattern.status).toBe(400);
    expect((await badPattern.json()).field).toBe("letterId");

    const ownDeadline = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Mine",
        date: "2030-03-01",
      }, user.cookie),
    );
    const ownId = (await ownDeadline.json()).deadline.id;

    const foreignPatch = await deadlinePATCH(
      jsonRequest(`/api/deadlines/${ownId}`, "PATCH", { done: true }, other.cookie),
      { params: Promise.resolve({ id: ownId }) },
    );
    expect(foreignPatch.status).toBe(404);
    const foreignDelete = await deadlineDELETE(
      plainRequest(`/api/deadlines/${ownId}`, "DELETE", other.cookie),
      { params: Promise.resolve({ id: ownId }) },
    );
    expect(foreignDelete.status).toBe(404);
    expect(await store.get<Deadline>("deadlines", ownId)).not.toBeNull();
  });

  it("returns an .ics download with calendar headers and family-only access", async () => {
    const user = await signup("calendar@example.com");
    const other = await signup("calendar-other@example.com");
    const sample = await createSampleLetter(user.cookie);
    const create = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "Respond to the IRS, with proof",
        date: "2030-06-15",
        timeText: "before 5 PM",
        letterId: sample.letter.id,
      }, user.cookie),
    );
    const deadline = (await create.json()).deadline;

    const response = await deadlineIcsGET(
      plainRequest(`/api/deadlines/${deadline.id}/ics`, "GET", user.cookie),
      { params: Promise.resolve({ id: deadline.id }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/calendar; charset=utf-8",
    );
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="plainletter-deadline-${deadline.id}.ics"`,
    );
    const ics = await response.text();
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("BEGIN:VCALENDAR\r\nVERSION:2.0");
    expect(unfolded).toContain(`UID:${deadline.id}@plainletter.app`);
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20300615");
    expect(unfolded).toContain("DTEND;VALUE=DATE:20300616");
    expect(unfolded).toContain("SUMMARY:Deadline: Respond to the IRS\\, with proof");
    expect(unfolded).toContain(sample.summary.data.document_type);
    expect(unfolded).toContain(`http://localhost:3000/app/letters/${sample.letter.id}`);
    expect(unfolded).toContain(
      "PlainLetter explains documents. It is not legal\\, medical\\, or tax advice.",
    );
    expect(ics.endsWith("\r\n")).toBe(true);

    const foreign = await deadlineIcsGET(
      plainRequest(`/api/deadlines/${deadline.id}/ics`, "GET", other.cookie),
      { params: Promise.resolve({ id: deadline.id }) },
    );
    expect(foreign.status).toBe(404);

    const missing = await deadlineIcsGET(
      plainRequest("/api/deadlines/d_missing/ics", "GET", user.cookie),
      { params: Promise.resolve({ id: "d_missing" }) },
    );
    expect(missing.status).toBe(404);
  });

  it("requires authentication for deadline routes", async () => {
    const list = await deadlinesGET(plainRequest("/api/deadlines", "GET"));
    expect(list.status).toBe(401);
    const create = await deadlinesPOST(
      jsonRequest("/api/deadlines", "POST", {
        title: "No auth",
        date: "2030-01-01",
      }),
    );
    expect(create.status).toBe(401);
    const patch = await deadlinePATCH(
      jsonRequest("/api/deadlines/d1", "PATCH", { done: true }),
      { params: Promise.resolve({ id: "d1" }) },
    );
    expect(patch.status).toBe(401);
    const remove = await deadlineDELETE(
      plainRequest("/api/deadlines/d1", "DELETE"),
      { params: Promise.resolve({ id: "d1" }) },
    );
    expect(remove.status).toBe(401);
    const ics = await deadlineIcsGET(
      plainRequest("/api/deadlines/d1/ics", "GET"),
      { params: Promise.resolve({ id: "d1" }) },
    );
    expect(ics.status).toBe(401);
  });

  it("does not expose another family's letters when linking deadlines", async () => {
    const a = await signup("family-a@example.com");
    const b = await signup("family-b@example.com");
    const sampleA = await createSampleLetter(a.cookie);
    const stored: Letter | null = await store.get<Letter>(
      "letters",
      sampleA.letter.id,
    );
    expect(stored).not.toBeNull();
    expect(stored?.sourceText.length).toBeGreaterThan(0);

    const listB = await (await deadlinesGET(
      plainRequest("/api/deadlines", "GET", b.cookie),
    )).json();
    expect(listB.deadlines).toHaveLength(0);
  });
});
