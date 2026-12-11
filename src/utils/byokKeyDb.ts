import { openDB, type DBSchema, type IDBPDatabase } from "idb";

const BYOK_DB_NAME = "classbell_byok_v1";
const BYOK_DB_VERSION = 1;
const BYOK_STORE_NAME = "keys";
const BYOK_KEY_ID = "user_gemini_api_key";

interface ByokKeyRecord {
  id: string;
  apiKey: string;
  updatedAt: number;
}

interface ByokDB extends DBSchema {
  keys: {
    key: string;
    value: ByokKeyRecord;
  };
}

async function getByokDb(): Promise<IDBPDatabase<ByokDB> | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    return await openDB<ByokDB>(BYOK_DB_NAME, BYOK_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(BYOK_STORE_NAME)) {
          db.createObjectStore(BYOK_STORE_NAME, { keyPath: "id" });
        }
      },
    });
  } catch {
    return null;
  }
}

export function maskApiKeyLast4(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 4) {
    return "••••••••";
  }
  return `••••••••••••${trimmed.slice(-4)}`;
}

export async function getUserGeminiKey(): Promise<string | null> {
  try {
    const db = await getByokDb();
    if (!db) return null;
    const record = await db.get(BYOK_STORE_NAME, BYOK_KEY_ID);
    const val = record?.apiKey?.trim();
    return val ? val : null;
  } catch {
    return null;
  }
}

export async function saveUserGeminiKey(rawKey: string): Promise<string> {
  const clean = rawKey.trim();
  if (!clean) {
    throw new Error("EMPTY_USER_KEY");
  }
  const db = await getByokDb();
  if (!db) {
    throw new Error("INDEXEDDB_UNAVAILABLE");
  }
  await db.put(BYOK_STORE_NAME, {
    id: BYOK_KEY_ID,
    apiKey: clean,
    updatedAt: Date.now(),
  });
  return clean;
}

export async function deleteUserGeminiKey(): Promise<void> {
  try {
    const db = await getByokDb();
    if (!db) return;
    await db.delete(BYOK_STORE_NAME, BYOK_KEY_ID);
  } catch {
    // Ignore cleanup errors
  }
}
