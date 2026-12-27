import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deleteUpload,
  isBlobDriver,
  readUpload,
  saveUpload,
} from "@/lib/files";
import {
  ExtractionError,
  PDF_NO_TEXT_MESSAGE,
  extractPdfText,
  extractPlainText,
  extractTextFromUpload,
} from "@/lib/extract";
import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "@/lib/options";

let dataDir: string;
const savedEnv: Record<string, string | undefined> = {};
const envKeys = ["PL_DATA_DIR", "STORAGE_DRIVER", "BLOB_STORE_ID"];

beforeAll(async () => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  dataDir = await mkdtemp(join(tmpdir(), "pl-files-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
});

afterAll(async () => {
  await rm(dataDir, { recursive: true, force: true });
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

function makePdfWithText(lines: string[]): Uint8Array {
  const commands = lines
    .map((line, index) => {
      const escaped = line
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
      return `BT /F1 12 Tf 72 ${720 - index * 18} Td (${escaped}) Tj ET`;
    })
    .join("\n");
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(commands)} >>\nstream\n${commands}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets[i + 1] = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, "utf8"));
}

describe("private file storage", () => {
  it("saves, reads, and deletes files under the private data directory", async () => {
    expect(isBlobDriver()).toBe(false);
    const bytes = new Uint8Array(Buffer.from("private letter bytes", "utf8"));
    const key = await saveUpload("letter-test-1", bytes, "image/png");
    expect(key).toBe("uploads/letter-test-1");
    expect(key).not.toContain("public");

    const diskPath = join(dataDir, "uploads", "letter-test-1");
    await expect(access(diskPath)).resolves.toBeUndefined();

    const read = await readUpload(key);
    expect(read).not.toBeNull();
    expect(Buffer.from(read ?? []).toString("utf8")).toBe("private letter bytes");

    await deleteUpload(key);
    expect(await readUpload(key)).toBeNull();
  });

  it("enforces allowed mime types, size limits, and safe keys", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    await expect(saveUpload("bad-type", bytes, "text/html")).rejects.toThrow(
      /JPG, PNG, WebP, or PDF/,
    );
    await expect(saveUpload("bad-key/../x", bytes, "image/png")).rejects.toThrow(
      /Invalid/,
    );
    const tooBig = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    await expect(saveUpload("too-big", tooBig, "application/pdf")).rejects.toThrow(
      /larger than 10 MB/,
    );
    await expect(readUpload("../store/users/demo-user")).rejects.toThrow(/Invalid/);
    expect(await readUpload("uploads/does-not-exist")).toBeNull();
  });
});

describe("text extraction", () => {
  it("trims and clamps plain text", () => {
    expect(extractPlainText("  Hello letter  \n")).toBe("Hello letter");
    const longText = "a".repeat(MAX_TEXT_CHARS + 5000);
    expect(extractPlainText(longText).length).toBe(MAX_TEXT_CHARS);
    expect(() => extractPlainText("   ")).toThrow(ExtractionError);
  });

  it("marks images without OCR", async () => {
    const result = await extractTextFromUpload(new Uint8Array([1, 2]), "image/jpeg");
    expect(result).toEqual({ text: "", isImage: true });
    await expect(
      extractTextFromUpload(new Uint8Array([1, 2]), "image/gif"),
    ).rejects.toThrow(/JPG, PNG, WebP, or PDF/);
  });

  it("extracts text from a PDF and rejects scanned PDFs", async () => {
    const pdf = makePdfWithText([
      "IRS CP2000 notice",
      "Proposed additional tax: $1,284.00",
      "Response due date: January 15, 2030",
    ]);
    const text = await extractPdfText(pdf);
    expect(text).toContain("IRS CP2000 notice");
    expect(text).toContain("$1,284.00");

    const scanned = makePdfWithText([]);
    await expect(extractPdfText(scanned)).rejects.toThrow(PDF_NO_TEXT_MESSAGE);
    const friendly = await extractPdfText(scanned).catch((error) => error as Error);
    expect((friendly as Error).message).toBe(
      "This PDF has no selectable text. Paste the text or upload a clear photo.",
    );
  });

  it("returns friendly errors for unreadable PDF bytes", async () => {
    const error = await extractPdfText(new Uint8Array([1, 2, 3, 4])).catch(
      (caught) => caught as Error,
    );
    expect(error).toBeInstanceOf(ExtractionError);
    expect((error as Error).message).toMatch(/could not read this PDF/i);
  });
});
