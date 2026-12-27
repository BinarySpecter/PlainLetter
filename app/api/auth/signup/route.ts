import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { hashPassword, publicUser, setSessionCookie } from "@/lib/auth";
import { defaultSignupPlan } from "@/lib/config";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { signupSchema } from "@/lib/schemas";
import { store } from "@/lib/store";
import type { Family, User } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const limit = rateLimit(`signup:${clientIp(request)}`, 30);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = signupSchema.safeParse(body.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(issue?.message || "Check the form and try again.", 400, {
      field: issue?.path?.[0] ?? null,
    });
  }

  const { name, email, password, source } = parsed.data;
  const existing = await store.list<User>("users");
  if (existing.some((user) => user.email.toLowerCase() === email)) {
    return errorJson("An account with this email already exists.", 409);
  }

  const now = new Date().toISOString();
  const userId = `u_${randomUUID()}`;
  const familyId = `f_${randomUUID()}`;
  const { salt, hash } = hashPassword(password);

  const family: Family = {
    id: familyId,
    name: `${name}'s family`,
    ownerId: userId,
    memberIds: [userId],
    plan: defaultSignupPlan(),
    billing: {
      status: "none",
      interval: null,
      updatedAt: now,
    },
    createdAt: now,
    updatedAt: now,
  };

  const user: User = {
    id: userId,
    email,
    name,
    passwordHash: hash,
    salt,
    createdAt: now,
    familyId,
    role: "owner",
    ...(source ? { source } : {}),
  };

  await store.set("families", familyId, family);
  await store.set("users", userId, user);

  const response = json({ ok: true, user: publicUser(user) });
  setSessionCookie(response, userId, request);
  return response;
}
