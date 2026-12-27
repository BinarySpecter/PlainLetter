import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { FamilyServiceError, removeMember } from "@/lib/family";
import { errorJson, json } from "@/lib/http";

export const runtime = "nodejs";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;
  const { id } = await params;

  if (!ID_PATTERN.test(id)) {
    return errorJson("Family member not found.", 404);
  }

  try {
    await removeMember({ family, ownerUser: user, memberId: id });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof FamilyServiceError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    console.error("Removing family member failed.");
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
