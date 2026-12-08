import fs from "node:fs/promises";
import path from "node:path";
import {
  normalizeCourseCodeForComparison,
  normalizeDateForComparison,
  normalizeDayForComparison,
  normalizeGroupForComparison,
  normalizeRoomForComparison,
  normalizeTimeForComparison,
  validateExtractedRoutine,
  type RawExtractedRoutine,
} from "../shared/routineValidator";
import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  ROUTINE_RESPONSE_SCHEMA_DEF,
} from "../shared/routine-config";

const configuredModels = [...new Set([
  ...MODEL_CONFIG.fallbackOrder,
  MODEL_CONFIG.roles.call1,
  MODEL_CONFIG.roles.call2,
])];

type Golden = {
  id: string;
  synthetic: boolean;
  expectedEntries: Array<Record<string, unknown>>;
  pages: string[];
  pdfFile?: string;
};

type FixtureResult = {
  fixture: string;
  model: string;
  expectedEntries: number;
  extractedEntries: number;
  wrongFields: number;
  totalFields: number;
  flagged: number;
  silentMistakes: number;
  trueFlags: number;
  falseFlags: number;
  callsUsed: number;
  latencyMs: number;
  outputTokens: number;
  failure: string | null;
};

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("BLOCKED: GEMINI_API_KEY is not available; the forced-model comparison was not run.");
  process.exitCode = 2;
} else {
  await runComparison();
}

async function runComparison() {
  const fixturesDir = path.resolve(process.cwd(), "tests/fixtures/rendered");
  const names = (await fs.readdir(fixturesDir)).filter((name) => name.endsWith(".golden.json"));
  const fixtures: Array<{ golden: Golden; files: string[] }> = [];
  for (const name of names) {
    const golden = JSON.parse(await fs.readFile(path.join(fixturesDir, name), "utf8")) as Golden;
    if (!golden.synthetic) continue;
    const files = golden.pdfFile
      ? [golden.pdfFile]
      : golden.pages;
    fixtures.push({ golden, files });
  }

  const results: FixtureResult[] = [];
  for (const model of configuredModels) {
    for (const fixture of fixtures) {
      results.push(await evaluateFixture(model, fixture.golden, fixture.files, fixturesDir));
    }
  }
  printTables(results);
}

async function evaluateFixture(
  model: string,
  golden: Golden,
  files: string[],
  fixturesDir: string
): Promise<FixtureResult> {
  const started = Date.now();
  let callsUsed = 0;
  let outputTokens = 0;
  try {
    const parts: Array<Record<string, unknown>> = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const bytes = await fs.readFile(path.join(fixturesDir, file));
      const mimeType = file.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : file.toLowerCase().endsWith(".jpg") || file.toLowerCase().endsWith(".jpeg")
          ? "image/jpeg"
          : "image/png";
      if (files.length > 1) parts.push({ text: `Synthetic page ${index + 1} of ${files.length} (pageIndex=${index}).` });
      parts.push({ inlineData: { mimeType, data: bytes.toString("base64") } });
    }
    parts.push({ text: "This is synthetic test data. Extract all entries as printed using the requested JSON schema." });

    let response: Response | null = null;
    let lastFailure = "UPSTREAM_FAILED";
    for (let attempt = 0; attempt < 3; attempt++) {
      callsUsed++;
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey! },
          signal: AbortSignal.timeout(60_000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: EXTRACTION_PROMPT.replace("{TODAY}", "2026-12-08") }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: ROUTINE_RESPONSE_SCHEMA_DEF,
              maxOutputTokens: 16384,
              ...(MODEL_CONFIG.thinkingLevels[model]
                ? { thinkingConfig: { thinkingLevel: MODEL_CONFIG.thinkingLevels[model] } }
                : {}),
            },
          }),
        }
      );
      if (response.status !== 503 || attempt === 2) break;
      lastFailure = `HTTP_${response.status}`;
      await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** attempt));
    }
    if (!response?.ok) {
      const detail = response ? await response.text() : lastFailure;
      return blankResult(golden, model, callsUsed, Date.now() - started, `HTTP_${response?.status ?? 0}: ${detail.slice(0, 180)}`);
    }

    const envelope = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
      usageMetadata?: { candidatesTokenCount?: number };
    };
    outputTokens = envelope.usageMetadata?.candidatesTokenCount ?? 0;
    const text = envelope.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    const extracted = parseRoutine(text);
    const validated = validateExtractedRoutine(extracted);
    const score = compareEntries(golden.expectedEntries, extracted.entries, validated.entries);
    return {
      fixture: golden.id,
      model,
      expectedEntries: golden.expectedEntries.length,
      extractedEntries: extracted.entries.length,
      wrongFields: score.wrongFields,
      totalFields: score.totalFields,
      flagged: score.flagged,
      silentMistakes: score.silentMistakes,
      trueFlags: score.trueFlags,
      falseFlags: score.falseFlags,
      callsUsed,
      latencyMs: Date.now() - started,
      outputTokens,
      failure: null,
    };
  } catch (error) {
    return blankResult(
      golden,
      model,
      callsUsed,
      Date.now() - started,
      error instanceof Error ? error.message.slice(0, 180) : String(error).slice(0, 180)
    );
  }
}

