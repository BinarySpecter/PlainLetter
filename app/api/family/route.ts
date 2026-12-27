import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { getFamilyOverview } from "@/lib/family";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;

  const overview = await getFamilyOverview(family);
  return json({ ok: true, ...overview });
}
