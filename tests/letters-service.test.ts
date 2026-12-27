import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEMO_IMAGE_MESSAGE } from "@/lib/ai";
import { readUpload } from "@/lib/files";
import {
  LetterServiceError,
  cleanupExpiredLetters,
  createLetterFromFile,
  createLetterFromText,
  deleteLetterBundle,
  getFamilyLetters,
  getLetterBundle,
  updateSummaryFeedback,
} from "@/lib/letters";
import { DISCLAIMER } from "@/lib/options";
import { getSampleLetter } from "@/lib/samples";
import { ensureDemoData } from "@/lib/seed";
import { store } from "@/lib/store";
import type {
  DeletionEvent,
  Deadline,
  EmailMessage,
  Family,
  Letter,
  ShareLink,
  SummaryRecord,
  User,
} from "@/lib/types";

let dataDir: string;
let familyCounter = 0;
const savedEnv: Record<string, string | undefined> = {};
const envKeys = [
  "PL_DATA_DIR",
  "STORAGE_DRIVER",
  "BLOB_STORE_ID",
  "AUTH_SECRET",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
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
  dataDir = await mkdtemp(join(tmpdir(), "pl-letters-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  process.env.AUTH_SECRET = "service-test-secret";
  delete process.env.BLOB_STORE_ID;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.RESEND_API_KEY;
  familyCounter = 0;
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

async function seedFamily(plan: Family["plan"] = "beta"): Promise<{
  user: User;
  family: Family;
}> {
  familyCounter += 1;
  const suffix = `${Date.now()}-${familyCounter}`;
  const userId = `u_${suffix}`;
  const familyId = `f_${suffix}`;
  const now = new Date().toISOString();
  const user: User = {
    id: userId,
    email: `${userId}@example.com`,
    name: "Maria Lopez",
    passwordHash: "hash",
    salt: "salt",
    createdAt: now,
    familyId,
    role: "owner",
  };
  const family: Family = {
    id: familyId,
    name: "Lopez family",
    ownerId: userId,
    memberIds: [userId],
    plan,
    billing: { status: "none", interval: null, updatedAt: now },
    createdAt: now,
    updatedAt: now,
  };
  await store.set("users", userId, user);
  await store.set("families", familyId, family);
  return { user, family };
}

function makePdfWithText(lines: string[]): Uint8Array {
  const commands = lines
    .map((line, index) => {
      const escaped = line
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
      return `BT /F1 12 Tf 72 ${720 - index * 18} Td (${escaped}) Tj ET`;
    })
    .join("\n");
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(commands)} >>\nstream\n${commands}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets[i + 1] = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, "utf8"));
}

