import { beforeEach, describe, expect, it, vi } from "vitest";
import workerModule from "../cloudflare-worker/src/worker";
import { ERROR_CODES } from "../shared/errorCodes";
import { analyzeRoutineDirectWithUserKey } from "../src/services/directGemini";
import type { ClassEntry, Routine, UserSettings } from "../src/types/classbell";
import {
  buildScanErrorPresentation,
  clearAiPaused,
  isAiPaused,
  markAiPausedUntilTomorrow,
} from "../src/utils/aiPauseState";
import { deleteUserGeminiKey, getUserGeminiKey, saveUserGeminiKey } from "../src/utils/byokKeyDb";
import {
  clearOfflineQueue,
  enqueueOfflineUpload,
  migrateAndLoadOfflineQueue,
} from "../src/utils/offlineQueueDb";
import {
  clearRoutineResultCache,
  getCachedRoutineResult,
  putCachedRoutineResult,
} from "../src/utils/routineCacheDb";
import {
  computeRoutineAnalysis,
  decodeCrRoutineInput,
  encodeCrRoutineJson,
  encodeCrShareUrl,
  exportFullBackupJson,
  getNextClassOccurrence,
  parseFullBackupJson,
  resolveEffectiveEntryForDate,
} from "../src/utils/routineEngine";

class MemoryKV {
  store = new Map<string, string>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async put(key: string, value: string) {
    this.store.set(key, value);
  }
  async delete(key: string) {
    this.store.delete(key);
  }
}

const idbRows = new Map<string, Record<string, unknown>>();
vi.mock("idb", () => ({
  openDB: vi.fn(async (dbName: string) => ({
    get: async (_store: string, key: string) => idbRows.get(`${dbName}:${key}`),
    getAll: async () =>
      Array.from(idbRows.entries())
        .filter(([fullKey]) => fullKey.startsWith(`${dbName}:`))
        .map(([, val]) => val),
    put: async (_store: string, value: { id?: string; key?: string }) => {
      const k = value.id ?? value.key ?? "";
      idbRows.set(`${dbName}:${k}`, value as unknown as Record<string, unknown>);
    },
    delete: async (_store: string, key: string) => {
      idbRows.delete(`${dbName}:${key}`);
    },
    clear: async () => {
      for (const fullKey of Array.from(idbRows.keys())) {
        if (fullKey.startsWith(`${dbName}:`)) idbRows.delete(fullKey);
      }
    },
    getAllFromIndex: async () =>
      Array.from(idbRows.entries())
        .filter(([fullKey]) => fullKey.startsWith(`${dbName}:`))
        .map(([, val]) => val),
  })),
}));

const BASE_SETTINGS: UserSettings = {
  language: "bn",
  showBanglaDigits: true,
  leadTimeMinutes: 10,
  reminderMode: "notification_alarm",
  lockScreenPrivacy: "show_all",
  alarmEnabled: true,
  alarmScope: "all_classes",
  alarmLeadTimeMinutes: 10,
  prepTravelMinutes: 5,
  alarmAutoStopSeconds: 60,
  alarmGradualVolume: true,
  alarmVibrate: true,
  alarmVolumePercent: 85,
  classRingtoneId: "builtin:morning_bell",
  examRingtoneId: "builtin:exam_alert_tone",
  selectedAlarmCourseKeys: [],
  biweeklyWeekAStartDate: null,
  clockAppFirstClassEnabled: false,
  snoozeMinutes: 5,
  vacationModeEnabled: false,
  vacationUntilDate: null,
  theme: "light",
  timeZone: "Asia/Dhaka",
  examLeadTimeMinutes: 60,
  examNightBeforeEnabled: true,
  onboardingCompleted: true,
  privacyConsentAccepted: true,
  selectedOem: "xiaomi",
  permissions: {
    notifications: true,
    exactAlarms: true,
    fullScreenIntent: true,
    batteryExcluded: true,
    oemAutostart: false,
  },
};

