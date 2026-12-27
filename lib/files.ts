import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { storageDriverName, getBlobStoreId, getDataDir } from "./config";
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES } from "./options";
import { validateId } from "./store";

const UPLOAD_KEY_PATTERN = /^uploads\/[A-Za-z0-9_-]+$/;

function isAllowedMime(mimeType: string): boolean {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function isBlobDriver(): boolean {
  return storageDriverName() === "blob";
}

function uploadKey(letterId: string): string {
  validateId(letterId, "letter id");
  return `uploads/${letterId}`;
}

function parseUploadKey(storageKey: string): string {
  if (
    typeof storageKey !== "string" ||
    !UPLOAD_KEY_PATTERN.test(storageKey)
  ) {
    throw new Error("Invalid upload storage key.");
  }
  return storageKey.slice("uploads/".length);
}

function localPath(letterId: string): string {
  return join(getDataDir(), "uploads", letterId);
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { statusCode?: number; name?: string };
  return (
    candidate.statusCode === 404 || candidate.name === "BlobNotFoundError"
  );
}

export async function saveUpload(
  letterId: string,
  bytes: Uint8Array,
  mimeType: string,
): Promise<string> {
  if (!isAllowedMime(mimeType)) {
    throw new Error("Upload a JPG, PNG, WebP, or PDF file.");
  }
  if (!bytes || bytes.byteLength === 0) {
    throw new Error("The uploaded file is empty.");
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("This file is larger than 10 MB. Please upload a smaller file.");
  }

  const storageKey = uploadKey(letterId);

  if (isBlobDriver()) {
    const storeId = getBlobStoreId();
    await put(storageKey, Buffer.from(bytes), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: mimeType,
      ...(storeId ? { storeId } : {}),
    });
    return storageKey;
  }

  const dir = join(getDataDir(), "uploads");
  await mkdir(dir, { recursive: true });
  const target = localPath(letterId);
  const tmp = join(
    dir,
    `.${letterId}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
  );
  await writeFile(tmp, bytes);
  await rename(tmp, target);
  return storageKey;
}

export async function readUpload(
  storageKey: string,
): Promise<Uint8Array | null> {
  const letterId = parseUploadKey(storageKey);

  if (isBlobDriver()) {
    const result = await get(storageKey, { access: "private", useCache: false }).catch(
      (error) => {
        if (isNotFoundError(error)) return null;
        throw error;
      },
    );
    if (!result || !result.stream) return null;
    const buffer = await new Response(result.stream).arrayBuffer();
    return new Uint8Array(buffer);
  }

  try {
    const buffer = await readFile(localPath(letterId));
    return new Uint8Array(buffer);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteUpload(storageKey: string): Promise<void> {
  if (!storageKey) return;
  const letterId = parseUploadKey(storageKey);

  if (isBlobDriver()) {
    const storeId = getBlobStoreId();
    try {
      await del(storageKey, storeId ? { storeId } : undefined);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    return;
  }

  await rm(localPath(letterId), { force: true });
}
