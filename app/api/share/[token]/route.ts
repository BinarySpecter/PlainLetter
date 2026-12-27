import type { NextRequest } from "next/server";
import { clientIp, errorJson, json, rateLimit } from "@/lib/http";
import { getShareByToken } from "@/lib/share";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const limit = rateLimit(`share-view:${clientIp(request)}`, 120);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const { token } = await params;
  const share = await getShareByToken(token);
  if (!share) {
    return errorJson("This share link is not active.", 404);
  }
  return json(
    { ok: true, share },
    { headers: { "Cache-Control": "no-store" } },
  );
}
