import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  RESPONSE_SCHEMA,
  VERIFICATION_PROMPT,
} from "./generated-spec";

interface KVStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  GEMINI_API_KEY: string;
  APP_SECRET: string;
  ALLOWED_ORIGIN?: string;
  DISABLE_AI?: string;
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

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function storeGet(env: Env, key: string): Promise<string | null> {
  if (env.CLASSBELL_CACHE) {
    return env.CLASSBELL_CACHE.get(key);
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

async function storePut(env: Env, key: string, value: string, ttlSeconds: number): Promise<void> {
  if (env.CLASSBELL_CACHE) {
    await env.CLASSBELL_CACHE.put(key, value, { expirationTtl: ttlSeconds });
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
    await env.CLASSBELL_CACHE.delete(key);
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

async function checkAndIncrementDailyQuota(
  env: Env,
  installId: string,
  ip: string,
  today: string
): Promise<{ allowed: boolean; reason?: string }> {
  if (!env.CLASSBELL_CACHE && !env.CLASSBELL_DB) {
    return { allowed: true };
  }
  if (installId) {
    const key = `quota:install:${today}:${installId}`;
    const current = Number((await storeGet(env, key)) ?? "0");
    if (current >= DAILY_CAP_PER_INSTALL) {
      return { allowed: false, reason: "Daily scan limit reached for this device." };
    }
    await storePut(env, key, String(current + 1), 86400);
  }
  if (ip) {
    const ipKey = `quota:ip:${today}:${ip}`;
    const currentIp = Number((await storeGet(env, ipKey)) ?? "0");
    if (currentIp >= DAILY_CAP_PER_IP) {
      return { allowed: false, reason: "Daily scan limit reached for this network." };
    }
    await storePut(env, ipKey, String(currentIp + 1), 86400);
  }
  return { allowed: true };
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
  useSimpleSchema = false
): Promise<{ modelUsed: string; payload: unknown; finishReason?: string }> {
  let lastErrorStatus = 500;
  let lastErrorCode = "UPSTREAM_FAILED";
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

  const candidates: string[] = [];
  for (const modelId of MODEL_CONFIG.fallbackOrder) {
    const cooldownRaw = await storeGet(env, `cooldown:${modelId}`);
    const until = cooldownRaw ? Number(cooldownRaw) : 0;
    if (until <= now) {
      candidates.push(modelId);
    }
  }
  const ordered = candidates.length > 0 ? candidates : [...MODEL_CONFIG.fallbackOrder];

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
        lastErrorCode = "UPSTREAM_TIMEOUT";
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }
      clearTimeout(callTimer);

      if (response.ok) {
        const result = (await response.json()) as {
          candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
        };
        const finishReason = result.candidates?.[0]?.finishReason;
        const rawText = result.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
        try {
          const parsed = JSON.parse(rawText);
          if (finishReason === "MAX_TOKENS" && tokenBudget < 16384 && attempt < 2) {
            tokenBudget = 16384;
            continue;
          }
          return { modelUsed: modelId, payload: parsed, finishReason };
        } catch {
          if (tokenBudget < 16384 && attempt < 2) {
            tokenBudget = 16384;
            continue;
          }
          lastErrorStatus = 502;
          lastErrorCode = "INVALID_MODEL_JSON";
          break;
        }
      }

      lastErrorStatus = response.status;
      if (response.status === 400 && !useSimpleSchema) {
        const errText = await response.text();
        if (/schema|constraint|too many states|invalid_argument/i.test(errText)) {
          return callGeminiWithFallback(env, systemInstruction, parts, true);
        }
        lastErrorCode = "MODEL_REQUEST_FAILED";
        break;
      }

      if (response.status === 429) {
        const text = await response.text();
        if (text.toLowerCase().includes("daily") || text.toLowerCase().includes("quota")) {
          lastErrorCode = "DAILY_QUOTA_EXCEEDED";
          await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
          break;
        }
        lastErrorCode = "RATE_LIMITED";
        if (attempt < 2) {
          await sleepWithJitter(attempt);
          continue;
        }
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }

      if (response.status === 503 || response.status === 500 || response.status === 502) {
        lastErrorCode = "UPSTREAM_UNAVAILABLE";
        if (attempt === 0) {
          await sleepWithJitter(0);
          continue;
        }
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }

      if (response.status === 404) {
        lastErrorCode = "MODEL_NOT_FOUND";
        await storePut(env, `cooldown:${modelId}`, String(Date.now() + MODEL_CONFIG.cooldownSeconds * 1000), 120);
        break;
      }

      lastErrorCode = "MODEL_REQUEST_FAILED";
      break;
    }
  }

  throw { status: lastErrorStatus, code: lastErrorCode };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "classbell-proxy",
        aiEnabled: env.DISABLE_AI !== "true",
      });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
    }

    if (env.DISABLE_AI === "true") {
      return jsonResponse(
        {
          error: "AI_DISABLED",
          message: "Online AI scanning is paused. Use offline scanning or manual entry.",
          fallbackRecommended: true,
        },
        503
      );
    }

    const appSecret = request.headers.get("X-App-Secret") ?? "";
    if (!env.APP_SECRET || !constantTimeEquals(appSecret, env.APP_SECRET)) {
      return jsonResponse({ error: "UNAUTHORIZED_APP_CLIENT" }, 401);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: "PROXY_NOT_CONFIGURED", fallbackRecommended: true }, 503);
    }

    const contentLength = Number(request.headers.get("Content-Length") ?? "0");
    if (contentLength > MODEL_CONFIG.maxPayloadBytes) {
      return jsonResponse({ error: "PAYLOAD_TOO_LARGE" }, 413);
    }

    try {
      const rawText = await request.text();
      if (rawText.length > MODEL_CONFIG.maxPayloadBytes) {
        return jsonResponse({ error: "PAYLOAD_TOO_LARGE" }, 413);
      }

      const body = JSON.parse(rawText) as {
        images?: Array<{ mimeType: string; base64: string }>;
        today?: string;
        routineTypeHint?: "auto" | "weekly" | "exam";
        previousJson?: unknown;
      };

      const images = body.images ?? [];
      if (!Array.isArray(images) || images.length === 0 || images.length > MODEL_CONFIG.maxImagesPerRequest) {
        return jsonResponse({ error: "INVALID_IMAGE_COUNT" }, 400);
      }

      for (const img of images) {
        const mime = (img.mimeType || "image/jpeg").toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mime)) {
          return jsonResponse({ error: "UNSUPPORTED_MIME_TYPE" }, 400);
        }
      }

      const today =
        typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
          ? body.today
          : new Date().toISOString().slice(0, 10);

      const isVerify = url.pathname === "/v1/verify-routine" && Boolean(body.previousJson);
      const cacheKey = await sha256Hex(
        JSON.stringify({
          mode: isVerify ? "verify" : "extract",
          hint: body.routineTypeHint ?? "auto",
          images: images.map((i) => `${i.mimeType}:${i.base64}`),
          prev: isVerify ? body.previousJson : null,
        })
      );

      const cachedRaw = await storeGet(env, `result:${cacheKey}`);
      if (cachedRaw) {
        return new Response(cachedRaw, {
          status: 200,
          headers: { "Content-Type": "application/json", "X-ClassBell-Cache": "HIT" },
        });
      }

      const installId = (request.headers.get("X-Install-Id") ?? "").trim();
      const clientIp = (request.headers.get("CF-Connecting-IP") ?? "").trim();
      const inFlightKey = installId ? `inflight:${installId}` : clientIp ? `inflight:ip:${clientIp}` : "";

      if (inFlightKey && (env.CLASSBELL_CACHE || env.CLASSBELL_DB)) {
        const active = await storeGet(env, inFlightKey);
        if (active) {
          return jsonResponse(
            {
              error: "ANALYSIS_IN_FLIGHT",
              message: "Another analysis is already running on this device. Please wait.",
              fallbackRecommended: false,
            },
            429
          );
        }
        await storePut(env, inFlightKey, "1", 60);
      }

      try {
        const quota = await checkAndIncrementDailyQuota(env, installId, clientIp, today);
        if (!quota.allowed) {
          return jsonResponse(
            {
              error: "DAILY_LIMIT_REACHED",
              message: quota.reason,
              fallbackRecommended: true,
            },
            429
          );
        }

        const systemInstruction = (isVerify ? VERIFICATION_PROMPT : EXTRACTION_PROMPT).replace(
          "{TODAY}",
          today
        );

        const parts: Array<Record<string, unknown>> = [];
        images.forEach((img, idx) => {
          if (images.length > 1) {
            parts.push({ text: `Page ${idx + 1} of ${images.length} (pageIndex=${idx}):` });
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
            text: `Today is ${today}. Call-1 extracted JSON to verify independently:\n${JSON.stringify(body.previousJson)}`,
          });
        } else {
          const hintText =
            body.routineTypeHint && body.routineTypeHint !== "auto"
              ? `Today is ${today}. User hint: this is likely a ${body.routineTypeHint} routine. Extract all entries following the schema.`
              : `Today is ${today}. Extract all classes, labs, exams, or seat-plan sessions from these routine page(s) following the schema.`;
          parts.push({ text: hintText });
        }

        const { modelUsed, payload } = await callGeminiWithFallback(env, systemInstruction, parts);
        const responseJson = JSON.stringify({ modelUsed, result: payload });

        await storePut(env, `result:${cacheKey}`, responseJson, 60 * 60 * 24 * 7);
        return jsonResponse({ modelUsed, result: payload });
      } finally {
        if (inFlightKey && (env.CLASSBELL_CACHE || env.CLASSBELL_DB)) {
          await storeDelete(env, inFlightKey);
        }
      }
    } catch (err: unknown) {
      const e = err as { status?: number; code?: string };
      return jsonResponse(
        {
          error: e?.code ?? "ANALYSIS_UNAVAILABLE",
          message:
            e?.status === 429
              ? "Too many scans right now. Try again shortly or use offline OCR."
              : "Online reader temporarily busy. Offline scanner or manual entry is ready.",
          fallbackRecommended: true,
        },
        e?.status === 429 ? 429 : 502
      );
    }
  },
};
