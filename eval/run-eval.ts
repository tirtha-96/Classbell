import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  ROUTINE_RESPONSE_SCHEMA_DEF,
  VERIFICATION_PROMPT,
} from "../shared/routine-config";
import {
  BD_CORE_KNOWLEDGE,
  BD_TYPE_MODULES,
  composeExtractionPrompt,
  normalizeScanHints,
} from "../shared/bd-knowledge";
import {
  applyVerificationCorrections,
  diffExtractionCalls,
  validateExtractedRoutine,
  type RawExtractedRoutine,
  type ValidatedEntry,
} from "../shared/routineValidator";
import {
  buildRoutineCacheKey,
  computeHintsHash,
  computeSpecCacheVersion,
  sha256HexFromBytes,
} from "../shared/cacheKey";
import {
  aggregateEvalReport,
  compareEvalReports,
  EVAL_FIELDS,
  formatEvalComparison,
  formatPct,
  scoreCase,
  type CaseEvalResult,
  type EvalExpectedCase,
  type EvalReport,
} from "./scorer";

const EVAL_ROOT = path.resolve(process.cwd(), "eval");
const CASES_DIR = path.join(EVAL_ROOT, "cases");
const CACHE_DIR = path.join(EVAL_ROOT, ".cache");
const REPORTS_DIR = path.join(EVAL_ROOT, "reports");

const IMAGE_EXTENSIONS: Array<{ ext: string; mimeType: string }> = [
  { ext: ".png", mimeType: "image/png" },
  { ext: ".jpg", mimeType: "image/jpeg" },
  { ext: ".jpeg", mimeType: "image/jpeg" },
  { ext: ".webp", mimeType: "image/webp" },
  { ext: ".pdf", mimeType: "application/pdf" },
];

function isValidApiKey(raw?: string): boolean {
  const k = (raw ?? "").trim();
  if (!k) return false;
  if (k.includes("YOUR_") || k.includes("PLACEHOLDER") || k === "test") return false;
  return k.length >= 20;
}

function walkExpectedFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkExpectedFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".expected.json")) {
      results.push(full);
    }
  }
  return results.sort();
}

function findMatchingMediaFile(expectedPath: string): { filePath: string; mimeType: string } | null {
  const stem = expectedPath.replace(/\.expected\.json$/, "");
  for (const { ext, mimeType } of IMAGE_EXTENSIONS) {
    const candidate = `${stem}${ext}`;
    if (fs.existsSync(candidate)) {
      return { filePath: candidate, mimeType };
    }
  }
  return null;
}

