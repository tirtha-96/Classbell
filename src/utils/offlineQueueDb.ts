import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { RoutineType, ScanUserHints } from "../types/classbell";

export const LEGACY_OFFLINE_QUEUE_KEY = "classbell_offline_queue_v1";
export const OFFLINE_QUEUE_META_KEY = "classbell_offline_queue_meta_v1";
const DB_NAME = "classbell_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "queued_uploads";
const MAX_QUEUED_UPLOADS = 4;

export interface OfflineQueuedImageInput {
  mimeType: string;
  base64: string;
}

export interface OfflineQueuedUpload {
  id: string;
  images: OfflineQueuedImageInput[];
  photoUrls: string[];
  typeHint: "auto" | RoutineType;
  keepPhoto: boolean;
  createdAt: number;
  imageHash?: string;
  scanHints?: ScanUserHints | null;
}

export interface OfflineQueueMetadataItem {
  id: string;
  typeHint: "auto" | RoutineType;
  keepPhoto: boolean;
  imageCount: number;
  createdAt: number;
}

interface StoredQueueRecord {
  id: string;
  imageBlobs: Array<{ mimeType: string; blob: Blob }>;
  photoBlobs: Blob[];
  typeHint: "auto" | RoutineType;
  keepPhoto: boolean;
  createdAt: number;
  imageHash?: string;
  scanHints?: ScanUserHints | null;
}

interface OfflineQueueDB extends DBSchema {
  queued_uploads: {
    key: string;
    value: StoredQueueRecord;
    indexes: { "by-created": number };
  };
}

export class OfflineQueueQuotaError extends Error {
  constructor(message = "Storage quota exceeded while saving offline scan.") {
    super(message);
    this.name = "QuotaExceededError";
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name ?? "") : "";
  const msg = "message" in err ? String((err as { message?: unknown }).message ?? "") : "";
  const code = "code" in err ? Number((err as { code?: unknown }).code ?? 0) : 0;
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    code === 22 ||
    code === 1014 ||
    msg.toLowerCase().includes("quota")
  );
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.includes(",") ? base64.split(",")[1] ?? "" : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || "application/octet-stream" });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const b64 = await blobToBase64(blob);
  const mime = blob.type || "image/jpeg";
  return `data:${mime};base64,${b64}`;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return base64ToBlob(match[2], match[1]);
}

function toRecord(upload: OfflineQueuedUpload): StoredQueueRecord {
  const imageBlobs = upload.images.map((img) => ({
    mimeType: img.mimeType || "image/jpeg",
    blob: base64ToBlob(img.base64, img.mimeType || "image/jpeg"),
  }));
  const photoBlobs = upload.photoUrls
    .map((url) => dataUrlToBlob(url))
    .filter((b): b is Blob => b !== null);
  return {
    id: upload.id,
    imageBlobs,
    photoBlobs,
    typeHint: upload.typeHint,
    keepPhoto: upload.keepPhoto,
    createdAt: upload.createdAt,
    ...(upload.imageHash ? { imageHash: upload.imageHash } : {}),
    ...(upload.scanHints ? { scanHints: upload.scanHints } : {}),
  };
}

async function fromRecord(record: StoredQueueRecord): Promise<OfflineQueuedUpload> {
  const images = await Promise.all(
    (record.imageBlobs ?? []).map(async (item) => ({
      mimeType: item.mimeType || item.blob.type || "image/jpeg",
      base64: await blobToBase64(item.blob),
    }))
  );
  const photoUrls = await Promise.all((record.photoBlobs ?? []).map((b) => blobToDataUrl(b)));
  return {
    id: record.id,
    images,
    photoUrls,
    typeHint: record.typeHint,
    keepPhoto: record.keepPhoto,
    createdAt: record.createdAt,
    ...(record.imageHash ? { imageHash: record.imageHash } : {}),
    ...(record.scanHints ? { scanHints: record.scanHints } : {}),
  };
}

export function buildMetadataList(records: StoredQueueRecord[]): OfflineQueueMetadataItem[] {
  return records.map((r) => ({
    id: r.id,
    typeHint: r.typeHint,
    keepPhoto: r.keepPhoto,
    imageCount: r.imageBlobs?.length ?? 0,
    createdAt: r.createdAt,
  }));
}

