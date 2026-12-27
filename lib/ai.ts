import { aiProvider, getGeminiModel, getOpenAIModel } from "./config";
import { analyzeDemo } from "./demo";
import { letterSummarySchema } from "./schemas";
import type { LetterSummary } from "./types";

export const DEMO_IMAGE_MESSAGE =
  "Demo mode cannot read photos yet. Paste the text or try a sample letter. Add an AI provider key to read images.";

export class AnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalysisError";
  }
}

export interface AnalyzeLetterInput {
  text: string;
  image?: { bytes: Uint8Array; mimeType: string } | null;
  language: string;
  whose: string;
  letterType: string;
  fileName?: string;
  forceDemo?: boolean;
}

export interface AnalyzeLetterResult {
  summary: LetterSummary;
  provider: string;
  model: string;
}

const SUMMARY_SCHEMA_TEXT = `{
  "document_type": "string",
  "issuer": "string|null",
  "issuer_contact": {
    "name": "string|null",
    "phone": "string|null",
    "reference_numbers": ["string"]
  },
  "verdict": "string",
  "what_it_means": "string",
  "urgency": "low|medium|high|urgent",
  "urgent_review": true|false,
  "urgent_reason": "string|null",
  "money": {
    "amount_due": "number|null",
    "currency": "string|null",
    "amount_paid": "number|null",
    "amount_disputed": "number|null",
    "notes": "string|null"
  },
  "deadline": {
    "date": "YYYY-MM-DD|null",
    "date_text": "string|null",
    "consequence_if_missed": "string|null"
  },
  "next_steps": ["string", "string", "string"],
  "documents_needed": ["string"],
  "warnings": ["string"],
  "rights_or_options": ["string"],
  "source_quotes": [
    { "field": "string", "quote": "string", "page": "number|null" }
  ],
  "uncertainties": ["string"],
  "confidence": 0.0,
  "language": "string"
}`;

function buildSystemPrompt(input: AnalyzeLetterInput): string {
  const today = new Date().toISOString().slice(0, 10);
  return `You are PlainLetter, a careful document explainer. You help people understand a photo or PDF of an official letter, bill, notice, or form. You are not a lawyer, doctor, accountant, or tax adviser, and you never give legal, medical, tax, or financial advice. You explain what the document says and suggest practical next steps.

Today's date: ${today}
Requested output language: ${input.language}
Family role of the reader: ${input.whose}
Letter type selected by the user: ${input.letterType}

RULES
1. Read the document carefully. If it is blurry, cropped, upside down, or missing pages, list what is missing in "uncertainties" and lower "confidence". Never invent content.
2. Every key fact (amount, date, sender, reference number, required action) must be supported by a short verbatim quote in "source_quotes". Each quote must be copied exactly from the document. If you cannot quote it from the document, set the field to null and add a note. Do not guess.
3. Do not guess deadlines. If the letter gives a date, use it for deadline.date as YYYY-MM-DD. If the letter gives a relative deadline (for example, "within 30 days of the date of this letter"), compute the date from the letter date and show both in deadline.date_text. If the letter date is missing, set deadline.date to null. If no deadline is stated, say so in deadline.date_text and set deadline.consequence_if_missed to null.
4. Use plain language at a 6th to 8th grade reading level. Short sentences. Explain jargon. Keep "verdict" under 35 words, "what_it_means" under 90 words, and each next step under 30 words. Provide 2 to 4 next steps.
5. Never tell the person to ignore a letter. Never promise an outcome. Never use words like guaranteed or risk-free. Never recommend a specific lawyer, company, or paid product. You may mention free official resources such as legal aid, the state attorney general, or the agency that sent the letter.
6. Urgent cases: if the letter involves court, eviction, deportation, a criminal matter, child welfare, a medical emergency, an IRS levy, a utility shutoff, or a deadline within 7 days, set "urgent_review" to true, explain the risk plainly in "urgent_reason", and make the first next step tell the person to contact legal aid or the number on the letter right away.
7. Write "verdict", "what_it_means", "next_steps", "documents_needed", "warnings", "rights_or_options", "deadline.consequence_if_missed", "urgent_reason", and "uncertainties" in the requested output language. Keep "source_quotes" in the original language of the document. Translate carefully; do not add obligations that are not in the letter.
8. This is an explanation, not advice. The app shows this disclaimer separately: "PlainLetter explains documents. It is not legal, medical, or tax advice. Always check the original letter before paying, mailing, or signing anything." Do not embed a promise of an outcome or a claim of human review in any field.
9. "money" uses numbers only, no currency symbols, and null when not stated. "source_quotes" should have 3 to 8 entries covering the key facts. "confidence" is a number from 0.0 to 1.0.
10. Output VALID JSON only, matching the schema below. No markdown fences, no commentary.

SCHEMA
${SUMMARY_SCHEMA_TEXT}`;
}

