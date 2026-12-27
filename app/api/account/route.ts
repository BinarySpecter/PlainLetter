import { NextRequest } from "next/server";
import { AccountError, deleteAccount } from "@/lib/account";
import { clearSessionCookie, isApiError, requireApiUser } from "@/lib/auth";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";

export const runtime = "nodejs";

export async function DELETE(request: NextRequest) {
  const limit = rateLimit(`account-delete:${clientIp(request)}`, 10, 60_000);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const data =
    body.data && typeof body.data === "object"
      ? (body.data as { password?: unknown; confirm?: unknown })
      : {};
  const password = typeof data.password === "string" ? data.password : "";
  const confirm = typeof data.confirm === "string" ? data.confirm : "";

  try {
    await deleteAccount({ user, family, password, confirm });
  } catch (error) {
    if (error instanceof AccountError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    return errorJson("Could not delete your account. Please try again.", 500);
  }

  const response = json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}
