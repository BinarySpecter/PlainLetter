import { NextRequest } from "next/server";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { ResetError, consumeResetToken } from "@/lib/reset";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const limit = rateLimit(`reset:${clientIp(request)}`, 20, 60_000);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const data =
    body.data && typeof body.data === "object"
      ? (body.data as { token?: unknown; password?: unknown })
      : {};
  const token = typeof data.token === "string" ? data.token : "";
  const password = typeof data.password === "string" ? data.password : "";

  if (!token) {
    return errorJson("This reset link is invalid or has expired.", 400, {
      field: "token",
      code: "token",
    });
  }
  if (password.length < 8) {
    return errorJson("Password must be at least 8 characters.", 400, {
      field: "password",
      code: "password",
    });
  }
  if (password.length > 200) {
    return errorJson("Password is too long.", 400, {
      field: "password",
      code: "password",
    });
  }

  try {
    await consumeResetToken(token, password);
  } catch (error) {
    if (error instanceof ResetError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    return errorJson("Could not reset your password. Please try again.", 500);
  }

  return json({ ok: true });
}