function parseRoutine(text: string): RawExtractedRoutine {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  const parsed = JSON.parse(cleaned) as RawExtractedRoutine;
  if (!parsed || !Array.isArray(parsed.entries)) throw new Error("INVALID_MODEL_JSON");
  return parsed;
}

function compareEntries(
  expected: Array<Record<string, unknown>>,
  actual: RawExtractedRoutine["entries"],
  validated: ReturnType<typeof validateExtractedRoutine>["entries"]
) {
  const remaining = new Set(actual.map((_, index) => index));
  let wrongFields = 0;
  let totalFields = 0;
  let flagged = 0;
  let silentMistakes = 0;
  let trueFlags = 0;
  let falseFlags = 0;
  for (let expectedIndex = 0; expectedIndex < expected.length; expectedIndex++) {
    const gold = expected[expectedIndex];
    const index = findCandidate(gold, actual, remaining, expectedIndex);
    const candidate = index < 0 ? undefined : actual[index];
    const reportEntry = index < 0 ? undefined : validated[index];
    if (index >= 0) remaining.delete(index);
    const isFlagged = Boolean(candidate?.needsReview || reportEntry?.needsReview || reportEntry?.isBlocking);
    let entryWrong = !candidate;
    if (candidate) {
      for (const [field, expectedValue] of Object.entries(gold)) {
        if (field === "pageIndex" || field === "timeMissing" || field === "kind") continue;
        totalFields++;
        const actualValue = (candidate as unknown as Record<string, unknown>)[field];
        if (!sameField(field, expectedValue, actualValue)) {
          wrongFields++;
          entryWrong = true;
        }
      }
      if (gold.timeMissing === true && !candidate.timeMissing && candidate.startTime) {
        wrongFields++;
        entryWrong = true;
      }
    } else {
      const missingFields = Object.keys(gold).filter((field) => !["pageIndex", "kind", "timeMissing"].includes(field)).length;
      wrongFields += missingFields;
      totalFields += missingFields;
    }
    if (isFlagged) flagged++;
    if (isFlagged && entryWrong) trueFlags++;
    if (isFlagged && !entryWrong) falseFlags++;
    if (!isFlagged && entryWrong) silentMistakes++;
  }
  for (const index of remaining) {
    wrongFields++;
    totalFields++;
    if (validated[index]?.needsReview || actual[index]?.needsReview) {
      flagged++;
      trueFlags++;
    } else {
      silentMistakes++;
    }
  }
  return { wrongFields, totalFields, flagged, silentMistakes, trueFlags, falseFlags };
}

function findCandidate(
  expected: Record<string, unknown>,
  actual: RawExtractedRoutine["entries"],
  remaining: Set<number>,
  preferred: number
): number {
  const expectedCode = normalizeCourseCodeForComparison(String(expected.subjectCode ?? ""));
  const expectedName = String(expected.subjectName ?? "").trim().toLowerCase();
  const scored = [...remaining].map((index) => {
    const entry = actual[index];
    const code = normalizeCourseCodeForComparison(entry.subjectCode);
    const name = (entry.subjectName ?? "").trim().toLowerCase();
    const score = (expectedCode && expectedCode === code ? 4 : 0) +
      (expectedName && expectedName === name ? 3 : 0) +
      (expected.dayOfWeek && normalizeDayForComparison(String(expected.dayOfWeek)) === normalizeDayForComparison(entry.dayOfWeek) ? 2 : 0) +
      (expected.date && normalizeDateForComparison(String(expected.date)) === normalizeDateForComparison(entry.date) ? 2 : 0);
    return { index, score };
  }).sort((a, b) => b.score - a.score);
  if (scored[0]?.score) return scored[0].index;
  return remaining.has(preferred) ? preferred : -1;
}

function sameField(field: string, expected: unknown, actual: unknown): boolean {
  const left = expected == null ? "" : String(expected);
  const right = actual == null ? "" : String(actual);
  switch (field) {
    case "dayOfWeek": return normalizeDayForComparison(left) === normalizeDayForComparison(right);
    case "date": return normalizeDateForComparison(left) === normalizeDateForComparison(right);
    case "startTime":
    case "endTime": return normalizeTimeForComparison(left) === normalizeTimeForComparison(right);
    case "room": return normalizeRoomForComparison(left) === normalizeRoomForComparison(right);
    case "subjectCode": return normalizeCourseCodeForComparison(left) === normalizeCourseCodeForComparison(right);
    case "section":
    case "groupTag": return normalizeGroupForComparison(left) === normalizeGroupForComparison(right);
    default: return left.trim().toLowerCase() === right.trim().toLowerCase();
  }
}

