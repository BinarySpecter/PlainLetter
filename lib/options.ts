export const WHOSE_OPTIONS = [
  "My parent",
  "Myself",
  "Another family member",
] as const;

export const LETTER_TYPES = [
  "Not sure",
  "Tax notice",
  "Medical bill or EOB",
  "Insurance denial",
  "Medicaid or benefits letter",
  "Immigration notice",
  "Utility, rent, or debt letter",
  "Something else",
] as const;

export const SUPPORTED_LANGUAGES = [
  "English",
  "Spanish",
  "Vietnamese",
  "Chinese (Simplified)",
  "Tagalog",
  "Korean",
  "Arabic",
  "Hindi",
  "Another language",
] as const;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const MAX_TEXT_CHARS = 60_000;

export const DISCLAIMER =
  "PlainLetter explains documents. It is not legal, medical, or tax advice. Always check the original letter before paying, mailing, or signing anything.";

export type WhoseOption = (typeof WHOSE_OPTIONS)[number];
export type LetterTypeOption = (typeof LETTER_TYPES)[number];
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export function isWhoseOption(value: unknown): value is WhoseOption {
  return (
    typeof value === "string" &&
    (WHOSE_OPTIONS as readonly string[]).includes(value)
  );
}

export function isLetterTypeOption(value: unknown): value is LetterTypeOption {
  return (
    typeof value === "string" &&
    (LETTER_TYPES as readonly string[]).includes(value)
  );
}

export function isSupportedLanguage(value: unknown): value is SupportedLanguage {
  return (
    typeof value === "string" &&
    (SUPPORTED_LANGUAGES as readonly string[]).includes(value)
  );
}

export function isAllowedMimeType(value: unknown): value is AllowedMimeType {
  return (
    typeof value === "string" &&
    (ALLOWED_MIME_TYPES as readonly string[]).includes(value)
  );
}
