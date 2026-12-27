import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/config";
import { resolveLetterDocType } from "@/lib/deadlines";
import { errorJson, requestOrigin } from "@/lib/http";
import { buildIcs } from "@/lib/ics";
import { store } from "@/lib/store";
import type { Deadline } from "@/lib/types";

export const runtime = "nodejs";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;
  const { id } = await params;

  if (!ID_PATTERN.test(id)) return errorJson("Deadline not found.", 404);
  const deadline = await store.get<Deadline>("deadlines", id);
  if (!deadline || deadline.familyId !== family.id) {
    return errorJson("Deadline not found.", 404);
  }

  const docType = await resolveLetterDocType(deadline.letterId, family.id);
  const origin = getAppUrl(requestOrigin(request));
  const letterUrl =
    docType && deadline.letterId
      ? `${origin}/app/letters/${deadline.letterId}`
      : null;

  let ics: string;
  try {
    ics = buildIcs(deadline, { documentType: docType, letterUrl });
  } catch {
    return errorJson("Could not create a calendar file for this deadline.", 400);
  }

  return new Response(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="plainletter-deadline-${deadline.id}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
