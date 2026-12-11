import {
  formatMinutesHHmm,
  normalizeCourseCodeForComparison,
  normalizeDateForComparison,
  normalizeDayCode,
  normalizeGroupForComparison,
  normalizeRoomForComparison,
  normalizeTimeForComparison,
  type ValidatedEntry,
} from "../shared/routineValidator";
import type { ScanUserHints } from "../shared/bd-knowledge";

export type EvalFieldName =
  | "day"
  | "date"
  | "start"
  | "end"
  | "room"
  | "subject"
  | "code"
  | "section";

export const EVAL_FIELDS: readonly EvalFieldName[] = [
  "day",
  "date",
  "start",
  "end",
  "room",
  "subject",
  "code",
  "section",
];

export interface EvalExpectedEntry {
  kind?: "class" | "lab" | "exam";
  dayOfWeek?: string | null;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  subjectName?: string | null;
  subjectCode?: string | null;
  room?: string | null;
  section?: string | null;
  groupTag?: string | null;
  shift?: string | null;
  stream?: string | null;
}

export interface EvalExpectedCase {
  schemaVersion?: number;
  caseId?: string;
  institutionType: string;
  documentType?: string;
  routineTypeHint?: "auto" | "weekly" | "exam";
  today?: string;
  scanHints?: ScanUserHints | null;
  entries: EvalExpectedEntry[];
}

export interface FieldScoreCounters {
  evaluated: number;
  correct: number;
  wrong: number;
  silentWrong: number;
}

export interface CaseEvalResult {
  caseId: string;
  institutionType: string;
  expectedCount: number;
  extractedCount: number;
  matchedCount: number;
  entryRecall: number;
  entryPrecision: number;
  fields: Record<EvalFieldName, FieldScoreCounters>;
  totalEvaluatedFields: number;
  totalWrongFields: number;
  flaggedWrongFields: number;
  silentWrongFields: number;
  silentSpuriousEntries: number;
  /** Fraction of evaluated fields that were wrong AND NOT flagged amber/red. Target: 0.0 */
  silentErrorRate: number;
  /** Fraction of wrong fields that escaped amber/red flagging. Target: 0.0 */
  unflaggedOfWrongRate: number;
  flaggedEntriesCount: number;
  blockingEntriesCount: number;
  silentErrorDetails: Array<{
    field: EvalFieldName | "spurious_entry";
    expected: string | null;
    extracted: string | null;
    subject: string | null;
  }>;
}

export interface GroupAggregateMetrics {
  caseCount: number;
  expectedEntries: number;
  extractedEntries: number;
  matchedEntries: number;
  entryRecall: number;
  entryPrecision: number;
  fieldAccuracy: Record<EvalFieldName, number | null>;
  fieldCounters: Record<EvalFieldName, FieldScoreCounters>;
  totalEvaluatedFields: number;
  totalWrongFields: number;
  silentWrongFields: number;
  silentSpuriousEntries: number;
  silentErrorRate: number;
  unflaggedOfWrongRate: number;
}

export interface EvalReport {
  generatedAt: string;
  modelCall1?: string;
  modelCall2?: string;
  specVersion?: string;
  overall: GroupAggregateMetrics;
  byInstitutionType: Record<string, GroupAggregateMetrics>;
  cases: CaseEvalResult[];
  skippedCases: Array<{ caseId: string; institutionType: string; reason: string }>;
}

const PII_KEYS = new Set([
  "studentname",
  "student_name",
  "name",
  "roll",
  "rollnumber",
  "roll_number",
  "rollrange",
  "roll_range",
  "seatinfo",
  "seat_info",
  "studentid",
  "student_id",
  "email",
  "phone",
  "mobile",
]);

/**
 * Recursively remove student PII fields (names, rolls, seat info, contact fields)
 * before saving or exporting a ground-truth evaluation fixture.
 */
export function stripStudentPiiFromEvalCase<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripStudentPiiFromEvalCase(item)) as unknown as T;
  }
  if (input && typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (PII_KEYS.has(key.toLowerCase())) continue;
      out[key] = stripStudentPiiFromEvalCase(val);
    }
    return out as T;
  }
  return input;
}

