export const ICS_DISCLAIMER =
  "PlainLetter explains documents. It is not legal, medical, or tax advice.";

export interface BuildIcsOptions {
  now?: Date;
  documentType?: string | null;
  letterUrl?: string | null;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map((part) => Number(part));
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function compactDate(value: string): string {
  return value.replace(/-/g, "");
}

function nextDayIsoDate(value: string): string {
  const [year, month, day] = value.split("-").map((part) => Number(part));
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  date.setUTCDate(date.getUTCDate() + 1);
  const nextYear = String(date.getUTCFullYear()).padStart(4, "0");
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, "0");
  const nextDay = String(date.getUTCDate()).padStart(2, "0");
  return `${nextYear}${nextMonth}${nextDay}`;
}

function utcStamp(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const seconds = String(date.getUTCSeconds()).padStart(2, "0");
  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/**
 * Fold a content line so no physical line exceeds 75 octets (UTF-8 bytes).
 * Continuation lines begin with a single space, which counts toward the 75.
 */
export function foldIcsLine(line: string): string {
  const maxOctets = 75;
  if (Buffer.byteLength(line, "utf8") <= maxOctets) return line;

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const char of line) {
    const charBytes = Buffer.byteLength(char, "utf8");
    if (currentBytes + charBytes > maxOctets) {
      chunks.push(current);
      current = ` ${char}`;
      currentBytes = 1 + charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join("\r\n");
}

export function buildIcs(
  deadline: {
    id: string;
    title: string;
    date: string;
    timeText?: string | null;
    letterId?: string | null;
  },
  opts: BuildIcsOptions = {},
): string {
  if (!isValidIsoDate(deadline.date)) {
    throw new Error("Invalid deadline date.");
  }
  const now = opts.now ?? new Date();
  const stamp = utcStamp(now);
  const start = compactDate(deadline.date);
  const end = nextDayIsoDate(deadline.date);
  const title = `Deadline: ${deadline.title}`;
  const descriptionLines = [
    `Deadline: ${deadline.title}`,
    `Date: ${deadline.date}`,
  ];
  if (deadline.timeText && deadline.timeText.trim()) {
    descriptionLines.push(`Time: ${deadline.timeText.trim()}`);
  }
  if (opts.documentType && opts.documentType.trim()) {
    descriptionLines.push(`Document: ${opts.documentType.trim()}`);
  }
  if (opts.letterUrl && opts.letterUrl.trim()) {
    descriptionLines.push(`Summary: ${opts.letterUrl.trim()}`);
  }
  descriptionLines.push(ICS_DISCLAIMER);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PlainLetter//PlainLetter Deadlines//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${deadline.id}@plainletter.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join("\n"))}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.map((line) => foldIcsLine(line)).join("\r\n")}\r\n`;
}
