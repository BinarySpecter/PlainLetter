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
import { GET as familyGET } from "@/app/api/family/route";
import {
  GET as familyInvitesGET,
  POST as familyInvitesPOST,
} from "@/app/api/family/invites/route";
import { DELETE as memberDELETE } from "@/app/api/family/members/[id]/route";
import { POST as acceptPOST } from "@/app/api/invites/accept/route";
import { GET as lettersGET, POST as lettersPOST } from "@/app/api/letters/route";
import { resetRateLimits } from "@/lib/http";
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
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "RESEND_API_KEY",
  "APP_URL",
];

beforeAll(() => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "family-routes-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.APP_URL;
});

beforeEach(async () => {
  process.env.BETA_MODE = "true";
  dataDir = await mkdtemp(join(tmpdir(), "pl-family-"));
  process.env.PL_DATA_DIR = dataDir;
  resetRateLimits();
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
  process.env.BETA_MODE = "true";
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

async function createInviteRequest(
  cookie: string,
  email: string,
  baseUrl = "http://localhost:3000",
): Promise<{ response: Response; data: any }> {
  const response = await familyInvitesPOST(
    jsonRequest(
      "/api/family/invites",
      "POST",
      { email },
      cookie,
      baseUrl,
    ),
  );
  const data = await response.json().catch(() => null);
  return { response, data };
}

function tokenFromInviteUrl(url: string): string {
  const marker = "/invite/";
  const index = url.indexOf(marker);
  expect(index).toBeGreaterThanOrEqual(0);
  return url.slice(index + marker.length);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

async function createSampleLetter(cookie: string): Promise<void> {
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
}

async function inviteAndAccept(
  owner: { cookie: string; familyId: string },
  member: { cookie: string; email: string },
): Promise<string> {
  const invite = await createInviteRequest(owner.cookie, member.email);
  expect(invite.response.status).toBe(201);
  const token = tokenFromInviteUrl(invite.data.url);
  const accept = await acceptPOST(
    jsonRequest("/api/invites/accept", "POST", { token }, member.cookie),
  );
  expect(accept.status).toBe(200);
  expect(await accept.json()).toEqual({ ok: true, familyId: owner.familyId });
  return token;
}

describe("family API routes", () => {
  it("returns the family overview, members, limits, and usage", async () => {
    const owner = await signup("owner@example.com", "Maria Lopez");
    const response = await familyGET(
      plainRequest("/api/family", "GET", owner.cookie),
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(data.family.id).toBe(owner.familyId);
    expect(data.family.name).toBe("Maria Lopez's family");
    expect(data.family.plan).toBe("beta");
    expect(data.family.limits).toMatchObject({
      maxMembers: 5,
      lettersPerMonth: 25,
      unlimitedLetters: false,
      languages: "all",
    });
    expect(data.family.members).toEqual([
      {
        id: owner.userId,
        name: "Maria Lopez",
        email: "owner@example.com",
        role: "owner",
      },
    ]);
    expect(data.family.pendingInvitesCount).toBe(0);
    expect(data.family.canAddMember).toBe(true);
    expect(data.family.usage).toEqual({
      members: 1,
      maxMembers: 5,
      lettersThisMonth: 0,
    });
    expect(data.family.billing).toEqual({ status: "none", interval: null });
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("passwordHash");
    expect(serialized).not.toContain("salt");

    await createSampleLetter(owner.cookie);
    const afterLetter = await (await familyGET(
      plainRequest("/api/family", "GET", owner.cookie),
    )).json();
    expect(afterLetter.family.usage.lettersThisMonth).toBe(1);
  });

  it("creates and lists hashed invites, logs the invite email, and accepts for the matching user", async () => {
    const owner = await signup("owner@example.com", "Maria Lopez");
    const created = await createInviteRequest(
      owner.cookie,
      "Helper@Example.com",
      "https://app.example.test",
    );
    expect(created.response.status).toBe(201);
    expect(created.data.ok).toBe(true);
    expect(created.data.invite.email).toBe("helper@example.com");
    expect(created.data.invite.role).toBe("member");
    expect(created.data.invite.tokenHash).toBeUndefined();
    expect(created.data.invite.token).toBeUndefined();
    expect(created.data.emailStatus).toBe("logged");
    expect(created.data.emailProvider).toBe("outbox");
    expect(created.data.url).toMatch(/^https:\/\/app\.example\.test\/invite\//);
    const token = tokenFromInviteUrl(created.data.url);

    const invites = await store.list<Invite>("invites");
    expect(invites).toHaveLength(1);
    const storedInvite = invites[0];
    expect(storedInvite.tokenHash).toBe(hashToken(token));
    expect(storedInvite.tokenHash).not.toBe(token);
    expect(storedInvite.email).toBe("helper@example.com");
    expect(storedInvite.familyId).toBe(owner.familyId);
    expect(storedInvite.invitedBy).toBe(owner.userId);
    expect(storedInvite.role).toBe("member");
    expect(storedInvite.acceptedAt).toBeNull();
    expect(
      Date.parse(storedInvite.expiresAt) - Date.parse(storedInvite.createdAt),
    ).toBe(7 * 24 * 60 * 60 * 1000);

    const emails = await store.list<EmailMessage>("emails");
    expect(emails).toHaveLength(1);
    expect(emails[0].kind).toBe("invite");
    expect(emails[0].to).toBe("helper@example.com");
    expect(emails[0].status).toBe("logged");
    expect(emails[0].subject).toBe(
      "You are invited to join a PlainLetter family",
    );
    expect(emails[0].text).toContain("Maria Lopez");
    expect(emails[0].text).toContain("Maria Lopez's family");
    expect(emails[0].text).toContain(created.data.url);
    expect(emails[0].text).toContain(
      "PlainLetter explains documents. It is not legal, medical, or tax advice.",
    );
    expect(emails[0].text).not.toContain(storedInvite.tokenHash);

    const listResponse = await familyInvitesGET(
      plainRequest("/api/family/invites", "GET", owner.cookie),
    );
    expect(listResponse.status).toBe(200);
    const listData = await listResponse.json();
    expect(listData.ok).toBe(true);
    expect(listData.invites).toHaveLength(1);
    expect(listData.invites[0]).toMatchObject({
      id: storedInvite.id,
      email: "helper@example.com",
      role: "member",
      invitedBy: owner.userId,
      createdAt: storedInvite.createdAt,
      expiresAt: storedInvite.expiresAt,
    });
    const serializedList = JSON.stringify(listData);
    expect(serializedList).not.toContain(token);
    expect(serializedList).not.toContain("tokenHash");
    expect(serializedList).not.toContain(storedInvite.tokenHash);

    const duplicate = await createInviteRequest(
      owner.cookie,
      "HELPER@example.com",
    );
    expect(duplicate.response.status).toBe(409);
    expect(duplicate.data.code).toBe("invite_pending");

    const alreadyMember = await createInviteRequest(
      owner.cookie,
      "owner@example.com",
    );
    expect(alreadyMember.response.status).toBe(409);
    expect(alreadyMember.data.code).toBe("already_member");

    const badEmail = await createInviteRequest(owner.cookie, "not-an-email");
    expect(badEmail.response.status).toBe(400);
    expect(badEmail.data.field).toBe("email");

    const helper = await signup("Helper@Example.com", "Helper Person");
    expect(helper.familyId).not.toBe(owner.familyId);
    const accept = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token }, helper.cookie),
    );
    expect(accept.status).toBe(200);
    expect(await accept.json()).toEqual({
      ok: true,
      familyId: owner.familyId,
    });

    const storedHelper = await store.get<User>("users", helper.userId);
    expect(storedHelper?.familyId).toBe(owner.familyId);
    expect(storedHelper?.role).toBe("member");
    const storedFamily = await store.get<Family>("families", owner.familyId);
    expect(storedFamily?.memberIds).toEqual([owner.userId, helper.userId]);
    expect(await store.get<Family>("families", helper.familyId)).toBeNull();
    const acceptedInvite = await store.get<Invite>("invites", storedInvite.id);
    expect(acceptedInvite?.acceptedAt).toBeTruthy();

    const helperFamily = await (await familyGET(
      plainRequest("/api/family", "GET", helper.cookie),
    )).json();
    expect(helperFamily.family.id).toBe(owner.familyId);
    expect(helperFamily.family.members).toHaveLength(2);
    expect(
      helperFamily.family.members.find(
        (member: { id: string }) => member.id === helper.userId,
      ),
    ).toMatchObject({ role: "member", email: "helper@example.com" });
    expect(helperFamily.family.usage.members).toBe(2);

    const ownerFamily = await (await familyGET(
      plainRequest("/api/family", "GET", owner.cookie),
    )).json();
    expect(ownerFamily.family.members).toHaveLength(2);
    expect(ownerFamily.family.pendingInvitesCount).toBe(0);

    const reused = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token }, helper.cookie),
    );
    expect(reused.status).toBe(409);
    expect((await reused.json()).code).toBe("invite_used");

    const inviteMemberAgain = await createInviteRequest(
      owner.cookie,
      "helper@example.com",
    );
    expect(inviteMemberAgain.response.status).toBe(409);
    expect(inviteMemberAgain.data.code).toBe("already_member");
  });

  it("rejects invites accepted by the wrong email, expired invites, and invalid tokens", async () => {
    const owner = await signup("owner@example.com");
    const wrongTarget = await createInviteRequest(
      owner.cookie,
      "right@example.com",
    );
    expect(wrongTarget.response.status).toBe(201);
    const wrongToken = tokenFromInviteUrl(wrongTarget.data.url);
    const wrongUser = await signup("wrong@example.com");
    const wrongAccept = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token: wrongToken }, wrongUser.cookie),
    );
    expect(wrongAccept.status).toBe(403);
    const wrongData = await wrongAccept.json();
    expect(wrongData.ok).toBe(false);
    expect(wrongData.code).toBe("email_mismatch");
    expect((await store.get<User>("users", wrongUser.userId))?.familyId).toBe(
      wrongUser.familyId,
    );
    expect((await store.get<Family>("families", owner.familyId))?.memberIds).toEqual([
      owner.userId,
    ]);
    const wrongInvite = (await store.list<Invite>("invites")).find(
      (invite) => invite.id === wrongTarget.data.invite.id,
    );
    expect(wrongInvite?.acceptedAt).toBeNull();

    const lateTarget = await createInviteRequest(owner.cookie, "late@example.com");
    expect(lateTarget.response.status).toBe(201);
    const lateToken = tokenFromInviteUrl(lateTarget.data.url);
    const lateInvite = await store.get<Invite>(
      "invites",
      lateTarget.data.invite.id,
    );
    await store.set("invites", lateInvite!.id, {
      ...lateInvite!,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const pendingList = await (await familyInvitesGET(
      plainRequest("/api/family/invites", "GET", owner.cookie),
    )).json();
    expect(
      pendingList.invites.some(
        (invite: { id: string }) => invite.id === lateInvite!.id,
      ),
    ).toBe(false);

    const lateUser = await signup("late@example.com");
    const lateAccept = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token: lateToken }, lateUser.cookie),
    );
    expect(lateAccept.status).toBe(410);
    expect((await lateAccept.json()).code).toBe("invite_expired");
    expect((await store.get<User>("users", lateUser.userId))?.familyId).toBe(
      lateUser.familyId,
    );

    const missingToken = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", {}, wrongUser.cookie),
    );
    expect(missingToken.status).toBe(400);
    expect((await missingToken.json()).field).toBe("token");

    const unknownToken = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token: "not-a-real-token" }, wrongUser.cookie),
    );
    expect(unknownToken.status).toBe(404);
    expect((await unknownToken.json()).code).toBe("invite_not_found");
  });

  it("blocks invites on the free plan at the member limit and allows beta and family plans", async () => {
    process.env.BETA_MODE = "false";
    let freeOwner: { cookie: string; userId: string; familyId: string };
    try {
      freeOwner = await signup("free@example.com");
    } finally {
      process.env.BETA_MODE = "true";
    }
    const freeFamily = await store.get<Family>("families", freeOwner.familyId);
    expect(freeFamily?.plan).toBe("free");

    const blocked = await createInviteRequest(freeOwner.cookie, "helper@example.com");
    expect(blocked.response.status).toBe(403);
    expect(blocked.data.ok).toBe(false);
    expect(blocked.data.code).toBe("member_limit");
    expect(blocked.data.upgradePath).toBe("/app/billing");
    expect(blocked.data.error).toMatch(/member limit/i);
    expect(await store.list<Invite>("invites")).toHaveLength(0);
    expect(await store.list<EmailMessage>("emails")).toHaveLength(0);

    const freeOverview = await (await familyGET(
      plainRequest("/api/family", "GET", freeOwner.cookie),
    )).json();
    expect(freeOverview.family.plan).toBe("free");
    expect(freeOverview.family.limits.maxMembers).toBe(1);
    expect(freeOverview.family.limits.lettersPerMonth).toBe(2);
    expect(freeOverview.family.canAddMember).toBe(false);

    await store.set("families", freeOwner.familyId, {
      ...freeFamily!,
      plan: "family",
      updatedAt: new Date().toISOString(),
    });
    const familyAllowed = await createInviteRequest(
      freeOwner.cookie,
      "helper@example.com",
    );
    expect(familyAllowed.response.status).toBe(201);

    const betaOwner = await signup("beta@example.com");
    const betaAllowed = await createInviteRequest(
      betaOwner.cookie,
      "beta-helper@example.com",
    );
    expect(betaAllowed.response.status).toBe(201);
    expect((await store.get<Family>("families", betaOwner.familyId))?.plan).toBe(
      "beta",
    );
  });

  it("removes a member into a solo family and blocks non-owner actions and owner self-removal", async () => {
    const owner = await signup("owner@example.com", "Owner Person");
    const helper = await signup("helper@example.com", "Helper Person");
    await inviteAndAccept(owner, { cookie: helper.cookie, email: "helper@example.com" });
    await createSampleLetter(owner.cookie);

    const removeSelf = await memberDELETE(
      plainRequest(`/api/family/members/${owner.userId}`, "DELETE", owner.cookie),
      { params: Promise.resolve({ id: owner.userId }) },
    );
    expect(removeSelf.status).toBe(400);
    expect((await removeSelf.json()).code).toBe("cannot_remove_owner");

    const memberRemoves = await memberDELETE(
      plainRequest(`/api/family/members/${owner.userId}`, "DELETE", helper.cookie),
      { params: Promise.resolve({ id: owner.userId }) },
    );
    expect(memberRemoves.status).toBe(403);
    expect((await memberRemoves.json()).code).toBe("forbidden");

    const memberInvite = await createInviteRequest(
      helper.cookie,
      "third@example.com",
    );
    expect(memberInvite.response.status).toBe(403);
    expect(memberInvite.data.code).toBe("forbidden");

    const removeMissing = await memberDELETE(
      plainRequest("/api/family/members/u_missing", "DELETE", owner.cookie),
      { params: Promise.resolve({ id: "u_missing" }) },
    );
    expect(removeMissing.status).toBe(404);
    expect((await removeMissing.json()).code).toBe("member_not_found");

    const removeHelper = await memberDELETE(
      plainRequest(`/api/family/members/${helper.userId}`, "DELETE", owner.cookie),
      { params: Promise.resolve({ id: helper.userId }) },
    );
    expect(removeHelper.status).toBe(200);
    expect(await removeHelper.json()).toEqual({ ok: true });

    const ownerFamily = await store.get<Family>("families", owner.familyId);
    expect(ownerFamily?.memberIds).toEqual([owner.userId]);
    const helperUser = await store.get<User>("users", helper.userId);
    expect(helperUser?.familyId).not.toBe(owner.familyId);
    expect(helperUser?.role).toBe("owner");
    const newFamilyId = helperUser?.familyId;
    expect(newFamilyId).toBeTruthy();
    const newFamily = await store.get<Family>("families", newFamilyId!);
    expect(newFamily).toMatchObject({
      id: newFamilyId,
      ownerId: helper.userId,
      memberIds: [helper.userId],
      plan: "beta",
    });
    expect(newFamily?.name).toContain("Helper Person");
    expect(newFamily?.billing.status).toBe("none");

    const helperOverview = await (await familyGET(
      plainRequest("/api/family", "GET", helper.cookie),
    )).json();
    expect(helperOverview.family.id).toBe(newFamilyId);
    expect(helperOverview.family.members).toEqual([
      {
        id: helper.userId,
        name: "Helper Person",
        email: "helper@example.com",
        role: "owner",
      },
    ]);

    const helperLetters = await (await lettersGET(
      plainRequest("/api/letters", "GET", helper.cookie),
    )).json();
    expect(helperLetters.letters).toHaveLength(0);
  });

  it("handles existing users accepting invites: conflicts for active families and moves for empty ones", async () => {
    const ownerA = await signup("owner-a@example.com", "Owner A");
    const ownerB = await signup("owner-b@example.com", "Owner B");
    await createSampleLetter(ownerB.cookie);

    const inviteB = await createInviteRequest(
      ownerA.cookie,
      "owner-b@example.com",
    );
    expect(inviteB.response.status).toBe(201);
    const tokenB = tokenFromInviteUrl(inviteB.data.url);
    const acceptB = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token: tokenB }, ownerB.cookie),
    );
    expect(acceptB.status).toBe(409);
    expect((await acceptB.json()).code).toBe("family_conflict");
    expect((await store.get<User>("users", ownerB.userId))?.familyId).toBe(
      ownerB.familyId,
    );
    expect((await store.get<Family>("families", ownerB.familyId))?.memberIds).toEqual([
      ownerB.userId,
    ]);
    expect((await store.get<Family>("families", ownerA.familyId))?.memberIds).toEqual([
      ownerA.userId,
    ]);

    const ownerC = await signup("owner-c@example.com", "Owner C");
    const inviteC = await createInviteRequest(
      ownerA.cookie,
      "owner-c@example.com",
    );
    expect(inviteC.response.status).toBe(201);
    const tokenC = tokenFromInviteUrl(inviteC.data.url);
    const acceptC = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token: tokenC }, ownerC.cookie),
    );
    expect(acceptC.status).toBe(200);
    expect(await acceptC.json()).toEqual({
      ok: true,
      familyId: ownerA.familyId,
    });
    expect((await store.get<User>("users", ownerC.userId))?.familyId).toBe(
      ownerA.familyId,
    );
    expect((await store.get<User>("users", ownerC.userId))?.role).toBe("member");
    expect((await store.get<Family>("families", ownerA.familyId))?.memberIds).toEqual([
      ownerA.userId,
      ownerC.userId,
    ]);
    expect(await store.get<Family>("families", ownerC.familyId)).toBeNull();
  });

  it("checks the member limit when accepting an invite", async () => {
    const owner = await signup("limit-owner@example.com");
    const created = await createInviteRequest(owner.cookie, "limit-helper@example.com");
    expect(created.response.status).toBe(201);
    const token = tokenFromInviteUrl(created.data.url);
    const family = await store.get<Family>("families", owner.familyId);
    await store.set("families", owner.familyId, {
      ...family!,
      plan: "free",
      updatedAt: new Date().toISOString(),
    });
    const helper = await signup("limit-helper@example.com");
    const accept = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token }, helper.cookie),
    );
    expect(accept.status).toBe(403);
    expect((await accept.json()).code).toBe("member_limit");
    expect((await store.get<User>("users", helper.userId))?.familyId).toBe(
      helper.familyId,
    );
    const invite = await store.get<Invite>("invites", created.data.invite.id);
    expect(invite?.acceptedAt).toBeNull();
  });

  it("requires authentication and blocks members from inviting or removing", async () => {
    const family = await familyGET(plainRequest("/api/family", "GET"));
    expect(family.status).toBe(401);
    const invites = await familyInvitesGET(
      plainRequest("/api/family/invites", "GET"),
    );
    expect(invites.status).toBe(401);
    const invite = await familyInvitesPOST(
      jsonRequest("/api/family/invites", "POST", { email: "x@example.com" }),
    );
    expect(invite.status).toBe(401);
    const accept = await acceptPOST(
      jsonRequest("/api/invites/accept", "POST", { token: "abc" }),
    );
    expect(accept.status).toBe(401);
    const remove = await memberDELETE(
      plainRequest("/api/family/members/u_1", "DELETE"),
      { params: Promise.resolve({ id: "u_1" }) },
    );
    expect(remove.status).toBe(401);
  });
});
