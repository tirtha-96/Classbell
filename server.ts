import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import JSZip from "jszip";
import { GoogleGenAI, ThinkingLevel, type Schema } from "@google/genai";
import { createServer as createViteServer } from "vite";
import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  ROUTINE_RESPONSE_SCHEMA_DEF,
  VERIFICATION_PROMPT,
} from "./shared/routine-config.ts";
import {
  applyVerificationCorrections,
  diffExtractionCalls,
  validateExtractedRoutine,
  type RawExtractedRoutine,
} from "./shared/routineValidator.ts";
import { ERROR_CODES, type ClassBellErrorCode } from "./shared/errorCodes.ts";
import {
  buildRoutineCacheKey,
  computeHintsHash,
  computeSpecCacheVersion,
  hashOrderedFileHashes,
  sha256HexFromString,
} from "./shared/cacheKey.ts";
import {
  BD_CORE_KNOWLEDGE,
  BD_TYPE_MODULES,
  composeExtractionPrompt,
  normalizeScanHints,
  type ScanUserHints,
} from "./shared/bd-knowledge/index.ts";

dotenv.config();

const PORT = 3000;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const CACHE_DIR = path.resolve(process.cwd(), ".classbell-cache");
const CACHE_FILE = path.join(CACHE_DIR, "analysis-cache.json");
const COOLDOWN_FILE = path.join(CACHE_DIR, "cooldowns.json");

interface CachedPayload {
  modelUsed: string;
  extracted: RawExtractedRoutine;
  validationReport: ReturnType<typeof validateExtractedRoutine>;
  parsedSchedule: ReturnType<typeof validateExtractedRoutine>["parsedSchedule"];
  cachedAt: number;
}

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function loadJsonMap<T>(filePath: string): Map<string, T> {
  try {
    if (!fs.existsSync(filePath)) return new Map();
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as Record<string, T>;
    return new Map(Object.entries(parsed));
  } catch {
    return new Map();
  }
}

function persistJsonMap<T>(filePath: string, map: Map<string, T>, maxEntries = 250) {
  try {
    ensureCacheDir();
    const entries = Array.from(map.entries()).slice(-maxEntries);
    fs.writeFileSync(filePath, JSON.stringify(Object.fromEntries(entries)), "utf8");
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

const analysisCache = loadJsonMap<CachedPayload>(CACHE_FILE);
const modelCooldownUntil = loadJsonMap<number>(COOLDOWN_FILE);
const inFlightDevices = new Set<string>();

function safeParseRoutineJson(rawText: string): RawExtractedRoutine {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as RawExtractedRoutine;
  } catch {
    const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(noTrailingCommas) as RawExtractedRoutine;
    } catch {
      const startObj = noTrailingCommas.indexOf("{");
      const endObj = noTrailingCommas.lastIndexOf("}");
      if (startObj >= 0 && endObj > startObj) {
        return JSON.parse(noTrailingCommas.slice(startObj, endObj + 1)) as RawExtractedRoutine;
      }
      throw new Error("INVALID_MODEL_JSON");
    }
  }
}

function isPlausibleGeminiKey(raw?: string): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (
    upper === "MY_GEMINI_API_KEY" ||
    upper === "YOUR_GEMINI_API_KEY" ||
    upper.startsWith("REPLACE_WITH") ||
    upper.includes("PLACEHOLDER")
  ) {
    return false;
  }
  return true;
}

function isGeminiAuthError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("unauthenticated") ||
    lower.includes("permission_denied")
  );
}

function isGeminiResourceExhaustedError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("resource_exhausted") ||
    (lower.includes("429") && (lower.includes("quota") || lower.includes("daily")))
  );
}

function getConfiguredModels(): {
  call1: string;
  call2: string;
  fallbackOrder: string[];
} {
  const call1 = process.env.GEMINI_MODEL_CALL1?.trim() || MODEL_CONFIG.roles.call1;
  const call2 = process.env.GEMINI_MODEL_CALL2?.trim() || MODEL_CONFIG.roles.call2;
  const fallbackOrder = Array.from(new Set([call1, call2, ...MODEL_CONFIG.fallbackOrder]));
  return { call1, call2, fallbackOrder };
}

