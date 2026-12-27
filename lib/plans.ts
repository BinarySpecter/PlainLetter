import type { Family, Letter, PlanId } from "./types";

export interface PlanLimits {
  maxMembers: number;
  lettersPerMonth: number;
  languages: "all" | string[];
  label: string;
}

export const PLANS: Record<PlanId, PlanLimits> = {
  beta: {
    maxMembers: 5,
    lettersPerMonth: 25,
    languages: "all",
    label: "Beta (free while we test)",
  },
  free: {
    maxMembers: 1,
    lettersPerMonth: 2,
    languages: ["English", "Spanish"],
    label: "Free",
  },
  family: {
    maxMembers: 5,
    lettersPerMonth: Number.POSITIVE_INFINITY,
    languages: "all",
    label: "Family",
  },
};

export function getPlanLimits(plan: PlanId): PlanLimits {
  return PLANS[plan] ?? PLANS.free;
}

export function utcMonthKey(date: Date | string): string {
  const value = typeof date === "string" ? new Date(date) : date;
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function countLettersThisMonth(
  letters: Letter[],
  familyId: string,
  now: Date = new Date(),
): number {
  const month = utcMonthKey(now);
  return letters.filter(
    (letter) =>
      letter.familyId === familyId &&
      !letter.deletedAt &&
      utcMonthKey(letter.createdAt) === month,
  ).length;
}

export function canSendLetter(
  family: Family,
  lettersThisMonth: number,
  lettersCreatedInMonth: number = lettersThisMonth,
): { allowed: boolean; limit: number; used: number; remaining: number } {
  const limit = getPlanLimits(family.plan).lettersPerMonth;
  const used = Math.max(lettersThisMonth, lettersCreatedInMonth);
  if (!Number.isFinite(limit)) {
    return { allowed: true, limit, used, remaining: Number.POSITIVE_INFINITY };
  }
  const remaining = Math.max(0, limit - used);
  return { allowed: used < limit, limit, used, remaining };
}

export function canAddFamilyMember(family: Family): {
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
} {
  const limit = getPlanLimits(family.plan).maxMembers;
  const used = family.memberIds.length;
  const remaining = Math.max(0, limit - used);
  return { allowed: used < limit, limit, used, remaining };
}
