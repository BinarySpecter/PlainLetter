import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { getFamilyDeadlines, publicDeadline, resolveLetterDocType } from "@/lib/deadlines";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { deadlineCreateSchema } from "@/lib/schemas";
import { store } from "@/lib/store";
import type { Deadline, Letter } from "@/lib/types";

export const runtime = "nodejs";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;

  const deadlines = await getFamilyDeadlines(family.id);
  return json({ ok: true, deadlines });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  const limit = rateLimit(`deadlines:${user.id}:${clientIp(request)}`, 60);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = deadlineCreateSchema.safeParse(body.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(
      issue?.message || "Check the deadline and try again.",
      400,
      { field: issue?.path?.[0] ?? null },
    );
  }

  const letterId = (parsed.data.letterId ?? "").trim();
  if (letterId) {
    if (!ID_PATTERN.test(letterId)) {
      return errorJson("Choose a letter from your family workspace.", 400, {
        field: "letterId",
      });
    }
    const letter = await store.get<Letter>("letters", letterId);
    if (!letter || letter.familyId !== family.id || letter.deletedAt) {
      return errorJson("Letter not found.", 404, { field: "letterId" });
    }
  }

  const nowIso = new Date().toISOString();
  const timeText =
    typeof parsed.data.timeText === "string" && parsed.data.timeText.trim()
      ? parsed.data.timeText.trim()
      : null;
  const deadline: Deadline = {
    id: `d_${randomUUID()}`,
    letterId,
    ownerId: user.id,
    familyId: family.id,
    title: parsed.data.title,
    date: parsed.data.date,
    timeText,
    done: false,
    remindersSent: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await store.set("deadlines", deadline.id, deadline);
  const docType = letterId
    ? await resolveLetterDocType(letterId, family.id)
    : null;
  return json(
    { ok: true, deadline: publicDeadline(deadline, docType) },
    { status: 201 },
  );
}
