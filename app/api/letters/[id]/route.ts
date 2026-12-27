import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { errorJson, json } from "@/lib/http";
import { deleteLetterBundle, getLetterBundle } from "@/lib/letters";
import { publicLetter } from "@/lib/serialize";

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
  if (!ID_PATTERN.test(id)) return errorJson("Letter not found.", 404);

  const bundle = await getLetterBundle(id, family.id);
  if (!bundle) return errorJson("Letter not found.", 404);
  return json({
    ok: true,
    letter: publicLetter(bundle.letter),
    summary: bundle.summary,
    deadlines: bundle.deadlines,
  });
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;
  const { id } = await params;
  if (!ID_PATTERN.test(id)) return errorJson("Letter not found.", 404);

  const deleted = await deleteLetterBundle(
    id,
    family.id,
    user.id,
    "Deleted by user",
  );
  if (!deleted) return errorJson("Letter not found.", 404);
  return json({ ok: true });
}
