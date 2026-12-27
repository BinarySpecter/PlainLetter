import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/config";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  requestOrigin,
} from "@/lib/http";
import {
  ShareServiceError,
  createShareLink,
  listShareLinks,
} from "@/lib/share";
import { store } from "@/lib/store";
import type { Letter } from "@/lib/types";

export const runtime = "nodejs";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function loadFamilyLetter(
  id: string,
  familyId: string,
): Promise<Letter | null> {
  if (!ID_PATTERN.test(id)) return null;
  const letter = await store.get<Letter>("letters", id);
  if (!letter || letter.familyId !== familyId || letter.deletedAt) return null;
  return letter;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;
  const { id } = await params;

  const limit = rateLimit(`share-list:${user.id}:${clientIp(request)}`, 60);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const letter = await loadFamilyLetter(id, family.id);
  if (!letter) return errorJson("Letter not found.", 404);

  const shareLinks = await listShareLinks(letter.id, family.id);
  return json({ ok: true, shareLinks });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;
  const { id } = await params;

  const limit = rateLimit(`share-create:${user.id}:${clientIp(request)}`, 20);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const letter = await loadFamilyLetter(id, family.id);
  if (!letter) return errorJson("Letter not found.", 404);

  try {
    const { shareLink, token } = await createShareLink({
      letterId: letter.id,
      familyId: family.id,
      userId: user.id,
    });
    const origin = getAppUrl(requestOrigin(request));
    const url = `${origin}/share/${token}`;
    return json(
      {
        ok: true,
        url,
        shareLink: {
          id: shareLink.id,
          expiresAt: shareLink.expiresAt ?? null,
          createdAt: shareLink.createdAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ShareServiceError) {
      return errorJson(error.message, error.status, { code: error.code });
    }
    console.error("Share link creation failed.");
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
