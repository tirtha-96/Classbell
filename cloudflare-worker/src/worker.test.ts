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

function testEnv(cache = new MemoryCache()): Env {
  return {
    GEMINI_API_KEY: "test-key",
    APP_SECRET: "test-secret",
    CLASSBELL_CACHE: cache,
  };
}

function makeRequest(
  body: unknown = requestBody,
  endpoint = "/v1/analyze-routine",
  installId = "test-install"
) {
  return new Request(`https://classbell.test${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-App-Secret": "test-secret",
      "X-Install-Id": installId,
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
});
