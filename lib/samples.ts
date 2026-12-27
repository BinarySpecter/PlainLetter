export type SampleId = "irs-cp2000" | "hospital-bill" | "uscis-rfe";

export interface SampleMeta {
  id: SampleId;
  title: string;
  description: string;
  letterType: string;
}

export interface SampleLetter extends SampleMeta {
  text: string;
}

export const SAMPLE_META: readonly SampleMeta[] = [
  {
    id: "irs-cp2000",
    title: "IRS notice (CP2000)",
    description: "A tax notice proposing extra tax and asking for a reply.",
    letterType: "Tax notice",
  },
  {
    id: "hospital-bill",
    title: "Hospital bill after insurance",
    description: "A hospital bill with a duplicate lab charge to check.",
    letterType: "Medical bill or EOB",
  },
  {
    id: "uscis-rfe",
    title: "USCIS Request for Evidence",
    description: "A request for missing documents. It is not a denial.",
    letterType: "Immigration notice",
  },
] as const;

const SAMPLE_IDS = new Set<string>(SAMPLE_META.map((item) => item.id));

export function isSampleId(value: unknown): value is SampleId {
  return typeof value === "string" && SAMPLE_IDS.has(value);
}

export function getSampleMeta(id: string): SampleMeta | null {
  return SAMPLE_META.find((item) => item.id === id) ?? null;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function addDays(base: Date, days: number): Date {
  return new Date(
    Date.UTC(
      base.getUTCFullYear(),
      base.getUTCMonth(),
      base.getUTCDate() + days,
      12,
      0,
      0,
    ),
  );
}

export function formatLongDate(date: Date): string {
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

function todayUtc(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0),
  );
}

export function getSampleLetter(id: SampleId, now: Date = new Date()): SampleLetter {
  const meta = getSampleMeta(id);
  if (!meta) throw new Error(`Unknown sample letter: ${id}`);
  const letterDate = todayUtc(now);
  const letterDateText = formatLongDate(letterDate);

  if (id === "irs-cp2000") {
    const dueDateText = formatLongDate(addDays(letterDate, 14));
    return {
      ...meta,
      text: [
        "Sample letter for demonstration only. Names, amounts, and dates are examples.",
        "",
        "DEPARTMENT OF THE TREASURY - INTERNAL REVENUE SERVICE",
        "Notice CP2000",
        `Date of this letter: ${letterDateText}`,
        "Notice number: CP2000-2026-004812",
        "Tax year: 2024",
        "",
        "We proposed changes to your 2024 Form 1040 because the income you reported does not match the information we received from your employer or bank.",
        "Proposed additional tax: $1,284.00",
        `Response due date: ${dueDateText}`,
        "You can agree with the changes and pay the amount, or disagree and send the response form with proof.",
        `If we do not hear from you by ${dueDateText}, we may send you a bill with added interest and penalty.`,
        "You may also ask about a payment plan if you cannot pay in full.",
        "For help, call 1-800-829-1040.",
      ].join("\n"),
    };
  }

  if (id === "hospital-bill") {
    const dueDateText = formatLongDate(addDays(letterDate, 18));
    return {
      ...meta,
      text: [
        "Sample letter for demonstration only. Names, amounts, and dates are examples.",
        "",
        "Riverside Community Hospital",
        "Patient billing statement",
        `Statement date: ${letterDateText}`,
        "Account number: 8842-1190",
        "Patient: Maria Sample",
        "",
        "Total charges: $4,600.00",
        "Insurance paid: $3,420.00",
        "Amount due after insurance: $1,180.00",
        "Please check your statement. The duplicate $212.00 lab charge appears twice on this statement.",
        `You can pay the amount due or call the billing office by ${dueDateText} to ask about a payment plan or to dispute the duplicate charge.`,
        `If you do not pay or call by ${dueDateText}, your account may be sent to collections.`,
        "Billing questions: call 1-555-010-2200.",
      ].join("\n"),
    };
  }

  const dueDateText = formatLongDate(addDays(letterDate, 21));
  return {
    ...meta,
    text: [
      "Sample letter for demonstration only. Names, amounts, and dates are examples.",
      "",
      "U.S. Department of Homeland Security",
      "U.S. Citizenship and Immigration Services",
      "Request for Evidence (RFE)",
      `Date of this letter: ${letterDateText}`,
      "Receipt Number: SRC 1234567890",
      "Case type: Family-based petition",
      "",
      "This is a Request for Evidence. It is not a denial of your case.",
      "We need additional documents to decide your application: recent pay stubs, employment verification letter, and 2024 tax return.",
      `You must respond by ${dueDateText}.`,
      `If we do not receive your response by ${dueDateText}, we may deny your case.`,
      "You can check your case status online or call 1-800-375-5283.",
    ].join("\n"),
  };
}

export function getAllSamples(now: Date = new Date()): SampleLetter[] {
  return SAMPLE_META.map((meta) => getSampleLetter(meta.id, now));
}
