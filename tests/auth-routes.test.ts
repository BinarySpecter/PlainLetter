import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as demoPOST } from "@/app/api/auth/demo/route";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as logoutPOST } from "@/app/api/auth/logout/route";
import { GET as meGET } from "@/app/api/auth/me/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { store } from "@/lib/store";
import type { Family, User } from "@/lib/types";

let dataDir: string;
const savedEnv: Record<string, string | undefined> = {};
const envKeys = [
  "PL_DATA_DIR",
  "STORAGE_DRIVER",
  "BLOB_STORE_ID",
  "AUTH_SECRET",
  "DEMO_MODE",
  "BETA_MODE",
  "NEXT_PUBLIC_DEMO_MODE",
];

function jsonRequest(path: string, body: unknown, cookie?: string): NextRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "127.0.0.1",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function requestWithCookie(path: string, cookie?: string): NextRequest {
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

beforeAll(async () => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  dataDir = await mkdtemp(join(tmpdir(), "pl-auth-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
  process.env.AUTH_SECRET = "route-test-secret";
  process.env.DEMO_MODE = "true";
  process.env.BETA_MODE = "true";
  process.env.NEXT_PUBLIC_DEMO_MODE = "true";
});

afterAll(async () => {
  await rm(dataDir, { recursive: true, force: true });
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe("auth API routes", () => {
  it("signs up a user, creates a family, and sets a session cookie", async () => {
    const response = await signupPOST(
      jsonRequest("/api/auth/signup", {
        name: "Maria Lopez",
        email: "Maria@Example.com",
        password: "plain-password-123",
        consent: true,
      }),
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(data.user.email).toBe("maria@example.com");
    expect(data.user.name).toBe("Maria Lopez");
    expect(data.user.passwordHash).toBeUndefined();
    expect(data.user.salt).toBeUndefined();

    const setCookie = response.headers.get("set-cookie") || "";
    expect(setCookie).toContain("pl_session=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie.toLowerCase()).toContain("path=/");

    const storedUser = await store.get<User>("users", data.user.id);
    expect(storedUser).not.toBeNull();
    expect(storedUser?.email).toBe("maria@example.com");
    expect(storedUser?.passwordHash).not.toBe("plain-password-123");
    expect(storedUser?.role).toBe("owner");
    expect(storedUser?.familyId).toBe(data.user.familyId);

    const family = await store.get<Family>("families", data.user.familyId);
    expect(family?.plan).toBe("beta");
    expect(family?.ownerId).toBe(data.user.id);
    expect(family?.memberIds).toEqual([data.user.id]);
  });

  it("rejects duplicate emails and invalid signup input", async () => {
    const duplicate = await signupPOST(
      jsonRequest("/api/auth/signup", {
        name: "Maria Again",
        email: "maria@example.com",
        password: "another-password-123",
      }),
    );
    expect(duplicate.status).toBe(409);

    const shortPassword = await signupPOST(
      jsonRequest("/api/auth/signup", {
        name: "Short",
        email: "short@example.com",
        password: "short",
      }),
    );
    expect(shortPassword.status).toBe(400);

    const badEmail = await signupPOST(
      jsonRequest("/api/auth/signup", {
        name: "Bad Email",
        email: "not-an-email",
        password: "long-enough-password",
      }),
    );
    expect(badEmail.status).toBe(400);

    const badJson = await signupPOST(
      jsonRequest("/api/auth/signup", "{not json"),
    );
    expect(badJson.status).toBe(400);
  });

  it("logs in with valid credentials, returns 401 for bad ones, and reads the session", async () => {
    const wrong = await loginPOST(
      jsonRequest("/api/auth/login", {
        email: "maria@example.com",
        password: "wrong-password",
      }),
    );
    expect(wrong.status).toBe(401);

    const login = await loginPOST(
      jsonRequest("/api/auth/login", {
        email: "MARIA@example.com",
        password: "plain-password-123",
      }),
    );
    expect(login.status).toBe(200);
    const loginData = await login.json();
    expect(loginData.ok).toBe(true);
    const cookie = sessionCookieFrom(login);

    const me = await meGET(requestWithCookie("/api/auth/me", cookie));
    expect(me.status).toBe(200);
    const meData = await me.json();
    expect(meData.user.email).toBe("maria@example.com");
    expect(meData.family.id).toBe(loginData.user.familyId);
    expect(meData.family.plan).toBe("beta");

    const noCookie = await meGET(requestWithCookie("/api/auth/me"));
    expect(noCookie.status).toBe(401);

    const tampered = await meGET(
      requestWithCookie("/api/auth/me", `${cookie}tampered`),
    );
    expect(tampered.status).toBe(401);
  });

  it("clears the session cookie on logout", async () => {
    const response = await logoutPOST(
      jsonRequest("/api/auth/logout", {}, "pl_session=anything"),
    );
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie") || "";
    expect(setCookie).toContain("pl_session=");
    expect(setCookie.toLowerCase()).toContain("max-age=0");
  });

  it("creates or reuses the deterministic demo account", async () => {
    const first = await demoPOST(
      jsonRequest("/api/auth/demo", {}),
    );
    expect(first.status).toBe(200);
    const firstData = await first.json();
    expect(firstData.ok).toBe(true);
    expect(firstData.user.id).toBe("demo-user");
    expect(firstData.user.email).toBe("demo@plainletter.app");
    const cookie = sessionCookieFrom(first);

    const me = await meGET(requestWithCookie("/api/auth/me", cookie));
    expect(me.status).toBe(200);
    const meData = await me.json();
    expect(meData.user.id).toBe("demo-user");
    expect(meData.family.id).toBe("demo-family");

    const storedUser = await store.get<User>("users", "demo-user");
    expect(storedUser?.email).toBe("demo@plainletter.app");
    expect(storedUser?.passwordHash).not.toBe("");

    const second = await demoPOST(
      jsonRequest("/api/auth/demo", {}),
    );
    expect(second.status).toBe(200);
    const secondData = await second.json();
    expect(secondData.user.id).toBe("demo-user");
    const users = await store.list<User>("users");
    expect(users.filter((user) => user.email === "demo@plainletter.app")).toHaveLength(1);
  });

  it("disables the demo route when DEMO_MODE is false", async () => {
    process.env.DEMO_MODE = "false";
    try {
      const response = await demoPOST(jsonRequest("/api/auth/demo", {}));
      expect(response.status).toBe(403);
    } finally {
      process.env.DEMO_MODE = "true";
    }
  });
});
