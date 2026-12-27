import { extractText, getDocumentProxy } from "unpdf";
import { MAX_TEXT_CHARS } from "./options";

export const PDF_NO_TEXT_MESSAGE =
  "This PDF has no selectable text. Paste the text or upload a clear photo.";

export class ExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtractionError";
  }
}

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function clampSourceText(text: string): string {
  const cleaned = text.replace(/\r\n?/g, "\n").trim();
  return cleaned.slice(0, MAX_TEXT_CHARS);
}

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
    const result = await extractText(pdf, { mergePages: false });
    const pageTexts = Array.isArray(result.text) ? result.text : [result.text];
    const cleanedPages = pageTexts
      .map((page) => cleanExtractedText(String(page || "")))
      .filter((page) => page.length > 0);
    const combined = clampSourceText(cleanedPages.join("\n\n"));
    if (!combined) {
      throw new ExtractionError(PDF_NO_TEXT_MESSAGE);
    }
    return combined;
  } catch (error) {
    if (error instanceof ExtractionError) throw error;
    const name = (error as { name?: string })?.name;
    if (name === "PasswordException") {
      throw new ExtractionError(
        "This PDF is password protected. Remove the password or paste the text instead.",
      );
    }
    throw new ExtractionError(
      "We could not read this PDF. Try another file or paste the text instead.",
    );
  } finally {
    if (pdf) {
      try {
        const loadingTask = (pdf as unknown as { loadingTask?: { destroy?: () => Promise<void> } })
          .loadingTask;
        await loadingTask?.destroy?.();
      } catch {
        // Ignore cleanup errors for an already closed document.
      }
    }
  }
}

export function extractPlainText(text: string): string {
  const cleaned = clampSourceText(text);
  if (!cleaned) {
    throw new ExtractionError("Add the text of your letter or upload a file.");
  }
  return cleaned;
}

export interface ExtractedUpload {
  text: string;
  isImage: boolean;
}

export async function extractTextFromUpload(
  bytes: Uint8Array,
  mimeType: string,
): Promise<ExtractedUpload> {
  if (mimeType === "application/pdf") {
    return { text: await extractPdfText(bytes), isImage: false };
  }
  if (
    mimeType === "image/jpeg" ||
    mimeType === "image/png" ||
    mimeType === "image/webp"
  ) {
    return { text: "", isImage: true };
  }
  throw new ExtractionError("Upload a JPG, PNG, WebP, or PDF file.");
}
