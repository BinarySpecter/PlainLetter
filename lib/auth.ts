import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest, NextResponse } from "next/server";
import { getAuthSecret } from "./config";
import { errorJson } from "./http";
import { store } from "./store";
import type { Family, PublicUser, User } from "./types";

export const SESSION_COOKIE = "pl_session";
export const SESSION_DAYS = 30;
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;

const SCRYPT_KEY_LENGTH = 64;

export interface PasswordHash {
  salt: string;
  hash: string;
}

export function hashPassword(password: string): PasswordHash {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, Buffer.from(salt, "hex"), SCRYPT_KEY_LENGTH).toString(
    "hex",
  );
  return { salt, hash };
}

export function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string,
): boolean {
  try {
    const expected = Buffer.from(expectedHash, "hex");
    if (expected.length === 0) return false;
    const actual = scryptSync(
      password,
      Buffer.from(salt, "hex"),
      SCRYPT_KEY_LENGTH,
    );
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  uid: string;
  exp: number;
}

function signPayload(payload: string): string {
  return createHmac("sha256", getAuthSecret())
    .update(payload)
    .digest("base64url");
}

export function createSessionToken(
  uid: string,
  now: number = Date.now(),
): string {
  const exp = now + SESSION_MAX_AGE * 1000;
  const payload = Buffer.from(JSON.stringify({ uid, exp }), "utf8").toString(
    "base64url",
  );
  return `${payload}.${signPayload(payload)}`;
}

export function verifySessionToken(
  token: string | null | undefined,
  now: number = Date.now(),
): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  try {
    const expected = Buffer.from(signPayload(payload), "utf8");
    const provided = Buffer.from(signature, "utf8");
    if (expected.length !== provided.length) return null;
    if (!timingSafeEqual(expected, provided)) return null;
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;
    if (typeof decoded.uid !== "string" || typeof decoded.exp !== "number") {
      return null;
    }
    if (decoded.exp <= now) return null;
    return { uid: decoded.uid, exp: decoded.exp };
  } catch {
    return null;
  }
}

export function isSecureRequest(request?: Request): boolean {
  if (process.env.NODE_ENV === "production") return true;
  const proto = request?.headers.get("x-forwarded-proto");
  return proto === "https";
}

export function setSessionCookie(
  response: NextResponse,
  uid: string,
  request?: Request,
): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: createSessionToken(uid),
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(request),
    maxAge: SESSION_MAX_AGE,
  });
}

export function clearSessionCookie(
  response: NextResponse,
  request?: Request,
): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureRequest(request),
    maxAge: 0,
    expires: new Date(0),
  });
}

export function publicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    familyId: user.familyId,
    role: user.role,
    createdAt: user.createdAt,
  };
}

async function loadSessionUser(token: string | null | undefined): Promise<User | null> {
  const session = verifySessionToken(token);
  if (!session) return null;
  const user = await store.get<User>("users", session.uid);
  if (!user || user.deletedAt) return null;
  return user;
}

export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  return loadSessionUser(cookieStore.get(SESSION_COOKIE)?.value);
}

export async function getCurrentFamily(user: User): Promise<Family | null> {
  return store.get<Family>("families", user.familyId);
}

export async function requireUser(nextPath = "/app"): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    const next = nextPath.startsWith("/") ? nextPath : "/app";
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  return user;
}

export type ApiAuthResult =
  | { user: User; family: Family }
  | NextResponse;

export function isApiError(result: ApiAuthResult): result is NextResponse {
  return !("user" in result);
}

export async function requireApiUser(
  request?: NextRequest,
): Promise<ApiAuthResult> {
  let token: string | undefined;
  if (request) {
    token = request.cookies.get(SESSION_COOKIE)?.value;
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE)?.value;
  }
  const user = await loadSessionUser(token);
  if (!user) return errorJson("Not signed in.", 401);
  const family = await getCurrentFamily(user);
  if (!family) return errorJson("Family workspace not found.", 401);
  return { user, family };
}
