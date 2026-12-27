import { NextRequest } from "next/server";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { createResetToken } from "@/lib/reset";
import { emailSchema } from "@/lib/schemas";
import { requestOrigin } from "@/lib/url";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const limit = rateLimit(`forgot:${clientIp(request)}`, 20, 60_000);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const data =
    body.data && typeof body.data === "object"
      ? (body.data as { email?: unknown })
      : {};
  const parsed = emailSchema.safeParse(data.email);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(issue?.message || "Enter a valid email address.", 400, {
      field: "email",
    });
  }

  try {
    await createResetToken(parsed.data, {
      origin: requestOrigin(request),
    });
  } catch {
    // Never reveal whether the email exists or whether delivery worked.
  }
  return json({ ok: true });
}