function loadPreviousReport(): EvalReport | null {
  if (!fs.existsSync(REPORTS_DIR)) return null;
  const files = fs
    .readdirSync(REPORTS_DIR)
    .filter((f) => f.startsWith("eval-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(REPORTS_DIR, files[files.length - 1]), "utf8")) as EvalReport;
  } catch {
    return null;
  }
}

async function runRealGeminiPipeline(params: {
  ai: GoogleGenAI;
  mediaBytes: Buffer;
  mimeType: string;
  expectedCase: EvalExpectedCase;
  call1Model: string;
  call2Model: string;
  todayIso: string;
}): Promise<{ extracted: RawExtractedRoutine; entries: ValidatedEntry[]; call2Ran: boolean }> {
  const { ai, mediaBytes, mimeType, expectedCase, call1Model, call2Model, todayIso } = params;
  const normalizedHints = normalizeScanHints(expectedCase.scanHints);
  const routineTypeHint = expectedCase.routineTypeHint ?? "auto";
  const systemInstruction = composeExtractionPrompt(EXTRACTION_PROMPT, {
    today: todayIso,
    hints: normalizedHints,
    routineTypeHint,
  });

  const base64 = mediaBytes.toString("base64");
  const resp1 = await ai.models.generateContent({
    model: call1Model,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType, data: base64 } },
          {
            text:
              routineTypeHint !== "auto"
                ? `Today is ${todayIso}. User hint: this is likely a ${routineTypeHint} routine. Extract all entries following the schema.`
                : `Today is ${todayIso}. Extract all classes, labs, exams, or seat-plan sessions following the schema.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction,
      temperature: 0.05,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: ROUTINE_RESPONSE_SCHEMA_DEF as never,
    },
  });

  const raw1 = JSON.parse(resp1.text || "{}") as RawExtractedRoutine;
  const report1 = validateExtractedRoutine(raw1, 50, { todayIso });

  const needsCall2 =
    report1.flaggedCount > 0 ||
    report1.entries.some((e) => (e.confidence ?? 1) < 0.85) ||
    ["exam_routine", "exam_schedule", "seat_plan"].includes(raw1.documentType);

  if (!needsCall2) {
    return { extracted: raw1, entries: report1.entries, call2Ran: false };
  }

  try {
    const resp2 = await ai.models.generateContent({
      model: call2Model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: base64 } },
            {
              text: `Today is ${todayIso}. Call-1 extracted JSON to verify independently:\n${JSON.stringify(raw1)}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: VERIFICATION_PROMPT.replace("{TODAY}", todayIso),
        temperature: 0.05,
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: ROUTINE_RESPONSE_SCHEMA_DEF as never,
      },
    });
    const raw2 = applyVerificationCorrections(JSON.parse(resp2.text || "{}") as RawExtractedRoutine);
    const report2 = validateExtractedRoutine(raw2, 50, { todayIso });
    const diffed = diffExtractionCalls(report1.entries, report2.entries, raw2.missedEntries ?? []);
    return { extracted: { ...raw1, ...raw2 }, entries: diffed, call2Ran: true };
  } catch {
    return { extracted: raw1, entries: report1.entries, call2Ran: false };
  }
}

