import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/config";
import {
  FamilyServiceError,
  createInvite,
  listPendingInvites,
} from "@/lib/family";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
  requestOrigin,
} from "@/lib/http";
import { inviteCreateSchema } from "@/lib/schemas";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;

  const invites = await listPendingInvites(family.id);
  return json({ ok: true, invites });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  if (family.ownerId !== user.id) {
    return errorJson("Only the family owner can invite members.", 403, {
      code: "forbidden",
    });
  }

  const limit = rateLimit(`invite:${user.id}:${clientIp(request)}`, 20);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = inviteCreateSchema.safeParse(body.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(
      issue?.message || "Enter a valid email address.",
      400,
      { field: issue?.path?.[0] ?? null, code: "validation" },
    );
  }

  try {
    const origin = getAppUrl(requestOrigin(request));
    const result = await createInvite({
      family,
      inviter: user,
      email: parsed.data.email,
      origin,
    });
    return json(
      {
        ok: true,
        invite: result.invite,
        emailStatus: result.emailStatus,
        emailProvider: result.emailProvider,
        url: result.url,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof FamilyServiceError) {
      return errorJson(error.message, error.status, {
        code: error.code,
        ...(error.field ? { field: error.field } : {}),
        ...(error.upgradePath ? { upgradePath: error.upgradePath } : {}),
        ...(error.extra ?? {}),
      });
    }
    console.error("Invite creation failed.");
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