function writeQueueMetadata(meta: OfflineQueueMetadataItem[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (meta.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_META_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_META_KEY, JSON.stringify(meta));
    }
  } catch {
    // Metadata sync is best-effort; IndexedDB holds source of truth
  }
}

export function readQueueMetadataCount(): number {
  if (typeof localStorage === "undefined") return 0;
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_META_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

async function getDb(): Promise<IDBPDatabase<OfflineQueueDB> | null> {
  if (typeof indexedDB === "undefined") return null;
  return openDB<OfflineQueueDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("by-created", "createdAt");
      }
    },
  });
}

export async function listOfflineQueue(): Promise<OfflineQueuedUpload[]> {
  const db = await getDb();
  if (!db) return [];
  const records = await db.getAllFromIndex(STORE_NAME, "by-created");
  writeQueueMetadata(buildMetadataList(records));
  return Promise.all(records.map(fromRecord));
}

export async function migrateAndLoadOfflineQueue(): Promise<{
  items: OfflineQueuedUpload[];
  migratedCount: number;
  quotaExceeded: boolean;
}> {
  let migratedCount = 0;
  let quotaExceeded = false;

  const db = await getDb();
  if (!db) {
    return { items: [], migratedCount: 0, quotaExceeded: false };
  }

  if (typeof localStorage !== "undefined") {
    const legacyRaw = localStorage.getItem(LEGACY_OFFLINE_QUEUE_KEY);
    if (legacyRaw) {
      try {
        const legacyItems = JSON.parse(legacyRaw) as OfflineQueuedUpload[];
        if (Array.isArray(legacyItems) && legacyItems.length > 0) {
          for (const item of legacyItems.slice(-MAX_QUEUED_UPLOADS)) {
            if (item && item.id && Array.isArray(item.images)) {
              try {
                await db.put(STORE_NAME, toRecord(item));
                migratedCount += 1;
              } catch (err) {
                if (isQuotaExceededError(err)) {
                  quotaExceeded = true;
                  break;
                }
              }
            }
          }
        }
      } catch {
        // Malformed legacy entry — preserve raw snapshot before clearing legacy key
        try {
          const backupKey = `${LEGACY_OFFLINE_QUEUE_KEY}__corrupt_backup`;
          if (!localStorage.getItem(backupKey)) {
            localStorage.setItem(backupKey, legacyRaw);
          }
        } catch {
          // Best-effort backup
        }
      } finally {
        try {
          localStorage.removeItem(LEGACY_OFFLINE_QUEUE_KEY);
        } catch {
          // Ignore storage removal errors
        }
      }
    }
  }

  const items = await listOfflineQueue();
  return { items, migratedCount, quotaExceeded };
}

export async function enqueueOfflineUpload(upload: OfflineQueuedUpload): Promise<OfflineQueuedUpload[]> {
  const db = await getDb();
  if (!db) {
    throw new OfflineQueueQuotaError("IndexedDB is unavailable in this browser.");
  }

  try {
    const existing = await db.getAllFromIndex(STORE_NAME, "by-created");
    const overflow = Math.max(0, existing.length - (MAX_QUEUED_UPLOADS - 1));
    if (overflow > 0) {
      const tx = db.transaction(STORE_NAME, "readwrite");
      for (let i = 0; i < overflow; i++) {
        await tx.store.delete(existing[i].id);
      }
      await tx.done;
    }

    await db.put(STORE_NAME, toRecord(upload));
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new OfflineQueueQuotaError();
    }
    throw err;
  }

  return listOfflineQueue();
}

export async function removeOfflineUpload(id: string): Promise<OfflineQueuedUpload[]> {
  const db = await getDb();
  if (!db) return [];
  await db.delete(STORE_NAME, id);
  return listOfflineQueue();
}

export async function clearOfflineQueue(): Promise<void> {
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(LEGACY_OFFLINE_QUEUE_KEY);
      localStorage.removeItem(OFFLINE_QUEUE_META_KEY);
    } catch {
      // Ignore
    }
  }
  const db = await getDb();
  if (db) {
    await db.clear(STORE_NAME);
  }
}
