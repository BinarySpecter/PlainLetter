import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { store } from "@/lib/store";

let dataDir: string;
const originalDataDir = process.env.PL_DATA_DIR;
const originalDriver = process.env.STORAGE_DRIVER;
const originalBlobId = process.env.BLOB_STORE_ID;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "pl-store-"));
  process.env.PL_DATA_DIR = dataDir;
  process.env.STORAGE_DRIVER = "fs";
  delete process.env.BLOB_STORE_ID;
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.PL_DATA_DIR;
  else process.env.PL_DATA_DIR = originalDataDir;
  if (originalDriver === undefined) delete process.env.STORAGE_DRIVER;
  else process.env.STORAGE_DRIVER = originalDriver;
  if (originalBlobId === undefined) delete process.env.BLOB_STORE_ID;
  else process.env.BLOB_STORE_ID = originalBlobId;
});

describe("fs store driver", () => {
  it("returns null for a missing record", async () => {
    expect(await store.get("users", "missing")).toBeNull();
    expect(await store.list("users")).toEqual([]);
  });

  it("writes, reads, and overwrites records on disk", async () => {
    await store.set("users", "user_1", { id: "user_1", name: "Ada" });
    expect(await store.get("users", "user_1")).toEqual({
      id: "user_1",
      name: "Ada",
    });

    const file = join(dataDir, "store", "users", "user_1.json");
    const raw = await readFile(file, "utf8");
    expect(JSON.parse(raw)).toEqual({ id: "user_1", name: "Ada" });

    await store.set("users", "user_1", { id: "user_1", name: "Grace" });
    expect(await store.get("users", "user_1")).toEqual({
      id: "user_1",
      name: "Grace",
    });
  });

  it("lists records in a collection sorted by id", async () => {
    await store.set("letters", "b2", { id: "b2" });
    await store.set("letters", "a1", { id: "a1" });
    await store.set("letters", "c3", { id: "c3" });
    await store.set("families", "f1", { id: "f1" });

    expect(await store.list("letters")).toEqual([
      { id: "a1" },
      { id: "b2" },
      { id: "c3" },
    ]);
    expect(await store.list("families")).toEqual([{ id: "f1" }]);
  });

  it("deletes records and ignores missing ones", async () => {
    await store.set("letters", "l1", { id: "l1" });
    await store.delete("letters", "l1");
    expect(await store.get("letters", "l1")).toBeNull();
    expect(await store.list("letters")).toEqual([]);
    await expect(store.delete("letters", "l1")).resolves.toBeUndefined();
  });

  it("rejects invalid ids and collections", async () => {
    await expect(store.get("users", "../escape")).rejects.toThrow(/Invalid id/);
    await expect(store.set("users", "bad/id", {})).rejects.toThrow(/Invalid id/);
    await expect(store.set("users", "bad id", {})).rejects.toThrow(/Invalid id/);
    await expect(store.delete("users", "a.b")).rejects.toThrow(/Invalid id/);
    await expect(store.list("../users")).rejects.toThrow(/Invalid collection/);
    await expect(store.get("users", "")).rejects.toThrow(/Invalid id/);
  });

  it("supports safe ids with letters, digits, underscores, and hyphens", async () => {
    await store.set("shareLinks", "abc_DEF-123", { tokenHash: "x" });
    expect(await store.get("shareLinks", "abc_DEF-123")).toEqual({
      tokenHash: "x",
    });
  });
});