async function verifyConfiguredModels(
  ai: GoogleGenAI | null,
  onInvalidKey?: () => void
): Promise<void> {
  if (!ai) {
    console.warn(
      "[ClassBell Startup] GEMINI_API_KEY is not configured; online routine scanning is disabled."
    );
    return;
  }
  const { fallbackOrder } = getConfiguredModels();
  try {
    const pager = await ai.models.list();
    const availableIds = new Set<string>();
    for await (const model of pager) {
      if (model.name) {
        availableIds.add(model.name.replace(/^models\//, ""));
      }
    }
    if (availableIds.size === 0) {
      console.warn(
        "[ClassBell Startup] Gemini returned an empty model list; skipping model verification."
      );
      return;
    }
    const missing = fallbackOrder.filter((id) => !availableIds.has(id));
    if (missing.length > 0) {
      console.warn(
        `[ClassBell Startup] Model(s) not listed by Gemini API: ${missing.join(", ")}.`
      );
    } else {
      console.info(
        `[ClassBell Startup] Verified Gemini models: ${fallbackOrder.join(", ")}.`
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isGeminiAuthError(msg)) {
      onInvalidKey?.();
      console.warn(
        "[ClassBell Startup] GEMINI_API_KEY was rejected (401/403); online AI scanning disabled — offline features work normally."
      );
      return;
    }
    console.warn(
      `[ClassBell Startup] Could not verify Gemini models at startup (${msg.slice(0, 80)}); online features will retry on request.`
    );
  }
}

export interface CallTelemetryItem {
  pass: "call1" | "call2" | "split_recovery";
  modelUsed: string;
  schemaAccepted: boolean;
  apiError: string | null;
  finishReason: string;
  outputTokens: number | null;
  latencyMs: number;
  maxOutputTokensRequested: number;
}

function sleepWithJitter(baseMs: number, attempt: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 250);
  const waitMs = Math.min(4500, baseMs * Math.pow(2, attempt) + jitter);
  return new Promise((r) => setTimeout(r, waitMs));
}

async function callGeminiWithFallback(
  ai: GoogleGenAI,
  systemInstruction: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  preferredModel?: string,
  pass: CallTelemetryItem["pass"] = "call1",
  telemetryOut: CallTelemetryItem[] = [],
  useSimpleSchema = false
): Promise<{ modelUsed: string; parsed: RawExtractedRoutine; finishReason: string; outputTokens: number | null; latencyMs: number }> {
  let lastError: unknown = null;
  const now = Date.now();

  const configured = getConfiguredModels();
  const orderedModels = preferredModel
    ? Array.from(new Set([preferredModel, ...configured.fallbackOrder]))
    : configured.fallbackOrder;

  const activeModels = orderedModels.filter(
    (m) => (modelCooldownUntil.get(m) ?? 0) <= now
  );
  const candidates = activeModels.length > 0 ? activeModels : orderedModels;

  const activeSchema = useSimpleSchema
    ? ({
        type: "OBJECT",
        properties: {
          documentType: ROUTINE_RESPONSE_SCHEMA_DEF.properties.documentType,
          title: ROUTINE_RESPONSE_SCHEMA_DEF.properties.title,
          sectionsDetected: ROUTINE_RESPONSE_SCHEMA_DEF.properties.sectionsDetected,
          warnings: ROUTINE_RESPONSE_SCHEMA_DEF.properties.warnings,
          documentIssues: ROUTINE_RESPONSE_SCHEMA_DEF.properties.documentIssues,
          entries: ROUTINE_RESPONSE_SCHEMA_DEF.properties.entries,
        },
        required: ["documentType", "entries"],
      } as unknown as Schema)
    : (ROUTINE_RESPONSE_SCHEMA_DEF as unknown as Schema);

  for (const modelId of candidates) {
    let tokenBudget = 8192;

    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now();
      try {
        const thinkingLevelName = MODEL_CONFIG.thinkingLevels[modelId];
        const callController = new AbortController();
        const callTimeout = setTimeout(() => callController.abort(), 55_000);
        const config: {
          systemInstruction: string;
          responseMimeType: string;
          responseSchema: Schema;
          maxOutputTokens: number;
          abortSignal: AbortSignal;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
        } = {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: activeSchema,
          maxOutputTokens: tokenBudget,
          abortSignal: callController.signal,
        };
        if (thinkingLevelName === "LOW") {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model: modelId,
          contents: { parts },
          config,
        }).finally(() => clearTimeout(callTimeout));
        const latencyMs = Date.now() - t0;
        const finishReason = String(response.candidates?.[0]?.finishReason ?? "UNKNOWN");
        const outputTokens =
          typeof response.usageMetadata?.candidatesTokenCount === "number"
            ? response.usageMetadata.candidatesTokenCount
            : null;
        const rawText = response.text ?? "{}";

        let parsed: RawExtractedRoutine;
        try {
          parsed = safeParseRoutineJson(rawText);
        } catch (parseErr) {
          telemetryOut.push({
            pass,
            modelUsed: modelId,
            schemaAccepted: true,
            apiError: finishReason === "MAX_TOKENS" ? "MAX_TOKENS_TRUNCATED_JSON" : "INVALID_MODEL_JSON",
            finishReason,
            outputTokens,
            latencyMs,
            maxOutputTokensRequested: tokenBudget,
          });
          if (attempt === 0) {
            tokenBudget = 16384;
            continue;
          }
          throw parseErr;
        }

        telemetryOut.push({
          pass,
          modelUsed: modelId,
          schemaAccepted: true,
          apiError: null,
          finishReason,
          outputTokens,
          latencyMs,
          maxOutputTokensRequested: tokenBudget,
        });

        if (finishReason === "MAX_TOKENS" && attempt === 0) {
          tokenBudget = 16384;
          continue;
        }

        return { modelUsed: modelId, parsed, finishReason, outputTokens, latencyMs };
      } catch (err: unknown) {
        const latencyMs = Date.now() - t0;
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const lower = msg.toLowerCase();
        const isSchemaRejection =
          lower.includes("schema") ||
          lower.includes("constraint") ||
          lower.includes("too many states") ||
          lower.includes("invalid_argument");

        telemetryOut.push({
          pass,
          modelUsed: modelId,
          schemaAccepted: !isSchemaRejection,
          apiError: msg.slice(0, 260),
          finishReason: "ERROR",
          outputTokens: null,
          latencyMs,
          maxOutputTokensRequested: tokenBudget,
        });

        console.error(`[ClassBell Gemini] model=${modelId} attempt=${attempt + 1}:`, msg.slice(0, 220));

        if (isSchemaRejection && !useSimpleSchema) {
          return callGeminiWithFallback(
            ai,
            systemInstruction,
            parts,
            modelId,
            pass,
            telemetryOut,
            true
          );
        }

        if (isGeminiAuthError(msg)) {
          throw new Error("GEMINI_AUTH_UNAVAILABLE");
        }

        const isOverloaded =
          lower.includes("503") ||
          lower.includes("unavailable") ||
          lower.includes("high demand") ||
          lower.includes("overloaded") ||
          lower.includes("abort") ||
          lower.includes("timeout") ||
          lower.includes("500") ||
          lower.includes("502") ||
          lower.includes("504");

        if (isGeminiResourceExhaustedError(msg)) {
          lastError = new Error("GEMINI_QUOTA_EXHAUSTED");
          modelCooldownUntil.set(modelId, Date.now() + MODEL_CONFIG.cooldownSeconds * 1000);
          persistJsonMap(COOLDOWN_FILE, modelCooldownUntil, 20);
          break;
        }

        if (
          isOverloaded ||
          lower.includes("404") ||
          lower.includes("not found")
        ) {
          modelCooldownUntil.set(modelId, Date.now() + MODEL_CONFIG.cooldownSeconds * 1000);
          persistJsonMap(COOLDOWN_FILE, modelCooldownUntil, 20);
          break;
        }

        if (lower.includes("429") || lower.includes("rate")) {
          if (attempt === 0) {
            await sleepWithJitter(700, attempt);
            continue;
          }
          modelCooldownUntil.set(modelId, Date.now() + MODEL_CONFIG.cooldownSeconds * 1000);
          persistJsonMap(COOLDOWN_FILE, modelCooldownUntil, 20);
          break;
        }

        break;
      }
    }
  }
  throw lastError ?? new Error("MODEL_FAILED");
}

