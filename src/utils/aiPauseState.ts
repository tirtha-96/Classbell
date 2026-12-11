import { ERROR_CODES, type ClassBellErrorCode } from "../../shared/errorCodes";
import type { AppLanguage } from "../types/classbell";
import { STRINGS } from "./i18n";

export const AI_PAUSED_UNTIL_KEY = "classbell_ai_paused_until_v1";
export const QUOTA_EXHAUSTED_PAUSE_MS = 6 * 60 * 60 * 1000; // 6 hours

export function computeNextUtcMidnightMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

export function computeTomorrowMidnightMs(nowMs = Date.now()): number {
  return computeNextUtcMidnightMs(nowMs);
}

export function markAiPausedUntil(untilMs: number): number {
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(AI_PAUSED_UNTIL_KEY, String(untilMs));
    } catch {
      // Ignore storage errors
    }
  }
  return untilMs;
}

export function markAiPausedUntilTomorrow(nowMs = Date.now()): number {
  return markAiPausedUntil(computeNextUtcMidnightMs(nowMs));
}

export function markAiPausedForError(
  code: string | undefined,
  options?: { resetAt?: string | null; nowMs?: number }
): number | null {
  const nowMs = options?.nowMs ?? Date.now();
  if (code === ERROR_CODES.DAILY_CAP_REACHED) {
    if (options?.resetAt) {
      const parsed = Date.parse(options.resetAt);
      if (Number.isFinite(parsed) && parsed > nowMs) {
        return markAiPausedUntil(parsed);
      }
    }
    return markAiPausedUntil(computeNextUtcMidnightMs(nowMs));
  }
  if (code === ERROR_CODES.QUOTA_EXHAUSTED) {
    return markAiPausedUntil(nowMs + QUOTA_EXHAUSTED_PAUSE_MS);
  }
  return null;
}

export function readAiPausedUntil(): number | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(AI_PAUSED_UNTIL_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export function isAiPaused(nowMs = Date.now()): boolean {
  const until = readAiPausedUntil();
  if (until === null) return false;
  if (nowMs >= until) {
    clearAiPaused();
    return false;
  }
  return true;
}

export function clearAiPaused(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(AI_PAUSED_UNTIL_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function shouldAutoRetryOfflineQueue(options: {
  queueLength: number;
  hasOwnKey?: boolean;
  nowMs?: number;
}): boolean {
  if (options.queueLength <= 0) return false;
  if (options.hasOwnKey) return true;
  return !isAiPaused(options.nowMs ?? Date.now());
}

export interface ScanErrorPresentation {
  code?: ClassBellErrorCode | string;
  message: string;
  showManualAdd: boolean;
  showCrImport: boolean;
  showUseOwnKey: boolean;
  showSharedFallback: boolean;
  showRetry: boolean;
}

export function buildScanErrorPresentation(
  code: string | undefined,
  status: number,
  fallbackMessage: string,
  lang: AppLanguage,
  options?: { usedUserKey?: boolean }
): ScanErrorPresentation {
  const msgs = STRINGS[lang].scanErrors;
  const usedUserKey = Boolean(options?.usedUserKey);

  if (status === 413) {
    return {
      code,
      message:
        lang === "bn"
          ? "ছবির সাইজ অনেক বড়। অনুগ্রহ করে ছোট ছবি বা স্ক্রিনশট দিন।"
          : "Image file is too large. Please try a screenshot or smaller photo.",
      showManualAdd: true,
      showCrImport: true,
      showUseOwnKey: false,
      showSharedFallback: false,
      showRetry: false,
    };
  }

  switch (code) {
    case ERROR_CODES.DAILY_CAP_REACHED:
    case ERROR_CODES.QUOTA_EXHAUSTED:
      return {
        code,
        message: msgs[code],
        showManualAdd: true,
        showCrImport: true,
        showUseOwnKey: !usedUserKey,
        showSharedFallback: usedUserKey,
        showRetry: false,
      };
    case ERROR_CODES.AI_DISABLED:
    case ERROR_CODES.AI_UNAVAILABLE:
      return {
        code,
        message: msgs[code],
        showManualAdd: true,
        showCrImport: true,
        showUseOwnKey: false,
        showSharedFallback: usedUserKey,
        showRetry: false,
      };
    case ERROR_CODES.RATE_LIMITED:
      return {
        code,
        message: msgs.RATE_LIMITED,
        showManualAdd: true,
        showCrImport: true,
        showUseOwnKey: false,
        showSharedFallback: usedUserKey,
        showRetry: true,
      };
    case ERROR_CODES.INVALID_USER_KEY:
      return {
        code,
        message: msgs.INVALID_USER_KEY,
        showManualAdd: true,
        showCrImport: true,
        showUseOwnKey: true,
        showSharedFallback: true,
        showRetry: false,
      };
    case ERROR_CODES.NETWORK_OFFLINE:
      return {
        code,
        message: msgs.NETWORK_OFFLINE,
        showManualAdd: true,
        showCrImport: true,
        showUseOwnKey: false,
        showSharedFallback: false,
        showRetry: true,
      };
    default:
      return {
        code,
        message:
          fallbackMessage ||
          (lang === "bn"
            ? "সার্ভার এই মুহূর্তে ব্যস্ত আছে। আবার চেষ্টা করুন, ম্যানুয়ালি যোগ করুন বা CR থেকে ইমপোর্ট করুন।"
            : "Scanner service is busy right now. Try again, add classes manually, or import from CR."),
        showManualAdd: true,
        showCrImport: true,
        showUseOwnKey: false,
        showSharedFallback: usedUserKey,
        showRetry: true,
      };
  }
}
