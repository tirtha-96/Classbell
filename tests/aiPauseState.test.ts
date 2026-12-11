import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ERROR_CODES } from "../shared/errorCodes";
import {
  AI_PAUSED_UNTIL_KEY,
  QUOTA_EXHAUSTED_PAUSE_MS,
  buildScanErrorPresentation,
  clearAiPaused,
  isAiPaused,
  markAiPausedForError,
  markAiPausedUntilTomorrow,
  shouldAutoRetryOfflineQueue,
} from "../src/utils/aiPauseState";

describe("Friendly scan error messages and aiPausedUntil throttling", () => {
  const storageMap = new Map<string, string>();
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  beforeEach(() => {
    storageMap.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
      clear: () => {
        storageMap.clear();
      },
      key: (idx: number) => Array.from(storageMap.keys())[idx] ?? null,
      get length() {
        return storageMap.size;
      },
    };
  });

  afterEach(() => {
    (globalThis as unknown as { localStorage?: Storage }).localStorage = originalLocalStorage;
  });

  it("returns exact Bengali messages and action flags for all limit and failure codes", () => {
    const dailyCap = buildScanErrorPresentation(ERROR_CODES.DAILY_CAP_REACHED, 429, "", "bn");
    expect(dailyCap.message).toBe(
      "আজকের ফ্রি স্ক্যান শেষ। কাল আবার চেষ্টা করুন। এখন ম্যানুয়ালি যোগ করতে পারেন বা CR থেকে ইমপোর্ট করতে পারেন।"
    );
    expect(dailyCap.showManualAdd).toBe(true);
    expect(dailyCap.showCrImport).toBe(true);
    expect(dailyCap.showUseOwnKey).toBe(true);
    expect(dailyCap.message).not.toMatch(/\d{1,2}:\d{2}/);

    const quota = buildScanErrorPresentation(ERROR_CODES.QUOTA_EXHAUSTED, 429, "", "bn");
    expect(quota.message).toBe(dailyCap.message);
    expect(quota.showUseOwnKey).toBe(true);

    const disabled = buildScanErrorPresentation(ERROR_CODES.AI_DISABLED, 503, "", "bn");
    expect(disabled.message).toBe(
      "এই মুহূর্তে AI স্ক্যান বন্ধ আছে। আপনার সেভ করা রুটিন আর অ্যালার্ম ঠিকমতো চলবে। ম্যানুয়ালি যোগ করুন বা CR থেকে ইমপোর্ট করুন।"
    );
    expect(disabled.showUseOwnKey).toBe(false);

    const unavailable = buildScanErrorPresentation(ERROR_CODES.AI_UNAVAILABLE, 503, "", "bn");
    expect(unavailable.message).toBe(disabled.message);

    const rate = buildScanErrorPresentation(ERROR_CODES.RATE_LIMITED, 429, "", "bn");
    expect(rate.message).toBe("একটু বেশি দ্রুত চেষ্টা করছেন। কিছুক্ষণ পর আবার চেষ্টা করুন।");
    expect(rate.showRetry).toBe(true);

    const invalidKey = buildScanErrorPresentation(ERROR_CODES.INVALID_USER_KEY, 401, "", "bn");
    expect(invalidKey.message).toBe(
      "আপনার দেওয়া API key কাজ করছে না। Settings থেকে key ঠিক করুন অথবা মুছে ফেলুন।"
    );
    expect(invalidKey.showUseOwnKey).toBe(true);

    const offline = buildScanErrorPresentation(ERROR_CODES.NETWORK_OFFLINE, 0, "", "bn");
    expect(offline.message).toBe(
      "ইন্টারনেট নেই। ছবিটা সেভ রাখা হলো, অনলাইনে এলে নিজে থেকেই স্ক্যান হবে।"
    );
    expect(offline.showManualAdd).toBe(true);
    expect(offline.showCrImport).toBe(true);

    const enCap = buildScanErrorPresentation(ERROR_CODES.DAILY_CAP_REACHED, 429, "", "en");
    expect(enCap.message).toContain("tomorrow");
    expect(enCap.message).not.toMatch(/\d{1,2}:\d{2}/);
  });

  it("pauses offline queue until exact Worker resetAt (00:00 UTC = 06:00 Asia/Dhaka) on DAILY_CAP_REACHED", () => {
    // 2026-12-10 23:00 Asia/Dhaka = 2026-12-10T17:00:00Z
    const nowMs = Date.parse("2026-12-10T17:00:00.000Z");
    const resetAt = "2026-12-11T00:00:00.000Z"; // 06:00 Asia/Dhaka next morning
    const pausedUntil = markAiPausedForError(ERROR_CODES.DAILY_CAP_REACHED, { resetAt, nowMs });

    expect(pausedUntil).toBe(Date.parse(resetAt));
    expect(storageMap.get(AI_PAUSED_UNTIL_KEY)).toBe(String(Date.parse(resetAt)));

    // At 00:05 Asia/Dhaka (18:05 UTC), local Dhaka midnight has passed,
    // but Cloudflare UTC reset has NOT occurred yet -> MUST stay paused!
    const dhakaAfterLocalMidnight = Date.parse("2026-12-10T18:05:00.000Z");
    expect(isAiPaused(dhakaAfterLocalMidnight)).toBe(true);
    expect(shouldAutoRetryOfflineQueue({ queueLength: 2, nowMs: dhakaAfterLocalMidnight })).toBe(false);

    // At 06:01 Asia/Dhaka (00:01 UTC), Cloudflare reset has occurred -> auto-retry resumes
    const afterUtcReset = Date.parse("2026-12-11T00:01:00.000Z");
    expect(isAiPaused(afterUtcReset)).toBe(false);
    expect(shouldAutoRetryOfflineQueue({ queueLength: 2, nowMs: afterUtcReset })).toBe(true);
    expect(storageMap.get(AI_PAUSED_UNTIL_KEY)).toBeUndefined();
  });

  it("pauses for 6 hours (not until tomorrow) on QUOTA_EXHAUSTED from Gemini", () => {
    const nowMs = Date.parse("2026-12-10T04:00:00.000Z");
    const pausedUntil = markAiPausedForError(ERROR_CODES.QUOTA_EXHAUSTED, { nowMs });

    expect(pausedUntil).toBe(nowMs + QUOTA_EXHAUSTED_PAUSE_MS);
    expect(QUOTA_EXHAUSTED_PAUSE_MS).toBe(6 * 60 * 60 * 1000);

    // Still paused at 5h59m
    expect(isAiPaused(nowMs + QUOTA_EXHAUSTED_PAUSE_MS - 60_000)).toBe(true);
    // Unpaused at 6h00m01s (well before next UTC midnight)
    expect(isAiPaused(nowMs + QUOTA_EXHAUSTED_PAUSE_MS + 1000)).toBe(false);

    // Clear resets immediately
    markAiPausedUntilTomorrow(nowMs);
    clearAiPaused();
    expect(isAiPaused(nowMs + 1000)).toBe(false);
  });
});
