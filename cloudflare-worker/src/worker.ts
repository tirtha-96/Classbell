import {
  BD_CORE_KNOWLEDGE,
  BD_TYPE_MODULES,
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  RESPONSE_SCHEMA,
  VERIFICATION_PROMPT,
} from "./generated-spec";
import { ERROR_CODES, type ClassBellErrorCode } from "./generated-error-codes";
import {
  buildRoutineCacheKey,
  computeHintsHash,
  computeSpecCacheVersion,
  hashOrderedFileHashes,
  sha256HexFromString,
} from "./generated-cache-key";
import {
  composeExtractionPrompt,
  normalizeScanHints,
  type ScanUserHints,
} from "./generated-bd-knowledge";
import { validateExtractedRoutine, type RawExtractedRoutine } from "./generated-validator";

interface ExecutionContextLike {
  waitUntil?(promise: Promise<unknown>): void;
}

interface KVStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  GEMINI_API_KEY: string;
  APP_SECRET: string;
  APP_SECRET_PREVIOUS?: string;
  ADMIN_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
  DISABLE_AI?: string;
  GLOBAL_DAILY_CAP?: string;
  CALL2_MAX_CAP_PERCENT?: string;
  GEMINI_MODEL_CALL1?: string;
  GEMINI_MODEL_CALL2?: string;
  CLASSBELL_CACHE?: KVStore;
  CLASSBELL_DB?: D1Database;
}

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const DAILY_CAP_PER_INSTALL = 15;
const DAILY_CAP_PER_IP = 40;
const DEFAULT_GLOBAL_DAILY_CAP = 1200;
const STATS_METRICS = [
  "analyses",
  "success",
  "failures",
  "call1",
  "call2",
  "flagged",
  "max_tokens",
  "rate_429",
] as const;

function constantTimeEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function parseAllowedOrigins(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((o) => o.trim())
    .filter((o) => Boolean(o) && o !== "*");
}

