/**
 * Safe localStorage JSON readers that never crash on corrupted or wrong-shape data,
 * and preserve the raw corrupted value under `${key}__corrupt_backup` before falling back.
 */

export function backupCorruptedStorageValue(key: string, raw: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    const backupKey = `${key}__corrupt_backup`;
    // Keep the first raw snapshot so subsequent renders do not overwrite it with empty data
    if (!localStorage.getItem(backupKey)) {
      localStorage.setItem(backupKey, raw);
    }
  } catch {
    // Best-effort backup; ignore storage quota or security errors
  }
}

export function readSafeLocalStorageArray<T>(key: string, fallback: T[] = []): T[] {
  if (typeof localStorage === "undefined") return fallback;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    if (raw === null || raw === "") return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      backupCorruptedStorageValue(key, raw);
      return fallback;
    }
    return parsed as T[];
  } catch {
    if (raw !== null) {
      backupCorruptedStorageValue(key, raw);
    }
    return fallback;
  }
}

export function readSafeLocalStorageObject<T extends object>(key: string, defaults: T): T {
  if (typeof localStorage === "undefined") return { ...defaults };
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
    if (raw === null || raw === "") return { ...defaults };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      backupCorruptedStorageValue(key, raw);
      return { ...defaults };
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      clean[k] = v;
    }
    return { ...defaults, ...(clean as Partial<T>) };
  } catch {
    if (raw !== null) {
      backupCorruptedStorageValue(key, raw);
    }
    return { ...defaults };
  }
}
