import { NextRequest } from "next/server";
import { isApiError, publicUser, requireApiUser } from "@/lib/auth";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  return json({
    ok: true,
    user: publicUser(auth.user),
    family: auth.family,
  });
}
