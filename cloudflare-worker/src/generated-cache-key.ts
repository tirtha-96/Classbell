// AUTO-GENERATED from shared/cacheKey.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.
/**
 * Shared image-hash and spec-version cache key utilities.
 * Synced to cloudflare-worker/src/generated-cache-key.ts via `npm run sync:shared`.
 */

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256HexFromString(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return toHex(digest);
}

export async function sha256HexFromBytes(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  let buf: ArrayBuffer;
  if (bytes instanceof ArrayBuffer) {
    buf = bytes;
  } else {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    buf = copy.buffer;
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
  return toHex(digest);
}

/**
 * Derives CACHE_VERSION deterministically from EXTRACTION_PROMPT, VERIFICATION_PROMPT,
 * schema, knowledge modules, and configured model names so prompt/schema/model changes invalidate old caches.
 */
export async function computeSpecCacheVersion(params: {
  extractionPrompt: string;
  verificationPrompt: string;
  schema: unknown;
  models: readonly string[];
  knowledgeModules?: unknown;
}): Promise<string> {
  const payload = JSON.stringify({
    extractionPrompt: params.extractionPrompt,
    verificationPrompt: params.verificationPrompt,
    schema: params.schema,
    models: params.models,
    ...(params.knowledgeModules !== undefined ? { knowledgeModules: params.knowledgeModules } : {}),
  });
  const hex = await sha256HexFromString(payload);
  return hex.slice(0, 12);
}

/**
 * Computes a short deterministic hash of normalized scan hints + routineTypeHint.
 * Returns empty string when no hints and routineTypeHint is default ("auto"/undefined).
 */
export async function computeHintsHash(
  hints?: Record<string, string | undefined> | null,
  routineTypeHint?: string
): Promise<string> {
  const clean: Record<string, string> = {};
  if (hints && typeof hints === "object") {
    for (const key of Object.keys(hints).sort()) {
      const val = hints[key];
      if (typeof val === "string" && val.trim()) {
        clean[key] = val.trim().replace(/\s+/g, " ").toLowerCase();
      }
    }
  }
  const typeNorm = routineTypeHint && routineTypeHint !== "auto" ? routineTypeHint.trim() : "";
  if (Object.keys(clean).length === 0 && !typeNorm) {
    return "";
  }
  const hex = await sha256HexFromString(JSON.stringify({ hints: clean, routineTypeHint: typeNorm || "auto" }));
  return hex.slice(0, 12);
}

/**
 * Computes a deterministic cache hash for 1..N uploaded files before re-encoding.
 * For 1 file, returns its SHA-256 hex digest.
 * For multiple files, returns SHA-256 hex of the ordered list of per-file hashes.
 */
export async function hashOrderedFileHashes(fileHashes: string[]): Promise<string> {
  if (fileHashes.length === 1) {
    return fileHashes[0];
  }
  return sha256HexFromString(JSON.stringify(fileHashes));
}

export async function computeFilesSha256BeforeEncode(files: Blob[]): Promise<string> {
  const perFileHashes = await Promise.all(
    files.map(async (file) => sha256HexFromBytes(await file.arrayBuffer()))
  );
  return hashOrderedFileHashes(perFileHashes);
}

export function buildRoutineCacheKey(
  cacheVersion: string,
  imageHash: string,
  hintsHash?: string
): string {
  return hintsHash
    ? `rc:${cacheVersion}:${imageHash}:${hintsHash}`
    : `rc:${cacheVersion}:${imageHash}`;
}
