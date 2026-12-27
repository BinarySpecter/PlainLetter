import { randomUUID } from "node:crypto";
import { AnalysisError, analyzeLetter } from "./ai";
import { getAppUrl } from "./config";
import { sendEmail } from "./email";
import { ExtractionError, extractPlainText, extractTextFromUpload } from "./extract";
import { deleteUpload, saveUpload } from "./files";
import {
  ALLOWED_MIME_TYPES,
  DISCLAIMER,
  MAX_UPLOAD_BYTES,
  isLetterTypeOption,
  isSupportedLanguage,
  isWhoseOption,
} from "./options";
import { canSendLetter, countLettersThisMonth, getPlanLimits } from "./plans";
import { store } from "./store";
import type {
  DeletionEvent,
  Deadline,
  Family,
  Letter,
  LetterSummary,
  ShareLink,
  SummaryRecord,
  User,
} from "./types";

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const FEEDBACK_VALUES = ["yes", "no", "sort_of"] as const;
export type FeedbackValue = (typeof FEEDBACK_VALUES)[number];

export class LetterServiceError extends Error {
  readonly code: string;
  readonly status: number;
  readonly field: string | null;
  readonly upgradePath?: string;
  readonly extra?: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      field?: string | null;
      upgradePath?: string;
      extra?: Record<string, unknown>;
    } = {},
  ) {
    super(message);
    this.name = "LetterServiceError";
    this.code = options.code ?? "validation";
    this.status = options.status ?? 400;
    this.field = options.field ?? null;
    this.upgradePath = options.upgradePath;
    this.extra = options.extra;
  }
}

interface BaseLetterInput {
  user: User;
  family: Family;
  letterType: string;
  whose: string;
  language: string;
  consent: boolean;
  fileName?: string;
  appUrl?: string;
  now?: Date;
  sendSummaryEmail?: boolean;
  forceDemo?: boolean;
}

export interface CreateLetterFromTextInput extends BaseLetterInput {
  text: string;
  sourceKind?: "text" | "sample";
}

export interface CreateLetterFromFileInput extends BaseLetterInput {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}

export interface LetterBundle {
  letter: Letter;
  summary: SummaryRecord | null;
  deadlines: Deadline[];
}

export interface CreateLetterResult {
  letter: Letter;
  summary: SummaryRecord;
}

function validateCommon(input: BaseLetterInput): void {
  if (!input.consent) {
    throw new LetterServiceError("Please agree before sending your letter.", {
      status: 400,
      code: "validation",
      field: "consent",
    });
  }
  if (!isWhoseOption(input.whose)) {
    throw new LetterServiceError("Choose whose letter this is.", {
      status: 400,
      code: "validation",
      field: "whose",
    });
  }
  if (!isLetterTypeOption(input.letterType)) {
    throw new LetterServiceError("Choose a letter type from the list.", {
      status: 400,
      code: "validation",
      field: "letterType",
    });
  }
  if (!isSupportedLanguage(input.language)) {
    throw new LetterServiceError("Choose a supported language.", {
      status: 400,
      code: "validation",
      field: "language",
    });
  }
}

async function enforcePlan(family: Family, language: string, now: Date): Promise<void> {
  const limits = getPlanLimits(family.plan);
  const allLetters = await store.list<Letter>("letters");
  const usedThisMonth = countLettersThisMonth(allLetters, family.id, now);
  const quota = canSendLetter(family, usedThisMonth);
  if (!quota.allowed) {
    throw new LetterServiceError(
      "You have reached this month's letter limit on your plan. Upgrade to send more letters.",
      {
        status: 403,
        code: "quota",
        upgradePath: "/app/billing",
        extra: {
          limit: quota.limit,
          used: quota.used,
          remaining: quota.remaining,
        },
      },
    );
  }
  if (limits.languages !== "all" && !limits.languages.includes(language)) {
    throw new LetterServiceError(
      `This language is available on the Family plan. Upgrade to send letters in ${language}.`,
      {
        status: 403,
        code: "language",
        upgradePath: "/app/billing",
        extra: {
          language,
          allowedLanguages: limits.languages,
        },
      },
    );
  }
}

function safeFileName(value: string, fallback: string): string {
  const cleaned = (value || "")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, 180);
  return cleaned || fallback;
}

function makeBaseLetter(
  id: string,
  input: BaseLetterInput,
  now: Date,
  fields: {
    fileName: string;
    mimeType: string;
    size: number;
    storageKey: string;
    sourceText: string;
    sourceKind: Letter["sourceKind"];
  },
): Letter {
  const createdAt = now.toISOString();
  const deleteAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  return {
    id,
    ownerId: input.user.id,
    familyId: input.family.id,
    fileName: fields.fileName,
    mimeType: fields.mimeType,
    size: fields.size,
    storageKey: fields.storageKey,
    sourceText: fields.sourceText,
    sourceKind: fields.sourceKind,
    letterType: input.letterType,
    whose: input.whose,
    language: input.language,
    status: "processing",
    error: null,
    summaryId: null,
    createdAt,
    updatedAt: createdAt,
    deleteAt,
    deletedAt: null,
  };
}

