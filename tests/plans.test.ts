import { describe, expect, it } from "vitest";
import {
  canAddFamilyMember,
  canSendLetter,
  countLettersThisMonth,
  getPlanLimits,
} from "@/lib/plans";
import type { Family, Letter } from "@/lib/types";

function makeFamily(overrides: Partial<Family> = {}): Family {
  return {
    id: "family_1",
    name: "Test family",
    ownerId: "user_1",
    memberIds: ["user_1"],
    plan: "beta",
    billing: { status: "none", interval: null },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeLetter(overrides: Partial<Letter> = {}): Letter {
  return {
    id: "letter_1",
    ownerId: "user_1",
    familyId: "family_1",
    fileName: "notice.pdf",
    mimeType: "application/pdf",
    size: 1234,
    storageKey: "letters/letter_1.pdf",
    sourceText: "text",
    sourceKind: "pdf",
    letterType: "IRS notice",
    whose: "Mom",
    language: "English",
    status: "ready",
    createdAt: "2026-03-10T12:00:00.000Z",
    updatedAt: "2026-03-10T12:00:00.000Z",
    deleteAt: "2026-04-09T12:00:00.000Z",
    ...overrides,
  };
}

describe("plan limits", () => {
  it("exposes the expected limits for each plan", () => {
    expect(getPlanLimits("beta")).toEqual({
      maxMembers: 5,
      lettersPerMonth: 25,
      languages: "all",
      label: "Beta (free while we test)",
    });
    expect(getPlanLimits("free")).toEqual({
      maxMembers: 1,
      lettersPerMonth: 2,
      languages: ["English", "Spanish"],
      label: "Free",
    });
    expect(getPlanLimits("family").maxMembers).toBe(5);
    expect(getPlanLimits("family").lettersPerMonth).toBe(Infinity);
    expect(getPlanLimits("family").languages).toBe("all");
    expect(getPlanLimits("family").label).toBe("Family");
  });
});

describe("countLettersThisMonth", () => {
  const now = new Date("2026-03-15T12:00:00.000Z");

  it("counts non-deleted letters for the family in the UTC calendar month", () => {
    const letters = [
      makeLetter({ id: "a", createdAt: "2026-03-01T00:00:00.000Z" }),
      makeLetter({ id: "b", createdAt: "2026-03-31T23:59:59.999Z" }),
      makeLetter({ id: "c", createdAt: "2026-02-28T23:59:59.999Z" }),
      makeLetter({ id: "d", createdAt: "2026-04-01T00:00:00.000Z" }),
    ];
    expect(countLettersThisMonth(letters, "family_1", now)).toBe(2);
  });

  it("ignores other families and soft deleted letters", () => {
    const letters = [
      makeLetter({ id: "a" }),
      makeLetter({ id: "b", familyId: "family_2" }),
      makeLetter({ id: "c", deletedAt: "2026-03-12T00:00:00.000Z" }),
    ];
    expect(countLettersThisMonth(letters, "family_1", now)).toBe(1);
  });

  it("uses the UTC month even near month boundaries", () => {
    const edgeNow = new Date("2026-04-01T00:30:00.000Z");
    const letters = [
      makeLetter({ id: "a", createdAt: "2026-03-31T23:30:00.000Z" }),
      makeLetter({ id: "b", createdAt: "2026-04-01T00:10:00.000Z" }),
    ];
    expect(countLettersThisMonth(letters, "family_1", edgeNow)).toBe(1);
  });
});

describe("canSendLetter", () => {
  it("enforces the beta monthly limit of 25", () => {
    const family = makeFamily({ plan: "beta" });
    expect(canSendLetter(family, 24)).toMatchObject({
      allowed: true,
      limit: 25,
      used: 24,
      remaining: 1,
    });
    expect(canSendLetter(family, 25)).toMatchObject({
      allowed: false,
      limit: 25,
      used: 25,
      remaining: 0,
    });
    expect(canSendLetter(family, 30).allowed).toBe(false);
  });

  it("enforces the free monthly limit of 2 and uses the larger count", () => {
    const family = makeFamily({ plan: "free" });
    expect(canSendLetter(family, 1).allowed).toBe(true);
    expect(canSendLetter(family, 2).allowed).toBe(false);
    expect(canSendLetter(family, 0, 2)).toMatchObject({
      allowed: false,
      used: 2,
      remaining: 0,
    });
  });

  it("allows unlimited letters on the family plan", () => {
    const family = makeFamily({ plan: "family" });
    const result = canSendLetter(family, 10000);
    expect(result.allowed).toBe(true);
    expect(result.limit).toBe(Infinity);
    expect(result.remaining).toBe(Infinity);
  });
});

describe("canAddFamilyMember", () => {
  it("allows one member on free and blocks a second", () => {
    const free = makeFamily({ plan: "free", memberIds: ["user_1"] });
    expect(canAddFamilyMember(free)).toMatchObject({
      allowed: false,
      limit: 1,
      used: 1,
      remaining: 0,
    });
  });

  it("allows up to five members on beta and family", () => {
    const fourMembers = ["a", "b", "c", "d"];
    expect(
      canAddFamilyMember(makeFamily({ plan: "beta", memberIds: fourMembers })),
    ).toMatchObject({ allowed: true, limit: 5, used: 4, remaining: 1 });
    expect(
      canAddFamilyMember(
        makeFamily({ plan: "beta", memberIds: [...fourMembers, "e"] }),
      ),
    ).toMatchObject({ allowed: false, used: 5, remaining: 0 });
    expect(
      canAddFamilyMember(
        makeFamily({ plan: "family", memberIds: [...fourMembers, "e"] }),
      ).allowed,
    ).toBe(false);
  });
});
