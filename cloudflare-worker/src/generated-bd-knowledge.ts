// AUTO-GENERATED from shared/bd-knowledge/ by scripts/sync-shared-config.mjs. Do NOT edit manually.
import { BD_CORE_KNOWLEDGE, BD_TYPE_MODULES } from "./generated-spec";
export type KnowledgeModuleId = keyof typeof BD_TYPE_MODULES;
export { BD_CORE_KNOWLEDGE, BD_TYPE_MODULES };

export type InstitutionHintType =
  | "school"
  | "college_hsc"
  | "nu_college"
  | "madrasa"
  | "polytechnic"
  | "university"
  | "medical_dental"
  | "coaching"
  | "english_medium";

export interface ScanUserHints {
  institutionType?: InstitutionHintType;
  classOrSemester?: string;
  section?: string;
  group?: string;
  shift?: string;
}

export const INSTITUTION_HINT_OPTIONS: ReadonlyArray<{
  id: InstitutionHintType;
  labelEn: string;
  labelBn: string;
}> = [
  { id: "school", labelEn: "School", labelBn: "স্কুল" },
  { id: "college_hsc", labelEn: "College / HSC", labelBn: "কলেজ / এইচএসসি" },
  { id: "nu_college", labelEn: "National University", labelBn: "জাতীয় বিশ্ববিদ্যালয় কলেজ" },
  { id: "madrasa", labelEn: "Madrasa (Dakhil–Kamil/Qawmi)", labelBn: "মাদ্রাসা (দাখিল–কামিল/কওমি)" },
  { id: "polytechnic", labelEn: "Polytechnic", labelBn: "পলিটেকনিক" },
  { id: "university", labelEn: "University", labelBn: "বিশ্ববিদ্যালয়" },
  { id: "medical_dental", labelEn: "Medical / Dental", labelBn: "মেডিকেল / ডেন্টাল" },
  { id: "coaching", labelEn: "Coaching", labelBn: "কোচিং" },
  { id: "english_medium", labelEn: "English Medium", labelBn: "ইংলিশ মিডিয়াম" },
];

const VALID_INSTITUTION_HINT_TYPES = new Set<string>(INSTITUTION_HINT_OPTIONS.map((o) => o.id));

export const GROUP_HINT_OPTIONS: ReadonlyArray<{
  value: string;
  labelEn: string;
  labelBn: string;
}> = [
  { value: "বিজ্ঞান", labelEn: "Science", labelBn: "বিজ্ঞান" },
  { value: "মানবিক", labelEn: "Humanities", labelBn: "মানবিক" },
  { value: "ব্যবসায় শিক্ষা", labelEn: "Business Studies", labelBn: "ব্যবসায় শিক্ষা" },
];

export const SHIFT_HINT_OPTIONS: ReadonlyArray<{
  value: string;
  labelEn: string;
  labelBn: string;
}> = [
  { value: "প্রভাতি", labelEn: "Morning (প্রভাতি)", labelBn: "প্রভাতি" },
  { value: "দিবা", labelEn: "Day (দিবা)", labelBn: "দিবা" },
  { value: "1st Shift", labelEn: "1st Shift", labelBn: "১ম শিফট" },
  { value: "2nd Shift", labelEn: "2nd Shift", labelBn: "২য় শিফট" },
];

export function normalizeScanHints(raw?: ScanUserHints | null): ScanUserHints | null {
  if (!raw || typeof raw !== "object") return null;
  const out: ScanUserHints = {};
  if (typeof raw.institutionType === "string" && VALID_INSTITUTION_HINT_TYPES.has(raw.institutionType)) {
    out.institutionType = raw.institutionType as InstitutionHintType;
  }
  const cleanText = (v?: string) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 60) : "");
  const classOrSemester = cleanText(raw.classOrSemester);
  const section = cleanText(raw.section);
  const group = cleanText(raw.group);
  const shift = cleanText(raw.shift);
  if (classOrSemester) out.classOrSemester = classOrSemester;
  if (section) out.section = section;
  if (group) out.group = group;
  if (shift) out.shift = shift;
  return Object.keys(out).length > 0 ? out : null;
}

export function selectKnowledgeModuleIds(
  hints?: ScanUserHints | null,
  routineTypeHint?: "auto" | "weekly" | "exam"
): KnowledgeModuleId[] {
  const normalized = normalizeScanHints(hints);
  const modules: KnowledgeModuleId[] = [];
  if (normalized?.institutionType) {
    modules.push(normalized.institutionType);
  }
  const wantsBoardExam =
    routineTypeHint === "exam" &&
    (!normalized?.institutionType ||
      normalized.institutionType === "school" ||
      normalized.institutionType === "college_hsc" ||
      normalized.institutionType === "madrasa");
  if (wantsBoardExam) {
    modules.push("board_exam");
  }
  return modules;
}

export function formatScanHintsForPrompt(hints?: ScanUserHints | null): string {
  const normalized = normalizeScanHints(hints);
  if (!normalized) return "";
  const parts: string[] = [];
  if (normalized.institutionType) parts.push(`institutionType=${normalized.institutionType}`);
  if (normalized.classOrSemester) parts.push(`classOrSemester="${normalized.classOrSemester}"`);
  if (normalized.section) parts.push(`section="${normalized.section}"`);
  if (normalized.group) parts.push(`group="${normalized.group}"`);
  if (normalized.shift) parts.push(`shift="${normalized.shift}"`);
  if (parts.length === 0) return "";
  return `USER CONTEXT HINTS (optional, do not invent if absent from image; still preserve section/stream/shift/batch labels accurately across master routines): ${parts.join(", ")}.`;
}

export function composeExtractionPrompt(
  basePrompt: string,
  options?: {
    today?: string;
    hints?: ScanUserHints | null;
    routineTypeHint?: "auto" | "weekly" | "exam";
  }
): string {
  const hasTodayPlaceholder = basePrompt.includes("{TODAY}");
  const resolvedBase = options?.today && hasTodayPlaceholder
    ? basePrompt.replace("{TODAY}", options.today)
    : basePrompt;
  const sections: string[] = [resolvedBase, BD_CORE_KNOWLEDGE];
  if (options?.today && !hasTodayPlaceholder) {
    sections.push(`TODAY (Asia/Dhaka reference date): ${options.today}`);
  }
  const moduleIds = selectKnowledgeModuleIds(options?.hints, options?.routineTypeHint);
  for (const id of moduleIds) {
    sections.push(BD_TYPE_MODULES[id]);
  }
  const hintLine = formatScanHintsForPrompt(options?.hints);
  if (hintLine) {
    sections.push(hintLine);
  }
  return sections.join("\n\n");
}

/**
 * Deterministic token estimate for prompt budget tracking (not a live Gemini countTokens call).
 * Uses ~4 chars/token for ASCII and ~1.5 chars/token for Bangla/Arabic multi-byte script characters.
 */
export function estimatePromptTokens(text: string): {
  chars: number;
  words: number;
  estimatedTokens: number;
} {
  let asciiChars = 0;
  let nonAsciiChars = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) <= 0x7f) asciiChars++;
    else nonAsciiChars++;
  }
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const estimatedTokens = Math.ceil(asciiChars / 4 + nonAsciiChars / 1.5);
  return { chars: text.length, words, estimatedTokens };
}