function buildUserText(input: AnalyzeLetterInput, attempt: number): string {
  const retryNote =
    attempt > 0
      ? "\n\nYour previous answer was not valid JSON for the schema. Return only valid JSON that matches the schema exactly."
      : "";
  if (input.image && !input.text.trim()) {
    return `Read the attached image of a letter and return the summary JSON. The reader asked for this letter to be summarized in ${input.language}.${retryNote}`;
  }
  return `Here is the text of the letter to explain:\n\n${input.text}\n\nReturn only the summary JSON.${retryNote}`;
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    document_type: { type: "STRING" },
    issuer: { type: "STRING", nullable: true },
    issuer_contact: {
      type: "OBJECT",
      properties: {
        name: { type: "STRING", nullable: true },
        phone: { type: "STRING", nullable: true },
        reference_numbers: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["name", "phone", "reference_numbers"],
    },
    verdict: { type: "STRING" },
    what_it_means: { type: "STRING" },
    urgency: { type: "STRING", enum: ["low", "medium", "high", "urgent"] },
    urgent_review: { type: "BOOLEAN" },
    urgent_reason: { type: "STRING", nullable: true },
    money: {
      type: "OBJECT",
      properties: {
        amount_due: { type: "NUMBER", nullable: true },
        currency: { type: "STRING", nullable: true },
        amount_paid: { type: "NUMBER", nullable: true },
        amount_disputed: { type: "NUMBER", nullable: true },
        notes: { type: "STRING", nullable: true },
      },
      required: [
        "amount_due",
        "currency",
        "amount_paid",
        "amount_disputed",
        "notes",
      ],
    },
    deadline: {
      type: "OBJECT",
      properties: {
        date: { type: "STRING", nullable: true },
        date_text: { type: "STRING", nullable: true },
        consequence_if_missed: { type: "STRING", nullable: true },
      },
      required: ["date", "date_text", "consequence_if_missed"],
    },
    next_steps: { type: "ARRAY", items: { type: "STRING" } },
    documents_needed: { type: "ARRAY", items: { type: "STRING" } },
    warnings: { type: "ARRAY", items: { type: "STRING" } },
    rights_or_options: { type: "ARRAY", items: { type: "STRING" } },
    source_quotes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          field: { type: "STRING" },
          quote: { type: "STRING" },
          page: { type: "NUMBER", nullable: true },
        },
        required: ["field", "quote", "page"],
      },
    },
    uncertainties: { type: "ARRAY", items: { type: "STRING" } },
    confidence: { type: "NUMBER" },
    language: { type: "STRING" },
  },
  required: [
    "document_type",
    "issuer",
    "issuer_contact",
    "verdict",
    "what_it_means",
    "urgency",
    "urgent_review",
    "urgent_reason",
    "money",
    "deadline",
    "next_steps",
    "documents_needed",
    "warnings",
    "rights_or_options",
    "source_quotes",
    "uncertainties",
    "confidence",
    "language",
  ],
};

async function callGemini(
  input: AnalyzeLetterInput,
  systemPrompt: string,
  attempt: number,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AnalysisError("The AI provider is not configured.");
  const model = getGeminiModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const parts: Array<Record<string, unknown>> = [
    { text: buildUserText(input, attempt) },
  ];
  if (input.image) {
    parts.push({
      inlineData: {
        mimeType: input.image.mimeType,
        data: Buffer.from(input.image.bytes).toString("base64"),
      },
    });
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
    });
  } catch {
    throw new AnalysisError(
      "The AI provider could not finish reading this letter. Please try again or paste the text instead.",
    );
  }
  if (!response.ok) {
    throw new AnalysisError(
      "The AI provider could not finish reading this letter. Please try again or paste the text instead.",
    );
  }
  try {
    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text || "")
      .join("");
    return text;
  } catch {
    return "";
  }
}

