import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import { safeInternalNext } from "@/lib/http";
import { SESSION_MAX_AGE } from "@/lib/auth";

const originalSecret = process.env.AUTH_SECRET;

beforeEach(() => {
  process.env.AUTH_SECRET = "test-secret-value";
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalSecret;
});

describe("password hashing", () => {
  it("creates a unique salt and verifies the password", () => {
    const first = hashPassword("correct horse battery staple");
    const second = hashPassword("correct horse battery staple");

    expect(first.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(first.hash).toMatch(/^[0-9a-f]{128}$/);
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
    expect(first.hash).not.toContain("correct horse");

    expect(
      verifyPassword("correct horse battery staple", first.salt, first.hash),
    ).toBe(true);
    expect(verifyPassword("wrong password", first.salt, first.hash)).toBe(false);
  });

  it("returns false for malformed stored hashes", () => {
    expect(verifyPassword("anything", "not-hex", "also-not-hex")).toBe(false);
    expect(verifyPassword("anything", "", "")).toBe(false);
  });
});

describe("session tokens", () => {
  it("creates and verifies a token with a 30 day expiry", () => {
    const now = Date.UTC(2026, 0, 15, 12, 0, 0);
    const token = createSessionToken("user_123", now);
    const verified = verifySessionToken(token, now);

    expect(verified).toEqual({
      uid: "user_123",
      exp: now + SESSION_MAX_AGE * 1000,
    });
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it("rejects expired tokens", () => {
    const now = Date.UTC(2026, 0, 15, 12, 0, 0);
    const token = createSessionToken("user_123", now);
    expect(verifySessionToken(token, now + SESSION_MAX_AGE * 1000 + 1)).toBeNull();
    expect(verifySessionToken(token, now + SESSION_MAX_AGE * 1000)).toBeNull();
  });

  it("rejects tampered payloads and signatures", () => {
    const now = Date.UTC(2026, 0, 15, 12, 0, 0);
    const token = createSessionToken("user_123", now);
    const [payload, signature] = token.split(".");

    const flippedPayload =
      payload.slice(0, -1) + (payload.endsWith("A") ? "B" : "A");
    expect(verifySessionToken(`${flippedPayload}.${signature}`, now)).toBeNull();

    const flippedSignature =
      signature.slice(0, -1) + (signature.endsWith("A") ? "B" : "A");
    expect(verifySessionToken(`${payload}.${flippedSignature}`, now)).toBeNull();
    expect(verifySessionToken(`${payload}.${signature}.extra`, now)).toBeNull();
    expect(verifySessionToken(`${payload}.`, now)).toBeNull();
  });

  it("rejects tokens signed with a different secret", () => {
    const now = Date.UTC(2026, 0, 15, 12, 0, 0);
    const token = createSessionToken("user_123", now);
    process.env.AUTH_SECRET = "different-secret";
    expect(verifySessionToken(token, now)).toBeNull();
  });

  it("rejects malformed tokens safely", () => {
    expect(verifySessionToken(null)).toBeNull();
    expect(verifySessionToken("")).toBeNull();
    expect(verifySessionToken("not-a-token")).toBeNull();
    expect(verifySessionToken("abc.def")).toBeNull();
  });
});

describe("safeInternalNext", () => {
  it("allows relative paths and blocks external or protocol relative paths", () => {
    expect(safeInternalNext("/app/deadlines")).toBe("/app/deadlines");
    expect(safeInternalNext("/app?x=1")).toBe("/app?x=1");
    expect(safeInternalNext("https://evil.example")).toBe("/app");
    expect(safeInternalNext("//evil.example")).toBe("/app");
    expect(safeInternalNext("/\\evil.example")).toBe("/app");
    expect(safeInternalNext("javascript:alert(1)")).toBe("/app");
    expect(safeInternalNext(null)).toBe("/app");
    expect(safeInternalNext(undefined, "/login")).toBe("/login");
  });
});
