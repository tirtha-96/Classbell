import { beforeEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "./worker";
import {
  BD_CORE_KNOWLEDGE,
  BD_TYPE_MODULES,
  CACHE_VERSION,
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  RESPONSE_SCHEMA,
  VERIFICATION_PROMPT,
} from "./generated-spec";
import {
  buildRoutineCacheKey,
  computeHintsHash,
  computeSpecCacheVersion,
  sha256HexFromString,
} from "./generated-cache-key";

class MemoryCache {
  values = new Map<string, string>();
  putCalls: Array<{ key: string; value: string; expirationTtl?: number }> = [];
  failPutKeysStartingWith: string | null = null;
  async get(key: string) { return this.values.get(key) ?? null; }
  async put(key: string, value: string, options?: { expirationTtl?: number }) {
    if (this.failPutKeysStartingWith && key.startsWith(this.failPutKeysStartingWith)) {
      throw new Error("KV daily write limit exceeded");
    }
    this.values.set(key, value);
    this.putCalls.push({ key, value, expirationTtl: options?.expirationTtl });
  }
  async delete(key: string) { this.values.delete(key); }
}

const requestBody = {
  today: "2026-12-08",
  routineTypeHint: "weekly",
  images: [{ mimeType: "image/png", base64: "c3ludGhldGlj" }],
};

function testEnv(cache = new MemoryCache(), overrides: Partial<Env> = {}): Env {
  return {
    GEMINI_API_KEY: "test-key",
    APP_SECRET: "test-secret",
    ADMIN_TOKEN: "admin-secret",
    ALLOWED_ORIGIN: "https://classbell.pages.dev",
    CLASSBELL_CACHE: cache,
    ...overrides,
  };
}

function makeRequest(
  body: unknown = requestBody,
  endpoint = "/v1/analyze-routine",
  installId = "test-install",
  extraHeaders: Record<string, string> = {}
) {
  return new Request(`https://classbell.test${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-App-Secret": "test-secret",
      "X-Install-Id": installId,
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

function modelSuccess(subjectName = "Physics") {
  return new Response(JSON.stringify({
    candidates: [{
      finishReason: "STOP",
      content: {
        parts: [{
          text: JSON.stringify({
            documentType: "weekly_class_routine",
            entries: [{
              kind: "class",
              dayOfWeek: "SUN",
              startTime: "09:00",
              endTime: "10:00",
              subjectName,
              confidence: 0.95,
              sourceText: subjectName,
              box_2d: [10, 10, 50, 50],
            }],
          }),
        }],
      },
    }],
    usageMetadata: { candidatesTokenCount: 123 },
  }), { status: 200 });
}

async function callWorker(
  env: Env,
  endpoint = "/v1/analyze-routine",
  body: unknown = requestBody,
  ctx?: { waitUntil: (promise: Promise<unknown>) => void }
) {
  return worker.fetch(makeRequest(body, endpoint), env, ctx);
}

describe("Cloudflare Worker Gemini recovery and controls", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("escalates MAX_TOKENS, splits, merges, and marks recovered entries for review", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls++;
      if (calls <= 4) {
        return new Response(JSON.stringify({
          candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "{}" }] } }],
        }), { status: 200 });
      }
      return modelSuccess(calls === 5 ? "First half" : "Second half");
    }));

    const response = await callWorker(testEnv());
    const body = await response.json() as {
      partialReview: boolean;
      result: { partialReview: boolean; warnings: string[]; entries: Array<{ needsReview: boolean }> };
    };
    expect(response.status).toBe(200);
    expect(calls).toBe(6);
    expect(body.partialReview).toBe(true);
    expect(body.result.partialReview).toBe(true);
    expect(body.result.warnings[0]).toContain("Partial extraction");
    expect(body.result.entries).toHaveLength(2);
    expect(body.result.entries.every((entry) => entry.needsReview)).toBe(true);
  });

  it("retries 503 twice before using the configured fallback model", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls++;
      if (calls <= 3) return new Response("busy", { status: 503 });
      return modelSuccess();
    }));
    const response = await callWorker(testEnv());
    expect(response.status).toBe(200);
    expect(calls).toBe(4);
  });

  it("retries truncated JSON with a larger token budget then splits instead of returning it", async () => {
    const budgets: number[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as {
        generationConfig: { maxOutputTokens: number };
      };
      budgets.push(request.generationConfig.maxOutputTokens);
      if (budgets.length <= 4) {
        return new Response(JSON.stringify({
          candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"entries":[' }] } }],
        }), { status: 200 });
      }
      return modelSuccess(`Recovered ${budgets.length}`);
    }));
    const response = await callWorker(testEnv());
    const body = await response.json() as { partialReview: boolean };
    expect(response.status).toBe(200);
    expect(body.partialReview).toBe(true);
    expect(budgets.slice(0, 4)).toEqual([8192, 16384, 8192, 16384]);
  });

  it("falls back to the simple response schema after Gemini rejects the full schema", async () => {
    let calls = 0;
    const schemas: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      schemas.push((JSON.parse(String(init?.body)) as { generationConfig: { responseSchema: unknown } }).generationConfig.responseSchema);
      if (calls === 1) return new Response('{"error":{"message":"invalid_argument: schema has too many states"}}', { status: 400 });
      return modelSuccess();
    }));
    const response = await callWorker(testEnv());
    expect(response.status).toBe(200);
    expect(calls).toBe(2);
    expect(schemas[0]).not.toEqual(schemas[1]);
  });

  it("reports upstream timeout without presenting an incomplete result", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("timed out", "AbortError"); }));
    const response = await callWorker(testEnv());
    const body = await response.json() as { ok: boolean; code: string; retryable: boolean; detail?: string };
    expect(response.status).toBe(504);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("AI_UNAVAILABLE");
    expect(body.retryable).toBe(true);
    expect(body.detail).toBe("UPSTREAM_TIMEOUT");
  });

  it("serves a cache hit without calling Gemini and returns cached: true", async () => {
    const cache = new MemoryCache();
    const imageHash = await sha256HexFromString("image/png:c3ludGhldGlj");
    const hintsHash = await computeHintsHash(null, requestBody.routineTypeHint);
    const cacheKey = buildRoutineCacheKey(CACHE_VERSION, imageHash, hintsHash);
    cache.values.set(cacheKey, JSON.stringify({ modelUsed: "cached-model", result: { entries: [] } }));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker(testEnv(cache));
    const body = await response.json() as { cached: boolean; modelUsed: string };
    expect(response.headers.get("X-ClassBell-Cache")).toBe("HIT");
    expect(body.cached).toBe(true);
    expect(body.modelUsed).toBe("cached-model");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("writes only validated JSON results to KV with 60-day TTL via waitUntil and excludes images", async () => {
    const cache = new MemoryCache();
    const pendingWaits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => { pendingWaits.push(p); } };
    vi.stubGlobal("fetch", vi.fn(async () => modelSuccess("Chemistry")));

    const response = await callWorker(
      testEnv(cache),
      "/v1/analyze-routine",
      { ...requestBody, imageHash: "a".repeat(64) },
      ctx
    );
    const body = await response.json() as { cached: boolean; result: { entries: unknown[] } };
    await Promise.all(pendingWaits);

    expect(response.status).toBe(200);
    expect(body.cached).toBe(false);
    const hintsHash = await computeHintsHash(null, requestBody.routineTypeHint);
    const expectedKey = buildRoutineCacheKey(CACHE_VERSION, "a".repeat(64), hintsHash);
    const resultWrite = cache.putCalls.find((c) => c.key === expectedKey);
    expect(resultWrite).toBeDefined();
    expect(resultWrite?.expirationTtl).toBe(60 * 60 * 24 * 60);
    expect(resultWrite?.value).not.toContain("c3ludGhldGlj");
    expect(resultWrite?.value).toContain("Chemistry");
  });

  it("does not cache results that fail validator checks", async () => {
    const cache = new MemoryCache();
    const pendingWaits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => { pendingWaits.push(p); } };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [{
              finishReason: "STOP",
              content: { parts: [{ text: JSON.stringify({ documentType: "not_a_routine", entries: [] }) }] },
            }],
          }),
          { status: 200 }
        )
      )
    );

    const response = await callWorker(
      testEnv(cache),
      "/v1/analyze-routine",
      { ...requestBody, imageHash: "b".repeat(64) },
      ctx
    );
    await Promise.all(pendingWaits);

    expect(response.status).toBe(200);
    expect(cache.putCalls.some((c) => c.key.startsWith("rc:"))).toBe(false);
  });

  it("continues and returns 200 when KV result cache write fails (e.g. daily write limit)", async () => {
    const cache = new MemoryCache();
    cache.failPutKeysStartingWith = "rc:";
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pendingWaits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => { pendingWaits.push(p); } };
    vi.stubGlobal("fetch", vi.fn(async () => modelSuccess("Biology")));

    const response = await callWorker(
      testEnv(cache),
      "/v1/analyze-routine",
      { ...requestBody, imageHash: "c".repeat(64) },
      ctx
    );
    await Promise.all(pendingWaits);
    const body = await response.json() as { cached: boolean; result: { entries: Array<{ subjectName: string }> } };

    expect(response.status).toBe(200);
    expect(body.cached).toBe(false);
    expect(body.result.entries[0].subjectName).toBe("Biology");
    expect(warnSpy).toHaveBeenCalled();
  });

  it("changes CACHE_VERSION automatically when prompts, schema, knowledge modules, or model names change", async () => {
    const knowledgeModules = { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES };
    const base = await computeSpecCacheVersion({
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      schema: RESPONSE_SCHEMA,
      models: [MODEL_CONFIG.roles.call1, MODEL_CONFIG.roles.call2],
      knowledgeModules,
    });
    expect(base).toBe(CACHE_VERSION);

    const changedPrompt = await computeSpecCacheVersion({
      extractionPrompt: `${EXTRACTION_PROMPT}\nExtra rule`,
      verificationPrompt: VERIFICATION_PROMPT,
      schema: RESPONSE_SCHEMA,
      models: [MODEL_CONFIG.roles.call1, MODEL_CONFIG.roles.call2],
      knowledgeModules,
    });
    const changedModel = await computeSpecCacheVersion({
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      schema: RESPONSE_SCHEMA,
      models: ["other-model", MODEL_CONFIG.roles.call2],
      knowledgeModules,
    });
    expect(changedPrompt).not.toBe(base);
    expect(changedModel).not.toBe(base);
  });

  it("rejects scans after the per-install daily quota is exhausted and returns UTC resetAt", async () => {
    const utcToday = new Date().toISOString().slice(0, 10);
    const cache = new MemoryCache();
    cache.values.set(`quota:install:${utcToday}:test-install`, "15");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker(testEnv(cache));
    const body = await response.json() as {
      ok: boolean;
      code: string;
      retryable: boolean;
      resetAt?: string;
    };
    expect(response.status).toBe(429);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("DAILY_CAP_REACHED");
    expect(body.retryable).toBe(false);
    expect(body.resetAt).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/);
    expect(Date.parse(body.resetAt!)).toBeGreaterThan(Date.now());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns AI_DISABLED before upstream access", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker({ ...testEnv(), DISABLE_AI: "true" });
    const body = await response.json() as { ok: boolean; code: string; retryable: boolean };
    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("AI_DISABLED");
    expect(body.retryable).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps Gemini 401/403 responses to 503 AI_UNAVAILABLE without retrying", async () => {
    const fetchMock = vi.fn(async () =>
      new Response('{"error":{"code":401,"message":"API key not valid","status":"UNAUTHENTICATED"}}', {
        status: 401,
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker(testEnv());
    const body = await response.json() as { ok: boolean; code: string; retryable: boolean };
    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("AI_UNAVAILABLE");
    expect(body.retryable).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps Gemini 429 RESOURCE_EXHAUSTED responses to 429 QUOTA_EXHAUSTED", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response('{"error":{"code":429,"message":"Quota exceeded","status":"RESOURCE_EXHAUSTED"}}', {
          status: 429,
        })
      )
    );
    const response = await callWorker(testEnv());
    const body = await response.json() as { ok: boolean; code: string; retryable: boolean };
    expect(response.status).toBe(429);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("QUOTA_EXHAUSTED");
    expect(body.retryable).toBe(false);
  });

  it("supports APP_SECRET_PREVIOUS during secret rotation overlap and rejects invalid secrets", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => modelSuccess()));
    const env = testEnv(new MemoryCache(), {
      APP_SECRET: "new-secret",
      APP_SECRET_PREVIOUS: "old-secret",
    });

    const okOld = await worker.fetch(
      makeRequest(requestBody, "/v1/analyze-routine", "i1", { "X-App-Secret": "old-secret" }),
      env
    );
    expect(okOld.status).toBe(200);

    const rejected = await worker.fetch(
      makeRequest(requestBody, "/v1/analyze-routine", "i2", { "X-App-Secret": "wrong-secret" }),
      env
    );
    expect(rejected.status).toBe(401);
  });

  it("locks CORS to ALLOWED_ORIGIN and allows browser SPA requests from that origin without APP_SECRET", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => modelSuccess()));
    const env = testEnv(new MemoryCache(), { ALLOWED_ORIGIN: "https://classbell.pages.dev" });

    const preflightAllowed = await worker.fetch(
      new Request("https://classbell.test/v1/analyze-routine", {
        method: "OPTIONS",
        headers: { Origin: "https://classbell.pages.dev" },
      }),
      env
    );
    expect(preflightAllowed.status).toBe(204);
    expect(preflightAllowed.headers.get("Access-Control-Allow-Origin")).toBe("https://classbell.pages.dev");

    const preflightDisallowed = await worker.fetch(
      new Request("https://classbell.test/v1/analyze-routine", {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example" },
      }),
      env
    );
    expect(preflightDisallowed.status).toBe(403);

    const spaReq = new Request("https://classbell.test/v1/analyze-routine", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://classbell.pages.dev" },
      body: JSON.stringify(requestBody),
    });
    const spaResp = await worker.fetch(spaReq, env);
    expect(spaResp.status).toBe(200);
    expect(spaResp.headers.get("Access-Control-Allow-Origin")).toBe("https://classbell.pages.dev");
  });

  it("enforces GLOBAL_DAILY_CAP using UTC day with resetAt timestamp and friendly message", async () => {
    const utcToday = new Date().toISOString().slice(0, 10);
    const cache = new MemoryCache();
    cache.values.set(`quota:global:${utcToday}`, "2");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    // Even if client sends a different local date in body.today, Worker counts by UTC day
    const response = await callWorker(
      testEnv(cache, { GLOBAL_DAILY_CAP: "2" }),
      "/v1/analyze-routine",
      { ...requestBody, today: "2099-01-01" }
    );
    const body = await response.json() as {
      ok: boolean;
      code: string;
      retryable: boolean;
      message: string;
      resetAt?: string;
    };
    expect(response.status).toBe(429);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("DAILY_CAP_REACHED");
    expect(body.retryable).toBe(false);
    expect(body.resetAt).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/);
    const expectedNextUtc = new Date(
      Date.UTC(
        new Date().getUTCFullYear(),
        new Date().getUTCMonth(),
        new Date().getUTCDate() + 1,
        0,
        0,
        0,
        0
      )
    ).toISOString();
    expect(body.resetAt).toBe(expectedNextUtc);
    expect(body.message).toMatch(/try again tomorrow/i);
    expect(body.message).toMatch(/own Gemini API key/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("protects /admin/stats with ADMIN_TOKEN and returns aggregate counters only", async () => {
    const utcToday = new Date().toISOString().slice(0, 10);
    const cache = new MemoryCache();
    let callCount = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      callCount++;
      if (callCount === 1) return modelSuccess("Physics");
      return new Response("upstream down", { status: 404 });
    }));
    const env = testEnv(cache);

    await callWorker(env, "/v1/analyze-routine", requestBody);
    await worker.fetch(
      makeRequest({ ...requestBody, images: [{ mimeType: "image/png", base64: "b3RoZXI=" }] }, "/v1/analyze-routine", "i2"),
      env
    );

    const unauthorized = await worker.fetch(new Request(`https://classbell.test/admin/stats?date=${utcToday}`), env);
    expect(unauthorized.status).toBe(401);

    const authorized = await worker.fetch(
      new Request(`https://classbell.test/admin/stats?date=${utcToday}`, {
        headers: { Authorization: "Bearer admin-secret" },
      }),
      env
    );
    const stats = await authorized.json() as {
      analyses: number;
      success: number;
      failures: number;
      successRate: number;
      avgCallsPerAnalysis: number;
      perModelFailures: Record<string, number>;
    };
    expect(authorized.status).toBe(200);
    expect(stats.analyses).toBe(2);
    expect(stats.success).toBe(1);
    expect(stats.failures).toBe(1);
    expect(stats.successRate).toBe(0.5);
    expect(stats.avgCallsPerAnalysis).toBe(1);
    expect(Object.keys(stats.perModelFailures).length).toBeGreaterThan(0);
  });

  it("allows overriding call1 and call2 Gemini model names via env vars", async () => {
    const calledUrls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return modelSuccess("Math");
    }));
    const env = testEnv(new MemoryCache(), {
      GEMINI_MODEL_CALL1: "custom-stable-flash",
      GEMINI_MODEL_CALL2: "custom-stable-lite",
    });

    const res1 = await callWorker(env, "/v1/analyze-routine", requestBody);
    const body1 = await res1.json() as { modelUsed: string };
    expect(res1.status).toBe(200);
    expect(body1.modelUsed).toBe("custom-stable-flash");

    const res2 = await callWorker(env, "/v1/verify-routine", {
      ...requestBody,
      previousJson: { documentType: "weekly_class_routine", entries: [] },
    });
    const body2 = await res2.json() as { modelUsed: string };
    expect(res2.status).toBe(200);
    expect(body2.modelUsed).toBe("custom-stable-lite");
    expect(calledUrls[0]).toContain("/models/custom-stable-flash:generateContent");
    expect(calledUrls[1]).toContain("/models/custom-stable-lite:generateContent");
  });

  it("skips Call 2 verification when today's usage exceeds 70% of GLOBAL_DAILY_CAP", async () => {
    const utcToday = new Date().toISOString().slice(0, 10);
    const cache = new MemoryCache();
    cache.values.set(`quota:global:${utcToday}`, "7");
    const fetchMock = vi.fn(async () => modelSuccess("Physics"));
    vi.stubGlobal("fetch", fetchMock);

    const env = testEnv(cache, { GLOBAL_DAILY_CAP: "10" });
    // This Call 1 brings global usage to 8 / 10 (80% > 70%)
    const res1 = await callWorker(env, "/v1/analyze-routine", requestBody);
    const body1 = await res1.json() as { verifyAllowed: boolean };
    expect(res1.status).toBe(200);
    expect(body1.verifyAllowed).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Calling /v1/verify-routine directly skips without calling Gemini
    const res2 = await callWorker(env, "/v1/verify-routine", {
      ...requestBody,
      previousJson: { documentType: "weekly_class_routine", entries: [] },
    });
    const body2 = await res2.json() as { skipped: boolean; reason: string; result: unknown };
    expect(res2.status).toBe(200);
    expect(body2.skipped).toBe(true);
    expect(body2.reason).toBe("GLOBAL_CAP_THRESHOLD");
    expect(body2.result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("configures Call 2 quota policy via CALL2_MAX_CAP_PERCENT env var", async () => {
    const utcToday = new Date().toISOString().slice(0, 10);
    const cache = new MemoryCache();
    cache.values.set(`quota:global:${utcToday}`, "4");
    const fetchMock = vi.fn(async () => modelSuccess("Physics"));
    vi.stubGlobal("fetch", fetchMock);

    // Cap=10, CALL2_MAX_CAP_PERCENT=40 -> threshold=4; next call is 5 (50% > 40%) -> disallow Call 2
    const env = testEnv(cache, { GLOBAL_DAILY_CAP: "10", CALL2_MAX_CAP_PERCENT: "40" });
    const res = await callWorker(env, "/v1/analyze-routine", requestBody);
    const body = await res.json() as { verifyAllowed: boolean };
    expect(res.status).toBe(200);
    expect(body.verifyAllowed).toBe(false);

    // Disabled policy ("off") skips /v1/verify-routine even at 0 usage
    const offRes = await callWorker(
      testEnv(new MemoryCache(), { CALL2_MAX_CAP_PERCENT: "off" }),
      "/v1/verify-routine",
      { ...requestBody, previousJson: { documentType: "weekly_class_routine", entries: [] } }
    );
    const offBody = await offRes.json() as { skipped: boolean; verifyAllowed: boolean };
    expect(offRes.status).toBe(200);
    expect(offBody.skipped).toBe(true);
    expect(offBody.verifyAllowed).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