describe("Graceful degradation when AI is disabled, offline, or keys are invalid", () => {
  const storageMap = new Map<string, string>();

  beforeEach(() => {
    idbRows.clear();
    storageMap.clear();
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = {};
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

  it("handles DISABLE_AI=true, network offline, and invalid user keys without crashing", async () => {
    const fetchSpy = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      // 1. Worker with DISABLE_AI=true stops before Gemini and returns AI_DISABLED
      const workerRes = await workerModule.fetch(
        new Request("https://classbell.example.workers.dev/v1/analyze-routine", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-App-Secret": "test-secret",
            "X-Install-Id": "device-1",
          },
          body: JSON.stringify({
            images: [{ mimeType: "image/jpeg", base64: "AQID" }],
            today: "2026-12-10",
            routineTypeHint: "weekly",
          }),
        }),
        {
          GEMINI_API_KEY: "unused-key",
          APP_SECRET: "test-secret",
          DISABLE_AI: "true",
          CLASSBELL_CACHE: new MemoryKV(),
        }
      );
      expect(workerRes.status).toBe(503);
      const disabledBody = (await workerRes.json()) as { ok: boolean; code: string };
      expect(disabledBody.ok).toBe(false);
      expect(disabledBody.code).toBe(ERROR_CODES.AI_DISABLED);
      expect(fetchSpy).not.toHaveBeenCalled();

      const disabledUi = buildScanErrorPresentation(disabledBody.code, 503, "", "bn");
      expect(disabledUi.showManualAdd).toBe(true);
      expect(disabledUi.showCrImport).toBe(true);

      // 2. Network offline queues upload cleanly in IndexedDB without failing
      const queued = await enqueueOfflineUpload({
        id: "offline-1",
        images: [{ mimeType: "image/jpeg", base64: "AQID" }],
        photoUrls: ["data:image/jpeg;base64,AQID"],
        typeHint: "weekly",
        keepPhoto: false,
        createdAt: Date.now(),
      });
      expect(queued).toHaveLength(1);
      const offlineUi = buildScanErrorPresentation(ERROR_CODES.NETWORK_OFFLINE, 0, "", "bn");
      expect(offlineUi.showManualAdd).toBe(true);
      expect(offlineUi.showCrImport).toBe(true);

      // 3. Invalid BYOK key fails with INVALID_USER_KEY and offers shared fallback
      const badKeyOutcome = await analyzeRoutineDirectWithUserKey(
        {
          apiKey: "AIzaInvalidKey",
          images: [{ mimeType: "image/jpeg", base64: "AQID" }],
          today: "2026-12-10",
          typeHint: "weekly",
        },
        () =>
          ({
            models: {
              generateContent: async () => {
                throw Object.assign(new Error("API key not valid"), { status: 401 });
              },
            },
          }) as never
      );
      expect(badKeyOutcome.ok).toBe(false);
      if (!badKeyOutcome.ok) {
        expect(badKeyOutcome.code).toBe(ERROR_CODES.INVALID_USER_KEY);
        const badKeyUi = buildScanErrorPresentation(badKeyOutcome.code, 401, "", "bn", {
          usedUserKey: true,
        });
        expect(badKeyUi.showUseOwnKey).toBe(true);
        expect(badKeyUi.showSharedFallback).toBe(true);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps manual entry, reminders/overrides, CR import/share, backup/restore, and Delete All working offline", async () => {
    const manualRoutine: Routine = {
      id: "manual-1",
      title: "CSE 3-1 Routine",
      type: "weekly",
      createdAt: 1_700_000_000_000,
      sectionsDetected: ["A"],
      selectedSections: ["A"],
      isActive: true,
    };
    const manualEntries: ClassEntry[] = [
      {
        id: "entry-sun-1",
        routineId: "manual-1",
        kind: "class",
        subjectCode: "CSE 3101",
        subjectName: "Operating Systems",
        room: "7A04",
        section: "A",
        creditHours: 3,
        dayOfWeek: "SUN",
        startMinutes: 9 * 60, // 09:00 AM
        endMinutes: 9 * 60 + 50,
        colorSeed: 0,
        enabled: true,
        needsReview: false,
        confidence: 1,
      },
      {
        id: "entry-sun-2",
        routineId: "manual-1",
        kind: "lab",
        subjectCode: "CSE 3102",
        subjectName: "OS Lab",
        room: "Lab-2",
        section: "A",
        creditHours: 1.5,
        dayOfWeek: "SUN",
        startMinutes: 11 * 60, // 11:00 AM
        endMinutes: 12 * 60 + 40,
        colorSeed: 1,
        enabled: true,
        needsReview: false,
        confidence: 1,
      },
    ];

    // 1. Saved routines + credit/load analysis work offline
    const analysis = computeRoutineAnalysis(manualEntries);
    expect(analysis.hasCreditData).toBe(true);
    expect(analysis.totalCreditHours).toBe(4.5);
    expect(analysis.theoryCount).toBe(1);
    expect(analysis.labCount).toBe(1);

    // 2. Next-class reminder scheduling + skip-today + today-override work offline
    // 2026-12-13 is Sunday at 08:30 in Asia/Dhaka (matching BASE_SETTINGS.timeZone)
    const sundayMorning = new Date("2026-12-13T08:30:00+06:00");
    const nextClass = getNextClassOccurrence(
      [manualRoutine],
      manualEntries,
      new Set(),
      BASE_SETTINGS,
      sundayMorning
    );
    expect(nextClass?.entry.id).toBe("entry-sun-1");
    expect(nextClass?.leadMinutes).toBe(10);

    // Skip first class today -> next reminder automatically shifts to second class
    const afterSkip = getNextClassOccurrence(
      [manualRoutine],
      manualEntries,
      new Set(["entry-sun-1|2026-12-13"]),
      BASE_SETTINGS,
      sundayMorning
    );
    expect(afterSkip?.entry.id).toBe("entry-sun-2");

    // Today-only override replaces room cleanly without mutating base routine
    const overridden = resolveEffectiveEntryForDate(
      {
        ...manualEntries[0],
        todayOverrideDate: "2026-12-13",
        todayOverrideRoom: "Gallery-1",
      },
      "2026-12-13"
    );
    expect(overridden.room).toBe("Gallery-1");

    // 3. CR offline export & import (both JSON and URL hash link)
    const crJson = encodeCrRoutineJson(manualRoutine, manualEntries);
    const crLink = encodeCrShareUrl(manualRoutine, manualEntries);
    const importedFromJson = decodeCrRoutineInput(crJson);
    const importedFromLink = decodeCrRoutineInput(crLink);
    expect(importedFromJson.routine.title).toBe("CSE 3-1 Routine");
    expect(importedFromJson.entries).toHaveLength(2);
    expect(importedFromLink.entries).toHaveLength(2);

    // 4. Backup export & restore (excludes BYOK key)
    await saveUserGeminiKey("AIzaOfflineSecretKey0001");
    const backupJson = exportFullBackupJson(
      [manualRoutine],
      manualEntries,
      ["entry-sun-1|2026-12-13"],
      BASE_SETTINGS
    );
    expect(backupJson).not.toContain("AIzaOfflineSecretKey0001");
    const restored = parseFullBackupJson(backupJson);
    expect(restored.routines).toHaveLength(1);
    expect(restored.entries).toHaveLength(2);
    expect(restored.skippedKeys).toEqual(["entry-sun-1|2026-12-13"]);

    // 5. Delete-all clears queues, cache, pause flags, and BYOK key cleanly
    await putCachedRoutineResult({
      key: "rc:test:hash",
      extracted: { documentType: "weekly_class_routine" },
      validationReport: { entries: [] },
    });
    markAiPausedUntilTomorrow();
    await clearOfflineQueue();
    await clearRoutineResultCache();
    await deleteUserGeminiKey();
    clearAiPaused();

    const reloadedQueue = await migrateAndLoadOfflineQueue();
    expect(reloadedQueue.items).toEqual([]);
    expect(await getCachedRoutineResult("rc:test:hash")).toBeNull();
    expect(await getUserGeminiKey()).toBeNull();
    expect(isAiPaused()).toBe(false);
  });
});
