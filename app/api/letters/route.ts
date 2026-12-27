import { NextRequest } from "next/server";
import { isApiError, requireApiUser } from "@/lib/auth";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
  readJsonBody,
} from "@/lib/http";
import { createLetterFromFile, createLetterFromText, getFamilyLetters, LetterServiceError } from "@/lib/letters";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  isLetterTypeOption,
  isSupportedLanguage,
  isWhoseOption,
} from "@/lib/options";
import { getSampleLetter, isSampleId } from "@/lib/samples";
import { publicLetter, summaryPreview } from "@/lib/serialize";
import { store } from "@/lib/store";
import type { SummaryRecord } from "@/lib/types";
import { getAppUrl } from "@/lib/config";

export const runtime = "nodejs";

function consentIsTruthy(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    return ["true", "on", "1", "yes"].includes(value.trim().toLowerCase());
  }
  return false;
}

function inferMimeType(mimeType: string, fileName: string): string {
  if ((ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType)) return mimeType;
  if (mimeType) return mimeType;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return mimeType;
}

function serviceErrorResponse(error: LetterServiceError) {
  const extra: Record<string, unknown> = {
    code: error.code,
    ...(error.field ? { field: error.field } : {}),
    ...(error.upgradePath ? { upgradePath: error.upgradePath } : {}),
    ...(error.extra ?? {}),
  };
  return errorJson(error.message, error.status, extra);
}

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { family } = auth;

  const letters = await getFamilyLetters(family.id);
  const result = [];
  for (const letter of letters) {
    let preview: ReturnType<typeof summaryPreview> | null = null;
    if (letter.summaryId) {
      const summary = await store.get<SummaryRecord>("summaries", letter.summaryId);
      if (summary && summary.familyId === family.id) {
        preview = summaryPreview(summary);
      }
    }
    result.push({ ...publicLetter(letter), summaryPreview: preview });
  }
  return json({ ok: true, letters: result });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (isApiError(auth)) return auth;
  const { user, family } = auth;

  const limit = rateLimit(`letters:${user.id}:${clientIp(request)}`, 30);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const contentType = request.headers.get("content-type") || "";
  const appUrl = getAppUrl(request.headers.get("origin"));

  try {
    if (contentType.toLowerCase().includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return errorJson("Could not read the upload. Please try again.", 400);
      }

      const formString = (key: string): string | undefined => {
        const value = form.get(key);
        return typeof value === "string" ? value.trim() : undefined;
      };

      const consentValue = form.get("consent");
      if (!consentIsTruthy(consentValue)) {
        return errorJson("Please agree before sending your letter.", 400, {
          field: "consent",
          code: "validation",
        });
      }

      const sampleId = formString("sampleId");
      const rawText = formString("text");
      const rawWhose = formString("whose");
      const rawLetterType = formString("letterType");
      const rawLanguage = formString("language");

      const whose = rawWhose && rawWhose.length > 0 ? rawWhose : "Myself";
      const language = rawLanguage && rawLanguage.length > 0 ? rawLanguage : "English";
      let sample = null;
      if (sampleId) {
        if (!isSampleId(sampleId)) {
          return errorJson("That sample letter was not found.", 400, {
            field: "sampleId",
          });
        }
        sample = getSampleLetter(sampleId);
      }
      const letterType =
        rawLetterType && rawLetterType.length > 0
          ? rawLetterType
          : sample
            ? sample.letterType
            : "Not sure";

      if (!isWhoseOption(whose)) {
        return errorJson("Choose whose letter this is.", 400, {
          field: "whose",
          code: "validation",
        });
      }
      if (!isLetterTypeOption(letterType)) {
        return errorJson("Choose a letter type from the list.", 400, {
          field: "letterType",
          code: "validation",
        });
      }
      if (!isSupportedLanguage(language)) {
        return errorJson("Choose a supported language.", 400, {
          field: "language",
          code: "validation",
        });
      }

      if (sampleId && sample) {
        const result = await createLetterFromText({
          user,
          family,
          text: sample.text,
          fileName: `${sample.title}.txt`,
          letterType,
          whose,
          language,
          sourceKind: "sample",
          consent: true,
          appUrl,
        });
        return json(
          {
            ok: true,
            letter: publicLetter(result.letter),
            summary: result.summary,
          },
          { status: 201 },
        );
      }

      const fileEntry = form.get("letter");
      const hasFile =
        fileEntry !== null &&
        typeof fileEntry !== "string" &&
        typeof (fileEntry as Blob).arrayBuffer === "function" &&
        (fileEntry as Blob).size > 0;

      if (hasFile) {
        const file = fileEntry as File;
        const fileName = file.name || "Uploaded letter";
        const mimeType = inferMimeType(file.type || "", fileName);
        if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType)) {
          return errorJson("Upload a JPG, PNG, WebP, or PDF file.", 400, {
            field: "letter",
            code: "file",
          });
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          return errorJson(
            "This file is larger than 10 MB. Please upload a smaller file.",
            400,
            { field: "letter", code: "file" },
          );
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const result = await createLetterFromFile({
          user,
          family,
          bytes,
          mimeType,
          fileName,
          letterType,
          whose,
          language,
          consent: true,
          appUrl,
        });
        return json(
          {
            ok: true,
            letter: publicLetter(result.letter),
            summary: result.summary,
          },
          { status: 201 },
        );
      }

      if (rawText && rawText.length > 0) {
        const result = await createLetterFromText({
          user,
          family,
          text: rawText,
          letterType,
          whose,
          language,
          sourceKind: "text",
          consent: true,
          appUrl,
        });
        return json(
          {
            ok: true,
            letter: publicLetter(result.letter),
            summary: result.summary,
          },
          { status: 201 },
        );
      }

      return errorJson(
        "Add a letter file or paste the text of your letter.",
        400,
        { field: "letter", code: "validation" },
      );
    }

    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
      return errorJson("Check the form and try again.", 400);
    }
    const data = body.data as Record<string, unknown>;
    const consent = consentIsTruthy(data.consent);
    if (!consent) {
      return errorJson("Please agree before sending your letter.", 400, {
        field: "consent",
        code: "validation",
      });
    }

    const sampleId =
      typeof data.sampleId === "string" && data.sampleId.trim()
        ? data.sampleId.trim()
        : null;
    const text = typeof data.text === "string" ? data.text.trim() : "";
    const rawWhose = typeof data.whose === "string" ? data.whose.trim() : "";
    const rawLetterType =
      typeof data.letterType === "string" ? data.letterType.trim() : "";
    const rawLanguage =
      typeof data.language === "string" ? data.language.trim() : "";

    const whose = rawWhose || "Myself";
    const language = rawLanguage || "English";

    let sample = null;
    if (sampleId) {
      if (!isSampleId(sampleId)) {
        return errorJson("That sample letter was not found.", 400, {
          field: "sampleId",
        });
      }
      sample = getSampleLetter(sampleId);
    }
    const letterType = rawLetterType || (sample ? sample.letterType : "Not sure");

    if (!isWhoseOption(whose)) {
      return errorJson("Choose whose letter this is.", 400, {
        field: "whose",
        code: "validation",
      });
    }
    if (!isLetterTypeOption(letterType)) {
      return errorJson("Choose a letter type from the list.", 400, {
        field: "letterType",
        code: "validation",
      });
    }
    if (!isSupportedLanguage(language)) {
      return errorJson("Choose a supported language.", 400, {
        field: "language",
        code: "validation",
      });
    }

    if (sample) {
      const result = await createLetterFromText({
        user,
        family,
        text: sample.text,
        fileName: `${sample.title}.txt`,
        letterType,
        whose,
        language,
        sourceKind: "sample",
        consent: true,
        appUrl,
      });
      return json(
        { ok: true, letter: publicLetter(result.letter), summary: result.summary },
        { status: 201 },
      );
    }

    if (text) {
      const result = await createLetterFromText({
        user,
        family,
        text,
        letterType,
        whose,
        language,
        sourceKind: "text",
        consent: true,
        appUrl,
      });
      return json(
        { ok: true, letter: publicLetter(result.letter), summary: result.summary },
        { status: 201 },
      );
    }

    return errorJson("Add a letter file or paste the text of your letter.", 400, {
      field: "text",
      code: "validation",
    });
  } catch (error) {
    if (error instanceof LetterServiceError) {
      return serviceErrorResponse(error);
    }
    console.error("Letter creation failed.");
    return errorJson("Something went wrong. Please try again.", 500);
  }
}
