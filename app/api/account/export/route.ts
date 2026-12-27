import { NextRequest } from "next/server";
import { exportAccountData } from "@/lib/account";
import { isApiError, requireApiUser } from "@/lib/auth";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;

  const data = await exportAccountData(auth.user, auth.family);
  const date = new Date().toISOString().slice(0, 10);
  return json(data, {
    headers: {
      "Content-Disposition": `attachment; filename="plainletter-export-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