function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin")?.trim() ?? "";
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGIN);
  const headers: Record<string, string> = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-App-Secret, X-Install-Id, Authorization, X-Admin-Token",
    "Access-Control-Max-Age": "86400",
  };
  if (origin && allowed.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function isOriginAllowedForBrowserSpa(request: Request, env: Env): boolean {
  const origin = request.headers.get("Origin")?.trim() ?? "";
  if (!origin) return false;
  const allowed = parseAllowedOrigins(env.ALLOWED_ORIGIN);
  return allowed.includes(origin);
}

function isAuthorizedClient(request: Request, env: Env): boolean {
  const appSecret = request.headers.get("X-App-Secret") ?? "";
  if (appSecret) {
    if (env.APP_SECRET && constantTimeEquals(appSecret, env.APP_SECRET)) {
      return true;
    }
    if (env.APP_SECRET_PREVIOUS && constantTimeEquals(appSecret, env.APP_SECRET_PREVIOUS)) {
      return true;
    }
    return false;
  }
  return isOriginAllowedForBrowserSpa(request, env);
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

function errorJsonResponse(
  code: ClassBellErrorCode | string,
  status: number,
  retryable: boolean,
  message?: string,
  extraHeaders: Record<string, string> = {},
  extra: Record<string, unknown> = {}
): Response {
  return jsonResponse(
    {
      ok: false,
      code,
      error: code,
      retryable,
      ...(message ? { message } : {}),
      ...extra,
    },
    status,
    extraHeaders
  );
}

const RESULT_CACHE_TTL_SECONDS = 60 * 60 * 24 * 60; // 60 days

async function storeGet(env: Env, key: string): Promise<string | null> {
  if (env.CLASSBELL_CACHE) {
    try {
      return await env.CLASSBELL_CACHE.get(key);
    } catch {
      return null;
    }
  }
  if (env.CLASSBELL_DB) {
    try {
      const row = await env.CLASSBELL_DB.prepare(
        "SELECT value, expires_at FROM kv_cache WHERE key = ?1"
      )
        .bind(key)
        .first<{ value: string; expires_at: number | null }>();
      if (!row) return null;
      if (row.expires_at && Date.now() > row.expires_at) return null;
      return row.value;
    } catch {
      return null;
    }
  }
  return null;
}

async function storePut(
  env: Env,
  key: string,
  value: string,
  ttlSeconds: number,
  options?: { warnOnFail?: boolean }
): Promise<void> {
  if (env.CLASSBELL_CACHE) {
    try {
      await env.CLASSBELL_CACHE.put(key, value, { expirationTtl: ttlSeconds });
    } catch (err) {
      if (options?.warnOnFail) {
        console.warn(
          "[ClassBell KV] Write skipped (daily write limit or KV failure):",
          err instanceof Error ? err.message : String(err)
        );
      }
    }
    return;
  }
  if (env.CLASSBELL_DB) {
    try {
      const expiresAt = Date.now() + ttlSeconds * 1000;
      await env.CLASSBELL_DB.prepare(
        "INSERT OR REPLACE INTO kv_cache (key, value, expires_at) VALUES (?1, ?2, ?3)"
      )
        .bind(key, value, expiresAt)
        .run();
    } catch {
      // Non-fatal if schema not initialized yet
    }
  }
}

async function storeDelete(env: Env, key: string): Promise<void> {
  if (env.CLASSBELL_CACHE) {
    try {
      await env.CLASSBELL_CACHE.delete(key);
    } catch {
      // Non-fatal
    }
    return;
  }
  if (env.CLASSBELL_DB) {
    try {
      await env.CLASSBELL_DB.prepare("DELETE FROM kv_cache WHERE key = ?1")
        .bind(key)
        .run();
    } catch {
      // Ignore cleanup failures
    }
  }
}

async function incrementStat(env: Env, date: string, metric: string, delta = 1): Promise<void> {
  if (env.CLASSBELL_DB) {
    try {
      await env.CLASSBELL_DB.prepare(
        "INSERT INTO daily_stats (date, metric, count) VALUES (?1, ?2, ?3) ON CONFLICT(date, metric) DO UPDATE SET count = count + ?3"
      )
        .bind(date, metric, delta)
        .run();
      return;
    } catch {
      // Fall through to KV counter if D1 table isn't initialized
    }
  }
  if (env.CLASSBELL_CACHE) {
    try {
      const key = `stats:${date}:${metric}`;
      const current = Number((await env.CLASSBELL_CACHE.get(key)) ?? "0");
      await env.CLASSBELL_CACHE.put(key, String(current + delta), { expirationTtl: 60 * 60 * 24 * 35 });
    } catch {
      // Non-fatal if KV daily write limit is reached
    }
  }
}

function resolveConfiguredModels(env: Env): {
  call1: string;
  call2: string;
  fallbackOrder: string[];
} {
  const call1 = env.GEMINI_MODEL_CALL1?.trim() || MODEL_CONFIG.roles.call1;
  const call2 = env.GEMINI_MODEL_CALL2?.trim() || MODEL_CONFIG.roles.call2;
  const fallbackOrder = Array.from(new Set([call1, call2, ...MODEL_CONFIG.fallbackOrder]));
  return { call1, call2, fallbackOrder };
}

async function readDailyStats(env: Env, date: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (env.CLASSBELL_DB) {
    try {
      const rows = await env.CLASSBELL_DB.prepare(
        "SELECT metric, count FROM daily_stats WHERE date = ?1"
      )
        .bind(date)
        .all<{ metric: string; count: number }>();
      for (const row of rows.results ?? []) {
        counts[row.metric] = Number(row.count ?? 0);
      }
      return counts;
    } catch {
      // Fall back to KV
    }
  }
  if (env.CLASSBELL_CACHE) {
    const metricsToCheck = [
      ...STATS_METRICS,
      ...resolveConfiguredModels(env).fallbackOrder.map((m) => `model_fail:${m}`),
    ];
    for (const metric of metricsToCheck) {
      const val = Number((await env.CLASSBELL_CACHE.get(`stats:${date}:${metric}`)) ?? "0");
      if (val > 0) counts[metric] = val;
    }
  }
  return counts;
}

function computeNextUtcMidnightIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0)).toISOString();
}

function resolveGlobalDailyCap(env: Env): number {
  const parsed = Number(env.GLOBAL_DAILY_CAP ?? "");
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_GLOBAL_DAILY_CAP;
}

function resolveCall2ThresholdRatio(env: Env): number {
  const raw = env.CALL2_MAX_CAP_PERCENT?.trim().toLowerCase() ?? "";
  if (!raw) return 0.7;
  if (raw === "off" || raw === "false" || raw === "disabled") return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  if (parsed <= 1) return parsed;
  return Math.min(1, parsed / 100);
}

