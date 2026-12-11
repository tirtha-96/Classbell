import { GoogleGenAI, ThinkingLevel, type Schema } from "@google/genai";
import { ERROR_CODES, type ClassBellErrorCode } from "../../shared/errorCodes";
import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  ROUTINE_RESPONSE_SCHEMA_DEF,
  VERIFICATION_PROMPT,
} from "../../shared/routine-config";
import {
  applyVerificationCorrections,
  diffExtractionCalls,
  validateExtractedRoutine,
  type RawExtractedRoutine,
} from "../../shared/routineValidator";
import {
  composeExtractionPrompt,
  type ScanUserHints,
} from "../../shared/bd-knowledge/index";
import type { RoutineType } from "../types/classbell";

export type DirectGeminiClientFactory = (apiKey: string) => GoogleGenAI;

const defaultClientFactory: DirectGeminiClientFactory = (apiKey) =>
  new GoogleGenAI({ apiKey });

export function mapDirectGeminiError(err: unknown): {
  status: number;
  code: ClassBellErrorCode;
  retryable: boolean;
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();
  const numericStatus =
    err && typeof err === "object" && "status" in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("unauthenticated") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthorized")
  ) {
    return {
      status: numericStatus === 403 ? 403 : 401,
      code: ERROR_CODES.INVALID_USER_KEY,
      retryable: false,
      message: "User API key was rejected by Google Gemini.",
    };
  }

  if (
    numericStatus === 429 ||
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return {
      status: 429,
      code: ERROR_CODES.QUOTA_EXHAUSTED,
      retryable: false,
      message: "Google Gemini quota exhausted for this API key.",
    };
  }

  return {
    status: 503,
    code: ERROR_CODES.AI_UNAVAILABLE,
    retryable: true,
    message: msg || "Could not reach Google Gemini directly.",
  };
}

function safeParseModelJson(rawText: string): RawExtractedRoutine {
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

export async function testUserGeminiKey(
  apiKey: string,
  createClient: DirectGeminiClientFactory = defaultClientFactory
): Promise<
  | { ok: true; modelCount: number }
  | { ok: false; code: ClassBellErrorCode; status: number; message: string }
> {
  const clean = apiKey.trim();
  if (!clean) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_USER_KEY,
      status: 401,
      message: "API key is empty.",
    };
  }
  try {
    const ai = createClient(clean);
    const pager = await ai.models.list();
    let count = 0;
    for await (const model of pager) {
      if (model?.name) count++;
      if (count >= 5) break;
    }
    return { ok: true, modelCount: count };
  } catch (err) {
    const mapped = mapDirectGeminiError(err);
    return {
      ok: false,
      code: mapped.code,
      status: mapped.status,
      message: mapped.message,
    };
  }
}

