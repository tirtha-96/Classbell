import { openDB, type DBSchema, type IDBPDatabase } from "idb";

const CACHE_DB_NAME = "classbell_result_cache_v1";
const CACHE_DB_VERSION = 1;
const CACHE_STORE_NAME = "results";
const MAX_CACHED_RESULTS = 24;

export interface CachedRoutineResultRecord {
  key: string;
  extracted: Record<string, unknown>;
  validationReport: Record<string, unknown>;
  modelUsed?: string;
  cachedAt: number;
}

interface RoutineCacheDB extends DBSchema {
  results: {
    key: string;
    value: CachedRoutineResultRecord;
    indexes: { "by-cached-at": number };
  };
}

async function getCacheDb(): Promise<IDBPDatabase<RoutineCacheDB> | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    return await openDB<RoutineCacheDB>(CACHE_DB_NAME, CACHE_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
          const store = db.createObjectStore(CACHE_STORE_NAME, { keyPath: "key" });
          store.createIndex("by-cached-at", "cachedAt");
        }
      },
    });
  } catch {
    return null;
  }
}

export async function getCachedRoutineResult(
  cacheKey: string
): Promise<CachedRoutineResultRecord | null> {
  if (!cacheKey) return null;
  try {
    const db = await getCacheDb();
    if (!db) return null;
    const hit = await db.get(CACHE_STORE_NAME, cacheKey);
    return hit ?? null;
  } catch {
    return null;
  }
}

export async function putCachedRoutineResult(record: {
  key: string;
  extracted: Record<string, unknown>;
  validationReport: Record<string, unknown>;
  modelUsed?: string;
}): Promise<void> {
  if (!record.key) return;
  try {
    const db = await getCacheDb();
    if (!db) return;

    const existing = await db.getAllFromIndex(CACHE_STORE_NAME, "by-cached-at");
    const overflow = Math.max(0, existing.length - (MAX_CACHED_RESULTS - 1));
    if (overflow > 0) {
      const tx = db.transaction(CACHE_STORE_NAME, "readwrite");
      for (let i = 0; i < overflow; i++) {
        await tx.store.delete(existing[i].key);
      }
      await tx.done;
    }

    await db.put(CACHE_STORE_NAME, {
      key: record.key,
      extracted: record.extracted,
      validationReport: record.validationReport,
      ...(record.modelUsed ? { modelUsed: record.modelUsed } : {}),
      cachedAt: Date.now(),
    });
  } catch {
    // Cache writes must never fail a scan
  }
}

export async function clearRoutineResultCache(): Promise<void> {
  try {
    const db = await getCacheDb();
    if (!db) return;
    await db.clear(CACHE_STORE_NAME);
  } catch {
    // Ignore cleanup errors
  }
}