async function isCall2Allowed(
  env: Env,
  today: string,
  knownGlobalUsage?: number
): Promise<boolean> {
  const threshold = resolveCall2ThresholdRatio(env);
  if (threshold <= 0) return false;
  if (!env.CLASSBELL_CACHE && !env.CLASSBELL_DB) return true;
  const globalCap = resolveGlobalDailyCap(env);
  const currentGlobal =
    typeof knownGlobalUsage === "number"
      ? knownGlobalUsage
      : Number((await storeGet(env, `quota:global:${today}`)) ?? "0");
  return currentGlobal <= Math.floor(globalCap * threshold);
}

async function checkAndIncrementDailyQuota(
  env: Env,
  installId: string,
  ip: string,
  today: string
): Promise<{ allowed: boolean; code?: string; reason?: string; globalUsage?: number }> {
  if (!env.CLASSBELL_CACHE && !env.CLASSBELL_DB) {
    return { allowed: true, globalUsage: 0 };
  }

  const globalCap = resolveGlobalDailyCap(env);
  const globalKey = `quota:global:${today}`;
  const currentGlobal = Number((await storeGet(env, globalKey)) ?? "0");
  if (currentGlobal >= globalCap) {
    return {
      allowed: false,
      code: ERROR_CODES.DAILY_CAP_REACHED,
      reason: "Daily free cloud scan limit reached. Please try again tomorrow, use offline OCR, or deploy with your own Gemini API key.",
    };
  }

  if (installId) {
    const key = `quota:install:${today}:${installId}`;
    const current = Number((await storeGet(env, key)) ?? "0");
    if (current >= DAILY_CAP_PER_INSTALL) {
      return {
        allowed: false,
        code: ERROR_CODES.DAILY_CAP_REACHED,
        reason: "Daily scan limit reached for this device. Try again tomorrow or use offline scanning.",
      };
    }
    await storePut(env, key, String(current + 1), 86400);
  }
  if (ip) {
    const ipKey = `quota:ip:${today}:${ip}`;
    const currentIp = Number((await storeGet(env, ipKey)) ?? "0");
    if (currentIp >= DAILY_CAP_PER_IP) {
      return {
        allowed: false,
        code: ERROR_CODES.DAILY_CAP_REACHED,
        reason: "Daily scan limit reached for this network. Try again tomorrow or use offline scanning.",
      };
    }
    await storePut(env, ipKey, String(currentIp + 1), 86400);
  }

  const nextGlobal = currentGlobal + 1;
  await storePut(env, globalKey, String(nextGlobal), 86400);
  return { allowed: true, globalUsage: nextGlobal };
}

async function sleepWithJitter(attempt: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 250);
  const waitMs = Math.min(4000, 600 * Math.pow(2, attempt) + jitter);
  await new Promise((r) => setTimeout(r, waitMs));
}

