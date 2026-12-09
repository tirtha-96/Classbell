import { beforeEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "./worker";

class MemoryCache {
  values = new Map<string, string>();
  async get(key: string) { return this.values.get(key) ?? null; }
  async put(key: string, value: string) { this.values.set(key, value); }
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

async function callWorker(env: Env, endpoint = "/v1/analyze-routine", body: unknown = requestBody) {
  return worker.fetch(makeRequest(body, endpoint), env);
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
    const body = await response.json() as { error: string };
    expect(response.status).toBe(502);
    expect(body.error).toBe("UPSTREAM_TIMEOUT");
  });

  it("serves a cache hit without calling Gemini", async () => {
    const cache = new MemoryCache();
    const keyInput = JSON.stringify({
      mode: "extract",
      hint: "weekly",
      images: ["image/png:c3ludGhldGlj"],
      prev: null,
    });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyInput));
    const hash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    cache.values.set(`result:${hash}`, JSON.stringify({ modelUsed: "cached-model", result: { entries: [] } }));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker(testEnv(cache));
    expect(response.headers.get("X-ClassBell-Cache")).toBe("HIT");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects scans after the per-install daily quota is exhausted", async () => {
    const cache = new MemoryCache();
    cache.values.set("quota:install:2026-12-08:test-install", "15");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker(testEnv(cache));
    const body = await response.json() as { error: string };
    expect(response.status).toBe(429);
    expect(body.error).toBe("DAILY_LIMIT_REACHED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns AI_DISABLED before upstream access", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker({ ...testEnv(), DISABLE_AI: "true" });
    const body = await response.json() as { error: string };
    expect(response.status).toBe(503);
    expect(body.error).toBe("AI_DISABLED");
    expect(fetchMock).not.toHaveBeenCalled();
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

  it("enforces GLOBAL_DAILY_CAP with friendly try-tomorrow/own-key message", async () => {
    const cache = new MemoryCache();
    cache.values.set("quota:global:2026-12-08", "2");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await callWorker(testEnv(cache, { GLOBAL_DAILY_CAP: "2" }));
    const body = await response.json() as { error: string; message: string };
    expect(response.status).toBe(429);
    expect(body.error).toBe("DAILY_GLOBAL_LIMIT_REACHED");
    expect(body.message).toMatch(/try again tomorrow/i);
    expect(body.message).toMatch(/own Gemini API key/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("protects /admin/stats with ADMIN_TOKEN and returns aggregate counters only", async () => {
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

    const unauthorized = await worker.fetch(new Request("https://classbell.test/admin/stats?date=2026-12-08"), env);
    expect(unauthorized.status).toBe(401);

    const authorized = await worker.fetch(
      new Request("https://classbell.test/admin/stats?date=2026-12-08", {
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
});