async function generateWithUserKey(
  ai: GoogleGenAI,
  modelId: string,
  systemInstruction: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  signal?: AbortSignal
): Promise<RawExtractedRoutine> {
  const thinkingLevelName = MODEL_CONFIG.thinkingLevels[modelId];
  const config: {
    systemInstruction: string;
    responseMimeType: string;
    responseSchema: Schema;
    maxOutputTokens: number;
    abortSignal?: AbortSignal;
    thinkingConfig?: { thinkingLevel: ThinkingLevel };
  } = {
    systemInstruction,
    responseMimeType: "application/json",
    responseSchema: ROUTINE_RESPONSE_SCHEMA_DEF as unknown as Schema,
    maxOutputTokens: 8192,
    ...(signal ? { abortSignal: signal } : {}),
  };
  if (thinkingLevelName === "LOW") {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  const response = await ai.models.generateContent({
    model: modelId,
    contents: { parts },
    config,
  });

  return safeParseModelJson(response.text ?? "{}");
}

export async function analyzeRoutineDirectWithUserKey(
  params: {
    apiKey: string;
    images: Array<{ mimeType: string; base64: string }>;
    today: string;
    typeHint: "auto" | RoutineType;
    scanHints?: ScanUserHints | null;
    defaultDurationMinutes?: number;
    signal?: AbortSignal;
  },
  createClient: DirectGeminiClientFactory = defaultClientFactory
): Promise<
  | {
      ok: true;
      data: {
        extracted: RawExtractedRoutine;
        validationReport: ReturnType<typeof validateExtractedRoutine>;
        modelUsed: string;
        cached: false;
      };
    }
  | {
      ok: false;
      status: number;
      code: ClassBellErrorCode;
      retryable: boolean;
      message: string;
      isUserKeyFailure: true;
    }
> {
  const defaultDuration = params.defaultDurationMinutes ?? 50;
  try {
    const ai = createClient(params.apiKey.trim());

    const orderedParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    params.images.forEach((img, idx) => {
      if (params.images.length > 1) {
        orderedParts.push({ text: `Page ${idx + 1} of ${params.images.length} (pageIndex=${idx}):` });
      }
      orderedParts.push({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: img.base64,
        },
      });
    });

    const hintInstruction =
      params.typeHint !== "auto"
        ? `Today is ${params.today}. User indicated this is a ${params.typeHint === "exam" ? "exam routine" : "weekly class routine"}. Extract every entry following the schema.`
        : `Today is ${params.today}. Extract every class, lab, exam, or seat-plan session from the attached routine page(s) following the schema.`;

    const call1Model = MODEL_CONFIG.roles.call1;
    const extractionInstruction = composeExtractionPrompt(EXTRACTION_PROMPT, {
      today: params.today,
      hints: params.scanHints,
      routineTypeHint: params.typeHint,
    });
    let extracted = await generateWithUserKey(
      ai,
      call1Model,
      extractionInstruction,
      [...orderedParts, { text: hintInstruction }],
      params.signal
    );
    let modelUsed: string = call1Model;

    let validationReport = validateExtractedRoutine(extracted, defaultDuration, {
      todayIso: params.today,
    });
    const shouldVerify =
      validationReport.flaggedCount > 0 ||
      ["exam_routine", "exam_schedule", "seat_plan"].includes(extracted.documentType) ||
      validationReport.entries.some((e) => (e.confidence ?? 1) < 0.85) ||
      params.images.length > 1;

    if (shouldVerify) {
      try {
        const call2Model = MODEL_CONFIG.roles.call2;
        const call2Parsed = await generateWithUserKey(
          ai,
          call2Model,
          VERIFICATION_PROMPT.replace("{TODAY}", params.today),
          [
            ...orderedParts,
            { text: `Today is ${params.today}. Call-1 extracted JSON to verify independently:\n${JSON.stringify(extracted)}` },
          ],
          params.signal
        );
        const call2Raw = applyVerificationCorrections(call2Parsed);
        const verifiedReport = validateExtractedRoutine(call2Raw, defaultDuration, {
          todayIso: params.today,
        });
        const diffedEntries = diffExtractionCalls(
          validationReport.entries,
          verifiedReport.entries,
          call2Raw.missedEntries ?? []
        );
        validationReport = {
          ...verifiedReport,
          entries: diffedEntries,
          flaggedCount: diffedEntries.filter((e) => e.needsReview).length,
          blockingCount: diffedEntries.filter((e) => e.isBlocking).length,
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
        modelUsed = call2Model;
      } catch {
        // Keep Call 1 results if Call 2 verification fails
      }
    }

    return {
      ok: true,
      data: {
        extracted,
        validationReport,
        modelUsed,
        cached: false,
      },
    };
  } catch (err) {
    const mapped = mapDirectGeminiError(err);
    return {
      ok: false,
      status: mapped.status,
      code: mapped.code,
      retryable: mapped.retryable,
      message: mapped.message,
      isUserKeyFailure: true,
    };
  }
}
