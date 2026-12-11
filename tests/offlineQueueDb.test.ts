import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  base64ToBlob,
  blobToBase64,
  clearOfflineQueue,
  enqueueOfflineUpload,
  isQuotaExceededError,
  LEGACY_OFFLINE_QUEUE_KEY,
  migrateAndLoadOfflineQueue,
  OFFLINE_QUEUE_META_KEY,
  OfflineQueueQuotaError,
  type OfflineQueuedUpload,
} from "../src/utils/offlineQueueDb";

const memoryStore = new Map<string, { id: string; [key: string]: unknown }>();

vi.mock("idb", () => ({
  openDB: vi.fn(async () => ({
    getAllFromIndex: async () =>
      Array.from(memoryStore.values()).sort(
        (a, b) => Number(a.createdAt ?? 0) - Number(b.createdAt ?? 0)
      ),
    put: async (_store: string, value: { id: string; [key: string]: unknown }) => {
      if (value.id === "trigger-quota") {
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      memoryStore.set(value.id, value);
    },
    delete: async (_store: string, id: string) => {
      memoryStore.delete(id);
    },
    clear: async () => {
      memoryStore.clear();
    },
    transaction: () => ({
      store: {
        delete: async (id: string) => {
          memoryStore.delete(id);
        },
      },
      done: Promise.resolve(),
    }),
  })),
}));

describe("offlineQueueDb (IndexedDB offline queue & migration)", () => {
  const storageMap = new Map<string, string>();
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const originalIndexedDb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;

  beforeEach(() => {
    memoryStore.clear();
    storageMap.clear();
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = {};
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
      clear: () => storageMap.clear(),
      key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
      get length() {
        return storageMap.size;
      },
    };
  });

  afterEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
    (globalThis as { indexedDB?: IDBFactory }).indexedDB = originalIndexedDb;
  });

  it("roundtrips base64 to Blob and back cleanly", async () => {
    const sample = btoa("hello-classbell-routine-bytes");
    const blob = base64ToBlob(sample, "image/png");
    expect(blob.type).toBe("image/png");
    const restored = await blobToBase64(blob);
    expect(restored).toBe(sample);
  });

  it("migrates legacy classbell_offline_queue_v1 items into IndexedDB and clears blobs from localStorage", async () => {
    const legacyItem: OfflineQueuedUpload = {
      id: "legacy-1",
      images: [{ mimeType: "image/jpeg", base64: btoa("fake-jpeg-data") }],
      photoUrls: [`data:image/jpeg;base64,${btoa("fake-jpeg-data")}`],
      typeHint: "weekly",
      keepPhoto: true,
      createdAt: 1700000000000,
    };
    storageMap.set(LEGACY_OFFLINE_QUEUE_KEY, JSON.stringify([legacyItem]));

    const result = await migrateAndLoadOfflineQueue();
    expect(result.migratedCount).toBe(1);
    expect(result.quotaExceeded).toBe(false);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe("legacy-1");
    expect(result.items[0].images[0].base64).toBe(btoa("fake-jpeg-data"));

    expect(storageMap.has(LEGACY_OFFLINE_QUEUE_KEY)).toBe(false);
    const meta = JSON.parse(storageMap.get(OFFLINE_QUEUE_META_KEY) ?? "[]");
    expect(meta).toEqual([
      {
        id: "legacy-1",
        typeHint: "weekly",
        keepPhoto: true,
        imageCount: 1,
        createdAt: 1700000000000,
      },
    ]);
  });

  it("throws OfflineQueueQuotaError when IndexedDB rejects with QuotaExceededError", async () => {
    expect(isQuotaExceededError(new DOMException("Disk full", "QuotaExceededError"))).toBe(true);

    await expect(
      enqueueOfflineUpload({
        id: "trigger-quota",
        images: [{ mimeType: "image/jpeg", base64: btoa("abc") }],
        photoUrls: [],
        typeHint: "auto",
        keepPhoto: false,
        createdAt: Date.now(),
      })
    ).rejects.toBeInstanceOf(OfflineQueueQuotaError);

    await clearOfflineQueue();
    expect(memoryStore.size).toBe(0);
    expect(storageMap.has(OFFLINE_QUEUE_META_KEY)).toBe(false);
  });
});
