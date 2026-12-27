import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { del, get, list, put } from "@vercel/blob";
import { getBlobStoreId, getDataDir } from "./config";

export interface Store {
  get<T>(collection: string, id: string): Promise<T | null>;
  set<T>(collection: string, id: string, value: T): Promise<void>;
  delete(collection: string, id: string): Promise<void>;
  list<T>(collection: string): Promise<T[]>;
}

const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function validateId(value: string, label = "id"): string {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) {
    throw new Error(`Invalid ${label}: ${String(value)}`);
  }
  return value;
}

function validateKey(collection: string, id: string): void {
  validateId(collection, "collection");
  validateId(id, "id");
}

function fsCollectionDir(collection: string): string {
  validateId(collection, "collection");
  return join(getDataDir(), "store", collection);
}

export function createFsStore(): Store {
  async function get<T>(collection: string, id: string): Promise<T | null> {
    validateKey(collection, id);
    const file = join(fsCollectionDir(collection), `${id}.json`);
    try {
      const raw = await readFile(file, "utf8");
      return JSON.parse(raw) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw error;
    }
  }

  async function set<T>(collection: string, id: string, value: T): Promise<void> {
    validateKey(collection, id);
    const dir = fsCollectionDir(collection);
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${id}.json`);
    const tmp = join(
      dir,
      `.${id}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
    );
    await writeFile(tmp, JSON.stringify(value, null, 2), "utf8");
    await rename(tmp, file);
  }

  async function remove(collection: string, id: string): Promise<void> {
    validateKey(collection, id);
    const file = join(fsCollectionDir(collection), `${id}.json`);
    await rm(file, { force: true });
  }

  async function listAll<T>(collection: string): Promise<T[]> {
    const dir = fsCollectionDir(collection);
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
      throw error;
    }
    const files = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => entry.name)
      .sort();
    const values: T[] = [];
    for (const name of files) {
      try {
        const raw = await readFile(join(dir, name), "utf8");
        values.push(JSON.parse(raw) as T);
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") continue;
        throw error;
      }
    }
    return values;
  }

  return { get, set, delete: remove, list: listAll };
}

function blobPrefix(collection: string): string {
  validateId(collection, "collection");
  return `store/${collection}/`;
}

function blobPathname(collection: string, id: string): string {
  validateKey(collection, id);
  return `store/${collection}/${id}.json`;
}

async function blobGet<T>(collection: string, id: string): Promise<T | null> {
  const pathname = blobPathname(collection, id);
  const result = await get(pathname, { access: "private", useCache: false }).catch((error) => {
    if (isNotFoundError(error)) return null;
    throw error;
  });
  if (!result || !result.stream) return null;
  const raw = await new Response(result.stream).text();
  if (!raw) return null;
  return JSON.parse(raw) as T;
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { statusCode?: number; name?: string };
  return (
    candidate.statusCode === 404 ||
    candidate.name === "BlobNotFoundError"
  );
}

export function createBlobStore(): Store {
  async function getValue<T>(collection: string, id: string): Promise<T | null> {
    return blobGet<T>(collection, id);
  }

  async function setValue<T>(
    collection: string,
    id: string,
    value: T,
  ): Promise<void> {
    const pathname = blobPathname(collection, id);
    const storeId = getBlobStoreId();
    await put(pathname, JSON.stringify(value), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      ...(storeId ? { storeId } : {}),
    });
  }

  async function deleteValue(collection: string, id: string): Promise<void> {
    const pathname = blobPathname(collection, id);
    const storeId = getBlobStoreId();
    await del(pathname, storeId ? { storeId } : undefined);
  }

  async function listValues<T>(collection: string): Promise<T[]> {
    const prefix = blobPrefix(collection);
    const result = await list({
      prefix,
      mode: "expanded",
      ...(getBlobStoreId() ? { storeId: getBlobStoreId() } : {}),
    });
    const pathnames = result.blobs
      .map((blob) => blob.pathname)
      .filter(
        (pathname) =>
          pathname.startsWith(prefix) &&
          pathname.endsWith(".json") &&
          !pathname.slice(prefix.length).includes("/"),
      )
      .sort();
    const values: T[] = [];
    for (const pathname of pathnames) {
      const id = pathname.slice(prefix.length, -".json".length);
      validateId(id, "id");
      const value = await getValue<T>(collection, id);
      if (value !== null) values.push(value);
    }
    return values;
  }

  return { get: getValue, set: setValue, delete: deleteValue, list: listValues };
}

function useBlobDriver(): boolean {
  const explicit = process.env.STORAGE_DRIVER;
  if (explicit === "fs") return false;
  if (process.env.BLOB_STORE_ID) return true;
  return false;
}

let cachedDriver: "fs" | "blob" | null = null;
let cachedStore: Store | null = null;

function activeStore(): Store {
  const driver = useBlobDriver() ? "blob" : "fs";
  if (!cachedStore || cachedDriver !== driver) {
    cachedDriver = driver;
    cachedStore = driver === "blob" ? createBlobStore() : createFsStore();
  }
  return cachedStore;
}

export const store: Store = {
  get<T>(collection: string, id: string) {
    return activeStore().get<T>(collection, id);
  },
  set<T>(collection: string, id: string, value: T) {
    return activeStore().set<T>(collection, id, value);
  },
  delete(collection: string, id: string) {
    return activeStore().delete(collection, id);
  },
  list<T>(collection: string) {
    return activeStore().list<T>(collection);
  },
};

export function storeDriver(): "fs" | "blob" {
  return useBlobDriver() ? "blob" : "fs";
}
