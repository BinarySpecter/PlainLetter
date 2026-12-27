import { NextRequest } from "next/server";
import {
  publicUser,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { loginSchema } from "@/lib/schemas";
import { store } from "@/lib/store";
import type { User } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const limit = rateLimit(`login:${clientIp(request)}`, 60);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = loginSchema.safeParse(body.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(issue?.message || "Check the form and try again.", 400, {
      field: issue?.path?.[0] ?? null,
    });
  }

  const { email, password } = parsed.data;
  const users = await store.list<User>("users");
  const user = users.find(
    (candidate) =>
      candidate.email.toLowerCase() === email && !candidate.deletedAt,
  );

  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    return errorJson("Email or password is incorrect.", 401);
  }

  const response = json({ ok: true, user: publicUser(user) });
  setSessionCookie(response, user.id, request);
  return response;
}
