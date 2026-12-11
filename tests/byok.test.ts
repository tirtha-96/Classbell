import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { ERROR_CODES } from "../shared/errorCodes";
import { EXTRACTION_PROMPT, MODEL_CONFIG, VERIFICATION_PROMPT } from "../shared/routine-config";
import { composeExtractionPrompt } from "../shared/bd-knowledge";
import { buildScanErrorPresentation, isAiPaused } from "../src/utils/aiPauseState";
import {
  deleteUserGeminiKey,
  getUserGeminiKey,
  maskApiKeyLast4,
  saveUserGeminiKey,
} from "../src/utils/byokKeyDb";
import {
  analyzeRoutineDirectWithUserKey,
  mapDirectGeminiError,
  testUserGeminiKey,
} from "../src/services/directGemini";
import {
  encodeCrRoutineJson,
  encodeCrShareUrl,
  exportFullBackupJson,
} from "../src/utils/routineEngine";
import type { ClassEntry, Routine, UserSettings } from "../src/types/classbell";

const memoryByok = new Map<string, { id: string; apiKey: string; updatedAt: number }>();

vi.mock("idb", () => ({
  openDB: vi.fn(async () => ({
    get: async (_store: string, key: string) => memoryByok.get(key),
    put: async (_store: string, value: { id: string; apiKey: string; updatedAt: number }) => {
      memoryByok.set(value.id, value);
    },
    delete: async (_store: string, key: string) => {
      memoryByok.delete(key);
    },
  })),
}));