function blankResult(golden: Golden, model: string, callsUsed: number, latencyMs: number, failure: string): FixtureResult {
  return {
    fixture: golden.id,
    model,
    expectedEntries: golden.expectedEntries.length,
    extractedEntries: 0,
    wrongFields: golden.expectedEntries.reduce((sum, entry) =>
      sum + Object.keys(entry).filter((field) => !["pageIndex", "kind", "timeMissing"].includes(field)).length, 0),
    totalFields: golden.expectedEntries.reduce((sum, entry) =>
      sum + Object.keys(entry).filter((field) => !["pageIndex", "kind", "timeMissing"].includes(field)).length, 0),
    flagged: 0,
    silentMistakes: 0,
    trueFlags: 0,
    falseFlags: 0,
    callsUsed,
    latencyMs,
    outputTokens: 0,
    failure,
  };
}

function percentile(values: number[], fraction: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function printTables(results: FixtureResult[]) {
  console.log("| Fixture | Model | Expected | Extracted | Wrong fields | Flagged | Silent mistakes | Calls | Latency ms | Failure |");
  console.log("|---|---|---:|---:|---:|---:|---:|---:|---:|---|");
  for (const row of results) {
    console.log(`| ${row.fixture} | ${row.model} | ${row.expectedEntries} | ${row.extractedEntries} | ${row.wrongFields} | ${row.flagged} | ${row.silentMistakes} | ${row.callsUsed} | ${row.latencyMs} | ${row.failure ?? "—"} |`);
  }
  console.log("\n| Model | Field accuracy | Silent mistakes | True flags | False flags | False-positive rate | Latency p50/p95 ms | Avg output tokens | Failure rate | Avg calls/analysis |");
  console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  const summaries = configuredModels.map((model) => {
    const rows = results.filter((row) => row.model === model);
    const failures = rows.filter((row) => row.failure).length;
    const totalFields = rows.reduce((sum, row) => sum + row.totalFields, 0);
    const totalWrong = rows.reduce((sum, row) => sum + row.wrongFields, 0);
    const accuracy = (totalFields - totalWrong) / Math.max(1, totalFields) * 100;
    const latency = rows.map((row) => row.latencyMs);
    return {
      model,
      rows,
      failures,
      accuracy,
      falsePositiveRate: rows.reduce((sum, row) => sum + row.falseFlags, 0) /
        Math.max(1, rows.reduce((sum, row) => sum + row.flagged, 0)) * 100,
      p50: percentile(latency, 0.5),
      p95: percentile(latency, 0.95),
      failureRate: failures / Math.max(1, rows.length) * 100,
      averageCalls: rows.reduce((sum, row) => sum + row.callsUsed, 0) / Math.max(1, rows.length),
    };
  });
  for (const summary of summaries) {
    const { model, rows } = summary;
    console.log(`| ${model} | ${summary.accuracy.toFixed(2)}% | ${rows.reduce((sum, row) => sum + row.silentMistakes, 0)} | ${rows.reduce((sum, row) => sum + row.trueFlags, 0)} | ${rows.reduce((sum, row) => sum + row.falseFlags, 0)} | ${summary.falsePositiveRate.toFixed(2)}% | ${summary.p50}/${summary.p95} | ${(rows.reduce((sum, row) => sum + row.outputTokens, 0) / Math.max(1, rows.length)).toFixed(1)} | ${summary.failureRate.toFixed(2)}% | ${summary.averageCalls.toFixed(2)} |`);
  }

  const viable = summaries.filter((summary) => summary.failures < summary.rows.length && summary.rows.length > 0);
  const rank = (a: typeof summaries[number], b: typeof summaries[number]) =>
    b.accuracy - a.accuracy ||
    a.falsePositiveRate - b.falsePositiveRate ||
    a.failureRate - b.failureRate ||
    a.p95 - b.p95;
  const ranked = [...viable].sort(rank);
  if (!ranked.length) {
    console.log("\nRecommendation: unavailable; no model completed a successful fixture run.");
    return;
  }
  const call1 = ranked[0];
  const alternate = ranked.find((summary) =>
    summary.model !== call1.model && summary.accuracy >= call1.accuracy - 2
  );
  const call2 = alternate ?? call1;
  console.log("\nRecommendation only; this does not change shared/routine-config.ts.");
  console.log(`- Call 1: ${call1.model} (${call1.accuracy.toFixed(2)}% field accuracy, ${call1.failureRate.toFixed(2)}% failures, p95 ${call1.p95} ms).`);
  console.log(`- Call 2: ${call2.model} (${call2.model === call1.model
    ? "no different model was within 2 percentage points of Call-1 accuracy"
    : `independent model within 2 points at ${call2.accuracy.toFixed(2)}% accuracy`}; false-positive rate ${call2.falsePositiveRate.toFixed(2)}%).`);
  console.log(`- Fallback order: ${ranked.map((summary) => summary.model).join(" → ")} (ranked by accuracy, false flags, failure rate, then p95 latency).`);
}
