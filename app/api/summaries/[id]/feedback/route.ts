import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import {
  LetterServiceError,
  updateSummaryFeedback,
  type FeedbackValue,
} from "@/lib/letters";

export const runtime = "nodejs";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const FEEDBACK_VALUES: readonly FeedbackValue[] = ["yes", "no", "sort_of"];

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  const limit = rateLimit(`feedback:${user.id}:${clientIp(request)}`, 60);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const { id } = await params;
  if (!ID_PATTERN.test(id)) return errorJson("Summary not found.", 404);

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
    return errorJson("Choose yes, no, or sort of.", 400, { field: "feedback" });
  }
  const feedbackValue = (body.data as Record<string, unknown>).feedback;
  if (
    typeof feedbackValue !== "string" ||
    !(FEEDBACK_VALUES as readonly string[]).includes(feedbackValue)
  ) {
    return errorJson("Choose yes, no, or sort of.", 400, {
      field: "feedback",
    });
  }

  try {
    const updated = await updateSummaryFeedback(
      id,
      family.id,
      feedbackValue as FeedbackValue,
    );
    if (!updated) return errorJson("Summary not found.", 404);
    return json({ ok: true, feedback: updated.feedback });
  } catch (error) {
    if (error instanceof LetterServiceError) {
      return errorJson(error.message, error.status, { field: error.field });
    }
    console.error("Feedback update failed.");
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
