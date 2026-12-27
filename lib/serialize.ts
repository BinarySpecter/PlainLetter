import type { Letter, LetterSummary, SummaryRecord } from "./types";

export interface PublicLetter {
  id: string;
  fileName: string;
  letterType: string;
  whose: string;
  language: string;
  status: Letter["status"];
  summaryId: string | null;
  createdAt: string;
  deleteAt: string;
  error?: string | null;
}

export function publicLetter(letter: Letter): PublicLetter {
  const result: PublicLetter = {
    id: letter.id,
    fileName: letter.fileName,
    letterType: letter.letterType,
    whose: letter.whose,
    language: letter.language,
    status: letter.status,
    summaryId: letter.summaryId ?? null,
    createdAt: letter.createdAt,
    deleteAt: letter.deleteAt,
  };
  if (letter.status === "failed") result.error = letter.error ?? null;
  return result;
}

export interface SummaryPreview {
  document_type: string;
  verdict: string;
  urgency: LetterSummary["urgency"];
  urgent_review: boolean;
  deadline_date: string | null;
  deadline_text: string | null;
}

export function summaryPreview(summary: SummaryRecord): SummaryPreview {
  return {
    document_type: summary.data.document_type,
    verdict: summary.data.verdict,
    urgency: summary.data.urgency,
    urgent_review: summary.data.urgent_review,
    deadline_date: summary.data.deadline.date,
    deadline_text: summary.data.deadline.date_text,
  };
}
