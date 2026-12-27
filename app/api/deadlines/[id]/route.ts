import type { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import { publicDeadline, resolveLetterDocType } from "@/lib/deadlines";
import { errorJson, json, readJsonBody } from "@/lib/http";
import { deadlineUpdateSchema } from "@/lib/schemas";
import { store } from "@/lib/store";
import type { Deadline } from "@/lib/types";

export const runtime = "nodejs";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function loadFamilyDeadline(
  id: string,
  familyId: string,
): Promise<Deadline | null> {
  if (!ID_PATTERN.test(id)) return null;
  const deadline = await store.get<Deadline>("deadlines", id);
  if (!deadline || deadline.familyId !== familyId) return null;
  return deadline;
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;
  const { id } = await params;

  const deadline = await loadFamilyDeadline(id, family.id);
  if (!deadline) return errorJson("Deadline not found.", 404);

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = deadlineUpdateSchema.safeParse(body.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorJson(
      issue?.message || "Check the deadline and try again.",
      400,
      { field: issue?.path?.[0] ?? null },
    );
  }
  const changes = parsed.data;
  if (Object.keys(changes).length === 0) {
    return errorJson("Choose something to update.", 400);
  }

  const dateChanged =
    changes.date !== undefined && changes.date !== deadline.date;
  const updated: Deadline = {
    ...deadline,
    ...(changes.title !== undefined ? { title: changes.title } : {}),
    ...(changes.date !== undefined ? { date: changes.date } : {}),
    ...(changes.timeText !== undefined
      ? {
          timeText:
            typeof changes.timeText === "string" && changes.timeText.trim()
              ? changes.timeText.trim()
              : null,
        }
      : {}),
    ...(changes.done !== undefined ? { done: changes.done } : {}),
    remindersSent: dateChanged ? {} : { ...deadline.remindersSent },
    updatedAt: new Date().toISOString(),
  };
  await store.set("deadlines", updated.id, updated);
  const docType = await resolveLetterDocType(updated.letterId, family.id);
  return json({ ok: true, deadline: publicDeadline(updated, docType) });
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;
  const { id } = await params;

  const deadline = await loadFamilyDeadline(id, family.id);
  if (!deadline) return errorJson("Deadline not found.", 404);
  await store.delete("deadlines", deadline.id);
  return json({ ok: true });
}
