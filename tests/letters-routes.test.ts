import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as demoPOST } from "@/app/api/auth/demo/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import {
  DELETE as letterDELETE,
  GET as letterGET,
} from "@/app/api/letters/[id]/route";
import { GET as lettersGET, POST as lettersPOST } from "@/app/api/letters/route";
import { POST as feedbackPOST } from "@/app/api/summaries/[id]/feedback/route";
import { DEMO_IMAGE_MESSAGE } from "@/lib/ai";
import { resetRateLimits } from "@/lib/http";
import { store } from "@/lib/store";
import type { DeletionEvent, Letter, SummaryRecord } from "@/lib/types";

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
];

beforeAll(async () => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  dataDir = await mkdtemp(join(tmpdir(), "pl-letter-routes-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "letters-route-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.RESEND_API_KEY;
});

afterAll(async () => {
  await rm(dataDir, { recursive: true, force: true });
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(() => {
  resetRateLimits();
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
): NextRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "127.0.0.1",
    origin: "http://localhost:3000",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function plainRequest(path: string, method: string, cookie?: string): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
    origin: "http://localhost:3000",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers });
}

function formRequest(path: string, form: FormData, cookie?: string): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
    origin: "http://localhost:3000",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: form,
  });
}

async function signup(email: string): Promise<{ cookie: string; userId: string; familyId: string }> {
  const response = await signupPOST(
    jsonRequest("/api/auth/signup", "POST", {
      name: "Test Person",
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

function addBaseFormFields(form: FormData, overrides: Record<string, string> = {}): void {
  const fields: Record<string, string> = {
    whose: "Myself",
    letterType: "Tax notice",
    language: "English",
    consent: "true",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    form.append(key, value);
  }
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

describe("letters API routes", () => {
  it("creates a JSON sample letter, lists and reads it sanitized, saves feedback, and deletes it", async () => {
    const user = await signup("maria@example.com");
    const create = await lettersPOST(
      jsonRequest(
        "/api/letters",
        "POST",
        {
          sampleId: "irs-cp2000",
          whose: "Myself",
          letterType: "Tax notice",
          language: "English",
          consent: true,
        },
        user.cookie,
      ),
    );
    expect(create.status).toBe(201);
    const created = await create.json();
    expect(created.ok).toBe(true);
    expect(created.letter.status).toBe("ready");
    expect(created.letter.id).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(created.letter.sourceText).toBeUndefined();
    expect(created.letter.storageKey).toBeUndefined();
    expect(created.summary.provider).toBe("demo");
    expect(created.summary.data.money.amount_due).toBe(1284);
    expect(created.summary.data.deadline.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const serializedCreate = JSON.stringify(created);
    expect(serializedCreate).not.toContain("sourceText");
    expect(serializedCreate).not.toContain("storageKey");
    expect(serializedCreate).not.toContain("Sample letter for demonstration only");

    const listResponse = await lettersGET(plainRequest("/api/letters", "GET", user.cookie));
    expect(listResponse.status).toBe(200);
    const list = await listResponse.json();
    expect(list.ok).toBe(true);
    const listed = list.letters.find((item: { id: string }) => item.id === created.letter.id);
    expect(listed).toBeTruthy();
    expect(listed.sourceText).toBeUndefined();
    expect(listed.storageKey).toBeUndefined();
    expect(listed.summaryPreview.document_type).toBe("IRS CP2000 notice");
    expect(listed.summaryPreview.deadline_date).toBe(created.summary.data.deadline.date);
    const serializedList = JSON.stringify(list);
    expect(serializedList).not.toContain("sourceText");
    expect(serializedList).not.toContain("storageKey");
    expect(serializedList).not.toContain("Sample letter for demonstration only");

    const detailResponse = await letterGET(
      plainRequest(`/api/letters/${created.letter.id}`, "GET", user.cookie),
      { params: Promise.resolve({ id: created.letter.id }) },
    );
    expect(detailResponse.status).toBe(200);
    const detail = await detailResponse.json();
    expect(detail.ok).toBe(true);
    expect(detail.letter.id).toBe(created.letter.id);
    expect(detail.letter.sourceText).toBeUndefined();
    expect(detail.letter.storageKey).toBeUndefined();
    expect(detail.summary.id).toBe(created.summary.id);
    expect(detail.summary.data.verdict).toBe(created.summary.data.verdict);
    expect(detail.deadlines).toHaveLength(1);
    expect(detail.deadlines[0].letterId).toBe(created.letter.id);
    expect(JSON.stringify(detail)).not.toContain("sourceText");

    const feedbackResponse = await feedbackPOST(
      jsonRequest(
        `/api/summaries/${created.summary.id}/feedback`,
        "POST",
        { feedback: "yes" },
        user.cookie,
      ),
      { params: Promise.resolve({ id: created.summary.id }) },
    );
    expect(feedbackResponse.status).toBe(200);
    const feedback = await feedbackResponse.json();
    expect(feedback).toEqual({ ok: true, feedback: "yes" });
    const storedSummary = await store.get<SummaryRecord>("summaries", created.summary.id);
    expect(storedSummary?.feedback).toBe("yes");

    const badFeedback = await feedbackPOST(
      jsonRequest(
        `/api/summaries/${created.summary.id}/feedback`,
        "POST",
        { feedback: "maybe" },
        user.cookie,
      ),
      { params: Promise.resolve({ id: created.summary.id }) },
    );
    expect(badFeedback.status).toBe(400);

    const other = await signup("other@example.com");
    const otherDetail = await letterGET(
      plainRequest(`/api/letters/${created.letter.id}`, "GET", other.cookie),
      { params: Promise.resolve({ id: created.letter.id }) },
    );
    expect(otherDetail.status).toBe(404);
    const otherFeedback = await feedbackPOST(
      jsonRequest(
        `/api/summaries/${created.summary.id}/feedback`,
        "POST",
        { feedback: "no" },
        other.cookie,
      ),
      { params: Promise.resolve({ id: created.summary.id }) },
    );
    expect(otherFeedback.status).toBe(404);
    const otherDelete = await letterDELETE(
      plainRequest(`/api/letters/${created.letter.id}`, "DELETE", other.cookie),
      { params: Promise.resolve({ id: created.letter.id }) },
    );
    expect(otherDelete.status).toBe(404);
    expect(await store.get<Letter>("letters", created.letter.id)).not.toBeNull();

    const deleteResponse = await letterDELETE(
      plainRequest(`/api/letters/${created.letter.id}`, "DELETE", user.cookie),
      { params: Promise.resolve({ id: created.letter.id }) },
    );
    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toEqual({ ok: true });
    expect(await store.get<Letter>("letters", created.letter.id)).toBeNull();
    const deletions = await store.list<DeletionEvent>("deletions");
    expect(
      deletions.some(
        (event) =>
          event.kind === "letter" &&
          event.targetId === created.letter.id &&
          event.actor === user.userId,
      ),
    ).toBe(true);

    const afterDelete = await letterGET(
      plainRequest(`/api/letters/${created.letter.id}`, "GET", user.cookie),
      { params: Promise.resolve({ id: created.letter.id }) },
    );
    expect(afterDelete.status).toBe(404);
  });

  it("handles multipart sample, pasted text, and PDF uploads and rejects bad input", async () => {
    const user = await signup("forms@example.com");

    const sampleForm = new FormData();
    addBaseFormFields(sampleForm, {
      sampleId: "uscis-rfe",
      whose: "My parent",
      letterType: "Immigration notice",
      language: "Spanish",
    });
    const sampleResponse = await lettersPOST(
      formRequest("/api/letters", sampleForm, user.cookie),
    );
    expect(sampleResponse.status).toBe(201);
    const sampleData = await sampleResponse.json();
    expect(sampleData.ok).toBe(true);
    expect(sampleData.letter.language).toBe("Spanish");
    expect(sampleData.summary.data.language).toBe("Spanish");
    expect(sampleData.summary.data.verdict).toMatch(/Esta es|Este es/);

    const textForm = new FormData();
    addBaseFormFields(textForm, {
      letterType: "Tax notice",
      text: "IRS CP2000 notice\nProposed additional tax: $500.00\nResponse due date: January 15, 2030\nIf we do not hear from you by January 15, 2030, we may send you a bill with added interest and penalty.",
    });
    const textResponse = await lettersPOST(
      formRequest("/api/letters", textForm, user.cookie),
    );
    expect(textResponse.status).toBe(201);
    const textData = await textResponse.json();
    expect(textData.letter.status).toBe("ready");
    expect(textData.summary.data.money.amount_due).toBe(500);

    const pdfForm = new FormData();
    addBaseFormFields(pdfForm, {
      letterType: "Tax notice",
    });
    const pdf = makePdfWithText([
      "IRS CP2000 notice",
      "Proposed additional tax: $700.00",
      "Response due date: January 15, 2030",
    ]);
    const pdfBuffer = new ArrayBuffer(pdf.byteLength);
    new Uint8Array(pdfBuffer).set(pdf);
    pdfForm.append(
      "letter",
      new File([pdfBuffer], "notice.pdf", { type: "application/pdf" }),
    );
    const pdfResponse = await lettersPOST(
      formRequest("/api/letters", pdfForm, user.cookie),
    );
    expect(pdfResponse.status).toBe(201);
    const pdfData = await pdfResponse.json();
    expect(pdfData.letter.status).toBe("ready");
    expect(pdfData.summary.data.money.amount_due).toBe(700);

    const noConsent = new FormData();
    addBaseFormFields(noConsent, { sampleId: "irs-cp2000", consent: "false" });
    const noConsentResponse = await lettersPOST(
      formRequest("/api/letters", noConsent, user.cookie),
    );
    expect(noConsentResponse.status).toBe(400);
    const noConsentData = await noConsentResponse.json();
    expect(noConsentData.ok).toBe(false);
    expect(noConsentData.field).toBe("consent");

    const badMime = new FormData();
    addBaseFormFields(badMime);
    badMime.append(
      "letter",
      new File(["hello"], "note.txt", { type: "text/plain" }),
    );
    const badMimeResponse = await lettersPOST(
      formRequest("/api/letters", badMime, user.cookie),
    );
    expect(badMimeResponse.status).toBe(400);
    expect((await badMimeResponse.json()).code).toBe("file");

    const imageForm = new FormData();
    addBaseFormFields(imageForm);
    imageForm.append(
      "letter",
      new File([new Uint8Array([1, 2, 3])], "photo.png", { type: "image/png" }),
    );
    const imageResponse = await lettersPOST(
      formRequest("/api/letters", imageForm, user.cookie),
    );
    expect(imageResponse.status).toBe(422);
    const imageData = await imageResponse.json();
    expect(imageData.ok).toBe(false);
    expect(imageData.code).toBe("analysis_failed");
    expect(imageData.error).toBe(DEMO_IMAGE_MESSAGE);
    expect(imageData.letterId).toBeTruthy();

    const missingConsentJson = await lettersPOST(
      jsonRequest(
        "/api/letters",
        "POST",
        { text: "IRS CP2000 notice. Amount due $20.", sampleId: "irs-cp2000" },
        user.cookie,
      ),
    );
    expect(missingConsentJson.status).toBe(400);

    const invalidLanguage = await lettersPOST(
      jsonRequest(
        "/api/letters",
        "POST",
        {
          sampleId: "irs-cp2000",
          whose: "Myself",
          letterType: "Tax notice",
          language: "Klingon",
          consent: true,
        },
        user.cookie,
      ),
    );
    expect(invalidLanguage.status).toBe(400);
    expect((await invalidLanguage.json()).field).toBe("language");

    const missingContent = await lettersPOST(
      jsonRequest(
        "/api/letters",
        "POST",
        {
          whose: "Myself",
          letterType: "Not sure",
          language: "English",
          consent: true,
        },
        user.cookie,
      ),
    );
    expect(missingContent.status).toBe(400);

    const badSample = await lettersPOST(
      jsonRequest(
        "/api/letters",
        "POST",
        {
          sampleId: "not-a-sample",
          whose: "Myself",
          letterType: "Not sure",
          language: "English",
          consent: true,
        },
        user.cookie,
      ),
    );
    expect(badSample.status).toBe(400);
    expect((await badSample.json()).field).toBe("sampleId");
  });

  it("returns 403 quota and language errors with upgrade path on the free plan", async () => {
    process.env.BETA_MODE = "false";
    try {
      const quotaUser = await signup("free-quota@example.com");
      for (let i = 0; i < 2; i += 1) {
        const response = await lettersPOST(
          jsonRequest(
            "/api/letters",
            "POST",
            {
              sampleId: "hospital-bill",
              whose: "Myself",
              letterType: "Medical bill or EOB",
              language: "English",
              consent: true,
            },
            quotaUser.cookie,
          ),
        );
        expect(response.status).toBe(201);
      }
      const third = await lettersPOST(
        jsonRequest(
          "/api/letters",
          "POST",
          {
            sampleId: "hospital-bill",
            whose: "Myself",
            letterType: "Medical bill or EOB",
            language: "English",
            consent: true,
          },
          quotaUser.cookie,
        ),
      );
      expect(third.status).toBe(403);
      const thirdData = await third.json();
      expect(thirdData.ok).toBe(false);
      expect(thirdData.code).toBe("quota");
      expect(thirdData.upgradePath).toBe("/app/billing");
      expect(thirdData.error).toMatch(/Upgrade/i);

      const languageUser = await signup("free-language@example.com");
      const languageResponse = await lettersPOST(
        jsonRequest(
          "/api/letters",
          "POST",
          {
            sampleId: "irs-cp2000",
            whose: "Myself",
            letterType: "Tax notice",
            language: "Vietnamese",
            consent: true,
          },
          languageUser.cookie,
        ),
      );
      expect(languageResponse.status).toBe(403);
      const languageData = await languageResponse.json();
      expect(languageData.code).toBe("language");
      expect(languageData.upgradePath).toBe("/app/billing");
    } finally {
      process.env.BETA_MODE = "true";
    }
  });

  it("requires authentication for all letter routes", async () => {
    const list = await lettersGET(plainRequest("/api/letters", "GET"));
    expect(list.status).toBe(401);
    const create = await lettersPOST(
      jsonRequest("/api/letters", "POST", { text: "hello" }),
    );
    expect(create.status).toBe(401);
    const detail = await letterGET(
      plainRequest("/api/letters/abc", "GET"),
      { params: Promise.resolve({ id: "abc" }) },
    );
    expect(detail.status).toBe(401);
    const remove = await letterDELETE(
      plainRequest("/api/letters/abc", "DELETE"),
      { params: Promise.resolve({ id: "abc" }) },
    );
    expect(remove.status).toBe(401);
    const feedback = await feedbackPOST(
      jsonRequest("/api/summaries/abc/feedback", "POST", { feedback: "yes" }),
      { params: Promise.resolve({ id: "abc" }) },
    );
    expect(feedback.status).toBe(401);
  });

  it("seeds sample letters when the demo account is created", async () => {
    const first = await demoPOST(jsonRequest("/api/auth/demo", "POST", {}));
    expect(first.status).toBe(200);
    const cookie = sessionCookieFrom(first);
    const listResponse = await lettersGET(
      plainRequest("/api/letters", "GET", cookie),
    );
    expect(listResponse.status).toBe(200);
    const list = await listResponse.json();
    expect(list.letters).toHaveLength(2);
    expect(list.letters.every((letter: { status: string }) => letter.status === "ready")).toBe(true);

    const second = await demoPOST(jsonRequest("/api/auth/demo", "POST", {}));
    expect(second.status).toBe(200);
    const listAgain = await (
      await lettersGET(plainRequest("/api/letters", "GET", sessionCookieFrom(second)))
    ).json();
    expect(listAgain.letters).toHaveLength(2);
  });
});
