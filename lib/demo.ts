import type { LetterSummary, SourceQuote } from "./types";

export interface DemoAnalysisInput {
  text: string;
  language: string;
  whose: string;
  letterType: string;
  fileName?: string;
}

export interface DemoAnalysisResult {
  summary: LetterSummary;
  provider: string;
  model: string;
}

type Lang = "en" | "es";
type DemoCategory =
  | "irs"
  | "hospital"
  | "eob"
  | "insurance_denial"
  | "medicaid"
  | "uscis"
  | "utility"
  | "debt"
  | "court"
  | "generic";

const MONTHS_EN = [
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

const MONTHS_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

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

interface DateMatch {
  iso: string;
  date: Date;
  raw: string;
  index: number;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function makeIsoDate(year: number, month: number, day: number): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function isoToDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map((part) => Number(part));
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

function todayIso(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(
    now.getUTCDate(),
  )}`;
}

function addDaysIso(iso: string, days: number): string {
  const date = isoToDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate(),
  )}`;
}

function formatIso(iso: string, lang: Lang): string {
  const date = isoToDate(iso);
  if (lang === "es") {
    return `${date.getUTCDate()} de ${MONTHS_ES[date.getUTCMonth()]} de ${date.getUTCFullYear()}`;
  }
  return `${MONTHS_EN[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

function collectDates(text: string): DateMatch[] {
  const matches: DateMatch[] = [];
  const seen = new Set<string>();

  const add = (iso: string | null, raw: string, index: number) => {
    if (!iso) return;
    const key = `${index}:${iso}`;
    if (seen.has(key)) return;
    seen.add(key);
    matches.push({ iso, date: isoToDate(iso), raw, index });
  };

  const reMonthFirst = new RegExp(
    `\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,
    "gi",
  );
  for (const match of text.matchAll(reMonthFirst)) {
    const month = MONTH_INDEX[match[1].toLowerCase()];
    const iso = makeIsoDate(Number(match[3]), month, Number(match[2]));
    add(iso, match[0], match.index ?? 0);
  }

  const reDayFirst = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\s+(\\d{4})\\b`,
    "gi",
  );
  for (const match of text.matchAll(reDayFirst)) {
    const month = MONTH_INDEX[match[2].toLowerCase()];
    const iso = makeIsoDate(Number(match[3]), month, Number(match[1]));
    add(iso, match[0], match.index ?? 0);
  }

  for (const match of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    const iso = makeIsoDate(Number(match[3]), Number(match[1]), Number(match[2]));
    add(iso, match[0], match.index ?? 0);
  }

  for (const match of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const iso = makeIsoDate(Number(match[1]), Number(match[2]), Number(match[3]));
    add(iso, match[0], match.index ?? 0);
  }

  return matches.sort((a, b) => a.index - b.index);
}

function parseTokenDate(token: string): DateMatch | null {
  const found = collectDates(token);
  return found[0] ?? null;
}

interface DollarMatch {
  value: number;
  raw: string;
  full: string;
  index: number;
  end: number;
}

function collectDollars(text: string): DollarMatch[] {
  const matches: DollarMatch[] = [];
  const re = /\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g;
  for (const match of text.matchAll(re)) {
    const value = Number.parseFloat(match[1].replace(/,/g, ""));
    if (!Number.isFinite(value)) continue;
    const index = match.index ?? 0;
    matches.push({
      value,
      raw: match[1],
      full: match[0],
      index,
      end: index + match[0].length,
    });
  }
  return matches;
}

function contextBefore(text: string, index: number, length = 80): string {
  return text.slice(Math.max(0, index - length), index);
}

function contextAround(text: string, match: DollarMatch, radius = 70): string {
  return text.slice(
    Math.max(0, match.index - radius),
    Math.min(text.length, match.end + radius),
  );
}

function moneyText(amount: number): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `$${formatted}`;
}

function classify(input: DemoAnalysisInput): DemoCategory {
  const haystack = `${input.fileName || ""} ${input.text}`.toLowerCase();
  if (
    /\b(uscis|citizenship and immigration|request for evidence|\brfe\b|noid|notice to appear|receipt number)\b/.test(
      haystack,
    )
  ) {
    return "uscis";
  }
  if (
    /\b(irs|internal revenue|cp2000|cp-2000|tax notice|tax bill|proposed additional tax|form 1040)\b/.test(
      haystack,
    )
  ) {
    return "irs";
  }
  if (
    /\b(medicaid|snap|food stamps|benefits|recertification|social services)\b/.test(
      haystack,
    )
  ) {
    return "medicaid";
  }
  if (/\b(explanation of benefits|\beob\b)\b/.test(haystack)) {
    return "eob";
  }
  if (
    /\b(eviction|evict|unlawful detainer|court date|hearing notice|summons|deportation|removal proceedings|city court|district court)\b/.test(
      haystack,
    )
  ) {
    return "court";
  }
  if (
    /\b(hospital|medical bill|patient billing|medical center|clinic|amount due after insurance)\b/.test(
      haystack,
    )
  ) {
    return "hospital";
  }
  if (
    /\b(denied|denial|not covered|not medically necessary|prior authorization)\b/.test(
      haystack,
    ) &&
    /\b(insurance|insurer|claim|health plan|coverage)\b/.test(haystack)
  ) {
    return "insurance_denial";
  }
  if (
    /\b(shut ?off|disconnect|electric|utility|gas company|water bill|power company)\b/.test(
      haystack,
    )
  ) {
    return "utility";
  }
  if (
    /\b(collection|collections|debt collector|creditor|past due|amount owed)\b/.test(
      haystack,
    )
  ) {
    return "debt";
  }
  if (/\b(denial|denied)\b/.test(haystack) && /\b(claim|benefit|coverage)\b/.test(haystack)) {
    return "insurance_denial";
  }
  const typeHint = (input.letterType || "").toLowerCase();
  if (/tax/.test(typeHint)) return "irs";
  if (/medical|eob/.test(typeHint)) return "hospital";
  if (/insurance denial/.test(typeHint)) return "insurance_denial";
  if (/medicaid|benefits/.test(typeHint)) return "medicaid";
  if (/immigration/.test(typeHint)) return "uscis";
  if (/utility|rent|debt/.test(typeHint)) return "debt";
  return "generic";
}

function extractIssuer(category: DemoCategory, text: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^sample letter/i.test(line));

  const findLine = (pattern: RegExp): string | null => {
    const found = lines.find((line) => pattern.test(line));
    return found ? found.slice(0, 100) : null;
  };

  if (category === "irs") {
    if (/\b(franchise tax board|state department of revenue|state tax)\b/i.test(text)) {
      return findLine(/\b(franchise tax board|department of revenue|tax)\b/i) ?? "State tax agency";
    }
    return "Internal Revenue Service (IRS)";
  }
  if (category === "uscis") {
    return "U.S. Citizenship and Immigration Services (USCIS)";
  }
  if (category === "hospital") {
    return (
      findLine(/\b(hospital|medical center|health system|clinic)\b/i) ??
      "Hospital billing office"
    );
  }
  if (category === "eob" || category === "insurance_denial") {
    return (
      findLine(/\b(insurance|health plan|blue cross|blue shield|aetna|cigna|unitedhealthcare|kaiser|medicare|medicaid)\b/i) ??
      null
    );
  }
  if (category === "medicaid") {
    return (
      findLine(/\b(medicaid|health care|social services|human services|benefits)\b/i) ??
      "Medicaid or benefits office"
    );
  }
  if (category === "utility") {
    return (
      findLine(/\b(electric|utility|gas company|water|power|energy)\b/i) ??
      "Utility company"
    );
  }
  if (category === "debt") {
    return (
      findLine(/\b(collection|collections|credit|recovery|receivables)\b/i) ??
      "Debt collection agency"
    );
  }
  if (category === "court") {
    return (
      findLine(/\b(court|county|district|housing)\b/i) ?? null
    );
  }
  return null;
}

function extractReferences(text: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.length > 140) continue;
    let value: string | null = null;
    const labeled = line.match(
      /\b(?:notice|reference|ref|account|receipt|case|invoice|claim|statement|patient)\s*(?:number|no\.?|#|id)?\s*[:#]\s*(.+)$/i,
    );
    if (labeled && labeled[1]) {
      value = labeled[1].trim();
    } else {
      const spaced = line.match(
        /\b(?:notice|reference|account|receipt|case|invoice|claim)\s+(?:no\.?|number)\s+([A-Z0-9][A-Z0-9 -]{3,30})/i,
      );
      if (spaced && spaced[1]) value = spaced[1].trim();
    }
    if (!value) continue;
    if (!/[0-9]/.test(value)) continue;
    if (value.length > 50) value = value.slice(0, 50);
    if (value.toLowerCase().startsWith("date")) continue;
    if (!seen.has(value)) {
      seen.add(value);
      refs.push(value);
    }
    if (refs.length >= 4) break;
  }
  return refs;
}

function extractPhone(text: string): string | null {
  const match = text.match(
    /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/,
  );
  return match ? match[0].trim() : null;
}

function extractDocumentsList(text: string): string[] | null {
  const match = text.match(
    /(?:documents?|need|send|provide|include)[^.\n:]{0,100}:\s*([^.\n]+)/i,
  );
  if (!match || !match[1]) return null;
  const items = match[1]
    .split(/\s*,\s*|\s+and\s+|;\s*/i)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2 && item.length <= 80);
  return items.length > 0 ? items.slice(0, 6) : null;
}

function localizeDocItem(item: string, lang: Lang): string {
  if (lang !== "es") return item;
  const lower = item.toLowerCase();
  if (/pay stub/.test(lower)) return "talones de pago recientes";
  if (/employment verification/.test(lower)) return "carta de verificación de empleo";
  if (/tax return/.test(lower)) {
    const year = lower.match(/20\d{2}/);
    return `declaración de impuestos${year ? ` de ${year[0]}` : ""}`;
  }
  if (/w-?2/.test(lower)) return "formulario W-2";
  if (/1099/.test(lower)) return "formulario 1099";
  if (/bank statement/.test(lower)) return "estados de cuenta bancarios";
  if (/proof of income/.test(lower)) return "comprobante de ingresos";
  if (/lease/.test(lower)) return "contrato de alquiler";
  if (/receipt/.test(lower)) return "recibos";
  if (/invoice/.test(lower)) return "factura";
  if (/identification|\bid\b/.test(lower)) return "identificación";
  return item;
}

function documentTypeFor(category: DemoCategory, lang: Lang, text: string): string {
  const rfe = /\b(request for evidence|\brfe\b)\b/i.test(text);
  const cp2000 = /\bcp2000\b/i.test(text);
  if (lang === "es") {
    switch (category) {
      case "irs":
        return cp2000 ? "Aviso CP2000 del IRS" : "Aviso de impuestos del IRS";
      case "hospital":
        return "Factura del hospital";
      case "eob":
        return "Explicación de beneficios (EOB)";
      case "insurance_denial":
        return "Aviso de denegación del seguro";
      case "medicaid":
        return "Aviso de Medicaid o beneficios";
      case "uscis":
        return rfe ? "Solicitud de evidencia del USCIS (RFE)" : "Aviso del USCIS";
      case "utility":
        return "Aviso de servicios públicos";
      case "debt":
        return "Aviso de cobro de deudas";
      case "court":
        return "Aviso judicial o de desalojo";
      default:
        return "Aviso oficial";
    }
  }
  switch (category) {
    case "irs":
      return cp2000 ? "IRS CP2000 notice" : "IRS tax notice";
    case "hospital":
      return "Hospital bill";
    case "eob":
      return "Explanation of Benefits (EOB)";
    case "insurance_denial":
      return "Insurance denial notice";
    case "medicaid":
      return "Medicaid or benefits notice";
    case "uscis":
      return rfe ? "USCIS Request for Evidence" : "USCIS notice";
    case "utility":
      return "Utility notice";
    case "debt":
      return "Debt collection notice";
    case "court":
      return "Court or eviction notice";
    default:
      return "Official notice";
  }
}

interface QuoteCandidate {
  field: string;
  quote: string;
}

interface Sentence {
  text: string;
  index: number;
}

function splitSentences(text: string): Sentence[] {
  const sentences: Sentence[] = [];
  for (const lineMatch of text.matchAll(/[^\n]+/g)) {
    const line = lineMatch[0];
    const base = lineMatch.index ?? 0;
    let start = 0;
    const boundary = /(?<=[.!?])\s+/g;
    let match: RegExpExecArray | null;
    while ((match = boundary.exec(line)) !== null) {
      const segment = line.slice(start, match.index);
      if (segment.trim()) {
        const leading = segment.length - segment.trimStart().length;
        sentences.push({ text: segment.trim(), index: base + start + leading });
      }
      start = match.index + match[0].length;
    }
    const tail = line.slice(start);
    if (tail.trim()) {
      const leading = tail.length - tail.trimStart().length;
      sentences.push({ text: tail.trim(), index: base + start + leading });
    }
  }
  return sentences;
}

function normalizeLoose(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function pickQuote(
  sentences: Sentence[],
  predicate: (sentence: Sentence) => boolean,
  field: string,
  used: Set<string>,
): QuoteCandidate | null {
  for (const sentence of sentences) {
    if (!predicate(sentence)) continue;
    let quote = sentence.text;
    if (quote.length > 320) quote = quote.slice(0, 320).trim();
    if (quote.length < 3) continue;
    const key = normalizeLoose(quote);
    if (used.has(key)) continue;
    used.add(key);
    return { field, quote };
  }
  return null;
}

function buildQuotes(
  input: DemoAnalysisInput,
  category: DemoCategory,
  amountDue: DollarMatch | null,
  amountPaid: DollarMatch | null,
  amountDisputed: DollarMatch | null,
  deadlineRaw: string | null,
  letterDateRaw: string | null,
  referenceNumbers: string[],
  relativePhrase: string | null,
): SourceQuote[] {
  const sentences = splitSentences(input.text);
  const used = new Set<string>();
  const picked: QuoteCandidate[] = [];

  const add = (candidate: QuoteCandidate | null) => {
    if (candidate) picked.push(candidate);
  };

  if (amountDue) {
    add(
      pickQuote(
        sentences,
        (s) =>
          s.text.includes(amountDue.full) ||
          /\b(amount due|total due|balance due|proposed additional tax|additional tax|amount owed)\b/i.test(
            s.text,
          ),
        "amount_due",
        used,
      ),
    );
  }

  if (amountDisputed) {
    add(
      pickQuote(
        sentences,
        (s) =>
          (s.text.includes(amountDisputed.full) ||
            s.text.includes(amountDisputed.raw)) &&
          /\b(disput|duplicate|wrong|incorrect|overcharge)\b/i.test(s.text),
        "money.amount_disputed",
        used,
      ),
    );
  }

  if (amountPaid) {
    add(
      pickQuote(
        sentences,
        (s) => s.text.includes(amountPaid.full) && /\b(paid|insurance|payment)\b/i.test(s.text),
        "money.amount_paid",
        used,
      ),
    );
  }

  if (deadlineRaw) {
    add(
      pickQuote(
        sentences,
        (s) =>
          s.text.includes(deadlineRaw) &&
          /\b(due|respond|reply|pay|before|by|deadline)\b/i.test(s.text),
        "deadline.date",
        used,
      ),
    );
  }

  if (relativePhrase) {
    add(
      pickQuote(
        sentences,
        (s) => normalizeLoose(s.text).includes(normalizeLoose(relativePhrase)),
        "deadline.date",
        used,
      ),
    );
  }

  if (letterDateRaw) {
    add(
      pickQuote(
        sentences,
        (s) =>
          s.text.includes(letterDateRaw) &&
          /\b(date of (?:this )?letter|letter date|statement date|^date\b)/i.test(s.text),
        "letter_date",
        used,
      ),
    );
  }

  add(
    pickQuote(
      sentences,
      (s) =>
        /\b(if (?:we|you) do not|if you (?:miss|fail)|may send you a bill|may deny|sent to collections|may be shut off|may be evicted|penalty|interest)\b/i.test(
          s.text,
        ),
      "deadline.consequence_if_missed",
      used,
    ),
  );

  if (referenceNumbers.length > 0) {
    const ref = referenceNumbers[0];
    add(
      pickQuote(
        sentences,
        (s) => s.text.includes(ref) || /\b(notice number|account number|receipt number|reference)\b/i.test(s.text),
        "issuer_contact.reference_numbers",
        used,
      ),
    );
  }

  const categoryPatterns: Record<DemoCategory, RegExp> = {
    irs: /\b(notice cp2000|internal revenue service|proposed changes to your|cp2000)\b/i,
    hospital: /\b(hospital|patient billing|billing statement|amount due after insurance)\b/i,
    eob: /\b(explanation of benefits|eob|claim)\b/i,
    insurance_denial: /\b(denied|denial|not covered|not medically necessary|will not cover)\b/i,
    medicaid: /\b(medicaid|benefits|recertification|snap)\b/i,
    uscis: /\b(request for evidence|not a denial|citizenship and immigration|uscis)\b/i,
    utility: /\b(shut ?off|disconnect|utility|electric|gas|water)\b/i,
    debt: /\b(collection|debt|amount owed|creditor)\b/i,
    court: /\b(court|eviction|evict|hearing|unlawful detainer)\b/i,
    generic: /\b(notice|letter|account|payment|account due)\b/i,
  };
  add(
    pickQuote(
      sentences,
      (s) => categoryPatterns[category].test(s.text),
      "document_type",
      used,
    ),
  );

  const issuer = extractIssuer(category, input.text);
  if (issuer) {
    const issuerKey = normalizeLoose(issuer);
    add(
      pickQuote(
        sentences,
        (s) => normalizeLoose(s.text).includes(issuerKey) || issuerKey.includes(normalizeLoose(s.text)),
        "issuer",
        used,
      ),
    );
  }

  if (picked.length < 3) {
    for (const sentence of sentences) {
      if (picked.length >= 4) break;
      if (sentence.text.length < 12) continue;
      if (/^sample letter for demonstration/i.test(sentence.text)) continue;
      const key = normalizeLoose(sentence.text);
      if (used.has(key)) continue;
      used.add(key);
      let quote = sentence.text;
      if (quote.length > 320) quote = quote.slice(0, 320).trim();
      picked.push({ field: "letter_text", quote });
    }
  }

  if (picked.length === 0 && input.text.trim()) {
    const fallback = input.text.trim().slice(0, 200);
    picked.push({ field: "letter_text", quote: fallback });
  }

  return picked.slice(0, 8).map((candidate) => ({
    field: candidate.field,
    quote: candidate.quote,
    page: null,
  }));
}

const URGENT_PATTERN =
  /\b(court|eviction|evict(?:ed)?|unlawful detainer|summons|hearing notice|deportation|removal proceedings|removal order|criminal charges?|arraignment|child welfare|child protective|levy|garnishment|wage garnishment|shut ?off|disconnect(?:ion)? notice|termination of service|foreclosure)\b/i;

function byDatePhrase(lang: Lang, dueDisplay: string | null): string {
  if (lang === "es") {
    return dueDisplay ? `antes del ${dueDisplay}` : "lo antes posible";
  }
  return dueDisplay ? `by ${dueDisplay}` : "as soon as you can";
}

function buildVerdict(
  category: DemoCategory,
  lang: Lang,
  text: string,
  amountDue: number | null,
  amountDisputed: number | null,
  dueDisplay: string | null,
  shutoff: boolean,
): string {
  const amount = amountDue !== null ? moneyText(amountDue) : null;
  const disputed = amountDisputed !== null ? moneyText(amountDisputed) : null;
  const rfe = /\b(request for evidence|\brfe\b)\b/i.test(text);

  if (lang === "es") {
    switch (category) {
      case "irs":
        if (amount && dueDisplay)
          return `Este es un aviso del IRS que propone ${amount} en impuestos adicionales. Pide una respuesta o un pago antes del ${dueDisplay}.`;
        if (amount)
          return `Este es un aviso del IRS que propone ${amount} en impuestos adicionales. Lea la carta y revise las instrucciones de respuesta.`;
        if (dueDisplay)
          return `Este es un aviso del IRS sobre un cambio en su declaración. Pide una respuesta antes del ${dueDisplay}.`;
        return "Este es un aviso del IRS sobre su cuenta de impuestos. Léalo con cuidado y revise qué pide.";
      case "hospital":
        if (amount && dueDisplay) {
          const extra = disputed
            ? ` También muestra un cargo de ${disputed} que puede estar duplicado.`
            : "";
          return `Esta es una factura del hospital por ${amount} después del seguro. Le pide pagar o llamar a facturación antes del ${dueDisplay}.${extra}`;
        }
        return "Esta es una factura del hospital. Revise el monto y la fecha límite en la carta.";
      case "eob":
        return "Esta es una Explicación de beneficios de su seguro. Muestra cómo se procesó un reclamo. No es una factura.";
      case "insurance_denial":
        return dueDisplay
          ? `Este es un aviso de denegación del seguro. Su seguro dice que no cubrirá el cuidado o el reclamo descrito. La carta da una fecha límite: ${dueDisplay}.`
          : "Este es un aviso de denegación del seguro. Su seguro dice que no cubrirá el cuidado o el reclamo descrito. Revise cómo apelar.";
      case "medicaid":
        return dueDisplay
          ? `Este es un aviso de Medicaid o de beneficios. Le pide hacer algo o enviar información antes del ${dueDisplay}.`
          : "Este es un aviso de Medicaid o de beneficios. Le pide hacer algo o enviar información.";
      case "uscis":
        if (rfe) {
          return dueDisplay
            ? `Esta es una Solicitud de evidencia (RFE) del USCIS. No es una negación, pero debe enviar los documentos que faltan antes del ${dueDisplay}.`
            : "Esta es una Solicitud de evidencia (RFE) del USCIS. No es una negación, pero debe enviar los documentos que faltan.";
        }
        return dueDisplay
          ? `Este es un aviso del USCIS sobre su caso. Revíselo y responda antes del ${dueDisplay}.`
          : "Este es un aviso del USCIS sobre su caso. Léalo con cuidado y revise qué pide.";
      case "utility":
        if (shutoff) {
          return dueDisplay
            ? `Este es un aviso de servicios públicos. Dice que su servicio puede ser cortado. Actúe antes del ${dueDisplay}.`
            : "Este es un aviso de servicios públicos. Dice que su servicio puede ser cortado.";
        }
        return dueDisplay
          ? `Este es un aviso de servicios públicos sobre su cuenta. Pide pago o acción antes del ${dueDisplay}.`
          : "Este es un aviso de servicios públicos sobre su cuenta. Revise qué pide.";
      case "debt":
        if (amount && dueDisplay)
          return `Este es un aviso de cobro de deudas que pide ${amount}. Le pide pagar o responder antes del ${dueDisplay}.`;
        if (amount)
          return `Este es un aviso de cobro de deudas que pide ${amount}. Verifique si la deuda es suya antes de pagar.`;
        return "Este es un aviso de cobro de deudas. Verifique si la deuda es suya antes de pagar.";
      case "court":
        return dueDisplay
          ? `Este es un aviso judicial o de desalojo. Es posible que deba presentarse o responder antes del ${dueDisplay}. Busque ayuda legal de inmediato.`
          : "Este es un aviso judicial o de desalojo. Es posible que deba presentarse o responder. Busque ayuda legal de inmediato.";
      default:
        return dueDisplay
          ? `Este es un aviso que requiere su atención. Pide una respuesta antes del ${dueDisplay}.`
          : "Este es un aviso que requiere su atención. Léalo con cuidado para ver qué pide.";
    }
  }

  switch (category) {
    case "irs":
      if (amount && dueDisplay)
        return `This is an IRS notice proposing ${amount} in extra tax. It asks for a reply or payment by ${dueDisplay}.`;
      if (amount)
        return `This is an IRS notice proposing ${amount} in extra tax. Read it carefully and check the response instructions.`;
      if (dueDisplay)
        return `This is an IRS notice about a change to your tax return. It asks for a reply by ${dueDisplay}.`;
      return "This is an IRS notice about your tax account. Read it carefully and check what it asks for.";
    case "hospital":
      if (amount && dueDisplay) {
        const extra = disputed
          ? ` It also lists a ${disputed} charge that may be a duplicate.`
          : "";
        return `This is a hospital bill for ${amount} after insurance. It asks you to pay or call the billing office by ${dueDisplay}.${extra}`;
      }
      return "This is a hospital bill. Check the amount and the deadline in the letter.";
    case "eob":
      return "This is an Explanation of Benefits from your insurer. It shows how a claim was processed. It is not a bill.";
    case "insurance_denial":
      return dueDisplay
        ? `This is an insurance denial notice. Your insurer says it will not cover the care or claim described. The letter gives a deadline of ${dueDisplay}.`
        : "This is an insurance denial notice. Your insurer says it will not cover the care or claim described. Check how to appeal.";
    case "medicaid":
      return dueDisplay
        ? `This is a Medicaid or benefits notice. It asks you to act or send information by ${dueDisplay}.`
        : "This is a Medicaid or benefits notice. It asks you to act or send information.";
    case "uscis":
      if (rfe) {
        return dueDisplay
          ? `This is a USCIS Request for Evidence. It is not a denial, but you must send the missing documents by ${dueDisplay}.`
          : "This is a USCIS Request for Evidence. It is not a denial, but you must send the missing documents.";
      }
      return dueDisplay
        ? `This is a USCIS notice about your case. Read it carefully and respond by ${dueDisplay}.`
        : "This is a USCIS notice about your case. Read it carefully and check what it asks for.";
    case "utility":
      if (shutoff) {
        return dueDisplay
          ? `This is a utility notice about your account. It says your service may be shut off. Act by ${dueDisplay}.`
          : "This is a utility notice about your account. It says your service may be shut off.";
      }
      return dueDisplay
        ? `This is a utility notice about your account. It asks for payment or action by ${dueDisplay}.`
        : "This is a utility notice about your account. Check what it asks for.";
    case "debt":
      if (amount && dueDisplay)
        return `This is a debt collection notice asking for ${amount}. It asks you to pay or respond by ${dueDisplay}.`;
      if (amount)
        return `This is a debt collection notice asking for ${amount}. Check that the debt is yours before paying.`;
      return "This is a debt collection notice. Check that the debt is yours before paying.";
    case "court":
      return dueDisplay
        ? `This is a court or eviction notice. You may need to appear or respond by ${dueDisplay}. Get legal help right away.`
        : "This is a court or eviction notice. You may need to appear or respond. Get legal help right away.";
    default:
      return dueDisplay
        ? `This is an official notice that asks for your attention. It asks for a response by ${dueDisplay}.`
        : "This is an official notice that asks for your attention. Read it carefully to see what it asks for.";
  }
}

function buildWhatItMeans(
  category: DemoCategory,
  lang: Lang,
  amountDisputed: number | null,
): string {
  const disputed = amountDisputed !== null ? moneyText(amountDisputed) : null;
  if (lang === "es") {
    switch (category) {
      case "irs":
        return "El IRS comparó su declaración de impuestos con información de un empleador o banco. Dice que los ingresos no coinciden y propone un monto adicional. Puede estar de acuerdo y pagar, o no estar de acuerdo y enviar pruebas.";
      case "hospital":
        return disputed
          ? `Esta factura es por atención que ya recibió. El seguro ya pagó parte de los cargos. Revise cada cargo antes de pagar, sobre todo el cargo de ${disputed} que aparece como posible duplicado.`
          : "Esta factura es por atención que ya recibió. El seguro ya pagó parte de los cargos. Revise cada cargo antes de pagar, sobre todo si algo aparece dos veces.";
      case "eob":
        return "Una Explicación de beneficios explica lo que pagó su seguro y lo que dice que usted podría deber. Los montos pueden ser distintos de la factura del proveedor, así que compare los dos documentos.";
      case "insurance_denial":
        return "Su seguro dice que no pagará por la atención o el reclamo de la carta. La carta debe explicar el motivo y cómo apelar. Revise la fecha límite antes de hacer algo.";
      case "medicaid":
        return "Esta carta trata sobre sus beneficios o su solicitud. Puede pedirle documentos o una renovación. Si no responde, sus beneficios podrían retrasarse o terminar.";
      case "uscis":
        return "El USCIS pide más información antes de decidir su caso. No es una negación. Si los documentos que faltan no llegan antes de la fecha límite, el USCIS podría negar el caso.";
      case "utility":
        return "Este aviso trata sobre su cuenta de servicios públicos. Puede pedirle un pago u otro paso para mantener su servicio. Llame al número de la carta si necesita un plan de pagos.";
      case "debt":
        return "Un cobrador dice que usted debe dinero. La carta puede no probar que la deuda es suya. Pida prueba por escrito y revise el monto y las fechas antes de pagar o dar información personal.";
      case "court":
        return "Este es un aviso legal sobre un caso de corte o un desalojo. Las fechas y las instrucciones de la carta son importantes. Si falta a una cita de la corte, podría perder el caso automáticamente.";
      default:
        return "Lea toda la carta para ver quién la envió y qué pide. La fecha límite y cualquier monto debido son los datos más importantes que debe revisar en la carta original.";
    }
  }
  switch (category) {
    case "irs":
      return "The IRS compared your tax return with information from an employer or bank. It says the income does not match and proposes an extra amount. You can agree and pay, or disagree and send proof.";
    case "hospital":
      return disputed
        ? `This bill is for care you already received. Insurance has already paid part of the charges. Check every charge before you pay, especially the ${disputed} charge that may be a duplicate.`
        : "This bill is for care you already received. Insurance has already paid part of the charges. Check every charge before you pay, especially if something appears twice.";
    case "eob":
      return "An EOB explains what your insurer paid and what it says you may owe. The amounts on an EOB can differ from the provider bill, so compare the two papers.";
    case "insurance_denial":
      return "Your insurer says it will not pay for the care or claim in the letter. The letter should explain the reason and how to appeal. Check the deadline before doing anything else.";
    case "medicaid":
      return "This letter is about your benefits or your application. It may ask for papers or a renewal. If you do not answer, your benefits could be delayed or stopped.";
    case "uscis":
      return "USCIS is asking for more information before it decides your case. It is not a denial. If the missing documents do not arrive by the deadline, USCIS may deny the case.";
    case "utility":
      return "This notice is about your utility account. It may ask for payment or another step to keep your service on. Call the number on the letter if you need a payment plan.";
    case "debt":
      return "A collector says you owe money. The letter may not prove the debt is yours. Ask for written proof and check the amount and dates before you pay or share personal information.";
    case "court":
      return "This is a legal notice about a court case or eviction. The dates and instructions in the letter matter. If you miss a court date, you could lose the case automatically.";
    default:
      return "Read the whole letter to see who sent it and what it asks for. The deadline and any amount due are the most important facts to check against the original.";
  }
}

function buildConsequence(category: DemoCategory, lang: Lang): string {
  if (lang === "es") {
    switch (category) {
      case "irs":
        return "El IRS podría enviar una factura con intereses y multas adicionales.";
      case "hospital":
        return "La cuenta podría enviarse a cobranzas o podría perder la oportunidad de disputar un cargo.";
      case "eob":
        return "Si no revisa el EOB, podría pagar más de lo que debe.";
      case "insurance_denial":
        return "Podría perder la oportunidad de apelar la decisión.";
      case "medicaid":
        return "Sus beneficios podrían retrasarse, reducirse o terminar.";
      case "uscis":
        return "El USCIS podría negar su caso si no recibe su respuesta a tiempo.";
      case "utility":
        return "Su servicio podría ser cortado.";
      case "debt":
        return "El cobrador podría seguir comunicándose con usted o tomar otras medidas.";
      case "court":
        return "Podría perder el caso o ser desalojado si no cumple con la fecha.";
      default:
        return "Podría perder la oportunidad de responder o resolver el problema.";
    }
  }
  switch (category) {
    case "irs":
      return "The IRS may send a bill with added interest and penalty.";
    case "hospital":
      return "The bill may be sent to collections, or you may lose the chance to dispute a charge.";
    case "eob":
      return "If you do not check the EOB, you may pay more than you owe.";
    case "insurance_denial":
      return "You may lose the chance to appeal the decision.";
    case "medicaid":
      return "Your benefits could be delayed, reduced, or stopped.";
    case "uscis":
      return "USCIS may deny your case if it does not receive your response on time.";
    case "utility":
      return "Your service may be shut off.";
    case "debt":
      return "The collector may keep contacting you or take further action.";
    case "court":
      return "You could lose your case or be evicted if you miss the date.";
    default:
      return "You may lose the chance to respond or fix the problem.";
  }
}

function buildNextSteps(
  category: DemoCategory,
  lang: Lang,
  amountDue: number | null,
  amountDisputed: number | null,
  dueDisplay: string | null,
  documentList: string[] | null,
): string[] {
  const by = byDatePhrase(lang, dueDisplay);
  const amount = amountDue !== null ? moneyText(amountDue) : null;
  const disputed = amountDisputed !== null ? moneyText(amountDisputed) : null;

  if (lang === "es") {
    switch (category) {
      case "irs":
        return [
          "Compare este aviso con su declaración de impuestos y el W-2 o 1099 correspondiente.",
          amount
            ? `Si los números son correctos, pague ${amount} ${by} o pregunte al IRS por un plan de pagos.`
            : `Si los números son correctos, siga las instrucciones de pago de la carta ${by}.`,
          `Si están mal, envíe el formulario de respuesta con pruebas ${by} y guarde una copia.`,
        ];
      case "hospital":
        return [
          disputed
            ? `Revise la factura y compare el cargo de ${disputed} que parece duplicado con su estado de cuenta del seguro.`
            : "Revise la factura y compare cada cargo con su estado de cuenta del seguro.",
          `Llame a la oficina de facturación del hospital para preguntar por un plan de pagos o para disputar un cargo ${by}.`,
          `Pague o envíe su respuesta ${by} y guarde una copia de todo.`,
        ];
      case "eob":
        return [
          "Compare esta Explicación de beneficios con la factura de su proveedor.",
          "Revise los montos y los códigos de motivo del documento.",
          "Llame a su seguro o proveedor si algo no coincide.",
        ];
      case "insurance_denial":
        return [
          "Lea la carta de denegación y busque el motivo que da.",
          "Revise la fecha límite y las instrucciones para apelar.",
          `Envíe una apelación o pida ayuda a su proveedor ${by}.`,
        ];
      case "medicaid":
        return [
          "Lea el aviso para ver qué pide y cuál es la fecha límite.",
          "Reúna los documentos que pide y envíelos cuanto antes.",
          "Llame al número de la carta si necesita ayuda o no está de acuerdo con la decisión.",
        ];
      case "uscis":
        return [
          "Lea el aviso y haga una lista de todos los documentos que pide.",
          documentList && documentList.length > 0
            ? `Reúna estos documentos: ${documentList.join(", ")}.`
            : "Reúna los documentos que faltan y pida ayuda si algo no está claro.",
          `Envíe los documentos ${by} y guarde una copia de todo lo que envíe.`,
        ];
      case "utility":
        return [
          "Llame a la compañía de servicios usando el número del aviso.",
          "Pregunte por un plan de pagos o qué debe hacer para mantener su servicio.",
          `Pague o envíe su respuesta ${by} y guarde una copia.`,
        ];
      case "debt":
        return [
          "No envíe dinero todavía. Primero pida al cobrador prueba por escrito de la deuda.",
          "Revise el monto y las fechas con sus propios documentos.",
          `Envíe su respuesta o disputa por escrito ${by} y guarde una copia.`,
        ];
      case "court":
        return [
          "Llame a ayuda legal o a un abogado de inmediato.",
          "Lea el aviso para ver la fecha, el lugar y lo que debe hacer.",
          `No falte a la cita de la corte. Vaya a la audiencia o envíe su respuesta ${by}.`,
        ];
      default:
        return [
          "Lea la carta original y revise quién la envió, el monto y la fecha límite.",
          "Reúna los documentos que pide la carta y guarde copias.",
          `Envíe su respuesta o pago ${by} y guarde prueba de lo que envió.`,
        ];
    }
  }

  switch (category) {
    case "irs":
      return [
        "Compare this notice with your tax return and the matching W-2 or 1099.",
        amount
          ? `If the numbers are right, pay ${amount} ${by} or ask the IRS about a payment plan.`
          : `If the numbers are right, follow the payment instructions in the notice ${by}.`,
        `If they are wrong, send the response form with proof ${by} and keep a copy.`,
      ];
    case "hospital":
      return [
        disputed
          ? `Check the bill and compare the ${disputed} charge that looks like a duplicate with your insurance statement.`
          : "Check the bill and compare each charge with your insurance statement.",
        `Call the hospital billing office to ask about a payment plan or to dispute a charge ${by}.`,
        `Pay or send your response ${by} and keep a copy of everything.`,
      ];
    case "eob":
      return [
        "Compare this Explanation of Benefits with the bill from your provider.",
        "Check the amounts and the reason codes on the EOB.",
        "Call your insurer or provider if something does not match.",
      ];
    case "insurance_denial":
      return [
        "Read the denial letter and find the reason it gives.",
        "Check the deadline and the appeal instructions in the letter.",
        `Send an appeal or ask your provider for help ${by}.`,
      ];
    case "medicaid":
      return [
        "Read the notice to see what it asks for and the deadline.",
        "Gather the papers it asks for and send them as soon as you can.",
        "Call the number on the letter if you need help or disagree with the decision.",
      ];
    case "uscis":
      return [
        "Read the notice and make a list of every document it asks for.",
        documentList && documentList.length > 0
          ? `Gather these documents: ${documentList.join(", ")}.`
          : "Gather the missing documents and ask for help if something is unclear.",
        `Send the documents ${by} and keep a copy of everything you send.`,
      ];
    case "utility":
      return [
        "Call the utility company using the number on the notice.",
        "Ask about a payment plan or what you need to do to keep your service on.",
        `Pay or send your response ${by} and keep a copy.`,
      ];
    case "debt":
      return [
        "Do not send money yet. First ask the collector to send written proof of the debt.",
        "Check the amount and the dates against your own records.",
        `Send your reply or dispute in writing ${by} and keep a copy.`,
      ];
    case "court":
      return [
        "Contact legal aid or a lawyer right away.",
        "Read the notice for your hearing date, place, and what you must do.",
        `Do not miss the court date. Go to the hearing or send your response ${by}.`,
      ];
    default:
      return [
        "Read the original letter and check the sender, amount, and deadline.",
        "Gather the papers the letter asks for and keep copies.",
        `Send your response or payment ${by} and keep proof of what you sent.`,
      ];
  }
}

function buildDocumentsNeeded(
  category: DemoCategory,
  lang: Lang,
  extracted: string[] | null,
): string[] {
  if (extracted && extracted.length > 0) {
    return extracted.map((item) => localizeDocItem(item, lang));
  }
  if (lang === "es") {
    switch (category) {
      case "irs":
        return [
          "Su declaración de impuestos del año que aparece en el aviso",
          "El formulario W-2 o 1099 que coincide con el aviso",
          "Cualquier prueba que envíe con el formulario de respuesta",
        ];
      case "hospital":
        return [
          "La factura detallada del hospital",
          "Su estado de cuenta del seguro o EOB",
          "Recibos de pagos que ya haya hecho",
        ];
      case "eob":
        return ["La factura original del proveedor", "El resumen de su plan de seguro"];
      case "insurance_denial":
        return [
          "La carta de denegación",
          "El formulario o las instrucciones de apelación de su seguro",
          "Cualquier prueba médica que su proveedor pueda compartir",
        ];
      case "medicaid":
        return [
          "El aviso de la oficina de beneficios",
          "Prueba de ingresos o dirección si la carta la pide",
          "Cualquier formulario incluido con el aviso",
        ];
      case "uscis":
        return [
          "Los documentos que pide el aviso",
          "Una copia del aviso",
          "Prueba de cualquier cambio si cambió su dirección o empleo",
        ];
      case "utility":
        return ["La factura o el aviso de corte", "Cualquier recibo de pago que tenga"];
      case "debt":
        return ["Cartas o registros sobre la deuda", "Prueba de pagos que ya haya hecho"];
      case "court":
        return [
          "El aviso de la corte o de desalojo",
          "Su contrato de alquiler y recibos de pago",
          "Cualquier documento que pida la corte",
        ];
      default:
        return ["La carta original", "Cualquier documento o recibo relacionado"];
    }
  }
  switch (category) {
    case "irs":
      return [
        "Your tax return for the year shown on the notice",
        "The W-2 or 1099 form that matches the notice",
        "Any proof you send with the response form",
      ];
    case "hospital":
      return [
        "The itemized hospital bill",
        "Your insurance statement or EOB",
        "Any receipts for payments you already made",
      ];
    case "eob":
      return ["The original bill from the provider", "Your insurance plan summary"];
    case "insurance_denial":
      return [
        "The denial letter",
        "The appeal form or instructions from your insurer",
        "Any medical records or proof your provider can share",
      ];
    case "medicaid":
      return [
        "The notice from the benefits office",
        "Proof of income or address if the letter asks for it",
        "Any forms included with the notice",
      ];
    case "uscis":
      return [
        "The documents listed in the notice",
        "A copy of the notice",
        "Proof of any changes if your address or job changed",
      ];
    case "utility":
      return ["The bill or shutoff notice", "Any payment records you have"];
    case "debt":
      return ["Any letters or records about the debt", "Proof of payments you already made"];
    case "court":
      return [
        "The court or eviction notice",
        "Your lease and payment receipts",
        "Any papers the court asks for",
      ];
    default:
      return ["The original letter", "Any papers or receipts that relate to it"];
  }
}

function buildWarnings(
  category: DemoCategory,
  lang: Lang,
  amountDisputed: number | null,
  hasDeadline: boolean,
  urgentReview: boolean,
): string[] {
  const disputed = amountDisputed !== null ? moneyText(amountDisputed) : null;
  if (lang === "es") {
    const warnings = [
      "No ignore esta carta. Llame al remitente si no está seguro de qué hacer.",
    ];
    switch (category) {
      case "irs":
        warnings.push(
          hasDeadline
            ? "Si no responde a tiempo, el IRS podría enviar una factura con intereses y multas."
            : "Revise el aviso con su declaración de impuestos antes de pagar o responder.",
        );
        break;
      case "hospital":
        warnings.push(
          disputed
            ? `La carta menciona un cargo de ${disputed} que puede ser duplicado. Pregunte antes de pagar.`
            : "Revise si hay cargos duplicados antes de pagar.",
        );
        break;
      case "eob":
        warnings.push("Una Explicación de beneficios no es una factura. Compare los montos con la factura del proveedor.");
        break;
      case "insurance_denial":
        warnings.push("Puede tener un tiempo limitado para apelar. Revise la fecha límite de la carta.");
        break;
      case "medicaid":
        warnings.push("Si no cumple con la fecha o con los documentos, sus beneficios pueden verse afectados.");
        break;
      case "uscis":
        warnings.push("Esto no es una negación, pero si no responde a tiempo el USCIS podría negar su caso.");
        break;
      case "utility":
        warnings.push("Si no actúa, su servicio podría ser cortado.");
        break;
      case "debt":
        warnings.push("No envíe dinero ni información personal hasta verificar que la deuda es suya y pedir prueba por escrito.");
        break;
      case "court":
        warnings.push("Si falta a una cita de la corte o se muda sin orden judicial, la situación puede empeorar. Busque ayuda legal de inmediato.");
        break;
      default:
        warnings.push("Revise la carta original antes de pagar, enviar o firmar algo.");
    }
    if (urgentReview) {
      warnings.push("Esta carta puede afectar su seguridad, su vivienda o un caso judicial. Busque ayuda de inmediato.");
    }
    return warnings;
  }

  const warnings = [
    "Do not ignore this letter. Contact the sender if you are not sure what to do.",
  ];
  switch (category) {
    case "irs":
      warnings.push(
        hasDeadline
          ? "If you do not respond on time, the IRS may send a bill with added interest and penalty."
          : "Check the notice against your tax return before paying or replying.",
      );
      break;
    case "hospital":
      warnings.push(
        disputed
          ? `The letter mentions a ${disputed} charge that may be a duplicate. Ask about it before you pay.`
          : "Check for duplicate charges before you pay.",
      );
      break;
    case "eob":
      warnings.push("An Explanation of Benefits is not a bill. Compare the amounts with the provider bill.");
      break;
    case "insurance_denial":
      warnings.push("You may have a limited time to appeal. Check the deadline in the letter.");
      break;
    case "medicaid":
      warnings.push("Missing the deadline or paperwork can affect your benefits.");
      break;
    case "uscis":
      warnings.push("This is not a denial, but missing the deadline can lead to a denial of your case.");
      break;
    case "utility":
      warnings.push("If you do not act, your service may be shut off.");
      break;
    case "debt":
      warnings.push("Do not send money or personal information until you check that the debt is yours and ask for written proof.");
      break;
    case "court":
      warnings.push("Missing a court date or moving out without a court order can make things worse. Get legal help right away.");
      break;
    default:
      warnings.push("Check the original letter before paying, mailing, or signing anything.");
  }
  if (urgentReview) {
    warnings.push("This letter may affect your safety, housing, or court case. Get help right away.");
  }
  return warnings;
}

function buildRights(category: DemoCategory, lang: Lang): string[] {
  if (lang === "es") {
    switch (category) {
      case "irs":
        return [
          "Puede estar de acuerdo con los cambios y pagar, o no estar de acuerdo y enviar el formulario de respuesta con pruebas.",
          "Puede preguntar por un plan de pagos si no puede pagar todo.",
        ];
      case "hospital":
        return [
          "Puede pedir una factura detallada.",
          "Puede preguntar por un plan de pagos o disputar un cargo que cree que está mal.",
        ];
      case "eob":
        return [
          "Puede pedir a su seguro que explique cómo calculó los montos.",
          "Puede comparar el EOB con la factura de su proveedor.",
        ];
      case "insurance_denial":
        return [
          "Puede apelar la decisión con las instrucciones de la carta.",
          "Puede pedir a su seguro o proveedor el motivo y los documentos que usaron.",
        ];
      case "medicaid":
        return [
          "Puede pedir una audiencia o apelar antes de la fecha límite de la carta.",
          "Puede llamar a la oficina para preguntar qué documentos faltan.",
        ];
      case "uscis":
        return [
          "Puede enviar los documentos que faltan antes de la fecha límite.",
          "Puede revisar el estado de su caso y leer el aviso con cuidado. No es una negación.",
        ];
      case "utility":
        return [
          "Puede llamar a la compañía para preguntar por un plan de pagos.",
          "Puede preguntar qué pasos necesita para mantener su servicio.",
        ];
      case "debt":
        return [
          "Puede pedir al cobrador prueba por escrito de la deuda.",
          "Puede escribir al cobrador para disputar el monto.",
        ];
      case "court":
        return [
          "Llame a ayuda legal o a un abogado de inmediato.",
          "Lea el aviso para ver la fecha de la audiencia y no la pierda.",
        ];
      default:
        return [
          "Puede llamar al remitente usando el número o la dirección de la carta.",
          "Puede guardar una copia de la carta y de los documentos que envíe.",
        ];
    }
  }
  switch (category) {
    case "irs":
      return [
        "You can agree with the changes and pay, or disagree and send the response form with proof.",
        "You can ask about a payment plan if you cannot pay in full.",
      ];
    case "hospital":
      return [
        "You can ask for an itemized bill.",
        "You can ask about a payment plan or dispute a charge you think is wrong.",
      ];
    case "eob":
      return [
        "You can ask your insurer to explain how it calculated the amounts.",
        "You can compare the EOB with the bill from your provider.",
      ];
    case "insurance_denial":
      return [
        "You can appeal the decision using the instructions in the letter.",
        "You can ask your insurer or provider for the reason and the documents they used.",
      ];
    case "medicaid":
      return [
        "You can ask for a hearing or appeal before the deadline in the letter.",
        "You can call the office to ask what documents are missing.",
      ];
    case "uscis":
      return [
        "You can send the missing documents listed in the notice by the deadline.",
        "You can check your case status and read the notice carefully. This is not a denial.",
      ];
    case "utility":
      return [
        "You can call the company to ask about a payment plan or a shutoff hold.",
        "You can ask what steps are needed to keep service on.",
      ];
    case "debt":
      return [
        "You can ask the collector to send written proof of the debt.",
        "You can contact the collector in writing to dispute the amount.",
      ];
    case "court":
      return [
        "Contact legal aid or a lawyer right away.",
        "Read the notice for your hearing date and do not miss it.",
      ];
    default:
      return [
        "You can contact the sender using the phone number or address on the letter.",
        "You can keep a copy of the letter and any papers you send.",
      ];
  }
}

export function analyzeDemo(input: DemoAnalysisInput): DemoAnalysisResult {
  const language = input.language || "English";
  const isSpanish = /^spanish$/i.test(language.trim());
  const isEnglish = /^english$/i.test(language.trim());
  const languageSupported = isSpanish || isEnglish;
  const lang: Lang = isSpanish ? "es" : "en";

  const text = input.text.trim();
  const category = classify(input);
  const today = todayIso();
  const dates = collectDates(text);
  const dollars = collectDollars(text);

  const amountMatches = [...dollars];
  const amountDueMatch =
    amountMatches
      .map((match) => {
        const before = contextBefore(text, match.index, 60);
        let score = 1;
        if (
          /(amount due after insurance|amount due|total due|balance due|proposed additional tax|additional tax|amount owed|total amount due)/i.test(
            before,
          )
        ) {
          score = 3;
        } else if (/\b(pay|payment|due)\b/i.test(before)) {
          score = 2;
        }
        return { match, score };
      })
      .sort((a, b) => b.score - a.score || a.match.index - b.match.index)[0]?.match ?? null;

  const amountPaidMatch =
    dollars.find(
      (match) =>
        match !== amountDueMatch &&
        /\b(paid|insurance paid|payment received|amount paid)\b/i.test(
          contextBefore(text, match.index, 60),
        ),
    ) ?? null;

  const amountDisputedMatch =
    dollars.find(
      (match) =>
        match !== amountDueMatch &&
        match !== amountPaidMatch &&
        /\b(disput\w*|duplicate|wrong charge|incorrect charge|overcharge)\b/i.test(
          contextAround(text, match, 70),
        ),
    ) ?? null;

  const amountDisputedValue: number | null = amountDisputedMatch
    ? amountDisputedMatch.value
    : null;

  const letterDateRe = new RegExp(
    `(?:date of (?:this )?letter|letter date|statement date|(?:^|\\n)[ \\t]*date)\\s*[:\\-]?\\s*((?:${MONTH_PATTERN})\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}\\/\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}-\\d{2})`,
    "i",
  );
  const letterDateToken = text.match(letterDateRe)?.[1] ?? null;
  const letterDateMatch = letterDateToken ? parseTokenDate(letterDateToken) : null;

  const relativeMatch = text.match(/\bwithin\s+(\d{1,3})\s+(?:calendar\s+)?days?\b/i);
  const relativeDays = relativeMatch ? Number(relativeMatch[1]) : null;
  const relativePhrase = relativeMatch ? relativeMatch[0] : null;
  const relativeDueIso =
    relativeDays !== null && letterDateMatch
      ? addDaysIso(letterDateMatch.iso, relativeDays)
      : null;

  const explicitDueMatch =
    dates.find((candidate) => {
      const before = contextBefore(text, candidate.index, 70).trimEnd();
      if (/\b(?:date of (?:this )?letter|letter date|statement date)\s*[:\-]?$/i.test(before)) {
        return false;
      }
      return /(?:due date|due by|respond by|reply by|must respond|pay by|payment by|no later than|on or before|before|by)\s*[:\-]?\s*$/i.test(
        before,
      );
    }) ?? null;

  let deadlineIso: string | null = null;
  let deadlineRaw: string | null = null;
  let deadlineText: string | null = null;

  if (explicitDueMatch) {
    deadlineIso = explicitDueMatch.iso;
    deadlineRaw = explicitDueMatch.raw;
    deadlineText = formatIso(deadlineIso, lang);
  } else if (relativeDueIso) {
    deadlineIso = relativeDueIso;
    deadlineRaw = relativePhrase;
    deadlineText = formatIso(deadlineIso, lang);
  } else {
    const fallback = dates.find(
      (candidate) =>
        candidate.iso !== letterDateMatch?.iso && candidate.iso >= today,
    );
    if (fallback) {
      deadlineIso = fallback.iso;
      deadlineRaw = fallback.raw;
      deadlineText = formatIso(deadlineIso, lang);
    }
  }

  const letterDateRaw = letterDateMatch?.raw ?? null;
  const deadlineDisplay = deadlineIso ? formatIso(deadlineIso, lang) : null;
  let dateText: string | null = null;
  if (deadlineIso) {
    if (lang === "es") {
      dateText = `Vence el ${formatIso(deadlineIso, "es")}.`;
      if (!explicitDueMatch && relativeDays !== null && letterDateMatch) {
        dateText = `Vence el ${formatIso(deadlineIso, "es")} (dentro de ${relativeDays} días de la fecha de la carta, ${formatIso(letterDateMatch.iso, "es")}).`;
      } else if (explicitDueMatch && relativeDays !== null && letterDateMatch && relativeDueIso === deadlineIso) {
        dateText = `Vence el ${formatIso(deadlineIso, "es")} (dentro de ${relativeDays} días de la fecha de la carta, ${formatIso(letterDateMatch.iso, "es")}).`;
      }
    } else {
      dateText = `Due ${formatIso(deadlineIso, "en")}.`;
      if (!explicitDueMatch && relativeDays !== null && letterDateMatch) {
        dateText = `Due ${formatIso(deadlineIso, "en")} (within ${relativeDays} days of the letter date, ${formatIso(letterDateMatch.iso, "en")}).`;
      } else if (explicitDueMatch && relativeDays !== null && letterDateMatch && relativeDueIso === deadlineIso) {
        dateText = `Due ${formatIso(deadlineIso, "en")} (within ${relativeDays} days of the letter date, ${formatIso(letterDateMatch.iso, "en")}).`;
      }
    }
  } else {
    dateText =
      lang === "es"
        ? "No se encontró una fecha límite de respuesta en la carta."
        : "No response deadline found in this letter.";
  }

  const daysUntilDue =
    deadlineIso !== null
      ? Math.round(
          (Date.parse(`${deadlineIso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
            86_400_000,
        )
      : null;

  const shutoff = /\bshut ?off\b|\bdisconnect(?:ion)?\b|\btermination of service\b/i.test(text);
  const urgentKeyword = URGENT_PATTERN.test(text);
  const urgentByDeadline = daysUntilDue !== null && daysUntilDue <= 7;
  const urgentReview = urgentKeyword || urgentByDeadline;

  let urgency: LetterSummary["urgency"] = "low";
  if (urgentReview) urgency = "urgent";
  else if (daysUntilDue !== null && daysUntilDue <= 13) urgency = "high";
  else if (daysUntilDue !== null && daysUntilDue <= 30) urgency = "medium";
  else urgency = "low";

  let urgentReason: string | null = null;
  if (urgentReview) {
    if (lang === "es") {
      const parts: string[] = [];
      if (urgentKeyword) {
        parts.push(
          "Esta carta puede estar relacionada con la corte, un desalojo, una deportación, un corte de servicio u otro riesgo urgente.",
        );
      }
      if (daysUntilDue !== null && daysUntilDue <= 7) {
        parts.push(
          daysUntilDue < 0
            ? "La fecha límite puede haber pasado."
            : "La fecha límite es dentro de 7 días o menos.",
        );
      }
      parts.push(
        "Llame a ayuda legal o al número que aparece en la carta de inmediato. No espere.",
      );
      urgentReason = parts.join(" ");
    } else {
      const parts: string[] = [];
      if (urgentKeyword) {
        parts.push(
          "This letter may involve court, eviction, deportation, a shutoff, or another urgent risk.",
        );
      }
      if (daysUntilDue !== null && daysUntilDue <= 7) {
        parts.push(
          daysUntilDue < 0
            ? "The deadline may have passed."
            : "The deadline is within 7 days.",
        );
      }
      parts.push(
        "Contact legal aid or the phone number on the letter right away. Do not wait.",
      );
      urgentReason = parts.join(" ");
    }
  }

  const amountDueValue = amountDueMatch ? amountDueMatch.value : null;
  const amountPaidValue = amountPaidMatch ? amountPaidMatch.value : null;

  let moneyNotes: string | null = null;
  if (lang === "es") {
    if (category === "irs") {
      moneyNotes =
        "Este es un cambio propuesto, no una factura final. Revise el aviso con su declaración de impuestos.";
    } else if (category === "hospital") {
      moneyNotes =
        amountDisputedValue !== null
          ? `La carta menciona un cargo de ${moneyText(amountDisputedValue)} que puede estar duplicado. Revíselo antes de pagar.`
          : "Pida una factura detallada y compárela con su estado de cuenta del seguro antes de pagar.";
    } else if (category === "eob") {
      moneyNotes = "Los montos del EOB pueden no coincidir con la factura del proveedor.";
    } else if (category === "debt") {
      moneyNotes = "No pague hasta verificar que la deuda es suya.";
    }
  } else {
    if (category === "irs") {
      moneyNotes =
        "This is a proposed change, not a final bill. Check the notice against your tax return.";
    } else if (category === "hospital") {
      moneyNotes =
        amountDisputedValue !== null
          ? `The letter mentions a ${moneyText(amountDisputedValue)} charge that may be a duplicate. Check it before paying.`
          : "Ask for an itemized bill and compare it with your insurance statement before paying.";
    } else if (category === "eob") {
      moneyNotes = "Amounts on an EOB may not match the provider bill.";
    } else if (category === "debt") {
      moneyNotes = "Do not pay until you check that the debt is yours.";
    }
  }

  const extractedDocsRaw = extractDocumentsList(text);
  const extractedDocsLocalized = extractedDocsRaw
    ? extractedDocsRaw.map((item) => localizeDocItem(item, lang))
    : null;
  const documentsNeeded = buildDocumentsNeeded(category, lang, extractedDocsRaw);

  let nextSteps = buildNextSteps(
    category,
    lang,
    amountDueValue,
    amountDisputedValue,
    deadlineDisplay,
    extractedDocsLocalized,
  );
  if (urgentReview) {
    const urgentFirst =
      lang === "es"
        ? "Llame a ayuda legal o al número que aparece en la carta de inmediato. No espere."
        : "Contact legal aid or the phone number on the letter right away. Do not wait.";
    nextSteps = [urgentFirst, ...nextSteps.slice(1)];
    if (nextSteps.length < 2) nextSteps.push(nextSteps[0]);
  }
  nextSteps = nextSteps.slice(0, 4);

  const warnings = buildWarnings(
    category,
    lang,
    amountDisputedValue,
    deadlineIso !== null,
    urgentReview,
  );
  const rights = buildRights(category, lang);
  const issuer = extractIssuer(category, text);
  const phone = extractPhone(text);
  const references = extractReferences(text);
  const documentType = documentTypeFor(category, lang, text);

  const quotes = buildQuotes(
    { ...input, text },
    category,
    amountDueMatch,
    amountPaidMatch,
    amountDisputedMatch,
    deadlineRaw,
    letterDateRaw,
    references,
    relativePhrase,
  );

  const uncertainties: string[] = [];
  if (lang === "es") {
    uncertainties.push(
      "Este es un resumen de demostración hecho sin un modelo de IA. Revise cada monto y fecha en la carta original.",
    );
  } else {
    uncertainties.push(
      "This is a demo summary made without an AI model. Check every amount and date against the original letter.",
    );
  }
  if (!languageSupported) {
    uncertainties.push(
      `Demo mode currently writes summaries in English and Spanish only. This summary is in English because ${language} is not supported in demo mode. Add an AI provider key for full translations.`,
    );
  }
  if (deadlineIso === null) {
    uncertainties.push(
      lang === "es"
        ? "No se encontró una fecha límite de respuesta en el texto de la carta. Revise la carta original para ver si hay fechas."
        : "No response deadline was found in the letter text. Check the original letter for dates.",
    );
  }
  if (amountDueValue === null) {
    uncertainties.push(
      lang === "es"
        ? "No se encontró un monto en dólares en el texto de la carta."
        : "No dollar amount was found in the letter text.",
    );
  }
  if (category === "generic") {
    uncertainties.push(
      lang === "es"
        ? "El lector de demostración no reconoció un tipo de carta específico. Revise los detalles con cuidado."
        : "The demo reader could not match a specific letter type. Check the details carefully.",
    );
  }

  let confidence = 0.78;
  if (amountDueValue === null) confidence -= 0.06;
  if (deadlineIso === null) confidence -= 0.12;
  if (category === "generic") confidence -= 0.08;
  if (!languageSupported) confidence -= 0.04;
  if (text.length < 60) confidence -= 0.08;
  confidence = Math.max(0.3, Math.min(0.9, Number(confidence.toFixed(2))));

  const summary: LetterSummary = {
    document_type: documentType,
    issuer,
    issuer_contact: {
      name: issuer,
      phone,
      reference_numbers: references,
    },
    verdict: buildVerdict(
      category,
      lang,
      text,
      amountDueValue,
      amountDisputedValue,
      deadlineDisplay,
      shutoff,
    ),
    what_it_means: buildWhatItMeans(category, lang, amountDisputedValue),
    urgency,
    urgent_review: urgentReview,
    urgent_reason: urgentReason,
    money: {
      amount_due: amountDueValue,
      currency: dollars.length > 0 ? "USD" : null,
      amount_paid: amountPaidValue,
      amount_disputed: amountDisputedValue,
      notes: moneyNotes,
    },
    deadline: {
      date: deadlineIso,
      date_text: dateText,
      consequence_if_missed: deadlineIso ? buildConsequence(category, lang) : null,
    },
    next_steps: nextSteps,
    documents_needed: documentsNeeded,
    warnings,
    rights_or_options: rights,
    source_quotes: quotes,
    uncertainties: Array.from(new Set(uncertainties)),
    confidence,
    language,
  };

  return { summary, provider: "demo", model: "demo-rules-v1" };
}