function normSubject(val?: string | null): string {
  return (val ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getNormalizedFieldValue(
  field: EvalFieldName,
  src: {
    dayOfWeek?: string | null;
    date?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    room?: string | null;
    subjectName?: string | null;
    subjectCode?: string | null;
    section?: string | null;
  }
): string {
  switch (field) {
    case "day":
      return normalizeDayCode(src.dayOfWeek) ?? "";
    case "date":
      return normalizeDateForComparison(src.date);
    case "start":
      return normalizeTimeForComparison(src.startTime);
    case "end":
      return normalizeTimeForComparison(src.endTime);
    case "room":
      return normalizeRoomForComparison(
        (src.room ?? "").replace(/^(?:room|rm\.?|কক্ষ)\s*[:#-]?\s*/i, "")
      );
    case "subject":
      return normSubject(src.subjectName);
    case "code":
      return normalizeCourseCodeForComparison(src.subjectCode);
    case "section":
      return normalizeGroupForComparison(
        (src.section ?? "").replace(/^(?:sec\.?|section|শাখা)\s*[:#-]?\s*/i, "")
      );
  }
}

function entryToComparable(e: ValidatedEntry) {
  return {
    dayOfWeek: e.dayOfWeek ?? null,
    date: e.date ?? null,
    startTime: e.timeMissing ? null : formatMinutesHHmm(e.startMinutes),
    endTime: e.timeMissing ? null : formatMinutesHHmm(e.endMinutes),
    room: e.room ?? null,
    subjectName: e.subjectName ?? null,
    subjectCode: e.subjectCode ?? null,
    section: e.section ?? null,
  };
}

function pairSimilarityScore(exp: EvalExpectedEntry, ext: ValidatedEntry): number {
  const extComp = entryToComparable(ext);
  let score = 0;

  const expDay = getNormalizedFieldValue("day", exp);
  const extDay = getNormalizedFieldValue("day", extComp);
  if (expDay && extDay && expDay === extDay) score += 3;

  const expDate = getNormalizedFieldValue("date", exp);
  const extDate = getNormalizedFieldValue("date", extComp);
  if (expDate && extDate && expDate === extDate) score += 4;

  const expStart = getNormalizedFieldValue("start", exp);
  const extStart = getNormalizedFieldValue("start", extComp);
  if (expStart && extStart && expStart === extStart) score += 3;

  const expCode = getNormalizedFieldValue("code", exp);
  const extCode = getNormalizedFieldValue("code", extComp);
  if (expCode && extCode && expCode === extCode) score += 5;

  const expSub = getNormalizedFieldValue("subject", exp);
  const extSub = getNormalizedFieldValue("subject", extComp);
  if (expSub && extSub) {
    if (expSub === extSub) score += 5;
    else if (expSub.includes(extSub) || extSub.includes(expSub)) score += 3;
  }

  const expSec = getNormalizedFieldValue("section", exp);
  const extSec = getNormalizedFieldValue("section", extComp);
  if (expSec && extSec && expSec === extSec) score += 1;

  return score;
}

function emptyFieldCounters(): Record<EvalFieldName, FieldScoreCounters> {
  return {
    day: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    date: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    start: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    end: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    room: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    subject: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    code: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
    section: { evaluated: 0, correct: 0, wrong: 0, silentWrong: 0 },
  };
}

function isEntryFlagged(entry: ValidatedEntry): boolean {
  if (entry.isBlocking || entry.needsReview || entry.needsConfirmation) return true;
  if (entry.reviewTier === "red" || entry.reviewTier === "amber") return true;
  return (entry.flags ?? []).some((f) => f.severity === "red" || f.severity === "amber");
}

function round4(n: number): number {
  return Number(n.toFixed(4));
}

export function scoreCase(
  expectedCase: EvalExpectedCase,
  extractedEntries: ValidatedEntry[]
): CaseEvalResult {
  const expectedEntries = expectedCase.entries ?? [];
  const usedExtracted = new Set<number>();
  const matches: Array<{ exp: EvalExpectedEntry; ext: ValidatedEntry }> = [];

  // Build candidate pairs sorted by descending similarity score
  const candidates: Array<{ i: number; j: number; score: number }> = [];
  for (let i = 0; i < expectedEntries.length; i++) {
    for (let j = 0; j < extractedEntries.length; j++) {
      const score = pairSimilarityScore(expectedEntries[i], extractedEntries[j]);
      if (score >= 3) {
        candidates.push({ i, j, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const usedExpected = new Set<number>();
  for (const cand of candidates) {
    if (usedExpected.has(cand.i) || usedExtracted.has(cand.j)) continue;
    usedExpected.add(cand.i);
    usedExtracted.add(cand.j);
    matches.push({ exp: expectedEntries[cand.i], ext: extractedEntries[cand.j] });
  }

  const fields = emptyFieldCounters();
  const silentErrorDetails: CaseEvalResult["silentErrorDetails"] = [];
  let totalEvaluatedFields = 0;
  let totalWrongFields = 0;
  let flaggedWrongFields = 0;
  let silentWrongFields = 0;

  for (const { exp, ext } of matches) {
    const extComp = entryToComparable(ext);
    const flagged = isEntryFlagged(ext);

    for (const field of EVAL_FIELDS) {
      const expVal = getNormalizedFieldValue(field, exp);
      const extVal = getNormalizedFieldValue(field, extComp);
      // Evaluate field whenever either ground truth expects a value OR extraction produced a value
      if (!expVal && !extVal) continue;

      fields[field].evaluated += 1;
      totalEvaluatedFields += 1;

      if (expVal === extVal) {
        fields[field].correct += 1;
      } else {
        fields[field].wrong += 1;
        totalWrongFields += 1;
        if (flagged) {
          flaggedWrongFields += 1;
        } else {
          fields[field].silentWrong += 1;
          silentWrongFields += 1;
          silentErrorDetails.push({
            field,
            expected: expVal || null,
            extracted: extVal || null,
            subject: ext.subjectName ?? exp.subjectName ?? null,
          });
        }
      }
    }
  }

  // Any unmatched (spurious) extracted entry that is NOT flagged amber/red counts as a silent spurious entry
  let silentSpuriousEntries = 0;
  extractedEntries.forEach((ext, j) => {
    if (!usedExtracted.has(j) && !isEntryFlagged(ext)) {
      silentSpuriousEntries += 1;
      silentErrorDetails.push({
        field: "spurious_entry",
        expected: null,
        extracted: ext.subjectName ?? ext.subjectCode ?? "(unmatched entry)",
        subject: ext.subjectName ?? null,
      });
    }
  });

  const matchedCount = matches.length;
  const entryRecall =
    expectedEntries.length > 0 ? round4(matchedCount / expectedEntries.length) : 1;
  const entryPrecision =
    extractedEntries.length > 0 ? round4(matchedCount / extractedEntries.length) : 1;
  const silentErrorRate =
    totalEvaluatedFields > 0 ? round4(silentWrongFields / totalEvaluatedFields) : 0;
  const unflaggedOfWrongRate =
    totalWrongFields > 0 ? round4(silentWrongFields / totalWrongFields) : 0;

  return {
    caseId: expectedCase.caseId ?? "unnamed-case",
    institutionType: expectedCase.institutionType || "other",
    expectedCount: expectedEntries.length,
    extractedCount: extractedEntries.length,
    matchedCount,
    entryRecall,
    entryPrecision,
    fields,
    totalEvaluatedFields,
    totalWrongFields,
    flaggedWrongFields,
    silentWrongFields,
    silentSpuriousEntries,
    silentErrorRate,
    unflaggedOfWrongRate,
    flaggedEntriesCount: extractedEntries.filter(isEntryFlagged).length,
    blockingEntriesCount: extractedEntries.filter((e) => e.isBlocking).length,
    silentErrorDetails,
  };
}

function aggregateCaseList(cases: CaseEvalResult[]): GroupAggregateMetrics {
  const fieldCounters = emptyFieldCounters();
  let expectedEntries = 0;
  let extractedEntries = 0;
  let matchedEntries = 0;
  let totalEvaluatedFields = 0;
  let totalWrongFields = 0;
  let silentWrongFields = 0;
  let silentSpuriousEntries = 0;

  for (const c of cases) {
    expectedEntries += c.expectedCount;
    extractedEntries += c.extractedCount;
    matchedEntries += c.matchedCount;
    totalEvaluatedFields += c.totalEvaluatedFields;
    totalWrongFields += c.totalWrongFields;
    silentWrongFields += c.silentWrongFields;
    silentSpuriousEntries += c.silentSpuriousEntries;

    for (const f of EVAL_FIELDS) {
      fieldCounters[f].evaluated += c.fields[f].evaluated;
      fieldCounters[f].correct += c.fields[f].correct;
      fieldCounters[f].wrong += c.fields[f].wrong;
      fieldCounters[f].silentWrong += c.fields[f].silentWrong;
    }
  }

  const fieldAccuracy = {} as Record<EvalFieldName, number | null>;
  for (const f of EVAL_FIELDS) {
    fieldAccuracy[f] =
      fieldCounters[f].evaluated > 0
        ? round4(fieldCounters[f].correct / fieldCounters[f].evaluated)
        : null;
  }

  return {
    caseCount: cases.length,
    expectedEntries,
    extractedEntries,
    matchedEntries,
    entryRecall: expectedEntries > 0 ? round4(matchedEntries / expectedEntries) : 0,
    entryPrecision: extractedEntries > 0 ? round4(matchedEntries / extractedEntries) : 0,
    fieldAccuracy,
    fieldCounters,
    totalEvaluatedFields,
    totalWrongFields,
    silentWrongFields,
    silentSpuriousEntries,
    silentErrorRate:
      totalEvaluatedFields > 0 ? round4(silentWrongFields / totalEvaluatedFields) : 0,
    unflaggedOfWrongRate:
      totalWrongFields > 0 ? round4(silentWrongFields / totalWrongFields) : 0,
  };
}

export function aggregateEvalReport(
  cases: CaseEvalResult[],
  meta: {
    generatedAt?: string;
    modelCall1?: string;
    modelCall2?: string;
    specVersion?: string;
    skippedCases?: EvalReport["skippedCases"];
  } = {}
): EvalReport {
  const byTypeMap = new Map<string, CaseEvalResult[]>();
  for (const c of cases) {
    const key = c.institutionType || "other";
    const list = byTypeMap.get(key) ?? [];
    list.push(c);
    byTypeMap.set(key, list);
  }

  const byInstitutionType: Record<string, GroupAggregateMetrics> = {};
  for (const [typeKey, list] of Array.from(byTypeMap.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    byInstitutionType[typeKey] = aggregateCaseList(list);
  }

  return {
    generatedAt: meta.generatedAt ?? new Date().toISOString(),
    modelCall1: meta.modelCall1,
    modelCall2: meta.modelCall2,
    specVersion: meta.specVersion,
    overall: aggregateCaseList(cases),
    byInstitutionType,
    cases,
    skippedCases: meta.skippedCases ?? [],
  };
}

export interface EvalReportDiff {
  previousGeneratedAt: string;
  currentGeneratedAt: string;
  recallDelta: number;
  precisionDelta: number;
  silentErrorRateDelta: number;
  unflaggedOfWrongRateDelta: number;
  fieldAccuracyDeltas: Record<EvalFieldName, number | null>;
}

export function compareEvalReports(current: EvalReport, previous: EvalReport): EvalReportDiff {
  const fieldAccuracyDeltas = {} as Record<EvalFieldName, number | null>;
  for (const f of EVAL_FIELDS) {
    const cur = current.overall.fieldAccuracy[f];
    const prev = previous.overall.fieldAccuracy[f];
    fieldAccuracyDeltas[f] =
      cur !== null && prev !== null ? round4(cur - prev) : null;
  }

  return {
    previousGeneratedAt: previous.generatedAt,
    currentGeneratedAt: current.generatedAt,
    recallDelta: round4(current.overall.entryRecall - previous.overall.entryRecall),
    precisionDelta: round4(current.overall.entryPrecision - previous.overall.entryPrecision),
    silentErrorRateDelta: round4(
      current.overall.silentErrorRate - previous.overall.silentErrorRate
    ),
    unflaggedOfWrongRateDelta: round4(
      current.overall.unflaggedOfWrongRate - previous.overall.unflaggedOfWrongRate
    ),
    fieldAccuracyDeltas,
  };
}

export function formatPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "  n/a ";
  return `${(value * 100).toFixed(1)}%`.padStart(6, " ");
}

export function formatDeltaPct(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return "n/a";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${(delta * 100).toFixed(2)}pp`;
}

export function formatEvalComparison(diff: EvalReportDiff): string {
  const lines = [
    `Compare with last report (${diff.previousGeneratedAt}):`,
    `  Entry Recall:       ${formatDeltaPct(diff.recallDelta)}`,
    `  Entry Precision:    ${formatDeltaPct(diff.precisionDelta)}`,
    `  SILENT ERROR RATE:  ${formatDeltaPct(diff.silentErrorRateDelta)} (lower is better)`,
    `  Unflagged/Wrong:    ${formatDeltaPct(diff.unflaggedOfWrongRateDelta)} (lower is better)`,
  ];
  const fieldParts = EVAL_FIELDS.map(
    (f) => `${f}=${formatDeltaPct(diff.fieldAccuracyDeltas[f])}`
  ).join(" | ");
  lines.push(`  Field deltas:       ${fieldParts}`);
  return lines.join("\n");
}
