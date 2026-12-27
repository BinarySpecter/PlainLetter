import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { errorJson, json } from "@/lib/http";
import { listOutboxEmails, outboxEnabled } from "@/lib/outbox";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;

  if (!outboxEnabled()) {
    return errorJson("Outbox is available in demo mode.", 403);
  }

  const emails = await listOutboxEmails(auth.user, auth.family);
  return json({ ok: true, emails });
}