describe("createLetterFromText pipeline", () => {
  it("creates a ready sample letter with summary, deadline, and logged email", async () => {
    const { user, family } = await seedFamily();
    const sample = getSampleLetter("irs-cp2000");
    const result = await createLetterFromText({
      user,
      family,
      text: sample.text,
      fileName: "irs-sample.txt",
      letterType: "Tax notice",
      whose: "Myself",
      language: "English",
      sourceKind: "sample",
      consent: true,
      appUrl: "https://plainletter.test/",
    });

    expect(result.letter.status).toBe("ready");
    expect(result.letter.sourceKind).toBe("sample");
    expect(result.letter.summaryId).toBe(result.summary.id);
    expect(result.letter.familyId).toBe(family.id);
    expect(result.letter.ownerId).toBe(user.id);
    expect(result.summary.provider).toBe("demo");
    expect(result.summary.feedback).toBeNull();
    expect(
      Date.parse(result.letter.deleteAt) - Date.parse(result.letter.createdAt),
    ).toBe(30 * 24 * 60 * 60 * 1000);

    const storedLetter = await store.get<Letter>("letters", result.letter.id);
    expect(storedLetter?.status).toBe("ready");
    const storedSummary = await store.get<SummaryRecord>(
      "summaries",
      result.summary.id,
    );
    expect(storedSummary?.data.money.amount_due).toBe(1284);

    const deadlines = (await store.list<Deadline>("deadlines")).filter(
      (deadline) => deadline.letterId === result.letter.id,
    );
    expect(deadlines).toHaveLength(1);
    expect(deadlines[0].title).toContain("IRS CP2000 notice");
    expect(deadlines[0].date).toBe(result.summary.data.deadline.date);
    expect(deadlines[0].done).toBe(false);
    expect(deadlines[0].remindersSent).toEqual({});

    const emails = await store.list<EmailMessage>("emails");
    expect(emails).toHaveLength(1);
    expect(emails[0].kind).toBe("summary");
    expect(emails[0].status).toBe("logged");
    expect(emails[0].provider).toBe("outbox");
    expect(emails[0].to).toBe(user.email);
    expect(emails[0].subject).toMatch(/^Your PlainLetter summary: IRS CP2000 notice \(/);
    expect(emails[0].text).toContain(result.summary.data.verdict);
    expect(emails[0].text).toContain(result.summary.data.what_it_means);
    expect(emails[0].text).toContain(result.summary.data.next_steps[0]);
    expect(emails[0].text).toContain(
      `https://plainletter.test/app/letters/${result.letter.id}`,
    );
    expect(emails[0].text).toContain(DISCLAIMER);
    expect(emails[0].text).not.toContain("Sample letter for demonstration only");
  });

  it("enforces the free plan monthly quota and returns a quota error with upgrade path", async () => {
    const { user, family } = await seedFamily("free");
    const sample = getSampleLetter("hospital-bill");
    for (let i = 0; i < 2; i += 1) {
      const created = await createLetterFromText({
        user,
        family,
        text: sample.text,
        letterType: "Medical bill or EOB",
        whose: "Myself",
        language: "English",
        sourceKind: "sample",
        consent: true,
      });
      expect(created.letter.status).toBe("ready");
    }

    const error = await createLetterFromText({
      user,
      family,
      text: sample.text,
      letterType: "Medical bill or EOB",
      whose: "Myself",
      language: "English",
      sourceKind: "sample",
      consent: true,
    }).catch((caught) => caught as LetterServiceError);
    expect(error).toBeInstanceOf(LetterServiceError);
    expect((error as LetterServiceError).status).toBe(403);
    expect((error as LetterServiceError).code).toBe("quota");
    expect((error as LetterServiceError).upgradePath).toBe("/app/billing");
    const letters = await getFamilyLetters(family.id);
    expect(letters).toHaveLength(2);
  });

  it("blocks languages outside the free plan", async () => {
    const { user, family } = await seedFamily("free");
    const sample = getSampleLetter("irs-cp2000");
    const error = await createLetterFromText({
      user,
      family,
      text: sample.text,
      letterType: "Tax notice",
      whose: "Myself",
      language: "Vietnamese",
      sourceKind: "sample",
      consent: true,
    }).catch((caught) => caught as LetterServiceError);
    expect(error).toBeInstanceOf(LetterServiceError);
    expect((error as LetterServiceError).status).toBe(403);
    expect((error as LetterServiceError).code).toBe("language");
    expect((error as LetterServiceError).upgradePath).toBe("/app/billing");
    expect(await getFamilyLetters(family.id)).toHaveLength(0);
  });

  it("requires consent and valid fields", async () => {
    const { user, family } = await seedFamily();
    const sample = getSampleLetter("irs-cp2000");
    await expect(
      createLetterFromText({
        user,
        family,
        text: sample.text,
        letterType: "Tax notice",
        whose: "Myself",
        language: "English",
        sourceKind: "sample",
        consent: false,
      }),
    ).rejects.toMatchObject({ status: 400, code: "validation", field: "consent" });
    await expect(
      createLetterFromText({
        user,
        family,
        text: sample.text,
        letterType: "Not a type",
        whose: "Myself",
        language: "English",
        sourceKind: "sample",
        consent: true,
      }),
    ).rejects.toMatchObject({ status: 400, code: "validation", field: "letterType" });
    await expect(
      createLetterFromText({
        user,
        family,
        text: "   ",
        letterType: "Not sure",
        whose: "Myself",
        language: "English",
        sourceKind: "text",
        consent: true,
      }),
    ).rejects.toMatchObject({ status: 400, code: "validation", field: "text" });
  });
});

describe("family isolation, feedback, and deletion", () => {
  it("isolates letters and summaries between families and updates feedback", async () => {
    const familyA = await seedFamily();
    const familyB = await seedFamily();
    const sample = getSampleLetter("uscis-rfe");
    const created = await createLetterFromText({
      user: familyA.user,
      family: familyA.family,
      text: sample.text,
      letterType: "Immigration notice",
      whose: "My parent",
      language: "English",
      sourceKind: "sample",
      consent: true,
    });

    expect(await getLetterBundle(created.letter.id, familyB.family.id)).toBeNull();
    expect(await getFamilyLetters(familyB.family.id)).toHaveLength(0);
    expect(
      await updateSummaryFeedback(created.summary.id, familyB.family.id, "yes"),
    ).toBeNull();
    expect(
      await deleteLetterBundle(
        created.letter.id,
        familyB.family.id,
        familyB.user.id,
        "wrong family",
      ),
    ).toBe(false);
    expect(await store.get<Letter>("letters", created.letter.id)).not.toBeNull();

    const updated = await updateSummaryFeedback(
      created.summary.id,
      familyA.family.id,
      "sort_of",
    );
    expect(updated?.feedback).toBe("sort_of");
    const stored = await store.get<SummaryRecord>("summaries", created.summary.id);
    expect(stored?.feedback).toBe("sort_of");

    const bundle = await getLetterBundle(created.letter.id, familyA.family.id);
    expect(bundle?.letter.id).toBe(created.letter.id);
    expect(bundle?.summary?.id).toBe(created.summary.id);
    expect(bundle?.deadlines).toHaveLength(1);
  });

  it("creates a PDF file letter, then deletes file, letter, summary, deadlines, and share links", async () => {
    const { user, family } = await seedFamily();
    const pdf = makePdfWithText([
      "IRS CP2000 notice",
      "Proposed additional tax: $1,284.00",
      "Response due date: January 15, 2030",
      "If we do not hear from you by January 15, 2030, we may send you a bill with added interest and penalty.",
    ]);
    const created = await createLetterFromFile({
      user,
      family,
      bytes: pdf,
      mimeType: "application/pdf",
      fileName: "notice.pdf",
      letterType: "Tax notice",
      whose: "Myself",
      language: "English",
      consent: true,
    });
    expect(created.letter.status).toBe("ready");
    expect(created.letter.sourceKind).toBe("pdf");
    expect(created.letter.storageKey).toBe(`uploads/${created.letter.id}`);
    expect(created.letter.sourceText).toContain("IRS CP2000 notice");
    expect(await readUpload(created.letter.storageKey)).not.toBeNull();

    const shareLink: ShareLink = {
      id: "sh_test_1",
      tokenHash: "hash",
      letterId: created.letter.id,
      summaryId: created.summary.id,
      createdBy: user.id,
      familyId: family.id,
      createdAt: new Date().toISOString(),
    };
    await store.set("shareLinks", shareLink.id, shareLink);

    const deleted = await deleteLetterBundle(
      created.letter.id,
      family.id,
      user.id,
      "User deleted letter",
    );
    expect(deleted).toBe(true);
    expect(await store.get<Letter>("letters", created.letter.id)).toBeNull();
    expect(await store.get<SummaryRecord>("summaries", created.summary.id)).toBeNull();
    expect(
      (await store.list<Deadline>("deadlines")).filter(
        (deadline) => deadline.letterId === created.letter.id,
      ),
    ).toHaveLength(0);
    expect(await store.get<ShareLink>("shareLinks", shareLink.id)).toBeNull();
    expect(await readUpload(created.letter.storageKey)).toBeNull();

    const deletions = await store.list<DeletionEvent>("deletions");
    const event = deletions.find((entry) => entry.targetId === created.letter.id);
    expect(event?.kind).toBe("letter");
    expect(event?.actor).toBe(user.id);
    expect(event?.reason).toBe("User deleted letter");
  });

  it("keeps the upload when analysis fails and validates files", async () => {
    const { user, family } = await seedFamily();
    await expect(
      createLetterFromFile({
        user,
        family,
        bytes: new Uint8Array([1, 2, 3]),
        mimeType: "text/plain",
        fileName: "note.txt",
        letterType: "Not sure",
        whose: "Myself",
        language: "English",
        consent: true,
      }),
    ).rejects.toMatchObject({ status: 400, code: "file" });

    const error = (await createLetterFromFile({
      user,
      family,
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: "image/png",
      fileName: "photo.png",
      letterType: "Not sure",
      whose: "Myself",
      language: "English",
      consent: true,
    }).catch((caught) => caught)) as LetterServiceError;
    expect(error).toBeInstanceOf(LetterServiceError);
    expect(error.status).toBe(422);
    expect(error.code).toBe("analysis_failed");
    expect(error.message).toBe(DEMO_IMAGE_MESSAGE);
    const letterId = String(error.extra?.letterId);
    const failed = await store.get<Letter>("letters", letterId);
    expect(failed?.status).toBe("failed");
    expect(failed?.error).toBe(DEMO_IMAGE_MESSAGE);
    expect(failed?.storageKey).toBe(`uploads/${letterId}`);
    expect(await readUpload(failed?.storageKey ?? "")).not.toBeNull();
  });

  it("cleans up only letters past deleteAt and removes their uploads", async () => {
    const { user, family } = await seedFamily();
    const sample = getSampleLetter("hospital-bill");
    const active = await createLetterFromText({
      user,
      family,
      text: sample.text,
      letterType: "Medical bill or EOB",
      whose: "Myself",
      language: "English",
      sourceKind: "sample",
      consent: true,
    });

    const failedImage = (await createLetterFromFile({
      user,
      family,
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: "image/png",
      fileName: "photo.png",
      letterType: "Not sure",
      whose: "Myself",
      language: "English",
      consent: true,
    }).catch((caught) => caught)) as LetterServiceError;
    const expiredId = String(failedImage.extra?.letterId);
    const expiredLetter = await store.get<Letter>("letters", expiredId);
    expect(expiredLetter?.storageKey).toBeTruthy();
    await store.set("letters", expiredId, {
      ...expiredLetter,
      deleteAt: "2020-01-01T00:00:00.000Z",
    });

    const removed = await cleanupExpiredLetters(new Date());
    expect(removed).toBe(1);
    expect(await store.get<Letter>("letters", expiredId)).toBeNull();
    expect(await readUpload(expiredLetter?.storageKey ?? "")).toBeNull();
    expect(await store.get<Letter>("letters", active.letter.id)).not.toBeNull();

    const deletions = await store.list<DeletionEvent>("deletions");
    const event = deletions.find((entry) => entry.targetId === expiredId);
    expect(event?.actor).toBe("system");
    expect(event?.reason).toBe("30-day cleanup");
  });
});

describe("ensureDemoData", () => {
  it("seeds two sample letters once and is idempotent", async () => {
    const now = new Date().toISOString();
    const demoUser: User = {
      id: "demo-user",
      email: "demo@plainletter.app",
      name: "Demo Reviewer",
      passwordHash: "hash",
      salt: "salt",
      createdAt: now,
      familyId: "demo-family",
      role: "owner",
    };
    const demoFamily: Family = {
      id: "demo-family",
      name: "Demo family",
      ownerId: "demo-user",
      memberIds: ["demo-user"],
      plan: "beta",
      billing: { status: "demo", interval: null, updatedAt: now },
      createdAt: now,
      updatedAt: now,
    };
    await store.set("users", "demo-user", demoUser);
    await store.set("families", "demo-family", demoFamily);

    const first = await ensureDemoData();
    expect(first).toBe(2);
    const letters = await getFamilyLetters("demo-family");
    expect(letters).toHaveLength(2);
    expect(letters.every((letter) => letter.status === "ready")).toBe(true);
    expect(letters.every((letter) => letter.sourceKind === "sample")).toBe(true);
    const deadlines = await store.list<Deadline>("deadlines");
    expect(deadlines).toHaveLength(2);
    const today = new Date().toISOString().slice(0, 10);
    expect(deadlines.every((deadline) => deadline.date > today)).toBe(true);
    expect(await store.list<EmailMessage>("emails")).toHaveLength(0);

    const second = await ensureDemoData();
    expect(second).toBe(0);
    expect(await getFamilyLetters("demo-family")).toHaveLength(2);
  });
});
