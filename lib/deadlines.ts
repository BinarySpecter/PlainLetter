import { store } from "./store";
import type { Deadline, Letter, SummaryRecord } from "./types";

export interface PublicDeadline {
  id: string;
  letterId: string;
  title: string;
  date: string;
  timeText: string | null;
  done: boolean;
  remindersSent: Deadline["remindersSent"];
  createdAt: string;
  updatedAt: string;
  letterDocType: string | null;
}

export function publicDeadline(
  deadline: Deadline,
  letterDocType: string | null = null,
): PublicDeadline {
  return {
    id: deadline.id,
    letterId: deadline.letterId || "",
    title: deadline.title,
    date: deadline.date,
    timeText: deadline.timeText ?? null,
    done: Boolean(deadline.done),
    remindersSent: { ...deadline.remindersSent },
    createdAt: deadline.createdAt,
    updatedAt: deadline.updatedAt,
    letterDocType,
  };
}

export async function resolveLetterDocType(
  letterId: string,
  familyId: string,
): Promise<string | null> {
  if (!letterId) return null;
  const letter = await store.get<Letter>("letters", letterId);
  if (!letter || letter.familyId !== familyId || letter.deletedAt) return null;
  if (letter.summaryId) {
    const summary = await store.get<SummaryRecord>(
      "summaries",
      letter.summaryId,
    );
    if (
      summary &&
      summary.familyId === familyId &&
      summary.letterId === letter.id
    ) {
      return summary.data.document_type;
    }
  }
  if (letter.letterType && letter.letterType !== "Not sure") {
    return letter.letterType;
  }
  return letter.fileName || null;
}

export async function getFamilyDeadlineRecords(
  familyId: string,
): Promise<Deadline[]> {
  const deadlines = await store.list<Deadline>("deadlines");
  return deadlines
    .filter((deadline) => deadline.familyId === familyId)
    .sort((a, b) => {
      const byDate = a.date.localeCompare(b.date);
      if (byDate !== 0) return byDate;
      const byCreated = a.createdAt.localeCompare(b.createdAt);
      if (byCreated !== 0) return byCreated;
      return a.id.localeCompare(b.id);
    });
}

export async function getFamilyDeadlines(
  familyId: string,
): Promise<PublicDeadline[]> {
  const deadlines = await getFamilyDeadlineRecords(familyId);
  const result: PublicDeadline[] = [];
  for (const deadline of deadlines) {
    const docType = await resolveLetterDocType(deadline.letterId, familyId);
    result.push(publicDeadline(deadline, docType));
  }
  return result;
}
