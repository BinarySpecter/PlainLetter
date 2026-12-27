import { createHash } from "node:crypto";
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
import { DELETE as letterDELETE } from "@/app/api/letters/[id]/route";
import {
  GET as shareCreateGET,
  POST as shareCreatePOST,
} from "@/app/api/letters/[id]/share/route";
import { POST as lettersPOST } from "@/app/api/letters/route";
import { GET as publicShareGET } from "@/app/api/share/[token]/route";
import { POST as revokePOST } from "@/app/api/share-links/[id]/revoke/route";
import { resetRateLimits } from "@/lib/http";
import { store } from "@/lib/store";
import type { ShareLink } from "@/lib/types";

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
  process.env.AUTH_SECRET = "share-routes-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.APP_URL;
});

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "pl-share-"));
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
  extraHeaders: Record<string, string> = {},
): NextRequest {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
    origin: "http://localhost:3000",
    ...extraHeaders,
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

async function createSampleLetter(cookie: string) {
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
  return response.json() as Promise<{
    letter: {
      id: string;
      createdAt: string;
      deleteAt: string;
    };
    summary: {
      id: string;
      data: {
        document_type: string;
        verdict: string;
        what_it_means: string;
        money: { amount_due: number | null };
        deadline: { date: string | null };
        next_steps: string[];
        source_quotes: Array<{ field: string; quote: string; page: number | null }>;
      };
    };
  }>;
}

async function createShare(
  letterId: string,
  cookie: string,
  extraHeaders?: Record<string, string>,
  baseUrl?: string,
): Promise<{ response: Response; data: any }> {
  let request: NextRequest;
  if (extraHeaders || baseUrl) {
    const path = `/api/letters/${letterId}/share`;
    const headers: Record<string, string> = {
      "x-forwarded-for": "127.0.0.1",
      origin: baseUrl || "http://localhost:3000",
      cookie,
      ...(extraHeaders ?? {}),
    };
    request = new NextRequest(`${baseUrl || "http://localhost:3000"}${path}`, {
      method: "POST",
      headers,
    });
  } else {
    request = plainRequest(`/api/letters/${letterId}/share`, "POST", cookie);
  }
  const response = await shareCreatePOST(request, {
    params: Promise.resolve({ id: letterId }),
  });
  const data = await response.json().catch(() => null);
  return { response, data };
}

function tokenFromUrl(url: string): string {
  const marker = "/share/";
  const index = url.indexOf(marker);
  expect(index).toBeGreaterThanOrEqual(0);
  return url.slice(index + marker.length);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

describe("share link API routes", () => {
  it("creates a hashed share link, lists it without tokens, and serves a sanitized public summary", async () => {
    const owner = await signup("owner@example.com", "Maria Lopez");
    const sample = await createSampleLetter(owner.cookie);

    const { response, data } = await createShare(
      sample.letter.id,
      owner.cookie,
      {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "share.example.test",
      },
    );
    expect(response.status).toBe(201);
    expect(data.ok).toBe(true);
    expect(data.url).toMatch(/^https:\/\/share\.example\.test\/share\//);
    expect(data.shareLink.id).toMatch(/^sh_/);
    expect(data.shareLink.expiresAt).toBeTruthy();
    expect(data.shareLink.createdAt).toBeTruthy();
    expect(data.shareLink.token).toBeUndefined();
    expect(data.shareLink.tokenHash).toBeUndefined();
    const token = tokenFromUrl(data.url);
    expect(token.length).toBeGreaterThanOrEqual(40);

    const stored = await store.get<ShareLink>("shareLinks", data.shareLink.id);
    expect(stored).not.toBeNull();
    expect(stored?.tokenHash).toBe(hashToken(token));
    expect(stored?.tokenHash).not.toBe(token);
    expect(stored?.letterId).toBe(sample.letter.id);
    expect(stored?.summaryId).toBe(sample.summary.id);
    expect(stored?.createdBy).toBe(owner.userId);
    expect(stored?.familyId).toBe(owner.familyId);
    expect(stored?.revokedAt).toBeNull();
    expect(
      Date.parse(stored!.expiresAt!) - Date.parse(stored!.createdAt),
    ).toBe(30 * 24 * 60 * 60 * 1000);
    expect(data.shareLink.expiresAt).toBe(stored?.expiresAt);

    const listResponse = await shareCreateGET(
      plainRequest(`/api/letters/${sample.letter.id}/share`, "GET", owner.cookie),
      { params: Promise.resolve({ id: sample.letter.id }) },
    );
    expect(listResponse.status).toBe(200);
    const listData = await listResponse.json();
    expect(listData.ok).toBe(true);
    expect(listData.shareLinks).toHaveLength(1);
    expect(listData.shareLinks[0]).toEqual({
      id: data.shareLink.id,
      createdAt: stored?.createdAt,
      expiresAt: stored?.expiresAt,
      revokedAt: null,
      active: true,
    });
    const serializedList = JSON.stringify(listData);
    expect(serializedList).not.toContain(token);
    expect(serializedList).not.toContain("tokenHash");
    expect(serializedList).not.toContain(hashToken(token));

    const publicResponse = await publicShareGET(
      plainRequest(`/api/share/${token}`, "GET"),
      { params: Promise.resolve({ token }) },
    );
    expect(publicResponse.status).toBe(200);
    const publicData = await publicResponse.json();
    expect(publicData.ok).toBe(true);
    const share = publicData.share;
    expect(share.documentType).toBe(sample.summary.data.document_type);
    expect(share.verdict).toBe(sample.summary.data.verdict);
    expect(share.whatItMeans).toBe(sample.summary.data.what_it_means);
    expect(share.money.amount_due).toBe(1284);
    expect(share.deadline.date).toBe(sample.summary.data.deadline.date);
    expect(share.nextSteps).toEqual(sample.summary.data.next_steps);
    expect(Array.isArray(share.documentsNeeded)).toBe(true);
    expect(share.warnings.length).toBeGreaterThan(0);
    expect(Array.isArray(share.rightsOrOptions)).toBe(true);
    expect(share.sourceQuotes).toHaveLength(
      sample.summary.data.source_quotes.length,
    );
    expect(share.sourceQuotes[0]).toEqual(sample.summary.data.source_quotes[0]);
    expect(Array.isArray(share.uncertainties)).toBe(true);
    expect(share.urgency).toBe("medium");
    expect(share.urgentReview).toBe(false);
    expect("urgentReason" in share).toBe(true);
    expect(typeof share.confidence).toBe("number");
    expect(share.language).toBe("English");
    expect(share.createdAt).toBe(sample.letter.createdAt);
    expect(share.expiresAt).toBe(stored?.expiresAt);

    const serializedShare = JSON.stringify(publicData);
    for (const privateKey of [
      "tokenHash",
      "familyId",
      "ownerId",
      "sourceText",
      "storageKey",
      "passwordHash",
      "salt",
      "email",
      "createdBy",
      "summaryId",
    ]) {
      expect(serializedShare).not.toContain(privateKey);
    }
    expect(serializedShare).not.toContain(token);
    expect(serializedShare).not.toContain("owner@example.com");
    expect(serializedShare).not.toContain(owner.familyId);
    expect(publicResponse.headers.get("cache-control")).toBe("no-store");
  });

  it("uses the request origin for generated share URLs when APP_URL is not set", async () => {
    const owner = await signup("origin@example.com");
    const sample = await createSampleLetter(owner.cookie);
    const { response, data } = await createShare(
      sample.letter.id,
      owner.cookie,
      undefined,
      "https://preview.plainletter.test",
    );
    expect(response.status).toBe(201);
    expect(data.url).toMatch(/^https:\/\/preview\.plainletter\.test\/share\//);

    const second = await createShare(sample.letter.id, owner.cookie);
    expect(second.response.status).toBe(201);
    expect(second.data.url).toMatch(/^http:\/\/localhost:3000\/share\//);
  });

  it("revokes links, hides revoked and expired links publicly, and shows status in the list", async () => {
    const owner = await signup("revoke@example.com");
    const other = await signup("other@example.com");
    const sample = await createSampleLetter(owner.cookie);

    const first = await createShare(sample.letter.id, owner.cookie);
    const firstToken = tokenFromUrl(first.data.url);
    const firstId = first.data.shareLink.id;

    const foreignRevoke = await revokePOST(
      plainRequest(`/api/share-links/${firstId}/revoke`, "POST", other.cookie),
      { params: Promise.resolve({ id: firstId }) },
    );
    expect(foreignRevoke.status).toBe(404);

    const revoke = await revokePOST(
      plainRequest(`/api/share-links/${firstId}/revoke`, "POST", owner.cookie),
      { params: Promise.resolve({ id: firstId }) },
    );
    expect(revoke.status).toBe(200);
    expect(await revoke.json()).toEqual({ ok: true });
    const storedRevoked = await store.get<ShareLink>("shareLinks", firstId);
    expect(storedRevoked?.revokedAt).toBeTruthy();

    const afterRevoke = await publicShareGET(
      plainRequest(`/api/share/${firstToken}`, "GET"),
      { params: Promise.resolve({ token: firstToken }) },
    );
    expect(afterRevoke.status).toBe(404);
    expect((await afterRevoke.json()).ok).toBe(false);

    const second = await createShare(sample.letter.id, owner.cookie);
    const secondToken = tokenFromUrl(second.data.url);
    const secondId = second.data.shareLink.id;
    const storedSecond = await store.get<ShareLink>("shareLinks", secondId);
    await store.set("shareLinks", secondId, {
      ...storedSecond!,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });

    const expired = await publicShareGET(
      plainRequest(`/api/share/${secondToken}`, "GET"),
      { params: Promise.resolve({ token: secondToken }) },
    );
    expect(expired.status).toBe(404);

    const listResponse = await shareCreateGET(
      plainRequest(`/api/letters/${sample.letter.id}/share`, "GET", owner.cookie),
      { params: Promise.resolve({ id: sample.letter.id }) },
    );
    const listData = await listResponse.json();
    expect(listData.shareLinks).toHaveLength(2);
    const listedFirst = listData.shareLinks.find(
      (item: { id: string }) => item.id === firstId,
    );
    const listedSecond = listData.shareLinks.find(
      (item: { id: string }) => item.id === secondId,
    );
    expect(listedFirst.active).toBe(false);
    expect(listedFirst.revokedAt).toBeTruthy();
    expect(listedSecond.active).toBe(false);
    expect(listedSecond.revokedAt).toBeNull();

    const revokeAgain = await revokePOST(
      plainRequest(`/api/share-links/${firstId}/revoke`, "POST", owner.cookie),
      { params: Promise.resolve({ id: firstId }) },
    );
    expect(revokeAgain.status).toBe(200);
    const missingRevoke = await revokePOST(
      plainRequest("/api/share-links/sh_missing/revoke", "POST", owner.cookie),
      { params: Promise.resolve({ id: "sh_missing" }) },
    );
    expect(missingRevoke.status).toBe(404);
  });

  it("isolates share links by family and returns 404 for other families", async () => {
    const owner = await signup("family-a@example.com");
    const other = await signup("family-b@example.com");
    const sample = await createSampleLetter(owner.cookie);
    const created = await createShare(sample.letter.id, owner.cookie);
    expect(created.response.status).toBe(201);
    const token = tokenFromUrl(created.data.url);
    const linkId = created.data.shareLink.id;

    const foreignCreate = await createShare(sample.letter.id, other.cookie);
    expect(foreignCreate.response.status).toBe(404);

    const foreignList = await shareCreateGET(
      plainRequest(`/api/letters/${sample.letter.id}/share`, "GET", other.cookie),
      { params: Promise.resolve({ id: sample.letter.id }) },
    );
    expect(foreignList.status).toBe(404);

    const foreignRevoke = await revokePOST(
      plainRequest(`/api/share-links/${linkId}/revoke`, "POST", other.cookie),
      { params: Promise.resolve({ id: linkId }) },
    );
    expect(foreignRevoke.status).toBe(404);
    expect((await store.get<ShareLink>("shareLinks", linkId))?.revokedAt).toBeNull();

    const stillPublic = await publicShareGET(
      plainRequest(`/api/share/${token}`, "GET"),
      { params: Promise.resolve({ token }) },
    );
    expect(stillPublic.status).toBe(200);

    const invalidToken = await publicShareGET(
      plainRequest("/api/share/not-a-real-token", "GET"),
      { params: Promise.resolve({ token: "not-a-real-token" }) },
    );
    expect(invalidToken.status).toBe(404);
  });

  it("refuses to share a letter without a summary and stops sharing after letter deletion", async () => {
    const owner = await signup("nosummary@example.com");
    const now = new Date().toISOString();
    await store.set("letters", "l_nosummary", {
      id: "l_nosummary",
      ownerId: owner.userId,
      familyId: owner.familyId,
      fileName: "pending.txt",
      mimeType: "text/plain",
      size: 10,
      storageKey: "",
      sourceText: "pending text",
      sourceKind: "text",
      letterType: "Not sure",
      whose: "Myself",
      language: "English",
      status: "processing",
      error: null,
      summaryId: null,
      createdAt: now,
      updatedAt: now,
      deleteAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      deletedAt: null,
    });
    const notReady = await createShare("l_nosummary", owner.cookie);
    expect(notReady.response.status).toBe(409);
    expect(notReady.data.code).toBe("summary_not_ready");

    const sample = await createSampleLetter(owner.cookie);
    const created = await createShare(sample.letter.id, owner.cookie);
    expect(created.response.status).toBe(201);
    const token = tokenFromUrl(created.data.url);

    const deleted = await letterDELETE(
      plainRequest(`/api/letters/${sample.letter.id}`, "DELETE", owner.cookie),
      { params: Promise.resolve({ id: sample.letter.id }) },
    );
    expect(deleted.status).toBe(200);
    expect(await store.get<ShareLink>("shareLinks", created.data.shareLink.id)).toBeNull();
    const afterDelete = await publicShareGET(
      plainRequest(`/api/share/${token}`, "GET"),
      { params: Promise.resolve({ token }) },
    );
    expect(afterDelete.status).toBe(404);
  });

  it("requires authentication for share and revoke routes", async () => {
    const create = await shareCreatePOST(
      plainRequest("/api/letters/l1/share", "POST"),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(create.status).toBe(401);
    const list = await shareCreateGET(
      plainRequest("/api/letters/l1/share", "GET"),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(list.status).toBe(401);
    const revoke = await revokePOST(
      plainRequest("/api/share-links/sh1/revoke", "POST"),
      { params: Promise.resolve({ id: "sh1" }) },
    );
    expect(revoke.status).toBe(401);
  });
});