async function callGeminiWithFallback(
  env: Env,
  systemInstruction: string,
  parts: Array<Record<string, unknown>>,
  today: string,
  useSimpleSchema = false,
  preferredModel: string = MODEL_CONFIG.roles.call1
): Promise<{ modelUsed: string; payload: unknown; finishReason?: string }> {
  let lastErrorStatus = 503;
  let lastErrorCode: string = ERROR_CODES.AI_UNAVAILABLE;
  let lastErrorDetail = "UPSTREAM_FAILED";
  let lastErrorRetryable = true;
  const now = Date.now();

  const fullSchema = RESPONSE_SCHEMA as {
    properties?: Record<string, unknown>;
  };
  const activeSchema = useSimpleSchema && fullSchema.properties
    ? {
        type: "OBJECT",
        properties: {
          documentType: fullSchema.properties.documentType,
          title: fullSchema.properties.title,
          sectionsDetected: fullSchema.properties.sectionsDetected,
          warnings: fullSchema.properties.warnings,
          documentIssues: fullSchema.properties.documentIssues,
          entries: fullSchema.properties.entries,
        },
        required: ["documentType", "entries"],
      }
    : RESPONSE_SCHEMA;

  const configured = resolveConfiguredModels(env);
  const candidates: string[] = [];
  const orderedModels = Array.from(new Set([preferredModel, ...configured.fallbackOrder]));
  for (const modelId of orderedModels) {
    const cooldownRaw = await storeGet(env, `cooldown:${modelId}`);
    const until = cooldownRaw ? Number(cooldownRaw) : 0;
    if (until <= now) {
      candidates.push(modelId);
    }
  }
  const ordered = candidates.length > 0 ? candidates : orderedModels;

  for (const modelId of ordered) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`;
    let tokenBudget = 8192;

    for (let attempt = 0; attempt < 3; attempt++) {
      const thinkingLevel = (MODEL_CONFIG.thinkingLevels as Record<string, string | undefined>)[modelId];
      const generationConfig: Record<string, unknown> = {
        responseMimeType: "application/json",
        responseSchema: activeSchema,
        maxOutputTokens: tokenBudget,
      };
      if (thinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel };
      }

      const callController = new AbortController();
      const callTimer = setTimeout(() => callController.abort(), 45_000);
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY,
          },
          signal: callController.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts }],
            generationConfig,
          }),
        });
      } catch {
        clearTimeout(callTimer);
        lastErrorStatus = 504;
        lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
        lastErrorDetail = "UPSTREAM_TIMEOUT";
        lastErrorRetryable = true;
        await incrementStat(env, today, `model_fail:${modelId}`);
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }
      clearTimeout(callTimer);

      if (response.ok) {
        const result = (await response.json()) as {
          candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
        };
        const finishReason = String(result.candidates?.[0]?.finishReason ?? "");
        const rawText = result.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
        try {
          const parsed = JSON.parse(rawText);
          if (finishReason === "MAX_TOKENS") {
            await incrementStat(env, today, "max_tokens");
            if (tokenBudget < 16384) {
              tokenBudget = 16384;
              continue;
            }
            lastErrorStatus = 503;
            lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
            lastErrorDetail = "MAX_TOKENS";
            lastErrorRetryable = true;
            await incrementStat(env, today, `model_fail:${modelId}`);
            break;
          }
          return { modelUsed: modelId, payload: parsed, finishReason };
        } catch {
          if (tokenBudget < 16384 && attempt < 2) {
            tokenBudget = 16384;
            continue;
          }
          lastErrorStatus = 503;
          lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
          lastErrorDetail = "INVALID_MODEL_JSON";
          lastErrorRetryable = true;
          await incrementStat(env, today, `model_fail:${modelId}`);
          break;
        }
      }

      if (response.status === 401 || response.status === 403) {
        await incrementStat(env, today, `model_fail:${modelId}`);
        throw {
          status: 503,
          code: ERROR_CODES.AI_UNAVAILABLE,
          detail: `GEMINI_AUTH_${response.status}`,
          retryable: false,
        };
      }

      if (response.status === 400 && !useSimpleSchema) {
        const errText = await response.text();
        if (/schema|constraint|too many states|invalid_argument/i.test(errText)) {
          return callGeminiWithFallback(env, systemInstruction, parts, today, true, preferredModel);
        }
        lastErrorStatus = 503;
        lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
        lastErrorDetail = "MODEL_REQUEST_FAILED";
        lastErrorRetryable = false;
        await incrementStat(env, today, `model_fail:${modelId}`);
        break;
      }

      if (response.status === 429) {
        await incrementStat(env, today, "rate_429");
        const text = await response.text();
        const lower = text.toLowerCase();
        if (lower.includes("resource_exhausted") || lower.includes("daily") || lower.includes("quota")) {
          lastErrorStatus = 429;
          lastErrorCode = ERROR_CODES.QUOTA_EXHAUSTED;
          lastErrorDetail = "QUOTA_EXHAUSTED";
          lastErrorRetryable = false;
          await incrementStat(env, today, `model_fail:${modelId}`);
          await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
          break;
        }
        lastErrorStatus = 429;
        lastErrorCode = ERROR_CODES.RATE_LIMITED;
        lastErrorDetail = "RATE_LIMITED";
        lastErrorRetryable = true;
        if (attempt < 2) {
          await sleepWithJitter(attempt);
          continue;
        }
        await incrementStat(env, today, `model_fail:${modelId}`);
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }

      if (response.status === 503 || response.status === 500 || response.status === 502 || response.status === 504) {
        lastErrorStatus = 503;
        lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
        lastErrorDetail = "UPSTREAM_UNAVAILABLE";
        lastErrorRetryable = true;
        if (attempt < 2) {
          await sleepWithJitter(attempt);
          continue;
        }
        await incrementStat(env, today, `model_fail:${modelId}`);
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }

      if (response.status === 404) {
        lastErrorStatus = 503;
        lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
        lastErrorDetail = "MODEL_NOT_FOUND";
        lastErrorRetryable = false;
        await incrementStat(env, today, `model_fail:${modelId}`);
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }

      lastErrorStatus = 503;
      lastErrorCode = ERROR_CODES.AI_UNAVAILABLE;
      lastErrorDetail = `MODEL_HTTP_${response.status}`;
      lastErrorRetryable = false;
      await incrementStat(env, today, `model_fail:${modelId}`);
      break;
    }
  }

  throw {
    status: lastErrorStatus,
    code: lastErrorCode,
    detail: lastErrorDetail,
    retryable: lastErrorRetryable,
  };
}

async function extractWithRecovery(
  env: Env,
  systemInstruction: string,
  parts: Array<Record<string, unknown>>,
  images: Array<{ mimeType: string; base64: string; pageIndex?: number }>,
  preferredModel: string,
  today: string
): Promise<{ modelUsed: string; payload: Record<string, unknown>; partialReview: boolean }> {
  try {
    const result = await callGeminiWithFallback(env, systemInstruction, parts, today, false, preferredModel);
    if (!result.payload || typeof result.payload !== "object" || Array.isArray(result.payload)) {
      throw { status: 503, code: ERROR_CODES.AI_UNAVAILABLE, detail: "INVALID_MODEL_JSON", retryable: true };
    }
    return {
      modelUsed: result.modelUsed,
      payload: result.payload as Record<string, unknown>,
      partialReview: false,
    };
  } catch (error) {
    const errObj = error as { code?: string; detail?: string };
    if (errObj?.detail !== "MAX_TOKENS" && errObj?.detail !== "INVALID_MODEL_JSON") throw error;

    const textParts = parts.filter((part) => !("inlineData" in part));
    const slices: Array<{
      pageIndex?: number;
      image?: { mimeType: string; base64: string; pageIndex?: number };
      note: string;
    }> = images.length > 1
      ? images.map((image, index) => ({
          pageIndex: image.pageIndex ?? index,
          image,
          note: `Extract only entries from pageIndex=${image.pageIndex ?? index}.`,
        }))
      : [
          { note: "Extract only entries for Saturday, Sunday, Monday, Tuesday (first half of week or rows)." },
          { note: "Extract only entries for Wednesday, Thursday, Friday (second half of week or rows)." },
        ];

    let base: Record<string, unknown> | null = null;
    let modelUsed = preferredModel;
    const entries: Array<Record<string, unknown>> = [];
    for (const slice of slices) {
      const imageParts = slice.image
        ? [{ inlineData: { mimeType: slice.image.mimeType || "image/jpeg", data: slice.image.base64 } }]
        : parts.filter((part) => "inlineData" in part);
      const recovered = await callGeminiWithFallback(
        env,
        systemInstruction,
        [
          ...imageParts,
          ...textParts,
          { text: `${slice.note} Do not include entries outside this slice. Keep the full schema.` },
        ],
        today,
        false,
        preferredModel
      );
      if (!recovered.payload || typeof recovered.payload !== "object" || Array.isArray(recovered.payload)) {
        throw { status: 502, code: "INVALID_MODEL_JSON" };
      }
      const data = recovered.payload as Record<string, unknown>;
      if (!base) base = data;
      modelUsed = recovered.modelUsed;
      const recoveredEntries = Array.isArray(data.entries)
        ? data.entries as Array<Record<string, unknown>>
        : [];
      for (const entry of recoveredEntries) {
        entries.push({
          ...entry,
          ...(slice.pageIndex === undefined ? {} : { pageIndex: entry.pageIndex ?? slice.pageIndex }),
          needsReview: true,
          reviewReason: [entry.reviewReason, "Partial extraction recovery — please review this entry"]
            .filter(Boolean)
            .join("; "),
        });
      }
    }

    const message = "Partial extraction recovered by splitting the routine. Please review every entry and check for missed rows.";
    const warnings = Array.isArray(base?.warnings) ? base.warnings as string[] : [];
    const issues = Array.isArray(base?.documentIssues) ? base.documentIssues as string[] : [];
    return {
      modelUsed,
      partialReview: true,
      payload: {
        ...(base ?? { documentType: "unknown" }),
        entries,
        warnings: [...warnings, message],
        documentIssues: [...issues, message],
        partialReview: true,
      },
    };
  }
}

function passesRoutineValidator(payload: Record<string, unknown>, todayIso?: string): boolean {
  try {
    const raw = payload as unknown as RawExtractedRoutine;
    if (!raw || raw.documentType === "not_a_routine") return false;
    const report = validateExtractedRoutine(raw, 50, { todayIso });
    return report.entries.length > 0 && !report.isPhotoUnclear && report.blockingCount === 0;
  } catch {
    return false;
  }
}

function scheduleBackground(ctx: ExecutionContextLike | undefined, promise: Promise<unknown>): void {
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise);
  } else {
    void promise;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      const origin = request.headers.get("Origin")?.trim() ?? "";
      const allowed = parseAllowedOrigins(env.ALLOWED_ORIGIN);
      if (origin && allowed.length > 0 && !allowed.includes(origin)) {
        return new Response(null, { status: 403, headers: { Vary: "Origin" } });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse(
        {
          ok: true,
          service: "classbell-proxy",
          aiEnabled: env.DISABLE_AI !== "true",
        },
        200,
        corsHeaders
      );
    }

    if (request.method === "GET" && url.pathname === "/admin/stats") {
      const bearer = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
      const token = bearer || (request.headers.get("X-Admin-Token") ?? "").trim();
      if (!env.ADMIN_TOKEN || !constantTimeEquals(token, env.ADMIN_TOKEN)) {
        return errorJsonResponse("UNAUTHORIZED_ADMIN", 401, false, "Admin token required.", corsHeaders);
      }

      const dateParam = url.searchParams.get("date");
      const date =
        dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
          ? dateParam
          : new Date().toISOString().slice(0, 10);

      const counts = await readDailyStats(env, date);
      const analyses = counts.analyses ?? 0;
      const success = counts.success ?? 0;
      const failures = counts.failures ?? 0;
      const call1 = counts.call1 ?? 0;
      const call2 = counts.call2 ?? 0;
      const flagged = counts.flagged ?? 0;
      const maxTokens = counts.max_tokens ?? 0;
      const rate429 = counts.rate_429 ?? 0;
      const perModelFailures: Record<string, number> = {};
      for (const [k, v] of Object.entries(counts)) {
        if (k.startsWith("model_fail:") && v > 0) {
          perModelFailures[k.slice("model_fail:".length)] = v;
        }
      }

      const round = (n: number) => Math.round(n * 1000) / 1000;
      return jsonResponse(
        {
          date,
          globalDailyCap: resolveGlobalDailyCap(env),
          analyses,
          success,
          failures,
          successRate: analyses > 0 ? round(success / analyses) : 0,
          avgCallsPerAnalysis: call1 > 0 ? round((call1 + call2) / call1) : analyses > 0 ? 1 : 0,
          flaggedRate: success > 0 ? round(flagged / success) : 0,
          maxTokensRate: analyses > 0 ? round(maxTokens / analyses) : 0,
          rate429Rate: analyses > 0 ? round(rate429 / analyses) : 0,
          perModelFailures,
        },
        200,
        corsHeaders
      );
    }

    if (request.method !== "POST") {
      return errorJsonResponse("METHOD_NOT_ALLOWED", 405, false, "Method not allowed.", corsHeaders);
    }

    if (env.DISABLE_AI === "true") {
      return errorJsonResponse(
        ERROR_CODES.AI_DISABLED,
        503,
        false,
        "Online AI scanning is paused. Use offline scanning or manual entry.",
        corsHeaders,
        { fallbackRecommended: true }
      );
    }

    if (!isAuthorizedClient(request, env)) {
      return errorJsonResponse(
        "UNAUTHORIZED_APP_CLIENT",
        401,
        false,
        "Unauthorized app client.",
        corsHeaders
      );
    }

    if (!env.GEMINI_API_KEY) {
      return errorJsonResponse(
        ERROR_CODES.AI_UNAVAILABLE,
        503,
        false,
        "Online AI scanning is not configured on this server. Add classes manually or import a CR link.",
        corsHeaders,
        { fallbackRecommended: true }
      );
    }

    const contentLength = Number(request.headers.get("Content-Length") ?? "0");
    if (contentLength > MODEL_CONFIG.maxPayloadBytes) {
      return errorJsonResponse("PAYLOAD_TOO_LARGE", 413, false, "Upload exceeds 12 MB limit.", corsHeaders);
    }

    const utcToday = new Date().toISOString().slice(0, 10);
    let statRecordedAnalysis = false;

    try {
      const rawText = await request.text();
      if (rawText.length > MODEL_CONFIG.maxPayloadBytes) {
        return errorJsonResponse("PAYLOAD_TOO_LARGE", 413, false, "Upload exceeds 12 MB limit.", corsHeaders);
      }

      let body: {
        images?: Array<{ mimeType: string; base64: string; pageIndex?: number }>;
        imageHash?: string;
        today?: string;
        routineTypeHint?: "auto" | "weekly" | "exam";
        scanHints?: ScanUserHints | null;
        previousJson?: unknown;
      };
      try {
        body = JSON.parse(rawText);
      } catch {
        return errorJsonResponse("INVALID_REQUEST_JSON", 400, false, "Invalid JSON request body.", corsHeaders);
      }
      const scanHints = normalizeScanHints(body.scanHints);

      const images = body.images ?? [];
      if (!Array.isArray(images) || images.length === 0 || images.length > MODEL_CONFIG.maxImagesPerRequest) {
        return errorJsonResponse("INVALID_IMAGE_COUNT", 400, false, "Please upload 1 to 4 routine pages.", corsHeaders);
      }

      for (const img of images) {
        const mime = (img.mimeType || "image/jpeg").toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mime)) {
          return errorJsonResponse("UNSUPPORTED_MIME_TYPE", 400, false, "Only JPG, PNG, WebP, or PDF files are supported.", corsHeaders);
        }
      }

      const promptToday =
        typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
          ? body.today
          : utcToday;

      const configuredModels = resolveConfiguredModels(env);
      const cacheVersion = await computeSpecCacheVersion({
        extractionPrompt: EXTRACTION_PROMPT,
        verificationPrompt: VERIFICATION_PROMPT,
        schema: RESPONSE_SCHEMA,
        models: [configuredModels.call1, configuredModels.call2],
        knowledgeModules: { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES },
      });

      const clientImageHash =
        typeof body.imageHash === "string" && /^[a-f0-9]{16,128}$/i.test(body.imageHash.trim())
          ? body.imageHash.trim().toLowerCase()
          : "";
      const imageHash =
        clientImageHash ||
        (await hashOrderedFileHashes(
          await Promise.all(images.map((i) => sha256HexFromString(`${i.mimeType}:${i.base64}`)))
        ));
      const hintsHash = await computeHintsHash(
        scanHints as Record<string, string | undefined> | null,
        body.routineTypeHint
      );

      const isVerify = url.pathname === "/v1/verify-routine" && Boolean(body.previousJson);
      const cacheKey = isVerify
        ? buildRoutineCacheKey(
            cacheVersion,
            `verify:${await sha256HexFromString(JSON.stringify({ imageHash, prev: body.previousJson }))}`,
            hintsHash
          )
        : buildRoutineCacheKey(cacheVersion, imageHash, hintsHash);

      const cachedRaw = await storeGet(env, cacheKey);
      if (cachedRaw) {
        try {
          const cachedParsed = JSON.parse(cachedRaw) as Record<string, unknown>;
          const verifyAllowed = isVerify ? false : await isCall2Allowed(env, utcToday);
          return jsonResponse(
            { ...cachedParsed, cached: true, verifyAllowed },
            200,
            { "X-ClassBell-Cache": "HIT", ...corsHeaders }
          );
        } catch {
          // Corrupted cache entry; fall through to live analysis
        }
      }

      if (isVerify && !(await isCall2Allowed(env, utcToday))) {
        return jsonResponse(
          {
            modelUsed: null,
            result: null,
            skipped: true,
            reason: "GLOBAL_CAP_THRESHOLD",
            verifyAllowed: false,
            cached: false,
          },
          200,
          corsHeaders
        );
      }

      const installId = (request.headers.get("X-Install-Id") ?? "").trim();
      const clientIp = (request.headers.get("CF-Connecting-IP") ?? "").trim();
      const inFlightKey = installId ? `inflight:${installId}` : clientIp ? `inflight:ip:${clientIp}` : "";

      if (inFlightKey && (env.CLASSBELL_CACHE || env.CLASSBELL_DB)) {
        const active = await storeGet(env, inFlightKey);
        if (active) {
          return errorJsonResponse(
            ERROR_CODES.RATE_LIMITED,
            429,
            true,
            "Another analysis is already running on this device. Please wait.",
            corsHeaders,
            { fallbackRecommended: false }
          );
        }
        await storePut(env, inFlightKey, "1", 60);
      }

      try {
        const quota = await checkAndIncrementDailyQuota(env, installId, clientIp, utcToday);
        if (!quota.allowed) {
          await incrementStat(env, utcToday, "rate_429");
          const resetAt = computeNextUtcMidnightIso();
          const retryAfterSec = Math.max(60, Math.ceil((Date.parse(resetAt) - Date.now()) / 1000));
          return errorJsonResponse(
            quota.code ?? ERROR_CODES.DAILY_CAP_REACHED,
            429,
            false,
            quota.reason,
            { ...corsHeaders, "Retry-After": String(retryAfterSec) },
            { fallbackRecommended: true, resetAt }
          );
        }

        await incrementStat(env, utcToday, "analyses");
        await incrementStat(env, utcToday, isVerify ? "call2" : "call1");
        statRecordedAnalysis = true;

        const systemInstruction = isVerify
          ? VERIFICATION_PROMPT.replace("{TODAY}", promptToday)
          : composeExtractionPrompt(EXTRACTION_PROMPT, {
              today: promptToday,
              hints: scanHints,
              routineTypeHint: body.routineTypeHint ?? "auto",
            });

        const parts: Array<Record<string, unknown>> = [];
        images.forEach((img, idx) => {
          if (images.length > 1) {
            parts.push({ text: `Page ${idx + 1} of ${images.length} (pageIndex=${img.pageIndex ?? idx}):` });
          }
          parts.push({
            inlineData: {
              mimeType: img.mimeType || "image/jpeg",
              data: img.base64,
            },
          });
        });

        if (isVerify) {
          parts.push({
            text: `Today is ${promptToday}. Call-1 extracted JSON to verify independently:\n${JSON.stringify(body.previousJson)}`,
          });
        } else {
          const hintText =
            body.routineTypeHint && body.routineTypeHint !== "auto"
              ? `Today is ${promptToday}. User hint: this is likely a ${body.routineTypeHint} routine. Extract all entries following the schema.`
              : `Today is ${promptToday}. Extract all classes, labs, exams, or seat-plan sessions from these routine page(s) following the schema.`;
          parts.push({ text: hintText });
        }

        const preferredModel = isVerify ? configuredModels.call2 : configuredModels.call1;
        const { modelUsed, payload, partialReview } = await extractWithRecovery(
          env,
          systemInstruction,
          parts,
          images,
          preferredModel,
          utcToday
        );

        await incrementStat(env, utcToday, "success");
        const entries = Array.isArray(payload.entries) ? (payload.entries as Array<Record<string, unknown>>) : [];
        if (partialReview || entries.some((entry) => entry.needsReview === true || Number(entry.confidence ?? 1) < 0.85)) {
          await incrementStat(env, utcToday, "flagged");
        }

        // Zero-PII structured operational log
        console.info(JSON.stringify({ event: "analysis_ok", mode: isVerify ? "verify" : "extract", modelUsed, partialReview }));

        if (passesRoutineValidator(payload, promptToday)) {
          const cacheBody = JSON.stringify({ modelUsed, result: payload, partialReview });
          scheduleBackground(
            ctx,
            storePut(env, cacheKey, cacheBody, RESULT_CACHE_TTL_SECONDS, { warnOnFail: true })
          );
        }
        const verifyAllowed = isVerify ? false : await isCall2Allowed(env, utcToday, quota.globalUsage);
        return jsonResponse(
          { modelUsed, result: payload, partialReview, cached: false, verifyAllowed },
          200,
          corsHeaders
        );
      } catch (innerErr: unknown) {
        if (statRecordedAnalysis) {
          await incrementStat(env, utcToday, "failures");
        }
        throw innerErr;
      } finally {
        if (inFlightKey && (env.CLASSBELL_CACHE || env.CLASSBELL_DB)) {
          await storeDelete(env, inFlightKey);
        }
      }
    } catch (err: unknown) {
      const e = err as { status?: number; code?: string; detail?: string; retryable?: boolean };
      const status = typeof e?.status === "number" && e.status >= 400 && e.status <= 599 ? e.status : 503;
      const code = e?.code ?? ERROR_CODES.AI_UNAVAILABLE;
      const retryable = typeof e?.retryable === "boolean" ? e.retryable : status >= 500 || status === 429;
      console.error(JSON.stringify({ event: "analysis_err", status, code, detail: e?.detail }));

      const message =
        code === ERROR_CODES.QUOTA_EXHAUSTED
          ? "Free-tier AI quota is exhausted right now. Try again later or enter classes manually."
          : code === ERROR_CODES.RATE_LIMITED || status === 429
          ? "Too many scans right now. Try again shortly or use offline OCR."
          : code === ERROR_CODES.AI_UNAVAILABLE && !retryable
          ? "Online AI scanning is unavailable on this server. Offline scanner or manual entry is ready."
          : "Online reader temporarily busy. Offline scanner or manual entry is ready.";

      return errorJsonResponse(
        code,
        status,
        retryable,
        message,
        corsHeaders,
        {
          ...(e?.detail ? { detail: e.detail } : {}),
          fallbackRecommended: true,
        }
      );
    }
  },
};
