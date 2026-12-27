import { createHash, randomBytes, randomUUID } from "node:crypto";
import { store } from "./store";
import type {
  Letter,
  LetterSummary,
  ShareLink,
  SourceQuote,
  SummaryRecord,
} from "./types";

export const SHARE_LINK_DAYS = 30;
export const SHARE_LINK_TTL_MS = SHARE_LINK_DAYS * 24 * 60 * 60 * 1000;

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export class ShareServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "share_error") {
    super(message);
    this.name = "ShareServiceError";
    this.status = status;
    this.code = code;
  }
}

export interface PublicShareLink {
  id: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

export interface PublicShareSummary {
  documentType: string;
  verdict: string;
  whatItMeans: string;
  money: LetterSummary["money"];
  deadline: LetterSummary["deadline"];
  nextSteps: string[];
  documentsNeeded: string[];
  warnings: string[];
  rightsOrOptions: string[];
  sourceQuotes: SourceQuote[];
  uncertainties: string[];
  urgency: LetterSummary["urgency"];
  urgentReview: boolean;
  urgentReason: string | null;
  confidence: number;
  language: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface CreateShareLinkResult {
  shareLink: ShareLink;
  token: string;
}

export function hashShareToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function isShareLinkActive(
  link: ShareLink,
  now: Date = new Date(),
): boolean {
  if (link.revokedAt) return false;
  if (!link.expiresAt) return true;
  const expiresMs = Date.parse(link.expiresAt);
  if (!Number.isFinite(expiresMs)) return false;
  return expiresMs > now.getTime();
}

export function publicShareLink(
  link: ShareLink,
  now: Date = new Date(),
): PublicShareLink {
  return {
    id: link.id,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt ?? null,
    revokedAt: link.revokedAt ?? null,
    active: isShareLinkActive(link, now),
  };
}

export async function createShareLink(input: {
  letterId: string;
  familyId: string;
  userId: string;
  now?: Date;
}): Promise<CreateShareLinkResult> {
  const { letterId, familyId, userId } = input;
  if (!ID_PATTERN.test(letterId)) {
    throw new ShareServiceError("Letter not found.", 404, "letter_not_found");
  }
  const letter = await store.get<Letter>("letters", letterId);
  if (!letter || letter.familyId !== familyId || letter.deletedAt) {
    throw new ShareServiceError("Letter not found.", 404, "letter_not_found");
  }
  if (!letter.summaryId) {
    throw new ShareServiceError(
      "This letter does not have a summary to share yet.",
      409,
      "summary_not_ready",
    );
  }
  const summary = await store.get<SummaryRecord>("summaries", letter.summaryId);
  if (
    !summary ||
    summary.familyId !== familyId ||
    summary.letterId !== letter.id
  ) {
    throw new ShareServiceError(
      "This letter does not have a summary to share yet.",
      409,
      "summary_not_ready",
    );
  }

  const now = input.now ?? new Date();
  const token = randomBytes(32).toString("base64url");
  const shareLink: ShareLink = {
    id: `sh_${randomUUID()}`,
    tokenHash: hashShareToken(token),
    letterId: letter.id,
    summaryId: summary.id,
    createdBy: userId,
    familyId,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SHARE_LINK_TTL_MS).toISOString(),
    revokedAt: null,
  };
  await store.set("shareLinks", shareLink.id, shareLink);
  return { shareLink, token };
}

export async function listShareLinks(
  letterId: string,
  familyId: string,
  now: Date = new Date(),
): Promise<PublicShareLink[]> {
  if (!ID_PATTERN.test(letterId)) return [];
  const letter = await store.get<Letter>("letters", letterId);
  if (!letter || letter.familyId !== familyId || letter.deletedAt) return [];

  const links = await store.list<ShareLink>("shareLinks");
  return links
    .filter((link) => link.letterId === letterId && link.familyId === familyId)
    .sort((a, b) => {
      const byTime = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (byTime !== 0) return byTime;
      return b.id.localeCompare(a.id);
    })
    .map((link) => publicShareLink(link, now));
}

export async function revokeShareLink(
  id: string,
  familyId: string,
  now: Date = new Date(),
): Promise<PublicShareLink | null> {
  if (!ID_PATTERN.test(id)) return null;
  const link = await store.get<ShareLink>("shareLinks", id);
  if (!link || link.familyId !== familyId) return null;
  const updated: ShareLink = link.revokedAt
    ? link
    : { ...link, revokedAt: now.toISOString() };
  if (!link.revokedAt) {
    await store.set("shareLinks", updated.id, updated);
  }
  return publicShareLink(updated, now);
}

export async function getShareByToken(
  rawToken: string,
  now: Date = new Date(),
): Promise<PublicShareSummary | null> {
  if (typeof rawToken !== "string") return null;
  const token = rawToken.trim();
  if (!token || token.length > 256) return null;

  const tokenHash = hashShareToken(token);
  const links = await store.list<ShareLink>("shareLinks");
  const link = links.find(
    (item) =>
      item.tokenHash === tokenHash &&
      !item.revokedAt &&
      (!item.expiresAt ||
        (Number.isFinite(Date.parse(item.expiresAt)) &&
          Date.parse(item.expiresAt) > now.getTime())),
  );
  if (!link) return null;

  const letter = await store.get<Letter>("letters", link.letterId);
  if (
    !letter ||
    letter.deletedAt ||
    letter.familyId !== link.familyId
  ) {
    return null;
  }
  const summary = await store.get<SummaryRecord>("summaries", link.summaryId);
  if (
    !summary ||
    summary.familyId !== link.familyId ||
    summary.letterId !== letter.id
  ) {
    return null;
  }

  const data = summary.data;
  return {
    documentType: data.document_type,
    verdict: data.verdict,
    whatItMeans: data.what_it_means,
    money: {
      amount_due: data.money.amount_due,
      currency: data.money.currency,
      amount_paid: data.money.amount_paid,
      amount_disputed: data.money.amount_disputed,
      notes: data.money.notes,
    },
    deadline: {
      date: data.deadline.date,
      date_text: data.deadline.date_text,
      consequence_if_missed: data.deadline.consequence_if_missed,
    },
    nextSteps: [...data.next_steps],
    documentsNeeded: [...data.documents_needed],
    warnings: [...data.warnings],
    rightsOrOptions: [...data.rights_or_options],
    sourceQuotes: data.source_quotes.map((quote) => ({
      field: quote.field,
      quote: quote.quote,
      page: quote.page,
    })),
    uncertainties: [...data.uncertainties],
    urgency: data.urgency,
    urgentReview: data.urgent_review,
    urgentReason: data.urgent_reason,
    confidence: data.confidence,
    language: data.language,
    createdAt: letter.createdAt,
    expiresAt: link.expiresAt ?? null,
  };
}