describe("Optional BYOK Gemini API key storage, direct calls, and isolation", () => {
  beforeEach(() => {
    memoryByok.clear();
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = {};
  });

  it("stores, masks (last 4 chars only), and deletes user API key in IndexedDB", async () => {
    const sampleSecret = "AIzaSyExampleSecretValue1234WXYZ";
    expect(maskApiKeyLast4(sampleSecret)).toBe("••••••••••••WXYZ");
    expect(maskApiKeyLast4(sampleSecret)).not.toContain("AIza");

    await saveUserGeminiKey(`  ${sampleSecret}  `);
    expect(await getUserGeminiKey()).toBe(sampleSecret);

    await deleteUserGeminiKey();
    expect(await getUserGeminiKey()).toBeNull();
  });

  it("tests user key via models.list() and maps 401/403 and 429 cleanly", async () => {
    const okFactory = () =>
      ({
        models: {
          list: async () => ({
            async *[Symbol.asyncIterator]() {
              yield { name: "models/gemini-3.8-flash" };
              yield { name: "models/gemini-3.5-flash-lite" };
            },
          }),
        },
      }) as unknown as GoogleGenAI;

    const okRes = await testUserGeminiKey("AIzaValid1234", okFactory);
    expect(okRes).toEqual({ ok: true, modelCount: 2 });

    const invalidFactory = () =>
      ({
        models: {
          list: async () => {
            const err = Object.assign(new Error("API key not valid"), { status: 401 });
            throw err;
          },
        },
      }) as unknown as GoogleGenAI;

    const invalidRes = await testUserGeminiKey("AIzaBad0000", invalidFactory);
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.code).toBe(ERROR_CODES.INVALID_USER_KEY);
    }

    const quotaFactory = () =>
      ({
        models: {
          list: async () => {
            throw Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 });
          },
        },
      }) as unknown as GoogleGenAI;

    const quotaRes = await testUserGeminiKey("AIzaQuota9999", quotaFactory);
    expect(quotaRes.ok).toBe(false);
    if (!quotaRes.ok) {
      expect(quotaRes.code).toBe(ERROR_CODES.QUOTA_EXHAUSTED);
    }
  });

  it("calls GoogleGenAI directly with shared prompts/schema and zero proxy requests", async () => {
    const fetchSpy = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      const generateCalls: Array<{ model: string; systemInstruction: string }> = [];
      const mockFactory = (apiKey: string) => {
        expect(apiKey).toBe("AIzaDirectKey5678");
        return {
          models: {
            generateContent: async (args: {
              model: string;
              config: { systemInstruction: string };
            }) => {
              generateCalls.push({
                model: args.model,
                systemInstruction: args.config.systemInstruction,
              });
              return {
                text: JSON.stringify({
                  documentType: "weekly_class_routine",
                  title: "CSE 3-1",
                  entries: Array.from({ length: 16 }, (_, idx) => {
                    const days = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu"];
                    const slots = [
                      ["08:00", "08:50"],
                      ["09:00", "09:50"],
                      ["10:00", "10:50"],
                    ];
                    const [startTime, endTime] = slots[Math.floor(idx / 6)];
                    return {
                      kind: "class",
                      dayOfWeek: days[idx % 6],
                      startTime,
                      endTime,
                      subjectCode: `CSE ${3100 + idx}`,
                      subjectName: `Course ${idx + 1}`,
                      room: `7A0${(idx % 5) + 1}`,
                      confidence: 0.96,
                    };
                  }),
                }),
              };
            },
          },
        } as unknown as GoogleGenAI;
      };

      const res = await analyzeRoutineDirectWithUserKey(
        {
          apiKey: "AIzaDirectKey5678",
          images: [{ mimeType: "image/jpeg", base64: "AQID" }],
          today: "2026-12-10",
          typeHint: "weekly",
        },
        mockFactory
      );

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.modelUsed).toBe(MODEL_CONFIG.roles.call1);
        expect(res.data.validationReport.entries).toHaveLength(16);
      }
      // 16 clear entries should use Call 1 only (no >= 15 verification trigger)
      expect(generateCalls).toHaveLength(1);
      expect(generateCalls[0].systemInstruction).toBe(
        composeExtractionPrompt(EXTRACTION_PROMPT, { today: "2026-12-10", routineTypeHint: "weekly" })
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("triggers Call 2 on flagged/exam/uncertain direct scans and maps user-key failures to shared fallback", async () => {
    const modelsUsed: string[] = [];
    const mockFactory = () =>
      ({
        models: {
          generateContent: async (args: {
            model: string;
            config: { systemInstruction: string };
          }) => {
            modelsUsed.push(args.model);
            if (args.model === MODEL_CONFIG.roles.call1) {
              return {
                text: JSON.stringify({
                  documentType: "exam_routine",
                  title: "Final Exam",
                  entries: [
                    {
                      kind: "exam",
                      date: "2026-12-20",
                      startTime: "10:00",
                      endTime: "12:00",
                      subjectName: "Algorithms",
                      confidence: 0.9,
                    },
                  ],
                }),
              };
            }
            expect(args.config.systemInstruction).toBe(
              VERIFICATION_PROMPT.replace("{TODAY}", "2026-12-10")
            );
            return {
              text: JSON.stringify({
                documentType: "exam_routine",
                verdict: "match",
                entries: [
                  {
                    kind: "exam",
                    date: "2026-12-20",
                    startTime: "10:00",
                    endTime: "12:00",
                    subjectName: "Algorithms",
                    confidence: 0.95,
                  },
                ],
              }),
            };
          },
        },
      }) as unknown as GoogleGenAI;

    const okRes = await analyzeRoutineDirectWithUserKey(
      {
        apiKey: "AIzaExamKey1111",
        images: [{ mimeType: "image/jpeg", base64: "AQID" }],
        today: "2026-12-10",
        typeHint: "exam",
      },
      mockFactory
    );
    expect(okRes.ok).toBe(true);
    expect(modelsUsed).toEqual([MODEL_CONFIG.roles.call1, MODEL_CONFIG.roles.call2]);

    const mapped403 = mapDirectGeminiError(Object.assign(new Error("PERMISSION_DENIED"), { status: 403 }));
    expect(mapped403.code).toBe(ERROR_CODES.INVALID_USER_KEY);

    const mapped429 = mapDirectGeminiError(Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 }));
    expect(mapped429.code).toBe(ERROR_CODES.QUOTA_EXHAUSTED);

    const presentation = buildScanErrorPresentation(ERROR_CODES.QUOTA_EXHAUSTED, 429, "", "bn", {
      usedUserKey: true,
    });
    expect(presentation.showSharedFallback).toBe(true);
    expect(isAiPaused()).toBe(false);
  });

  it("never exports the BYOK key in full backups, CR JSON files, or share links", async () => {
    const secret = "AIzaNeverExportMeSecret9876";
    await saveUserGeminiKey(secret);

    const routine: Routine = {
      id: "r1",
      title: "CSE 3-1",
      type: "weekly",
      createdAt: 1000,
      sectionsDetected: ["A"],
      selectedSections: ["A"],
      isActive: true,
    };
    const entries: ClassEntry[] = [
      {
        id: "e1",
        routineId: "r1",
        kind: "class",
        subjectName: "DBMS",
        dayOfWeek: "SUN",
        startMinutes: 540,
        endMinutes: 590,
        colorSeed: 0,
        enabled: true,
        needsReview: false,
        confidence: 1,
      },
    ];
    const backup = exportFullBackupJson(
      [routine],
      entries,
      [],
      { language: "bn" } as UserSettings
    );
    const crJson = encodeCrRoutineJson(routine, entries);
    const crUrl = encodeCrShareUrl(routine, entries);

    expect(backup).not.toContain(secret);
    expect(crJson).not.toContain(secret);
    expect(crUrl).not.toContain(secret);
  });
});
