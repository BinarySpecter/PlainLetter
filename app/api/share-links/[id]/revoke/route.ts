import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { clientIp, errorJson, json, rateLimit } from "@/lib/http";
import { revokeShareLink } from "@/lib/share";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;
  const { id } = await params;

  const limit = rateLimit(`share-revoke:${user.id}:${clientIp(request)}`, 60);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const revoked = await revokeShareLink(id, family.id);
  if (!revoked) return errorJson("Share link not found.", 404);
  return json({ ok: true });
}
