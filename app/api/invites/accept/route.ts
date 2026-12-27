import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { FamilyServiceError, acceptInvite } from "@/lib/family";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { inviteAcceptSchema } from "@/lib/schemas";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user } = auth;

  const limit = rateLimit(`invite-accept:${user.id}:${clientIp(request)}`, 30);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = inviteAcceptSchema.safeParse(body.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(
      issue?.message || "Enter a valid invite link.",
      400,
      { field: issue?.path?.[0] ?? null, code: "validation" },
    );
  }

  try {
    const result = await acceptInvite({
      token: parsed.data.token,
      user,
    });
    return json({ ok: true, familyId: result.familyId });
  } catch (error) {
    if (error instanceof FamilyServiceError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    console.error("Invite accept failed.");
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