async function main() {
  const expectedFiles = walkExpectedFiles(CASES_DIR);
  if (expectedFiles.length === 0) {
    console.log("[ClassBell Eval] No *.expected.json files found in eval/cases/. See eval/README.md.");
    return;
  }

  const call1Model = (process.env.GEMINI_CALL1_MODEL || MODEL_CONFIG.roles.call1).trim();
  const call2Model = (process.env.GEMINI_CALL2_MODEL || MODEL_CONFIG.roles.call2).trim();
  const hasApiKey = isValidApiKey(process.env.GEMINI_API_KEY);
  const ai = hasApiKey ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() }) : null;

  const specVersion = await computeSpecCacheVersion({
    extractionPrompt: EXTRACTION_PROMPT,
    verificationPrompt: VERIFICATION_PROMPT,
    schema: ROUTINE_RESPONSE_SCHEMA_DEF,
    models: [call1Model, call2Model],
    knowledgeModules: { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES },
  });

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const caseResults: CaseEvalResult[] = [];
  const skippedCases: EvalReport["skippedCases"] = [];

  for (const expectedPath of expectedFiles) {
    const rel = path.relative(CASES_DIR, expectedPath);
    const folderType = rel.split(path.sep)[0] || "other";
    const parsed = JSON.parse(fs.readFileSync(expectedPath, "utf8")) as EvalExpectedCase;
    const expectedCase: EvalExpectedCase = {
      ...parsed,
      caseId: parsed.caseId || rel.replace(/\.expected\.json$/, ""),
      institutionType: parsed.institutionType || folderType,
    };

    const media = findMatchingMediaFile(expectedPath);
    if (!media) {
      skippedCases.push({
        caseId: expectedCase.caseId!,
        institutionType: expectedCase.institutionType,
        reason: "no local routine image found next to .expected.json (images are gitignored)",
      });
      continue;
    }

    const mediaBytes = fs.readFileSync(media.filePath);
    const imageHash = await sha256HexFromBytes(new Uint8Array(mediaBytes));
    const hintsHash = await computeHintsHash(
      normalizeScanHints(expectedCase.scanHints) as Record<string, string | undefined> | null,
      expectedCase.routineTypeHint ?? "auto"
    );
    const cacheKey = buildRoutineCacheKey(specVersion, imageHash, hintsHash);
    const cacheFile = path.join(CACHE_DIR, `${cacheKey.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);
    const todayIso = expectedCase.today || new Date().toISOString().slice(0, 10);

    let validatedEntries: ValidatedEntry[] | null = null;
    if (fs.existsSync(cacheFile)) {
      try {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8")) as {
          entries: ValidatedEntry[];
        };
        if (Array.isArray(cached.entries)) {
          validatedEntries = cached.entries;
        }
      } catch {
        // Ignore corrupted cache file
      }
    }

    if (!validatedEntries) {
      if (!ai) {
        skippedCases.push({
          caseId: expectedCase.caseId!,
          institutionType: expectedCase.institutionType,
          reason: "cache miss and GEMINI_API_KEY is not configured",
        });
        continue;
      }

      const run = await runRealGeminiPipeline({
        ai,
        mediaBytes,
        mimeType: media.mimeType,
        expectedCase,
        call1Model,
        call2Model,
        todayIso,
      });
      validatedEntries = run.entries;
      fs.writeFileSync(cacheFile, JSON.stringify({ entries: validatedEntries, extracted: run.extracted }, null, 2));
    }

    caseResults.push(scoreCase(expectedCase, validatedEntries));
  }

  console.log(`\n=== ClassBell Routine Extraction Eval (spec ${specVersion}) ===`);
  console.log(`Models: Call1=${call1Model}, Call2=${call2Model}`);
  console.log(`Evaluated: ${caseResults.length} case(s) | Skipped: ${skippedCases.length} case(s)`);

  if (skippedCases.length > 0) {
    console.log("\nSkipped cases:");
    for (const s of skippedCases) {
      console.log(`  - [${s.institutionType}] ${s.caseId}: ${s.reason}`);
    }
  }

  if (caseResults.length === 0) {
    console.log(
      "\nNo cases could be evaluated yet. Place local routine images next to eval/cases/<type>/<name>.expected.json and set GEMINI_API_KEY, then re-run `npm run eval`. See eval/README.md."
    );
    return;
  }

  const previousReport = loadPreviousReport();
  const report = aggregateEvalReport(caseResults, {
    modelCall1: call1Model,
    modelCall2: call2Model,
    specVersion,
    skippedCases,
  });

  const header = [
    "Institution".padEnd(16),
    "Cases".padStart(5),
    "Recall".padStart(7),
    "Prec".padStart(7),
    "SILENT".padStart(7),
    ...EVAL_FIELDS.map((f) => f.padStart(7)),
  ].join(" ");
  console.log("\n" + header);
  console.log("-".repeat(header.length));

  const printRow = (label: string, m: EvalReport["overall"]) => {
    const row = [
      label.slice(0, 16).padEnd(16),
      String(m.caseCount).padStart(5),
      formatPct(m.entryRecall).padStart(7),
      formatPct(m.entryPrecision).padStart(7),
      formatPct(m.silentErrorRate).padStart(7),
      ...EVAL_FIELDS.map((f) => formatPct(m.fieldAccuracy[f]).padStart(7)),
    ].join(" ");
    console.log(row);
  };

  for (const [typeKey, metrics] of Object.entries(report.byInstitutionType)) {
    printRow(typeKey, metrics);
  }
  console.log("-".repeat(header.length));
  printRow("OVERALL", report.overall);

  console.log(
    `\nSILENT ERROR SUMMARY: ${report.overall.silentWrongFields}/${report.overall.totalEvaluatedFields} evaluated fields silently wrong (${(
      report.overall.silentErrorRate * 100
    ).toFixed(2)}%), ${report.overall.silentWrongFields}/${report.overall.totalWrongFields} wrong fields unflagged, ${
      report.overall.silentSpuriousEntries
    } unflagged spurious entries.`
  );

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const reportPath = path.join(REPORTS_DIR, `eval-${stamp}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`Saved report: ${path.relative(process.cwd(), reportPath)}`);

  if (previousReport) {
    const diff = compareEvalReports(report, previousReport);
    console.log("\n" + formatEvalComparison(diff));
  } else {
    console.log("\n(No previous report in eval/reports/ to compare against yet.)");
  }
}

void main();
