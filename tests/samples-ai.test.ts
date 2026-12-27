import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DEMO_IMAGE_MESSAGE,
  analyzeLetter,
  verifySummary,
} from "@/lib/ai";
import {
  SAMPLE_META,
  formatLongDate,
  getSampleLetter,
  type SampleId,
} from "@/lib/samples";
import { letterSummarySchema } from "@/lib/schemas";
import type { LetterSummary } from "@/lib/types";

const savedEnv: Record<string, string | undefined> = {};
const envKeys = ["GEMINI_API_KEY", "OPENAI_API_KEY", "GEMINI_MODEL", "OPENAI_MODEL"];

beforeAll(() => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
});

afterAll(() => {
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

function normalizeForCheck(value: string): string {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/["'`]/g, "")
    .trim();
}

function isoToday(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(
    now.getUTCDate(),
  ).padStart(2, "0")}`;
}

function isoDaysFromNow(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

const EXPECTED_DAYS: Record<SampleId, number> = {
  "irs-cp2000": 14,
  "hospital-bill": 18,
  "uscis-rfe": 21,
};

describe("sample letters and demo analyzer", () => {
  for (const meta of SAMPLE_META) {
    it(`analyzes the ${meta.id} sample with valid verified facts`, async () => {
      const sample = getSampleLetter(meta.id);
      const result = await analyzeLetter({
        text: sample.text,
        language: "English",
        whose: "Myself",
        letterType: sample.letterType,
        fileName: `${sample.title}.txt`,
      });
      expect(result.provider).toBe("demo");
      const parsed = letterSummarySchema.safeParse(result.summary);
      expect(parsed.success).toBe(true);
      const summary = parsed.success ? parsed.data : result.summary;

      const source = normalizeForCheck(sample.text);
      expect(summary.source_quotes.length).toBeGreaterThanOrEqual(3);
      for (const quote of summary.source_quotes) {
        expect(source).toContain(normalizeForCheck(quote.quote));
      }
      expect(summary.next_steps.length).toBeGreaterThanOrEqual(2);
      expect(summary.next_steps.length).toBeLessThanOrEqual(4);
      expect(summary.urgent_review).toBe(false);
      expect(summary.urgency).toBe("medium");
      expect(summary.deadline.date).toBe(isoDaysFromNow(EXPECTED_DAYS[meta.id]));
      expect(summary.deadline.date && summary.deadline.date > isoToday()).toBe(true);
      expect(summary.language).toBe("English");
    });
  }

  it("extracts the expected sample facts", async () => {
    const irs = getSampleLetter("irs-cp2000");
    const irsSummary = (
      await analyzeLetter({
        text: irs.text,
        language: "English",
        whose: "Myself",
        letterType: irs.letterType,
      })
    ).summary;
    expect(irsSummary.document_type).toMatch(/CP2000/);
    expect(irsSummary.money.amount_due).toBe(1284);
    expect(irsSummary.verdict).toContain("$1,284");

    const hospital = getSampleLetter("hospital-bill");
    const hospitalSummary = (
      await analyzeLetter({
        text: hospital.text,
        language: "English",
        whose: "Myself",
        letterType: hospital.letterType,
      })
    ).summary;
    expect(hospitalSummary.document_type).toMatch(/hospital bill/i);
    expect(hospitalSummary.money.amount_due).toBe(1180);
    expect(hospitalSummary.money.amount_disputed).toBe(212);
    expect(hospitalSummary.money.notes ?? "").toContain("$212");

    const uscis = getSampleLetter("uscis-rfe");
    const uscisSummary = (
      await analyzeLetter({
        text: uscis.text,
        language: "English",
        whose: "Myself",
        letterType: uscis.letterType,
      })
    ).summary;
    expect(uscisSummary.document_type).toMatch(/Request for Evidence/i);
    expect(uscisSummary.verdict).toMatch(/not a denial/i);
    expect(uscisSummary.documents_needed.length).toBeGreaterThan(0);
  });

  it("writes a Spanish demo summary for a sample while keeping quotes in the source language", async () => {
    const sample = getSampleLetter("irs-cp2000");
    const result = await analyzeLetter({
      text: sample.text,
      language: "Spanish",
      whose: "Myself",
      letterType: sample.letterType,
    });
    const summary = result.summary;
    expect(letterSummarySchema.safeParse(summary).success).toBe(true);
    expect(summary.language).toBe("Spanish");
    expect(summary.verdict).toMatch(/aviso|impuestos|IRS/i);
    expect(summary.verdict).toMatch(/Este es/);
    expect(summary.next_steps.join(" ")).toMatch(/Compare|Pague|Envíe|Revise/);
    expect(summary.deadline.date_text).toMatch(/Vence el/);
    const source = normalizeForCheck(sample.text);
    for (const quote of summary.source_quotes) {
      expect(source).toContain(normalizeForCheck(quote.quote));
    }
  });

  it("keeps English output and notes the demo language limit for other languages", async () => {
    const sample = getSampleLetter("hospital-bill");
    const result = await analyzeLetter({
      text: sample.text,
      language: "Vietnamese",
      whose: "Myself",
      letterType: sample.letterType,
    });
    expect(result.summary.language).toBe("Vietnamese");
    expect(result.summary.verdict).toMatch(/^This is a hospital bill/);
    expect(result.summary.uncertainties.join(" ")).toMatch(/English and Spanish/);
  });

  it("parses arbitrary pasted text and flags urgent court and eviction letters", async () => {
    const future = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    const dateText = formatLongDate(future);
    const text = [
      "City Court",
      "Eviction hearing notice",
      "Case No. EV-2026-4411",
      `You must appear in court on ${dateText}.`,
      "Back rent due: $1,450.00.",
      "If you miss the hearing, you may be evicted.",
    ].join("\n");
    const result = await analyzeLetter({
      text,
      language: "English",
      whose: "My parent",
      letterType: "Not sure",
    });
    const summary = result.summary;
    expect(letterSummarySchema.safeParse(summary).success).toBe(true);
    expect(summary.document_type).toMatch(/court|eviction/i);
    expect(summary.money.amount_due).toBe(1450);
    expect(summary.deadline.date).toBe(isoDaysFromNow(20));
    expect(summary.urgent_review).toBe(true);
    expect(summary.urgency).toBe("urgent");
    expect(summary.urgent_reason).toBeTruthy();
    expect(summary.next_steps[0]).toMatch(/legal aid|right away/i);
    expect(summary.next_steps.length).toBeGreaterThanOrEqual(2);
    expect(summary.next_steps.length).toBeLessThanOrEqual(4);
    const source = normalizeForCheck(text);
    for (const quote of summary.source_quotes) {
      expect(source).toContain(normalizeForCheck(quote.quote));
    }
  });

  it("detects a debt collection notice and extracts a relative deadline from the letter date", async () => {
    const letterDate = new Date();
    const dateText = formatLongDate(letterDate);
    const text = [
      "Acme Recovery Services",
      "Debt collection notice",
      `Date of this letter: ${dateText}`,
      "Amount owed: $640.00",
      "You must respond within 10 days of the date of this letter.",
      "If we do not hear from you, we may take further action.",
    ].join("\n");
    const result = await analyzeLetter({
      text,
      language: "English",
      whose: "Myself",
      letterType: "Utility, rent, or debt letter",
    });
    expect(result.summary.document_type).toMatch(/debt collection/i);
    expect(result.summary.money.amount_due).toBe(640);
    expect(result.summary.deadline.date).toBe(isoDaysFromNow(10));
    expect(result.summary.deadline.date_text).toMatch(/within 10 days/i);
    expect(result.summary.deadline.date_text).toContain(dateText);
  });
});

describe("verifySummary", () => {
  it("drops fabricated quotes, clears unsupported amounts and dates, and keeps steps valid", async () => {
    const sample = getSampleLetter("irs-cp2000");
    const result = await analyzeLetter({
      text: sample.text,
      language: "English",
      whose: "Myself",
      letterType: sample.letterType,
    });
    const original = result.summary;
    const tampered: LetterSummary = JSON.parse(JSON.stringify(original));
    tampered.source_quotes = [
      ...tampered.source_quotes,
      {
        field: "amount_due",
        quote: "This sentence is definitely not in the letter.",
        page: null,
      },
    ];
    tampered.deadline.date = "2099-12-31";
    tampered.money.amount_due = 9999;
    tampered.next_steps = [];
    const verified = verifySummary(tampered, sample.text);
    expect(
      verified.source_quotes.some((quote) =>
        quote.quote.includes("definitely not in the letter"),
      ),
    ).toBe(false);
    expect(verified.deadline.date).toBeNull();
    expect(verified.money.amount_due).toBeNull();
    expect(verified.next_steps.length).toBeGreaterThanOrEqual(2);
    expect(verified.next_steps.length).toBeLessThanOrEqual(4);
    const notes = verified.uncertainties.join(" ");
    expect(notes).toMatch(/deadline date could not be confirmed/i);
    expect(notes).toMatch(/amount due could not be verified/i);
    expect(verified.confidence).toBeLessThan(original.confidence);
  });

  it("keeps image mode quotes, flags uncertainty, and does not guess away facts", async () => {
    const sample = getSampleLetter("hospital-bill");
    const result = await analyzeLetter({
      text: sample.text,
      language: "English",
      whose: "Myself",
      letterType: sample.letterType,
    });
    const verified = verifySummary(result.summary, "");
    expect(verified.source_quotes.length).toBe(result.summary.source_quotes.length);
    expect(verified.uncertainties.join(" ")).toMatch(/image/i);
    expect(verified.money.amount_due).toBe(result.summary.money.amount_due);
    expect(verified.deadline.date).toBe(result.summary.deadline.date);
  });

  it("adds an uncertainty when there are no source quotes and removes ignore and promise wording", async () => {
    const sample = getSampleLetter("irs-cp2000");
    const result = await analyzeLetter({
      text: sample.text,
      language: "English",
      whose: "Myself",
      letterType: sample.letterType,
    });
    const tampered: LetterSummary = JSON.parse(JSON.stringify(result.summary));
    tampered.source_quotes = [];
    tampered.verdict = "You can ignore this letter. We guarantee a refund.";
    tampered.warnings = ["You can ignore this letter."];
    const verified = verifySummary(tampered, sample.text);
    expect(verified.uncertainties.join(" ")).toMatch(/source quotes/i);
    expect(verified.verdict).not.toMatch(/guarantee/i);
    expect(verified.verdict).toMatch(/do not ignore this letter/i);
    expect(verified.warnings.join(" ")).toMatch(/Do not ignore this letter/i);
    expect(verified.confidence).toBeLessThanOrEqual(0.5);
  });
});

describe("demo image limitation", () => {
  it("returns a clear friendly error for photos in demo mode", async () => {
    await expect(
      analyzeLetter({
        text: "",
        image: { bytes: new Uint8Array([1, 2, 3]), mimeType: "image/jpeg" },
        language: "English",
        whose: "Myself",
        letterType: "Not sure",
      }),
    ).rejects.toThrow(DEMO_IMAGE_MESSAGE);
  });
});