function formatMoneyAmount(amount: number | null, currency: string | null): string | null {
  if (amount === null || amount === undefined) return null;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

function buildSummaryEmailText(
  user: User,
  summary: LetterSummary,
  summaryUrl: string,
): string {
  const firstName = user.name.trim().split(/\s+/)[0] || "there";
  const lines: string[] = [`Hi ${firstName},`, "", "Thanks for sending your letter. Here is what it says in plain words.", ""];

  if (summary.urgent_review) {
    lines.push(
      `IMPORTANT: ${summary.urgent_reason || "This letter needs attention right away."} Contact legal aid or the phone number on the letter right away. Do not wait.`,
      "",
    );
  }

  lines.push("THE SHORT ANSWER", summary.verdict, "", "WHAT IT MEANS", summary.what_it_means, "");

  const amount = formatMoneyAmount(summary.money.amount_due, summary.money.currency);
  lines.push("MONEY", amount ? `Amount: ${amount}` : "No amount due found in the letter.");
  if (summary.money.notes) lines.push(summary.money.notes);
  if (summary.issuer_contact.reference_numbers.length > 0) {
    lines.push(`Reference numbers: ${summary.issuer_contact.reference_numbers.join(", ")}`);
  }
  lines.push("");

  lines.push("DEADLINE");
  if (summary.deadline.date) {
    lines.push(
      summary.deadline.date_text
        ? `${summary.deadline.date_text} (${summary.deadline.date})`
        : summary.deadline.date,
    );
  } else {
    lines.push(summary.deadline.date_text || "No deadline found in the letter.");
  }
  if (summary.deadline.consequence_if_missed) {
    lines.push(`If it is missed: ${summary.deadline.consequence_if_missed}`);
  }
  lines.push("");

  lines.push("NEXT STEPS");
  summary.next_steps.forEach((step, index) => {
    lines.push(`${index + 1}. ${step}`);
  });
  lines.push("", `Read the full summary: ${summaryUrl}`, "", DISCLAIMER);
  return lines.join("\n");
}

async function finishLetterAnalysis(
  letter: Letter,
  input: {
    sourceText: string;
    image?: { bytes: Uint8Array; mimeType: string } | null;
    user: User;
    family: Family;
    letterType: string;
    whose: string;
    language: string;
    fileName: string;
    appUrl?: string;
    sendSummaryEmail: boolean;
    forceDemo?: boolean;
  },
): Promise<CreateLetterResult> {
  const sourceText = input.sourceText;
  let analysis;
  try {
    analysis = await analyzeLetter({
      text: sourceText,
      image: input.image ?? null,
      language: input.language,
      whose: input.whose,
      letterType: input.letterType,
      fileName: input.fileName,
      forceDemo: input.forceDemo,
    });
  } catch (error) {
    const message =
      error instanceof AnalysisError || error instanceof ExtractionError
        ? error.message
        : "We could not read this letter right now. Please try again or paste the text instead.";
    const failedLetter: Letter = {
      ...letter,
      sourceText,
      status: "failed",
      error: message,
      updatedAt: new Date().toISOString(),
    };
    await store.set("letters", letter.id, failedLetter);
    throw new LetterServiceError(message, {
      status: 422,
      code: "analysis_failed",
      extra: { letterId: letter.id },
    });
  }

  const nowIso = new Date().toISOString();
  const summaryRecord: SummaryRecord = {
    id: `s_${randomUUID()}`,
    letterId: letter.id,
    ownerId: input.user.id,
    familyId: input.family.id,
    data: analysis.summary,
    provider: analysis.provider,
    model: analysis.model,
    feedback: null,
    createdAt: nowIso,
  };
  await store.set("summaries", summaryRecord.id, summaryRecord);

  const readyLetter: Letter = {
    ...letter,
    sourceText,
    status: "ready",
    error: null,
    summaryId: summaryRecord.id,
    updatedAt: nowIso,
  };
  await store.set("letters", letter.id, readyLetter);

  const deadlineDate = analysis.summary.deadline.date;
  if (
    deadlineDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(deadlineDate) &&
    !Number.isNaN(Date.parse(`${deadlineDate}T12:00:00Z`))
  ) {
    const deadline: Deadline = {
      id: `d_${randomUUID()}`,
      letterId: letter.id,
      ownerId: input.user.id,
      familyId: input.family.id,
      title: `${analysis.summary.document_type} deadline`,
      date: deadlineDate,
      timeText: analysis.summary.deadline.date_text ?? null,
      done: false,
      remindersSent: {},
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await store.set("deadlines", deadline.id, deadline);
  }

  if (input.sendSummaryEmail) {
    try {
      const baseUrl = (input.appUrl || getAppUrl()).replace(/\/+$/, "");
      const summaryUrl = `${baseUrl}/app/letters/${letter.id}`;
      const deadlineLabel = analysis.summary.deadline.date || "no deadline found";
      await sendEmail({
        to: input.user.email,
        subject: `Your PlainLetter summary: ${analysis.summary.document_type} (${deadlineLabel})`,
        text: buildSummaryEmailText(input.user, analysis.summary, summaryUrl),
        kind: "summary",
        appUrl: baseUrl,
      });
    } catch {
      // Email delivery never fails the letter. sendEmail records delivery errors.
    }
  }

  return { letter: readyLetter, summary: summaryRecord };
}

export async function createLetterFromText(
  input: CreateLetterFromTextInput,
): Promise<CreateLetterResult> {
  validateCommon(input);
  const now = input.now ?? new Date();

  let sourceText: string;
  try {
    sourceText = extractPlainText(input.text || "");
  } catch (error) {
    const message =
      error instanceof ExtractionError
        ? error.message
        : "Add the text of your letter or upload a file.";
    throw new LetterServiceError(message, {
      status: 400,
      code: "validation",
      field: "text",
    });
  }

  await enforcePlan(input.family, input.language, now);

  const id = `l_${randomUUID()}`;
  const sourceKind: Letter["sourceKind"] = input.sourceKind === "sample" ? "sample" : "text";
  const fileName = safeFileName(
    input.fileName || (sourceKind === "sample" ? "Sample letter.txt" : "Pasted letter.txt"),
    sourceKind === "sample" ? "Sample letter.txt" : "Pasted letter.txt",
  );
  const letter = makeBaseLetter(id, input, now, {
    fileName,
    mimeType: "text/plain",
    size: Buffer.byteLength(sourceText, "utf8"),
    storageKey: "",
    sourceText,
    sourceKind,
  });
  await store.set("letters", letter.id, letter);

  return finishLetterAnalysis(letter, {
    sourceText,
    image: null,
    user: input.user,
    family: input.family,
    letterType: input.letterType,
    whose: input.whose,
    language: input.language,
    fileName,
    appUrl: input.appUrl,
    sendSummaryEmail: input.sendSummaryEmail !== false,
    forceDemo: input.forceDemo,
  });
}

export async function createLetterFromFile(
  input: CreateLetterFromFileInput,
): Promise<CreateLetterResult> {
  validateCommon(input);
  const now = input.now ?? new Date();

  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
    throw new LetterServiceError("Upload a JPG, PNG, WebP, or PDF file.", {
      status: 400,
      code: "file",
      field: "letter",
    });
  }
  if (!input.bytes || input.bytes.byteLength === 0) {
    throw new LetterServiceError("The uploaded file is empty.", {
      status: 400,
      code: "file",
      field: "letter",
    });
  }
  if (input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new LetterServiceError(
      "This file is larger than 10 MB. Please upload a smaller file.",
      {
        status: 400,
        code: "file",
        field: "letter",
      },
    );
  }

  await enforcePlan(input.family, input.language, now);

  const id = `l_${randomUUID()}`;
  const fileName = safeFileName(
    input.fileName,
    input.mimeType === "application/pdf" ? "Uploaded letter.pdf" : "Uploaded letter.jpg",
  );
  const sourceKind: Letter["sourceKind"] =
    input.mimeType === "application/pdf" ? "pdf" : "image";

  let storageKey: string;
  try {
    storageKey = await saveUpload(id, input.bytes, input.mimeType);
  } catch (error) {
    const message =
      error instanceof Error && /empty|larger than 10 MB|JPG, PNG/.test(error.message)
        ? error.message
        : "We could not save your file. Please try again.";
    throw new LetterServiceError(message, {
      status: 400,
      code: "file",
      field: "letter",
    });
  }

  const letter = makeBaseLetter(id, input, now, {
    fileName,
    mimeType: input.mimeType,
    size: input.bytes.byteLength,
    storageKey,
    sourceText: "",
    sourceKind,
  });
  await store.set("letters", letter.id, letter);

  let extractedText = "";
  let imagePayload: { bytes: Uint8Array; mimeType: string } | null = null;
  try {
    const extracted = await extractTextFromUpload(input.bytes, input.mimeType);
    extractedText = extracted.text;
    if (extracted.isImage) {
      imagePayload = { bytes: input.bytes, mimeType: input.mimeType };
    }
  } catch (error) {
    const message =
      error instanceof ExtractionError
        ? error.message
        : "We could not read this file. Try another file or paste the text instead.";
    const failedLetter: Letter = {
      ...letter,
      status: "failed",
      error: message,
      updatedAt: new Date().toISOString(),
    };
    await store.set("letters", letter.id, failedLetter);
    throw new LetterServiceError(message, {
      status: 422,
      code: "extraction_failed",
      extra: { letterId: letter.id },
    });
  }

  return finishLetterAnalysis(letter, {
    sourceText: extractedText,
    image: imagePayload,
    user: input.user,
    family: input.family,
    letterType: input.letterType,
    whose: input.whose,
    language: input.language,
    fileName,
    appUrl: input.appUrl,
    sendSummaryEmail: input.sendSummaryEmail !== false,
    forceDemo: input.forceDemo,
  });
}

export async function getFamilyLetters(familyId: string): Promise<Letter[]> {
  const letters = await store.list<Letter>("letters");
  return letters
    .filter((letter) => letter.familyId === familyId && !letter.deletedAt)
    .sort((a, b) => {
      const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (timeDiff !== 0) return timeDiff;
      return b.id.localeCompare(a.id);
    });
}

export async function getLetterBundle(
  letterId: string,
  familyId: string,
): Promise<LetterBundle | null> {
  if (!ID_PATTERN.test(letterId)) return null;
  const letter = await store.get<Letter>("letters", letterId);
  if (!letter || letter.familyId !== familyId || letter.deletedAt) return null;

  let summary: SummaryRecord | null = null;
  if (letter.summaryId) {
    const candidate = await store.get<SummaryRecord>("summaries", letter.summaryId);
    if (
      candidate &&
      candidate.familyId === familyId &&
      candidate.letterId === letter.id
    ) {
      summary = candidate;
    }
  }
  if (!summary) {
    const summaries = await store.list<SummaryRecord>("summaries");
    summary =
      summaries.find(
        (item) => item.letterId === letter.id && item.familyId === familyId,
      ) ?? null;
  }

  const deadlines = (await store.list<Deadline>("deadlines"))
    .filter((deadline) => deadline.letterId === letter.id && deadline.familyId === familyId)
    .sort((a, b) => a.date.localeCompare(b.date));

  return { letter, summary, deadlines };
}

export async function updateSummaryFeedback(
  summaryId: string,
  familyId: string,
  feedback: FeedbackValue,
): Promise<SummaryRecord | null> {
  if (!(FEEDBACK_VALUES as readonly string[]).includes(feedback)) {
    throw new LetterServiceError("Choose yes, no, or sort of.", {
      status: 400,
      code: "validation",
      field: "feedback",
    });
  }
  if (!ID_PATTERN.test(summaryId)) return null;
  const summary = await store.get<SummaryRecord>("summaries", summaryId);
  if (!summary || summary.familyId !== familyId) return null;
  const updated: SummaryRecord = { ...summary, feedback };
  await store.set("summaries", summaryId, updated);
  return updated;
}

export async function deleteLetterBundle(
  letterId: string,
  familyId: string,
  actor: string,
  reason: string,
): Promise<boolean> {
  if (!ID_PATTERN.test(letterId)) return false;
  const letter = await store.get<Letter>("letters", letterId);
  if (!letter || letter.familyId !== familyId) return false;

  if (letter.storageKey) {
    await deleteUpload(letter.storageKey);
  }

  const summaries = await store.list<SummaryRecord>("summaries");
  for (const summary of summaries) {
    if (summary.letterId === letterId) {
      await store.delete("summaries", summary.id);
    }
  }

  const deadlines = await store.list<Deadline>("deadlines");
  for (const deadline of deadlines) {
    if (deadline.letterId === letterId) {
      await store.delete("deadlines", deadline.id);
    }
  }

  const shareLinks = await store.list<ShareLink>("shareLinks");
  for (const link of shareLinks) {
    if (link.letterId === letterId) {
      await store.delete("shareLinks", link.id);
    }
  }

  await store.delete("letters", letterId);

  const event: DeletionEvent = {
    id: `del_${randomUUID()}`,
    at: new Date().toISOString(),
    kind: "letter",
    targetId: letterId,
    actor,
    reason,
  };
  await store.set("deletions", event.id, event);
  return true;
}

export async function cleanupExpiredLetters(now: Date = new Date()): Promise<number> {
  const letters = await store.list<Letter>("letters");
  const nowMs = now.getTime();
  const expired = letters.filter(
    (letter) =>
      !letter.deletedAt &&
      Number.isFinite(Date.parse(letter.deleteAt)) &&
      Date.parse(letter.deleteAt) <= nowMs,
  );
  let removed = 0;
  for (const letter of expired) {
    const deleted = await deleteLetterBundle(
      letter.id,
      letter.familyId,
      "system",
      "30-day cleanup",
    );
    if (deleted) removed += 1;
  }
  return removed;
}