function walkCodeFiles(baseDir: string, prefix: string): Array<{ path: string; size: number }> {
  if (!fs.existsSync(baseDir)) return [];
  const results: Array<{ path: string; size: number }> = [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if ((entry.name.startsWith(".") && entry.name !== ".github") || entry.name === "build") continue;
    const full = path.join(baseDir, entry.name);
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...walkCodeFiles(full, rel));
    } else {
      const stat = fs.statSync(full);
      results.push({ path: rel, size: stat.size });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function resolveAllowedProjectFile(relPath: string): string | null {
  const clean = relPath.replace(/^\/+/, "");
  const roots = [
    { prefix: "android-app/", dir: path.resolve(process.cwd(), "android-app") },
    { prefix: "cloudflare-worker/", dir: path.resolve(process.cwd(), "cloudflare-worker") },
  ];
  for (const root of roots) {
    if (clean.startsWith(root.prefix)) {
      const sub = clean.slice(root.prefix.length);
      const resolved = path.resolve(root.dir, sub);
      if (resolved.startsWith(root.dir + path.sep) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    }
  }
  return null;
}

function resolveCompiledApkPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "public/ClassBell.apk"),
    path.resolve(process.cwd(), "public/downloads/ClassBell.apk"),
    path.resolve(process.cwd(), "android-app/app/build/outputs/apk/release/app-release.apk"),
    path.resolve(process.cwd(), "android-app/app/build/outputs/apk/debug/app-debug.apk"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function isAllowedSameOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser CLI / local curl / same-host requests without Origin
  try {
    const originHost = new URL(origin).host;
    const expectedHost = (req.headers["x-forwarded-host"] as string | undefined) || req.headers.host;
    if (!expectedHost) return true;
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "13mb" }));

  let ai: GoogleGenAI | null = isPlausibleGeminiKey(process.env.GEMINI_API_KEY)
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY!.trim(),
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      })
    : null;

  void verifyConfiguredModels(ai, () => {
    ai = null;
  });

  app.post("/api/analyze-routine", async (req, res) => {
    if (!isAllowedSameOrigin(req)) {
      return res.status(403).json({
        ok: false,
        code: ERROR_CODES.AI_UNAVAILABLE,
        retryable: false,
        message: "Cross-origin requests to this endpoint are not permitted.",
        fallbackRecommended: true,
      });
    }

    if (process.env.DISABLE_AI === "true") {
      return res.status(503).json({
        ok: false,
        code: ERROR_CODES.AI_DISABLED,
        retryable: false,
        message: "AI scanning is temporarily paused. Please add classes manually or import a CR link.",
        fallbackRecommended: true,
      });
    }

    const clientKey =
      (typeof req.headers["x-device-id"] === "string" && req.headers["x-device-id"].trim()) ||
      req.ip ||
      "local-client";

    if (inFlightDevices.has(clientKey)) {
      return res.status(429).json({
        ok: false,
        code: ERROR_CODES.RATE_LIMITED,
        retryable: true,
        message: "An analysis is already running. Please wait a few seconds.",
        fallbackRecommended: false,
      });
    }

    inFlightDevices.add(clientKey);
    try {
      const {
        images,
        imageHash: clientImageHash,
        routineTypeHint = "auto",
        scanHints: rawScanHints,
        today,
        defaultDurationMinutes = 50,
        bypassCache = false,
      } = req.body as {
        images?: Array<{ mimeType: string; base64: string }>;
        imageHash?: string;
        routineTypeHint?: "auto" | "weekly" | "exam";
        scanHints?: ScanUserHints | null;
        today?: string;
        defaultDurationMinutes?: number;
        bypassCache?: boolean;
      };
      const scanHints = normalizeScanHints(rawScanHints);

      if (!Array.isArray(images) || images.length === 0 || images.length > MODEL_CONFIG.maxImagesPerRequest) {
        return res.status(400).json({
          ok: false,
          code: "INVALID_IMAGES",
          retryable: false,
          message: "Please select 1 to 4 routine images or PDFs.",
        });
      }

      let totalBytes = 0;
      for (const img of images) {
        const mime = (img.mimeType || "image/jpeg").toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mime)) {
          return res.status(400).json({
            ok: false,
            code: "UNSUPPORTED_FILE_TYPE",
            retryable: false,
            message: "Only JPG, PNG, WebP images and PDF files are supported.",
          });
        }
        if (typeof img.base64 !== "string" || img.base64.length === 0) {
          return res.status(400).json({
            ok: false,
            code: "INVALID_IMAGE_DATA",
            retryable: false,
            message: "One of the uploaded files could not be read.",
          });
        }
        totalBytes += Math.floor((img.base64.length * 3) / 4);
      }

      if (totalBytes > MODEL_CONFIG.maxPayloadBytes) {
        return res.status(413).json({
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          retryable: false,
          message: "Total upload size exceeds 12 MB. Please upload fewer pages or compressed screenshots.",
        });
      }

      const safeToday =
        typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today)
          ? today
          : new Date().toISOString().slice(0, 10);

      const configuredModelsForCache = getConfiguredModels();
      const cacheVersion = await computeSpecCacheVersion({
        extractionPrompt: EXTRACTION_PROMPT,
        verificationPrompt: VERIFICATION_PROMPT,
        schema: ROUTINE_RESPONSE_SCHEMA_DEF,
        models: [configuredModelsForCache.call1, configuredModelsForCache.call2],
        knowledgeModules: { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES },
      });
      const cleanClientHash =
        typeof clientImageHash === "string" && /^[a-f0-9]{16,128}$/i.test(clientImageHash.trim())
          ? clientImageHash.trim().toLowerCase()
          : "";
      const imageHash =
        cleanClientHash ||
        (await hashOrderedFileHashes(
          await Promise.all(images.map((i) => sha256HexFromString(`${i.mimeType}:${i.base64}`)))
        ));
      const hintsHash = await computeHintsHash(
        scanHints as Record<string, string | undefined> | null,
        routineTypeHint
      );
      const cacheKey = buildRoutineCacheKey(cacheVersion, imageHash, hintsHash);

      const cached = !bypassCache ? analysisCache.get(cacheKey) : undefined;
      if (cached) {
        return res.json({
          ...cached,
          callsMade: 0,
          cached: true,
          telemetry: {
            cached: true,
            call2Ran: false,
            call2Reason: "served_from_cache",
            recoveryApplied: false,
            calls: [],
          },
        });
      }

      if (!ai) {
        return res.status(503).json({
          ok: false,
          code: ERROR_CODES.AI_UNAVAILABLE,
          retryable: false,
          message: "Online AI extraction is unavailable right now. You can add classes manually or import a CR routine.",
          fallbackRecommended: true,
        });
      }

      const extractionInstruction = composeExtractionPrompt(EXTRACTION_PROMPT, {
        today: safeToday,
        hints: scanHints,
        routineTypeHint,
      });
      const verificationInstruction = VERIFICATION_PROMPT.replace("{TODAY}", safeToday);

      const orderedImageParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      images.forEach((img, idx) => {
        if (images.length > 1) {
          orderedImageParts.push({ text: `Page ${idx + 1} of ${images.length} (pageIndex=${idx}):` });
        }
        orderedImageParts.push({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: img.base64,
          },
        });
      });

      const hintInstruction =
        routineTypeHint !== "auto"
          ? `Today is ${safeToday}. User indicated this is a ${routineTypeHint === "exam" ? "exam routine" : "weekly class routine"}. Extract every entry following the schema.`
          : `Today is ${safeToday}. Extract every class, lab, exam, or seat-plan session from the attached routine page(s) following the schema.`;

      const telemetryCalls: CallTelemetryItem[] = [];
      let recoveryApplied = false;
      let extracted: RawExtractedRoutine;
      const configuredModels = getConfiguredModels();
      let modelUsed: string = configuredModels.call1;
      let firstFinishReason = "STOP";

      try {
        // Call 1: Extraction
        const firstCall = await callGeminiWithFallback(
          ai,
          extractionInstruction,
          [...orderedImageParts, { text: hintInstruction }],
          configuredModels.call1,
          "call1",
          telemetryCalls
        );
        extracted = firstCall.parsed;
        modelUsed = firstCall.modelUsed;
        firstFinishReason = firstCall.finishReason;
      } catch (call1Err) {
        const msg1 = call1Err instanceof Error ? call1Err.message : String(call1Err);
        const isTruncOrJson = msg1.includes("INVALID_MODEL_JSON") || msg1.includes("JSON") || telemetryCalls.some((c) => c.finishReason === "MAX_TOKENS");
        if (!isTruncOrJson) throw call1Err;

        // Safe recovery: split work per page or per day-half
        recoveryApplied = true;
        if (images.length > 1) {
          const mergedEntries: RawExtractedRoutine["entries"] = [];
          const mergedWarnings: string[] = ["Large routine split per page to prevent output truncation."];
          let baseDoc: RawExtractedRoutine | null = null;
          for (let pageIdx = 0; pageIdx < images.length; pageIdx++) {
            const img = images[pageIdx];
            const sub = await callGeminiWithFallback(
              ai,
              extractionInstruction,
              [
                { inlineData: { mimeType: img.mimeType || "image/jpeg", data: img.base64 } },
                { text: `${hintInstruction} Extract ONLY entries shown on pageIndex=${pageIdx}.` },
              ],
              modelUsed,
              "split_recovery",
              telemetryCalls
            );
            modelUsed = sub.modelUsed;
            if (!baseDoc) baseDoc = sub.parsed;
            for (const entry of sub.parsed.entries ?? []) {
              mergedEntries.push({ ...entry, pageIndex: entry.pageIndex ?? pageIdx });
            }
          }
          extracted = {
            ...(baseDoc ?? { documentType: "weekly_class_routine", entries: [] }),
            documentIssues: [...(baseDoc?.documentIssues ?? []), ...mergedWarnings],
            entries: mergedEntries,
          };
        } else {
          const slicePrompts = [
            "Extract ONLY entries for Saturday, Sunday, Monday, Tuesday (or first half of rows).",
            "Extract ONLY entries for Wednesday, Thursday, Friday (or second half of rows).",
          ];
          const mergedEntries: RawExtractedRoutine["entries"] = [];
          let baseDoc: RawExtractedRoutine | null = null;
          let stillTruncated = false;
          for (const sliceNote of slicePrompts) {
            const sub = await callGeminiWithFallback(
              ai,
              extractionInstruction,
              [...orderedImageParts, { text: `${hintInstruction} ${sliceNote}` }],
              modelUsed,
              "split_recovery",
              telemetryCalls
            );
            modelUsed = sub.modelUsed;
            if (sub.finishReason === "MAX_TOKENS") stillTruncated = true;
            if (!baseDoc) baseDoc = sub.parsed;
            mergedEntries.push(...(sub.parsed.entries ?? []));
          }
          const recNotes = ["Large dense routine was split into two extraction passes to prevent truncation."];
          if (stillTruncated) {
            recNotes.push("Output hit token limit even after splitting — review every row carefully.");
          }
          extracted = {
            ...(baseDoc ?? { documentType: "weekly_class_routine", entries: [] }),
            documentIssues: [...(baseDoc?.documentIssues ?? []), ...recNotes],
            entries: mergedEntries.map((e) => (stillTruncated ? { ...e, needsReview: true } : e)),
          };
          firstFinishReason = stillTruncated ? "MAX_TOKENS" : "STOP";
        }
      }

      if (firstFinishReason === "MAX_TOKENS" && !recoveryApplied) {
        extracted.documentIssues = [
          ...(extracted.documentIssues ?? []),
          "Response reached output token limit — verify bottom/right rows.",
        ];
        extracted.entries = (extracted.entries ?? []).map((e) => ({ ...e, needsReview: true }));
      }

      let validationReport = validateExtractedRoutine(extracted, defaultDurationMinutes, {
        todayIso: safeToday,
      });
      let callsMade = telemetryCalls.length || 1;

      const reasonsForCall2: string[] = [];
      if (validationReport.entries.length > 0) {
        if (validationReport.flaggedCount > 0) reasonsForCall2.push(`flagged(${validationReport.flaggedCount})`);
        if (["exam_routine", "exam_schedule", "seat_plan"].includes(extracted.documentType)) {
          reasonsForCall2.push(`docType(${extracted.documentType})`);
        }
        if (validationReport.entries.some((e) => (e.confidence ?? 1) < 0.85)) reasonsForCall2.push("low_confidence(<0.85)");
        if (images.length > 1) reasonsForCall2.push(`multi_page(${images.length})`);
      } else {
        reasonsForCall2.push("no_entries_found");
      }

      const shouldRunVerification =
        validationReport.flaggedCount > 0 ||
        ["exam_routine", "exam_schedule", "seat_plan"].includes(extracted.documentType) ||
        validationReport.entries.some((e) => (e.confidence ?? 1) < 0.85) ||
        images.length > 1;

      let call2Ran = false;
      const call2Reason = shouldRunVerification
        ? reasonsForCall2.join(", ") || "validator_triggered"
        : "not_needed_all_entries_clear";

      // Call 2: Independent verification + field-by-field diff
      if (shouldRunVerification) {
        try {
          const secondCall = await callGeminiWithFallback(
            ai,
            verificationInstruction,
            [
              ...orderedImageParts,
              {
                text: `Today is ${safeToday}. Call-1 extracted JSON to verify independently:\n${JSON.stringify(extracted)}`,
              },
            ],
            configuredModels.call2,
            "call2",
            telemetryCalls
          );
          call2Ran = true;
          const call2Raw = applyVerificationCorrections(secondCall.parsed);
          const verifiedReport = validateExtractedRoutine(call2Raw, defaultDurationMinutes, {
            todayIso: safeToday,
          });
          const diffedEntries = diffExtractionCalls(
            validationReport.entries,
            verifiedReport.entries,
            call2Raw.missedEntries ?? []
          );

          // Recompute summary metrics while preserving field disagreements & confirmation flags
          const updatedFlaggedCount = diffedEntries.filter((e) => e.needsReview).length;
          const updatedBlockingCount = diffedEntries.filter((e) => e.isBlocking).length;
          validationReport = {
            ...verifiedReport,
            entries: diffedEntries,
            flaggedCount: updatedFlaggedCount,
            blockingCount: updatedBlockingCount,
            isPhotoUnclear: diffedEntries.length === 0,
          };
          extracted = {
            ...extracted,
            ...call2Raw,
            institutionType: call2Raw.institutionType || extracted.institutionType,
            layout: call2Raw.layout || extracted.layout,
            perspective: call2Raw.perspective || extracted.perspective,
            sectionsDetected:
              call2Raw.sectionsDetected && call2Raw.sectionsDetected.length > 0
                ? call2Raw.sectionsDetected
                : extracted.sectionsDetected,
          };
          modelUsed = secondCall.modelUsed;
          callsMade = telemetryCalls.length;
        } catch (err2) {
          console.warn("[ClassBell Call-2 skipped/failed]:", err2 instanceof Error ? err2.message.slice(0, 140) : err2);
        }
      }

      const telemetry = {
        cached: false,
        call2Ran,
        call2Reason,
        recoveryApplied,
        calls: telemetryCalls,
      };
      console.info("[ClassBell Live Telemetry]", JSON.stringify(telemetry));

      const payload: CachedPayload = {
        modelUsed,
        extracted,
        validationReport,
        parsedSchedule: validationReport.parsedSchedule,
        cachedAt: Date.now(),
      };
      if (
        validationReport.entries.length > 0 &&
        !validationReport.isPhotoUnclear &&
        validationReport.blockingCount === 0 &&
        firstFinishReason !== "MAX_TOKENS"
      ) {
        analysisCache.set(cacheKey, payload);
        persistJsonMap(CACHE_FILE, analysisCache, 120);
      }
      return res.json({ ...payload, callsMade, cached: false, telemetry });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      console.error("[ClassBell /api/analyze-routine ERROR]:", msg.slice(0, 180));

      let status = 503;
      let code: ClassBellErrorCode = ERROR_CODES.AI_UNAVAILABLE;
      let retryable = true;
      let message = "Routine reader service is temporarily busy. Please try again or enter classes manually.";

      if (msg === "GEMINI_AUTH_UNAVAILABLE" || isGeminiAuthError(msg)) {
        ai = null;
        status = 503;
        code = ERROR_CODES.AI_UNAVAILABLE;
        retryable = false;
        message = "Online AI scanning is currently unavailable on this server. You can enter classes manually or import a CR routine.";
      } else if (msg === "GEMINI_QUOTA_EXHAUSTED" || isGeminiResourceExhaustedError(msg)) {
        status = 429;
        code = ERROR_CODES.QUOTA_EXHAUSTED;
        retryable = false;
        message = "Free-tier AI quota is exhausted right now. Please try again later or enter classes manually.";
      } else if (lower.includes("429") || lower.includes("rate")) {
        status = 429;
        code = ERROR_CODES.RATE_LIMITED;
        retryable = true;
        message = "Too many routine scans right now. Please wait a few seconds and tap Try again, or enter classes manually.";
      }

      return res.status(status).json({
        ok: false,
        code,
        retryable,
        message,
        fallbackRecommended: true,
      });
    } finally {
      inFlightDevices.delete(clientKey);
    }
  });

  app.get("/api/android-tree", (_req, res) => {
    const androidFiles = walkCodeFiles(path.resolve(process.cwd(), "android-app"), "android-app");
    const workerFiles = walkCodeFiles(path.resolve(process.cwd(), "cloudflare-worker"), "cloudflare-worker");
    res.json({ files: [...workerFiles, ...androidFiles] });
  });

  app.get("/api/android-file", (req, res) => {
    const relPath = typeof req.query.path === "string" ? req.query.path : "";
    const resolved = resolveAllowedProjectFile(relPath);
    if (!resolved) {
      return res.status(404).json({ error: "File not found" });
    }
    const content = fs.readFileSync(resolved, "utf-8");
    res.json({ path: relPath, content });
  });

  app.get("/api/apk-status", (_req, res) => {
    const apkPath = resolveCompiledApkPath();
    if (!apkPath) {
      return res.json({ available: false });
    }
    const stat = fs.statSync(apkPath);
    return res.json({
      available: true,
      filename: "ClassBell.apk",
      sizeBytes: stat.size,
      downloadUrl: "/api/download-apk",
    });
  });

  app.get("/api/download-apk", (_req, res) => {
    const apkPath = resolveCompiledApkPath();
    if (!apkPath) {
      return res.status(404).json({
        available: false,
        message: "No precompiled ClassBell.apk binary is present on this server yet.",
      });
    }
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="ClassBell.apk"');
    return res.sendFile(apkPath);
  });

  app.get("/api/android-zip", async (_req, res) => {
    try {
      const zip = new JSZip();
      const allFiles = [
        ...walkCodeFiles(path.resolve(process.cwd(), "android-app"), "android-app"),
        ...walkCodeFiles(path.resolve(process.cwd(), "cloudflare-worker"), "cloudflare-worker"),
      ];
      for (const f of allFiles) {
        const resolved = resolveAllowedProjectFile(f.path);
        if (resolved) {
          zip.file(f.path, fs.readFileSync(resolved));
        }
      }
      const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="ClassBell-Android-Project.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: "Could not build ZIP archive" });
    }
  });

  app.get(["/privacy", "/privacy/"], (_req, res) => {
    const prodPath = path.resolve(process.cwd(), "dist", "privacy", "index.html");
    const pubPath = path.resolve(process.cwd(), "public", "privacy", "index.html");
    const target = process.env.NODE_ENV === "production" && fs.existsSync(prodPath) ? prodPath : pubPath;
    if (fs.existsSync(target)) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.sendFile(target);
    }
    return res.status(404).send("Privacy Policy not found");
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`ClassBell server running on http://localhost:${PORT}`);
  });
}

startServer();
