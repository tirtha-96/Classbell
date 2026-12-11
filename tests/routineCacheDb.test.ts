import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildRoutineCacheKey,
  computeFilesSha256BeforeEncode,
  computeSpecCacheVersion,
  hashOrderedFileHashes,
} from "../shared/cacheKey";
import {
  clearRoutineResultCache,
  getCachedRoutineResult,
  putCachedRoutineResult,
} from "../src/utils/routineCacheDb";

const memoryResults = new Map<string, { key: string; cachedAt: number; [k: string]: unknown }>();

vi.mock("idb", () => ({
  openDB: vi.fn(async () => ({
    get: async (_store: string, key: string) => memoryResults.get(key),
    getAllFromIndex: async () =>
      Array.from(memoryResults.values()).sort((a, b) => a.cachedAt - b.cachedAt),
    put: async (_store: string, value: { key: string; cachedAt: number; [k: string]: unknown }) => {
      memoryResults.set(value.key, value);
    },
    clear: async () => {
      memoryResults.clear();
    },
    transaction: () => ({
      store: {
        delete: async (key: string) => {
          memoryResults.delete(key);
        },
      },
      done: Promise.resolve(),
    }),
  })),
}));

describe("Layer-1 routine result cache & pre-encode image hashing", () => {
  beforeEach(() => {
    memoryResults.clear();
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = {};
  });

  it("hashes single and multi-file uploads deterministically by ordered raw bytes", async () => {
    const fileA = new Blob(["routine-page-1-raw-bytes"], { type: "image/jpeg" });
    const fileB = new Blob(["routine-page-2-raw-bytes"], { type: "image/png" });

    const singleA1 = await computeFilesSha256BeforeEncode([fileA]);
    const singleA2 = await computeFilesSha256BeforeEncode([fileA]);
    expect(singleA1).toBe(singleA2);
    expect(singleA1).toHaveLength(64);

    const ab = await computeFilesSha256BeforeEncode([fileA, fileB]);
    const ba = await computeFilesSha256BeforeEncode([fileB, fileA]);
    expect(ab).not.toBe(ba);
    expect(await hashOrderedFileHashes(["h1", "h2"])).not.toBe(await hashOrderedFileHashes(["h2", "h1"]));
  });

  it("builds rc:{CACHE_VERSION}:{hash} keys and invalidates on spec changes", async () => {
    const v1 = await computeSpecCacheVersion({
      extractionPrompt: "prompt-a",
      verificationPrompt: "verify-a",
      schema: { type: "OBJECT" },
      models: ["m1", "m2"],
    });
    const v2 = await computeSpecCacheVersion({
      extractionPrompt: "prompt-b",
      verificationPrompt: "verify-a",
      schema: { type: "OBJECT" },
      models: ["m1", "m2"],
    });
    expect(v1).not.toBe(v2);
    expect(buildRoutineCacheKey(v1, "abc123")).toBe(`rc:${v1}:abc123`);
  });

  it("stores and serves JSON-only results in IndexedDB without images and clears cleanly", async () => {
    const key = buildRoutineCacheKey("ver1", "hash1");
    await putCachedRoutineResult({
      key,
      extracted: { documentType: "weekly_class_routine", entries: [{ subjectName: "Math" }] },
      validationReport: { entries: [{ subjectName: "Math", startMinutes: 540, endMinutes: 600 }] },
      modelUsed: "gemini-3.8-flash",
    });

    const hit = await getCachedRoutineResult(key);
    expect(hit).not.toBeNull();
    expect(hit?.modelUsed).toBe("gemini-3.8-flash");
    expect(JSON.stringify(hit)).not.toContain("data:image/");

    await clearRoutineResultCache();
    expect(await getCachedRoutineResult(key)).toBeNull();
  });
});