async function callOpenAI(
  input: AnalyzeLetterInput,
  systemPrompt: string,
  attempt: number,
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new AnalysisError("The AI provider is not configured.");
  const model = getOpenAIModel();
  const baseUrl = (
    process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const url = `${baseUrl}/chat/completions`;

  let userContent: string | Array<Record<string, unknown>>;
  if (input.image) {
    userContent = [
      { type: "text", text: buildUserText(input, attempt) },
      {
        type: "image_url",
        image_url: {
          url: `data:${input.image.mimeType};base64,${Buffer.from(
            input.image.bytes,
          ).toString("base64")}`,
        },
      },
    ];
  } else {
    userContent = buildUserText(input, attempt);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    });
  } catch {
    throw new AnalysisError(
      "The AI provider could not finish reading this letter. Please try again or paste the text instead.",
    );
  }
  if (!response.ok) {
    throw new AnalysisError(
      "The AI provider could not finish reading this letter. Please try again or paste the text instead.",
    );
  }
  try {
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content || "";
  } catch {
    return "";
  }
}

function parseSummaryJson(raw: string): unknown | null {
  if (!raw) return null;
  let text = raw.trim();
  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) text = fence[1].trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeForMatch(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/["'`]/g, "")
    .trim();
}

function extractSourceNumbers(source: string): number[] {
  const values: number[] = [];
  for (const match of source.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const parsed = Number.parseFloat(match[0].replace(/,/g, ""));
    if (Number.isFinite(parsed)) values.push(parsed);
  }
  return values;
}

const MONTH_INDEX: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

const MONTH_PATTERN =
  "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";

function makeIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseSingleDate(raw: string): string | null {
  const monthFirst = raw.match(
    new RegExp(`^(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`, "i"),
  );
  if (monthFirst) {
    return makeIsoDate(
      Number(monthFirst[3]),
      MONTH_INDEX[monthFirst[1].toLowerCase()],
      Number(monthFirst[2]),
    );
  }
  const dayFirst = raw.match(
    new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\s+(\\d{4})$`, "i"),
  );
  if (dayFirst) {
    return makeIsoDate(
      Number(dayFirst[3]),
      MONTH_INDEX[dayFirst[2].toLowerCase()],
      Number(dayFirst[1]),
    );
  }
  const slash = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    return makeIsoDate(Number(slash[3]), Number(slash[1]), Number(slash[2]));
  }
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    return makeIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  return null;
}

function addDaysToIso(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map((part) => Number(part));
  const date = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

function supportedDatesFromSource(source: string): Set<string> {
  const supported = new Set<string>();
  const add = (value: string | null) => {
    if (value) supported.add(value);
  };

  for (const match of source.matchAll(
    new RegExp(
      `\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
      "gi",
    ),
  )) {
    add(makeIsoDate(Number(match[3]), MONTH_INDEX[match[1].toLowerCase()], Number(match[2])));
  }
  for (const match of source.matchAll(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\s+(\\d{4})\\b`,
      "gi",
    ),
  )) {
    add(makeIsoDate(Number(match[3]), MONTH_INDEX[match[2].toLowerCase()], Number(match[1])));
  }
  for (const match of source.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    add(makeIsoDate(Number(match[3]), Number(match[1]), Number(match[2])));
  }
  for (const match of source.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    add(makeIsoDate(Number(match[1]), Number(match[2]), Number(match[3])));
  }

  const letterDateRe = new RegExp(
    `(?:date of (?:this )?letter|letter date|statement date|(?:^|\\n)[ \\t]*date)\\s*[:\\-]?\\s*((?:${MONTH_PATTERN})\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}\\/\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}-\\d{2})`,
    "i",
  );
  const letterToken = source.match(letterDateRe)?.[1];
  const letterIso = letterToken ? parseSingleDate(letterToken) : null;
  if (letterIso) {
    for (const match of source.matchAll(
      /\bwithin\s+(\d{1,3})\s+(?:calendar\s+)?days?\b/gi,
    )) {
      const days = Number(match[1]);
      if (Number.isFinite(days)) add(addDaysToIso(letterIso, days));
    }
  }
  return supported;
}

const IGNORE_PATTERN =
  /(?<!not )(?<!never )\b(?:you can ignore|ignore (?:this|the) letter|disregard (?:this|the) (?:letter|notice)|no need to respond)\b/i;
const PROMISE_PATTERN =
  /\b(?:guarantee(?:d|s)?|we promise|promise you|risk-free|100% (?:won|approved|successful))\b/i;

function cleanWording(
  text: string,
  addUncertainty: (message: string) => void,
  addWarning: (message: string) => void,
): string {
  if (!text) return text;
  let next = text;
  if (IGNORE_PATTERN.test(next)) {
    next = next.replace(IGNORE_PATTERN, "do not ignore this letter");
    addWarning("Do not ignore this letter.");
  }
  if (PROMISE_PATTERN.test(next)) {
    const kept = next
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => !PROMISE_PATTERN.test(sentence))
      .join(" ")
      .trim();
    next = kept || "Check the original letter before acting.";
    addUncertainty(
      "A phrase that sounded like a promise was removed from the summary.",
    );
  }
  return next;
}

export function verifySummary(
  summary: LetterSummary,
  sourceText: string,
): LetterSummary {
  const result: LetterSummary = JSON.parse(JSON.stringify(summary)) as LetterSummary;
  const uncertainties = Array.isArray(result.uncertainties)
    ? [...result.uncertainties]
    : [];
  const warnings = Array.isArray(result.warnings) ? [...result.warnings] : [];

  const addUncertainty = (message: string) => {
    if (!uncertainties.includes(message)) uncertainties.push(message);
  };
  const addWarning = (message: string) => {
    if (!warnings.includes(message)) warnings.push(message);
  };

  let hadIssue = false;
  const source = typeof sourceText === "string" ? sourceText.trim() : "";
  const imageMode = source.length === 0;

  result.source_quotes = Array.isArray(result.source_quotes)
    ? result.source_quotes.filter(
        (quote) => quote && typeof quote.quote === "string" && quote.quote.trim().length > 0,
      )
    : [];

  if (imageMode) {
    if (result.source_quotes.length > 0) {
      addUncertainty(
        "Quotes and numbers come from the image and could not be checked against extracted text. Check the original letter.",
      );
    } else {
      addUncertainty(
        "No source quotes were provided. Check the original letter before acting.",
      );
    }
  } else {
    const normalizedSource = normalizeForMatch(source);
    const beforeCount = result.source_quotes.length;
    result.source_quotes = result.source_quotes.filter((quote) => {
      const normalizedQuote = normalizeForMatch(quote.quote);
      if (!normalizedQuote) return false;
      return normalizedSource.includes(normalizedQuote);
    });
    if (result.source_quotes.length !== beforeCount) {
      hadIssue = true;
      addUncertainty(
        "One or more source quotes did not match the letter text and were removed.",
      );
    }
    if (result.source_quotes.length === 0) {
      addUncertainty(
        "No source quotes could be verified against the letter text. Check the original letter before acting.",
      );
    }

    const numbers = extractSourceNumbers(source);
    const amountFields: Array<{
      key: "amount_due" | "amount_paid" | "amount_disputed";
      label: string;
    }> = [
      { key: "amount_due", label: "amount due" },
      { key: "amount_paid", label: "amount paid" },
      { key: "amount_disputed", label: "disputed amount" },
    ];
    for (const field of amountFields) {
      const value = result.money?.[field.key];
      if (value === null || value === undefined) continue;
      if (!numbers.some((candidate) => Math.abs(candidate - value) < 0.005)) {
        result.money[field.key] = null;
        hadIssue = true;
        addUncertainty(
          `The ${field.label} could not be verified in the letter text and was cleared.`,
        );
      }
    }

    if (result.deadline?.date) {
      const supported = supportedDatesFromSource(source);
      if (!supported.has(result.deadline.date)) {
        result.deadline.date = null;
        result.deadline.date_text = null;
        result.deadline.consequence_if_missed = null;
        hadIssue = true;
        addUncertainty(
          "The deadline date could not be confirmed in the letter text and was cleared.",
        );
      }
    }
  }

  if (result.source_quotes.length === 0) {
    addUncertainty(
      "No source quotes were found to check this summary against the letter.",
    );
  }

  let steps = Array.isArray(result.next_steps)
    ? result.next_steps
        .map((step) => (typeof step === "string" ? step.trim() : ""))
        .filter(Boolean)
    : [];
  if (steps.length > 4) steps = steps.slice(0, 4);
  const fallbackSteps = [
    "Read the original letter carefully and check every amount and date.",
    "Contact the sender using the phone number or address on the letter if anything is unclear.",
  ];
  while (steps.length < 2) {
    const nextStep = fallbackSteps[steps.length] ?? fallbackSteps[fallbackSteps.length - 1];
    if (!nextStep) break;
    steps.push(nextStep);
  }
  result.next_steps = steps;

  result.verdict = cleanWording(result.verdict || "", addUncertainty, addWarning);
  result.what_it_means = cleanWording(
    result.what_it_means || "",
    addUncertainty,
    addWarning,
  );
  result.next_steps = result.next_steps
    .map((step) => cleanWording(step, addUncertainty, addWarning))
    .filter(Boolean);
  if (result.next_steps.length < 2) {
    result.next_steps = [...result.next_steps, ...fallbackSteps].slice(0, 2);
  }
  if (result.deadline?.consequence_if_missed) {
    result.deadline.consequence_if_missed = cleanWording(
      result.deadline.consequence_if_missed,
      addUncertainty,
      addWarning,
    );
  }
  result.warnings = warnings
    .map((warning) => cleanWording(warning, addUncertainty, () => undefined))
    .filter(Boolean);
  result.rights_or_options = (Array.isArray(result.rights_or_options)
    ? result.rights_or_options
    : []
  )
    .map((item) => cleanWording(item, addUncertainty, addWarning))
    .filter(Boolean);

  let confidence =
    typeof result.confidence === "number" && Number.isFinite(result.confidence)
      ? result.confidence
      : 0.5;
  confidence = Math.max(0, Math.min(1, confidence));
  if (hadIssue) confidence = Math.max(0.2, confidence - 0.15);
  if (result.source_quotes.length === 0) confidence = Math.min(confidence, 0.5);
  if (imageMode) confidence = Math.max(0.2, confidence - 0.05);
  result.confidence = Number(confidence.toFixed(2));
  result.uncertainties = Array.from(
    new Set(uncertainties.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean)),
  );
  return result;
}

export async function analyzeLetter(
  input: AnalyzeLetterInput,
): Promise<AnalyzeLetterResult> {
  const provider = input.forceDemo ? "demo" : aiProvider();

  if (provider === "demo") {
    if (input.image) {
      throw new AnalysisError(DEMO_IMAGE_MESSAGE);
    }
    const text = (input.text || "").trim();
    if (!text) {
      throw new AnalysisError("Add the text of your letter or upload a file.");
    }
    const demoResult = analyzeDemo({
      text,
      language: input.language,
      whose: input.whose,
      letterType: input.letterType,
      fileName: input.fileName,
    });
    const summary = verifySummary(demoResult.summary, text);
    const parsed = letterSummarySchema.safeParse(summary);
    if (!parsed.success) {
      throw new AnalysisError(
        "We could not prepare a summary for this letter. Please try again or paste the text instead.",
      );
    }
    return {
      summary: parsed.data,
      provider: demoResult.provider,
      model: demoResult.model,
    };
  }

  if (!input.text.trim() && !input.image) {
    throw new AnalysisError("Add the text of your letter or upload a file.");
  }

  const model = provider === "gemini" ? getGeminiModel() : getOpenAIModel();
  const systemPrompt = buildSystemPrompt(input);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let raw = "";
    try {
      raw =
        provider === "gemini"
          ? await callGemini(input, systemPrompt, attempt)
          : await callOpenAI(input, systemPrompt, attempt);
    } catch (error) {
      if (error instanceof AnalysisError) throw error;
      throw new AnalysisError(
        "The AI provider could not finish reading this letter. Please try again or paste the text instead.",
      );
    }

    const json = parseSummaryJson(raw);
    if (json === null) continue;
    const parsed = letterSummarySchema.safeParse(json);
    if (!parsed.success) continue;
    const summary = verifySummary(parsed.data, input.text);
    const checked = letterSummarySchema.safeParse(summary);
    if (!checked.success) continue;
    return { summary: checked.data, provider, model };
  }

  throw new AnalysisError(
    "The AI provider returned a summary we could not use. Please try again or paste the text instead.",
  );
}
