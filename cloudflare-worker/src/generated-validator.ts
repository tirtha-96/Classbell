// AUTO-GENERATED from shared/routineValidator.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.
export type DayCode = "SAT" | "SUN" | "MON" | "TUE" | "WED" | "THU" | "FRI";
export type RawEntryKind =
  | "class"
  | "lecture"
  | "lab"
  | "tutorial"
  | "break"
  | "assembly"
  | "prayer"
  | "exam"
  | "other";
export type InstitutionType =
  | "school"
  | "college_hsc"
  | "nu_college"
  | "madrasa"
  | "polytechnic"
  | "university"
  | "medical_dental"
  | "coaching"
  | "english_medium"
  | "other";
export type RoutineLayout =
  | "matrix_days_rows"
  | "matrix_days_columns"
  | "list_by_course"
  | "list_by_day"
  | "by_teacher"
  | "by_room"
  | "by_period"
  | "exam_date_list"
  | "other";
export type RoutinePerspective = "student" | "teacher" | "room" | "other";
export type ExamType =
  | "class_test"
  | "quiz"
  | "midterm"
  | "final"
  | "board"
  | "model_test"
  | "other";
export type EntryVerdict = "match" | "corrected" | "uncertain" | "not_in_image";

export interface PeriodLegendItem {
  periodNumber: number;
  startTime: string;
  endTime: string;
}

export interface RoutineLegends {
  timeSlots?: string[];
  periodMap?: PeriodLegendItem[];
  dayCodesUsed?: boolean;
}

export interface VerificationCorrection {
  entryIndex?: number | null;
  field?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  reason: string;
}

export interface MissedEntryItem {
  kind: RawEntryKind;
  dayOfWeek?: string | null;
  daysOfWeek?: string[];
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  subjectCode?: string | null;
  subjectName?: string | null;
  room?: string | null;
  building?: string | null;
  section?: string | null;
  groupTag?: string | null;
  groupLabel?: string | null;
  creditHours?: number | null;
  isBiweekly?: boolean;
  weekParity?: "odd" | "even" | null;
  pageIndex?: number | null;
  box_2d?: number[] | null;
  sourceText?: string | null;
  reason?: string | null;
}

export interface RawExtractedEntry {
  kind: RawEntryKind;
  examType?: ExamType | null;
  dayOfWeek?: string | null;
  daysOfWeek?: string[];
  date?: string | null;
  rawDateText?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  timeMissing?: boolean;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacher?: string | null;
  room?: string | null;
  building?: string | null;
  section?: string | null;
  batch?: string | null;
  shift?: string | null;
  stream?: string | null;
  groupTag?: string | null;
  groupLabel?: string | null;
  rollRange?: string | null;
  seatInfo?: string | null;
  notes?: string | null;
  isDittoNormalized?: boolean;
  isAmbiguous?: boolean;
  creditHours?: number | null;
  isBiweekly?: boolean;
  weekParity?: "odd" | "even" | null;
  hasAlternative?: boolean;
  alternativeGroup?: string | null;
  alternativeLabel?: string | null;
  alternatives?: string[];
  periodNumber?: number | null;
  pageIndex?: number | null;
  box_2d?: number[] | null;
  confidence: number;
  needsReview?: boolean;
  reviewReason?: string | null;
  sourceText?: string | null;
  verdict?: EntryVerdict | null;
}

export interface RawExtractedRoutine {
  documentType:
    | "weekly_class_routine"
    | "exam_routine"
    | "exam_schedule"
    | "seat_plan"
    | "mixed"
    | "not_a_routine"
    | "unknown";
  institutionType?: InstitutionType | null;
  layout?: RoutineLayout | null;
  perspective?: RoutinePerspective | null;
  title?: string | null;
  institutionHint?: string | null;
  ramadanDateRange?: string | null;
  workingDaysDetected?: string[];
  weekendDaysDetected?: string[];
  sectionsDetected?: string[];
  batchesDetected?: string[];
  shiftsDetected?: string[];
  streamsDetected?: string[];
  availableGroups?: Array<{ section: string; groups: string[] }>;
  legends?: RoutineLegends | null;
  periodLegend?: PeriodLegendItem[];
  courseCredits?: Array<{ courseCode?: string | null; courseTitle?: string | null; creditHours: number }>;
  documentIssues?: string[];
  warnings?: string[];
  verdict?: EntryVerdict | null;
  corrections?: VerificationCorrection[];
  missedEntries?: MissedEntryItem[];
  entries: RawExtractedEntry[];
}

export interface FieldDisagreement {
  field:
    | "dayOfWeek"
    | "date"
    | "startTime"
    | "endTime"
    | "room"
    | "subjectCode"
    | "section"
    | "groupTag"
    | "rollRange";
  read1: string | null;
  read2: string | null;
}

export type ReviewTier = "info" | "amber" | "red";

export interface ValidationFlag {
  code: string;
  severity: ReviewTier;
  reasonEn: string;
  reasonBn: string;
  suggestedEndMinutes?: number;
}

export interface ValidateRoutineOptions {
  todayIso?: string;
}

export interface ValidatedEntry extends Omit<RawExtractedEntry, "kind" | "needsReview"> {
  kind: "class" | "lab" | "exam";
  rawKind: RawEntryKind;
  dayOfWeek: DayCode | null;
  startMinutes: number;
  endMinutes: number;
  timeMissing: boolean;
  isBlocking: boolean;
  blockingReasons: string[];
  reviewTier: ReviewTier;
  flags: ValidationFlag[];
  needsConfirmation: boolean;
  needsReview: boolean;
  fieldDisagreements: FieldDisagreement[];
  alternativeLabel: string | null;
  alternatives: string[];
}

export const DAY_ORDER: DayCode[] = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"];

export const DAY_CODE_FULL_NAME: Record<DayCode, string> = {
  SAT: "Saturday",
  SUN: "Sunday",
  MON: "Monday",
  TUE: "Tuesday",
  WED: "Wednesday",
  THU: "Thursday",
  FRI: "Friday",
};

export const DAY_CODE_BN_NAME: Record<DayCode, string> = {
  SAT: "শনিবার",
  SUN: "রবিবার",
  MON: "সোমবার",
  TUE: "মঙ্গলবার",
  WED: "বুধবার",
  THU: "বৃহস্পতিবার",
  FRI: "শুক্রবার",
};

const JS_UTC_DAY_TO_CODE: DayCode[] = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export function computeWeekdayFromIsoDate(rawDate?: string | null): DayCode | null {
  const iso = normalizeDateForComparison(rawDate);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return JS_UTC_DAY_TO_CODE[d.getUTCDay()] ?? null;
}

const NON_GREGORIAN_CALENDAR_RE =
  /বৈশাখ|জ্যৈষ্ঠ|আষাঢ়|আষাঢ়|শ্রাবণ|ভাদ্র|আশ্বিন|কার্তিক|অগ্রহায়ণ|অগ্রহায়ণ|পৌষ|মাঘ|ফাল্গুন|চৈত্র|বঙ্গাব্দ|মহররম|সফর|রবিউল|জমাদিউল|রজব|শাবান|রমজান|শাওয়াল|শাওয়াল|জিলকদ|জিলহজ|হিজরি|\b(?:hijri|muharram|safar|rajab|shaban|ramadan|shawwal|dhul)\b/i;

export function isNonGregorianDateText(raw?: string | null): boolean {
  if (!raw?.trim()) return false;
  return NON_GREGORIAN_CALENDAR_RE.test(raw);
}

const KNOWN_SHORT_SUBJECT_ACRONYMS = new Set([
  "ICT",
  "BGS",
  "PHY",
  "CHE",
  "BIO",
  "MAT",
  "ENG",
  "BAN",
  "BNG",
  "ECO",
  "ACC",
  "FIN",
  "MGT",
  "BUS",
  "LAW",
  "CSE",
  "EEE",
  "ECE",
  "BBA",
  "MBA",
  "HSC",
  "SSC",
  "ART",
  "PE",
  "GK",
  "IT",
  "CS",
  "AI",
  "ME",
  "CE",
  "TE",
  "IPE",
  "SWE",
  "MIS",
  "SOC",
  "GEO",
  "HIS",
  "REL",
  "AGR",
  "LAB",
]);

/**
 * Returns true if subjectName looks purely like teacher initials (e.g. "MR", "M.R.", "Dr. K.H.")
 * and no subjectCode is present.
 */
export function looksLikeTeacherInitialsOnly(
  subjectName?: string | null,
  subjectCode?: string | null
): boolean {
  if (subjectCode && subjectCode.trim()) return false;
  const trimmed = (subjectName ?? "").trim();
  if (!trimmed) return false;
  if (/^(?:Dr\.?|Prof\.?|Md\.?|Mr\.?|Ms\.?|Mrs\.?)\s*[A-Z](?:\.?\s*[A-Z]){0,3}\.?$/i.test(trimmed)) {
    return true;
  }
  if (/^[A-Z]\.(?:\s*[A-Z]\.){1,3}$/.test(trimmed)) {
    return true;
  }
  if (/^[A-Z]{2,3}$/.test(trimmed) && !KNOWN_SHORT_SUBJECT_ACRONYMS.has(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Detects a clear subject/course code printed in sourceText when subjectCode was left empty.
 */
export function detectPrintedSubjectCode(sourceText?: string | null): string | null {
  if (!sourceText?.trim()) return null;
  const text = normalizeBanglaDigits(sourceText);
  const alphaCode = text.match(/\b([A-Z]{2,5}[-\s]?\d{3,4}[A-Z]?)\b/);
  if (alphaCode) {
    const candidate = alphaCode[1].trim();
    if (!/^(?:ROOM|HALL|LAB|SEC|GRP|ROLL|PAGE|DAY)\b/i.test(candidate)) {
      return candidate;
    }
  }
  const labeledNumeric = text.match(/(?:code|sub\.?\s*code|কোড|বিষয়\s*কোড)\s*[:#-]?\s*(\d{3,6})\b/i);
  if (labeledNumeric) return labeledNumeric[1];
  const parenNumeric = text.match(/(?<!(?:room|rm|hall|roll|কক্ষ|রোল)\s*)\((\d{3,6})\)/i);
  if (parenNumeric) return parenNumeric[1];
  return null;
}

export function normalizeBanglaDigits(str: string): string {
  const map: Record<string, string> = {
    "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
    "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
  };
  return str.replace(/[০-৯]/g, (d) => map[d] ?? d);
}

const COMPARISON_DAY_ORDER: DayCode[] = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"];

const BANGLA_MONTHS: Record<string, number> = {
  জানুয়ারি: 1, জানুয়ারি: 1, ফেব্রুয়ারি: 2, ফেব্রুয়ারি: 2, মার্চ: 3, এপ্রিল: 4,
  মে: 5, জুন: 6, জুলাই: 7, আগস্ট: 8, সেপ্টেম্বর: 9, অক্টোবর: 10, নভেম্বর: 11, ডিসেম্বর: 12,
};

const ENGLISH_MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

export function normalizeDateForComparison(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const value = normalizeBanglaDigits(raw.trim()).replace(/[،,]/g, " ");
  const iso = value.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return validIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) ?? value.toLowerCase();

  const numeric = value.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
  if (numeric) return validIsoDate(Number(numeric[3]), Number(numeric[2]), Number(numeric[1])) ?? value.toLowerCase();

  const english = value.match(/\b(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})\b/i);
  const englishReverse = value.match(/\b([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})\b/i);
  const englishMatch = english ?? englishReverse;
  if (englishMatch) {
    const day = Number(english ? englishMatch[1] : englishMatch[2]);
    const monthName = englishMatch[english ? 2 : 1].toLowerCase();
    const year = Number(englishMatch[english ? 3 : 3]);
    const month = ENGLISH_MONTHS[monthName];
    if (month) return validIsoDate(year, month, day) ?? value.toLowerCase();
  }

  const banglaMonth = value.match(/(\d{1,2})\s*([ঁ-৿]+)\s*(\d{4})/);
  if (banglaMonth) {
    const month = BANGLA_MONTHS[banglaMonth[2]];
    if (month) return validIsoDate(Number(banglaMonth[3]), month, Number(banglaMonth[1])) ?? value.toLowerCase();
  }
  return value.toLowerCase().replace(/\s+/g, " ");
}

function validIsoDate(year: number, month: number, day: number): string | null {
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeDayForComparison(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const expanded = expandDayCodesDetailed(raw, { allowShorthand: true, conventionConfirmed: true }).days;
  if (expanded.length === 0) return raw.trim().toLowerCase().replace(/\s+/g, " ");
  return COMPARISON_DAY_ORDER.filter((day) => expanded.includes(day)).join(",");
}

export function normalizeTimeForComparison(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const parsed = parseTimeToken(raw);
  if (!parsed) return normalizeBanglaDigits(raw.trim()).toLowerCase().replace(/\s+/g, " ");
  return `${String(Math.floor(parsed.minutes / 60) % 24).padStart(2, "0")}:${String(parsed.minutes % 60).padStart(2, "0")}`;
}

export function normalizeRoomForComparison(raw?: string | null): string {
  if (!raw?.trim()) return "";
  return normalizeBanglaDigits(raw)
    .trim()
    .toLowerCase()
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/^([a-z]+)-(?=\d)/, "$1")
    .replace(/^([a-z]+)\s+(?=\d)/, "$1")
    .replace(/\s+/g, " ");
}

export function normalizeCourseCodeForComparison(raw?: string | null): string {
  if (!raw?.trim()) return "";
  const value = normalizeBanglaDigits(raw).trim().toUpperCase().replace(/\s+/g, " ");
  const courseCode = value.match(/^([A-Z]{2,}[A-Z0-9]*?)\s*-?\s*(\d+[A-Z]?)$/);
  return courseCode ? `${courseCode[1]}${courseCode[2]}` : value;
}

export function normalizeGroupForComparison(raw?: string | null): string {
  return normalizeBanglaDigits(raw ?? "").trim().replace(/\s+/g, "").toUpperCase();
}

export function normalizeRollRangeForComparison(raw?: string | null): string {
  return normalizeBanglaDigits(raw ?? "")
    .trim()
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, "");
}

export function normalizedValuesEqual(
  field: FieldDisagreement["field"],
  read1?: string | null,
  read2?: string | null
): boolean {
  const normalizers: Record<FieldDisagreement["field"], (value?: string | null) => string> = {
    dayOfWeek: normalizeDayForComparison,
    date: normalizeDateForComparison,
    startTime: normalizeTimeForComparison,
    endTime: normalizeTimeForComparison,
    room: normalizeRoomForComparison,
    subjectCode: normalizeCourseCodeForComparison,
    section: normalizeGroupForComparison,
    groupTag: normalizeGroupForComparison,
    rollRange: normalizeRollRangeForComparison,
  };
  return normalizers[field](read1) === normalizers[field](read2);
}

export interface ParsedTimeToken {
  rawHour: number;
  minute: number;
  minutes: number;
  hasExplicitMeridiem: boolean;
  meridiemHint: "AM" | "PM" | null;
}

export function parseTimeToken(raw?: string | null): ParsedTimeToken | null {
  if (!raw) return null;
  const norm = normalizeBanglaDigits(raw.trim()).toLowerCase();
  if (!norm) return null;

  const isPm =
    /\b(?:pm|p\.m\.)\b/.test(norm) ||
    /দুপুর|বিকাল|বিকালে|সন্ধ্যা|রাত/.test(norm);
  const isAm = /\b(?:am|a\.m\.)\b/.test(norm) || /সকাল/.test(norm);
  const hasExplicitMeridiem = isPm || isAm;

  // Match HH:MM or HH.MM first
  let match = norm.match(/(\d{1,2})[:.](\d{2})/);
  let h = -1;
  let m = 0;

  if (match) {
    h = Number(match[1]);
    m = Number(match[2]);
  } else {
    // Match hour-only with explicit meridiem or Bangla টা/বাজে (e.g. "10 AM", "1 PM", "সকাল ১০টা")
    const hourOnly =
      norm.match(/(?:^|\s)(\d{1,2})\s*(?:am|pm|a\.m\.|p\.m\.)(?=$|\s|[–—-])/) ||
      norm.match(/(?:^|\s)(\d{1,2})\s*(?:টা|বাজে)(?=$|\s|[–—-]|[^\u0980-\u09FFa-z0-9])/) ||
      ((isAm || isPm) ? norm.match(/(?:^|\s)(\d{1,2})(?=$|\s|[–—-])/) : null);
    if (!hourOnly) return null;
    h = Number(hourOnly[1]);
    m = 0;
  }

  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }

  let resolvedHour = h;
  let meridiemHint: "AM" | "PM" | null = null;
  if (isPm) {
    meridiemHint = "PM";
    if (resolvedHour < 12) resolvedHour += 12;
  } else if (isAm) {
    meridiemHint = "AM";
    if (resolvedHour === 12) resolvedHour = 0;
  } else if (resolvedHour >= 13) {
    meridiemHint = "PM";
  } else if (resolvedHour === 12) {
    meridiemHint = "PM";
  } else if (resolvedHour >= 1 && resolvedHour <= 6) {
    // Bangladeshi daytime classes/labs 1:00..6:59 without AM/PM are afternoon
    resolvedHour += 12;
    meridiemHint = "PM";
  }

  return {
    rawHour: h,
    minute: m,
    minutes: resolvedHour * 60 + m,
    hasExplicitMeridiem,
    meridiemHint,
  };
}

export function parseTimeMinutes(raw?: string | null): number | null {
  return parseTimeToken(raw)?.minutes ?? null;
}

const FULL_DAY_TO_CODE: Record<string, DayCode> = {
  SATURDAY: "SAT",
  SUNDAY: "SUN",
  MONDAY: "MON",
  TUESDAY: "TUE",
  WEDNESDAY: "WED",
  THURSDAY: "THU",
  FRIDAY: "FRI",
};

const SHORTHAND_LETTER_MAP: Record<string, DayCode> = {
  S: "SUN",
  M: "MON",
  T: "TUE",
  W: "WED",
  R: "THU",
  A: "SAT",
  F: "FRI",
};

export interface ExpandDayOptions {
  /** Whether single-letter codes (S/M/T/W/R/A/F) are permitted when standalone */
  allowShorthand?: boolean;
  /** Whether the routine legend/context confirms university shorthand codes */
  conventionConfirmed?: boolean;
}

export interface ExpandDayResult {
  days: DayCode[];
  usedShorthand: boolean;
  unconfirmedSingleLetter: boolean;
}

function isCourseOrProseText(trimmed: string): boolean {
  // Reject course codes ("CSE 101", "MAT-201", "ART 102") or multi-word prose without explicit day names
  if (/[A-Z]{2,5}\s*-?\s*\d{2,4}/i.test(trimmed)) return true;
  return false;
}

export function expandDayCodesDetailed(
  raw?: string | null,
  options: ExpandDayOptions = {}
): ExpandDayResult {
  if (!raw) return { days: [], usedShorthand: false, unconfirmedSingleLetter: false };
  const trimmed = raw.trim();
  if (!trimmed) return { days: [], usedShorthand: false, unconfirmedSingleLetter: false };

  const allowShorthand = options.allowShorthand ?? true;
  const conventionConfirmed = options.conventionConfirmed ?? true;

  // Handle combined day+time header like "ST 08:00AM-09:20AM" or "MW 2:00-3:20"
  const leadingShorthandWithTime = trimmed.match(/^(ST|MW|RA|[SMTWRAF])\s+\d{1,2}[:.]/i);
  if (leadingShorthandWithTime && allowShorthand) {
    return expandDayCodesDetailed(leadingShorthandWithTime[1], options);
  }

  // Split explicit delimiters like "Sunday, Tuesday", "Sun/Tue", "S/T", "শনি/সোম", "১৫/১২/২০২৬ (মঙ্গলবার)"
  const parenDay = trimmed.match(/\(([^)]+)\)/);
  if (parenDay) {
    const inner = expandDayCodesDetailed(parenDay[1], options);
    if (inner.days.length > 0) return inner;
  }

  const parts = trimmed
    .split(/[/,&+|]+|\band\b/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const out: DayCode[] = [];
    let usedShorthand = false;
    let unconfirmedSingleLetter = false;
    for (const part of parts) {
      const sub = expandDayCodesDetailed(part, options);
      for (const d of sub.days) {
        if (!out.includes(d)) out.push(d);
      }
      if (sub.usedShorthand) usedShorthand = true;
      if (sub.unconfirmedSingleLetter) unconfirmedSingleLetter = true;
    }
    return { days: out, usedShorthand, unconfirmedSingleLetter };
  }

  const upper = trimmed.toUpperCase();
  if ((DAY_ORDER as string[]).includes(upper)) {
    return { days: [upper as DayCode], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (FULL_DAY_TO_CODE[upper]) {
    return { days: [FULL_DAY_TO_CODE[upper]], usedShorthand: false, unconfirmedSingleLetter: false };
  }

  // Match explicit day names/prefixes or Bangla weekday names
  if (/\bSAT(?:URDAY)?\b/i.test(trimmed) || upper.includes("শনি")) {
    return { days: ["SAT"], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (/\bSUN(?:DAY)?\b/i.test(trimmed) || upper.includes("রবি")) {
    return { days: ["SUN"], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (/\bMON(?:DAY)?\b/i.test(trimmed) || upper.includes("সোম")) {
    return { days: ["MON"], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (/\bTUE(?:SDAY)?\b/i.test(trimmed) || upper.includes("মঙ্গল")) {
    return { days: ["TUE"], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (/\bWED(?:NESDAY)?\b/i.test(trimmed) || upper.includes("বুধ")) {
    return { days: ["WED"], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (/\bTHU(?:RSDAY)?\b/i.test(trimmed) || upper.includes("বৃহ")) {
    return { days: ["THU"], usedShorthand: false, unconfirmedSingleLetter: false };
  }
  if (/\bFRI(?:DAY)?\b/i.test(trimmed) || upper.includes("শুক্র")) {
    return { days: ["FRI"], usedShorthand: false, unconfirmedSingleLetter: false };
  }

  if (!allowShorthand || isCourseOrProseText(trimmed)) {
    return { days: [], usedShorthand: false, unconfirmedSingleLetter: false };
  }

  // Strictly standalone shorthand token (exact 1-3 chars of S,M,T,W,R,A,F only; never random words like "LAB" or "ROOM")
  if (/^[SMTWRAF]{1,3}$/.test(upper)) {
    // Reject real words like "ART", "MAT", "SAT"(already handled), "RAT", "WAR", "FAR", "RAM", "RAW"
    const isKnownPair = upper === "ST" || upper === "MW" || upper === "RA";
    const isSingle = upper.length === 1;
    if (!isKnownPair && !isSingle) {
      return { days: [], usedShorthand: false, unconfirmedSingleLetter: false };
    }
    const expanded: DayCode[] = [];
    for (const ch of upper) {
      const code = SHORTHAND_LETTER_MAP[ch];
      if (code && !expanded.includes(code)) expanded.push(code);
    }
    if (expanded.length > 0) {
      return {
        days: expanded,
        usedShorthand: true,
        unconfirmedSingleLetter: isSingle && !conventionConfirmed,
      };
    }
  }

  return { days: [], usedShorthand: false, unconfirmedSingleLetter: false };
}

export function expandDayCodes(raw?: string | null, options?: ExpandDayOptions): DayCode[] {
  return expandDayCodesDetailed(raw, options).days;
}

export function normalizeDayCode(raw?: string | null): DayCode | null {
  return expandDayCodes(raw)[0] ?? null;
}

export function inferRoomFromText(subjectName?: string | null, sourceText?: string | null): string | null {
  const combined = `${subjectName ?? ""} ${sourceText ?? ""}`;
  const match = combined.match(/\b(?:Room|Rm|R|Hall|Lab|কক্ষ)\s*[-:.#]?\s*([A-Za-z0-9০-৯-]+(?:\s*[A-Za-z0-9])?)/i);
  if (match) return match[0].trim();
  return null;
}

export function inferGroupTagFromText(
  groupTag?: string | null,
  section?: string | null,
  subjectName?: string | null,
  sourceText?: string | null
): string | null {
  if (groupTag && groupTag.trim()) return groupTag.trim().replace(/\s+/g, "");
  const combined = `${section ?? ""} ${subjectName ?? ""} ${sourceText ?? ""}`;
  const combinedMatch = combined.match(/\b([A-Z]\d)\s*[/&+]\s*([A-Z]\d)\b/i);
  if (combinedMatch) return `${combinedMatch[1].toUpperCase()}/${combinedMatch[2].toUpperCase()}`;
  const singleMatch = combined.match(/\b([A-Z][12])\b/);
  if (singleMatch) return singleMatch[1].toUpperCase();
  return null;
}

export function inferCreditHoursFromText(
  subjectName?: string | null,
  sourceText?: string | null
): number | null {
  const combined = normalizeBanglaDigits(`${subjectName ?? ""} ${sourceText ?? ""}`);
  const match = combined.match(/(?:\(|\[|\b)(\d+(?:\.\d+)?)\s*(?:cr(?:edit)?s?|ক্র(?:েডিট)?)(?:\)|\]|\b)/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0 && val <= 12) return val;
  }
  return null;
}

export function inferAlternativeFromText(
  subjectName?: string | null,
  sourceText?: string | null
): { hasAlternative: boolean; label: string | null; options: string[] } {
  const text = `${subjectName ?? ""} ${sourceText ?? ""}`.trim();
  if (!text) return { hasAlternative: false, label: null, options: [] };
  if (/\b(?:alt(?:ernate|ernative)?\s*week|odd\s*[/&]\s*even|even\s*[/&]\s*odd|bi-?weekly|week\s*1\s*[/&]\s*2)\b/i.test(text)) {
    return { hasAlternative: true, label: "Alternate weeks", options: [] };
  }
  if (/\b(?:elective|optional|option\s*[-#]?\s*(?:i+|1|2|a|b))\b/i.test(text)) {
    return { hasAlternative: true, label: "Elective option", options: [] };
  }
  const slashCourseMatch = text.match(/\b([A-Z]{2,5}\s*-?\s*\d{3,4}[A-Z]?)\s*(?:\/|\bor\b)\s*([A-Z]{2,5}\s*-?\s*\d{3,4}[A-Z]?)\b/i);
  if (slashCourseMatch) {
    return {
      hasAlternative: true,
      label: "Alternative courses",
      options: [slashCourseMatch[1].trim(), slashCourseMatch[2].trim()],
    };
  }
  return { hasAlternative: false, label: null, options: [] };
}

export function formatMinutesHHmm(mins: number): string {
  const h = String(Math.floor(mins / 60) % 24).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function formatMinutes12h(mins: number): string {
  const totalH = Math.floor(mins / 60) % 24;
  const m = String(mins % 60).padStart(2, "0");
  const period = totalH >= 12 ? "PM" : "AM";
  const h12 = totalH % 12 === 0 ? 12 : totalH % 12;
  return `${String(h12).padStart(2, "0")}:${m} ${period}`;
}

export function validateExtractedRoutine(
  raw: RawExtractedRoutine,
  defaultDuration = 50,
  options: ValidateRoutineOptions = {}
) {
  const emptyAnalysis = {
    hasCreditData: false,
    totalCreditHours: null as number | null,
    totalWeeklyHours: 0,
    theoryCount: 0,
    labCount: 0,
    examCount: 0,
    biweeklyCount: 0,
    courses: [] as Array<Record<string, unknown>>,
    alternatives: [] as Array<Record<string, unknown>>,
  };

  const mergedDocWarnings = [
    ...(raw.warnings ?? []),
    ...(raw.documentIssues ?? []),
  ].filter(Boolean);

  if (
    raw.documentType === "unknown" ||
    raw.documentType === "not_a_routine" ||
    !Array.isArray(raw.entries) ||
    raw.entries.length === 0
  ) {
    return {
      entries: [] as ValidatedEntry[],
      flaggedCount: 0,
      blockingCount: 0,
      isPhotoUnclear: true,
      hasIssuesRequiringVerification: true,
      workingDaysDetected: [] as DayCode[],
      availableSections: [] as string[],
      availableGroups: {} as Record<string, string[]>,
      warnings: Array.from(new Set(mergedDocWarnings)),
      routineAnalysis: emptyAnalysis,
      parsedSchedule: {
        sections: [] as string[],
        lab_groups: {} as Record<string, string[]>,
        working_days: [] as DayCode[],
        classes: [] as Array<Record<string, unknown>>,
        available_sections: [] as string[],
        available_groups: {} as Record<string, string[]>,
        routine_analysis: emptyAnalysis,
        slots: [] as Array<Record<string, unknown>>,
      },
    };
  }

  // Check if university shorthand convention is confirmed across the routine
  const hasExplicitDayShorthand =
    Boolean(raw.legends?.dayCodesUsed) ||
    raw.entries.some(
      (e) =>
        /\b(ST|MW|RA)\b/.test((e.dayOfWeek ?? "").trim().toUpperCase()) ||
        /^(ST|MW|RA)\b/.test((e.sourceText ?? "").trim().toUpperCase()) ||
        (Array.isArray(e.daysOfWeek) && e.daysOfWeek.length > 0)
    );
  const fullDayCount = raw.entries.filter((e) => {
    const res = expandDayCodesDetailed(e.dayOfWeek, { allowShorthand: false });
    return res.days.length > 0;
  }).length;
  const conventionConfirmed = hasExplicitDayShorthand || fullDayCount > 0;

  // Build period-number lookup from legends.periodMap and legacy periodLegend
  const periodMap = new Map<number, PeriodLegendItem>();
  for (const p of [...(raw.periodLegend ?? []), ...(raw.legends?.periodMap ?? [])]) {
    if (typeof p.periodNumber === "number" && p.startTime && p.endTime) {
      periodMap.set(p.periodNumber, p);
    }
  }

  // Build legend credit-hour lookup
  const creditByCode = new Map<string, number>();
  const creditByTitle = new Map<string, number>();
  for (const item of raw.courseCredits ?? []) {
    if (typeof item.creditHours !== "number" || item.creditHours <= 0 || item.creditHours > 12) continue;
    if (item.courseCode?.trim()) {
      creditByCode.set(item.courseCode.trim().toUpperCase().replace(/\s+/g, ""), item.creditHours);
    }
    if (item.courseTitle?.trim()) {
      creditByTitle.set(item.courseTitle.trim().toLowerCase(), item.creditHours);
    }
  }
  for (const e of raw.entries) {
    const ch =
      typeof e.creditHours === "number" && e.creditHours > 0 && e.creditHours <= 12
        ? e.creditHours
        : inferCreditHoursFromText(e.subjectName, e.sourceText);
    if (ch !== null) {
      if (e.subjectCode?.trim()) creditByCode.set(e.subjectCode.trim().toUpperCase().replace(/\s+/g, ""), ch);
      if (e.subjectName?.trim()) creditByTitle.set(e.subjectName.trim().toLowerCase(), ch);
    }
  }

  // Expand shorthand day codes strictly (only standalone in day/time cell or confirmed)
  const expandedRawEntries: Array<{ entry: RawExtractedEntry; dayUnconfirmed: boolean }> = [];
  for (const e of raw.entries) {
    const collectedDays: DayCode[] = [];
    let unconfirmed = false;

    if (Array.isArray(e.daysOfWeek)) {
      for (const d of e.daysOfWeek) {
        const res = expandDayCodesDetailed(d, { allowShorthand: true, conventionConfirmed });
        if (res.unconfirmedSingleLetter) unconfirmed = true;
        for (const code of res.days) {
          if (!collectedDays.includes(code)) collectedDays.push(code);
        }
      }
    }
    if (e.dayOfWeek) {
      const res = expandDayCodesDetailed(e.dayOfWeek, { allowShorthand: true, conventionConfirmed });
      if (res.unconfirmedSingleLetter) unconfirmed = true;
      for (const code of res.days) {
        if (!collectedDays.includes(code)) collectedDays.push(code);
      }
    }
    if (collectedDays.length === 0 && e.sourceText) {
      // Only inspect leading standalone shorthand token before time or delimiter in sourceText
      const leadMatch = e.sourceText.trim().match(/^(ST|MW|RA|[SMTWRAF])(?=\s+\d|\s*[,/|]|$)/);
      if (leadMatch) {
        const res = expandDayCodesDetailed(leadMatch[1], { allowShorthand: true, conventionConfirmed });
        if (res.unconfirmedSingleLetter) unconfirmed = true;
        for (const code of res.days) {
          if (!collectedDays.includes(code)) collectedDays.push(code);
        }
      }
    }

    if (collectedDays.length > 0) {
      for (const code of collectedDays) {
        expandedRawEntries.push({ entry: { ...e, dayOfWeek: code }, dayUnconfirmed: unconfirmed });
      }
    } else {
      expandedRawEntries.push({ entry: e, dayUnconfirmed: false });
    }
  }

  // Dedup never merges entries differing in section, group, room, or time
  const seen = new Set<string>();
  const deduped: Array<{ entry: RawExtractedEntry; dayUnconfirmed: boolean }> = [];
  for (const item of expandedRawEntries) {
    const e = item.entry;
    const key = [
      e.dayOfWeek ?? "",
      e.date ?? "",
      e.startTime ?? "",
      e.endTime ?? "",
      (e.subjectCode ?? "").trim().toLowerCase(),
      (e.subjectName ?? "").trim().toLowerCase(),
      (e.section ?? "").trim().toLowerCase(),
      (e.groupTag ?? "").trim().toLowerCase(),
      (e.room ?? "").trim().toLowerCase(),
    ].join("|");
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }

  const routineEveningCue = /\b(?:evening|emba|night)\b|সন্ধ্যা|রাত/i.test(
    `${raw.title ?? ""} ${raw.institutionHint ?? ""} ${(raw.shiftsDetected ?? []).join(" ")}`
  );

  // Sequence-based AM/PM state tracked per day/date
  const daySequenceState = new Map<string, { seenPm: boolean; lastStart: number }>();

  let hardUnclearCount = 0;

  const nonClassBreaks = new Set<RawEntryKind>(["break", "assembly", "prayer"]);

  const todayIso =
    options.todayIso && /^\d{4}-\d{2}-\d{2}$/.test(options.todayIso)
      ? options.todayIso
      : new Date().toISOString().slice(0, 10);

  const pushFlag = (flags: ValidationFlag[], flag: ValidationFlag) => {
    if (!flags.some((f) => f.code === flag.code && f.reasonEn === flag.reasonEn)) {
      flags.push(flag);
    }
  };

  const validated: ValidatedEntry[] = [];
  for (const { entry, dayUnconfirmed } of deduped) {
    const reasons: string[] = [];
    const blockingReasons: string[] = [];
    const flags: ValidationFlag[] = [];
    let isHardUnclear = false;

    if (entry.reviewReason?.trim()) {
      const rr = entry.reviewReason.trim();
      reasons.push(rr);
      pushFlag(flags, {
        code: "MODEL_REVIEW_NOTE",
        severity: "amber",
        reasonEn: rr,
        reasonBn: rr === "AM/PM unclear"
          ? "সকাল/বিকাল (AM/PM) স্পষ্ট নয়"
          : rr === "Rotation rule unclear"
          ? "ওয়ার্ড/ব্যাচ রোটেশন নিয়ম স্পষ্ট নয়"
          : `যাচাই প্রয়োজন: ${rr}`,
      });
    }
    if (dayUnconfirmed) {
      reasons.push("Day shorthand convention unconfirmed");
      pushFlag(flags, {
        code: "UNCONFIRMED_DAY_SHORTHAND",
        severity: "amber",
        reasonEn: "Day shorthand convention unconfirmed",
        reasonBn: "দিনের সংক্ষিপ্ত কোড নিশ্চিত নয়",
      });
    }
    if (entry.verdict === "uncertain") {
      reasons.push("Second read marked uncertain — confirm");
      pushFlag(flags, {
        code: "SECOND_READ_UNCERTAIN",
        severity: "amber",
        reasonEn: "Second read marked uncertain — confirm",
        reasonBn: "দ্বিতীয় যাচাইয়ে অনিশ্চিত — মিলিয়ে নিন",
      });
    }
    if (entry.verdict === "not_in_image") {
      reasons.push("Second read did not find this in image — confirm");
      pushFlag(flags, {
        code: "SECOND_READ_NOT_IN_IMAGE",
        severity: "amber",
        reasonEn: "Second read did not find this in image — confirm",
        reasonBn: "দ্বিতীয় যাচাইয়ে ছবিতে পাওয়া যায়নি — মিলিয়ে নিন",
      });
    }

    const normalizedDay = normalizeDayCode(entry.dayOfWeek);

    // Rule 7: Period number referenced but missing from periodLegend -> red (blocking)
    let effectiveStartStr = entry.startTime ?? null;
    let effectiveEndStr = entry.endTime ?? null;
    let periodLegendMissing = false;
    if (typeof entry.periodNumber === "number") {
      const legendSlot = periodMap.get(entry.periodNumber);
      if (legendSlot) {
        if (!effectiveStartStr) effectiveStartStr = legendSlot.startTime;
        if (!effectiveEndStr) effectiveEndStr = legendSlot.endTime;
      } else if (!effectiveStartStr || periodMap.size > 0) {
        periodLegendMissing = true;
        const msgEn = `Period ${entry.periodNumber} time legend missing`;
        const msgBn = `${entry.periodNumber} নং পিরিয়ডের সময় তালিকা পাওয়া যায়নি`;
        reasons.push(msgEn);
        blockingReasons.push(msgEn);
        isHardUnclear = true;
        pushFlag(flags, {
          code: "PERIOD_LEGEND_MISSING",
          severity: "red",
          reasonEn: msgEn,
          reasonBn: msgBn,
        });
      }
    }

    const startToken = parseTimeToken(effectiveStartStr);
    const endToken = parseTimeToken(effectiveEndStr);

    const seqKey = normalizedDay || entry.date || "GLOBAL";
    const seq = daySequenceState.get(seqKey) ?? { seenPm: false, lastStart: -1 };
    const entryEveningCue =
      routineEveningCue ||
      /\b(?:evening|emba|night)\b|সন্ধ্যা|রাত/i.test(`${entry.shift ?? ""} ${entry.sourceText ?? ""}`);

    let timeMissing = Boolean(entry.timeMissing) || startToken === null;
    let startMinutes = 9 * 60;
    let parsedEnd = 9 * 60 + defaultDuration;

    if (startToken !== null) {
      startMinutes = startToken.minutes;

      // Sequence-based AM/PM adjustment for unmarked 7..11 hours
      if (!startToken.hasExplicitMeridiem && startToken.rawHour >= 7 && startToken.rawHour <= 11) {
        if (entryEveningCue || seq.seenPm || seq.lastStart >= 12 * 60) {
          startMinutes = (startToken.rawHour + 12) * 60 + startToken.minute;
        }
      } else if (!startToken.hasExplicitMeridiem && seq.lastStart > startMinutes && startMinutes + 12 * 60 <= 23 * 60) {
        startMinutes += 12 * 60;
      }

      if (endToken != null) {
        parsedEnd = endToken.minutes;
        if (!endToken.hasExplicitMeridiem && startMinutes >= parsedEnd && endToken.rawHour >= 1 && endToken.rawHour <= 11) {
          const candidatePmEnd = (endToken.rawHour + 12) * 60 + endToken.minute;
          const allowEveningShift = endToken.rawHour <= 6 || entryEveningCue;
          if (allowEveningShift && candidatePmEnd - startMinutes <= 240) {
            parsedEnd = candidatePmEnd;
          }
        }
      } else {
        parsedEnd = startMinutes + defaultDuration;
      }

      if (startMinutes >= 12 * 60) seq.seenPm = true;
      seq.lastStart = startMinutes;
      daySequenceState.set(seqKey, seq);
    } else {
      timeMissing = true;
      isHardUnclear = true;
      reasons.push("Start time missing");
      if (!periodLegendMissing) {
        blockingReasons.push("Missing start time");
        pushFlag(flags, {
          code: "MISSING_START_TIME",
          severity: "red",
          reasonEn: "Start time missing",
          reasonBn: "শুরুর সময় পাওয়া যায়নি",
        });
      }
    }

    // Advance AM/PM sequence using breaks/assemblies/prayers, then exclude non-class slots from class reminders
    if (nonClassBreaks.has(entry.kind)) {
      continue;
    }

    // Rule 3: End time before start time -> red (blocking) unless +12h PM correction makes duration valid (20..240m) -> amber with suggested fix
    let endBeforeStartHandled = false;
    if (!timeMissing && endToken !== null && startMinutes >= parsedEnd) {
      endBeforeStartHandled = true;
      const pmCandidate = parsedEnd < 12 * 60 ? parsedEnd + 12 * 60 : -1;
      const pmDuration = pmCandidate - startMinutes;
      if (pmCandidate >= 0 && pmCandidate < 24 * 60 && pmDuration >= 20 && pmDuration <= 240) {
        const suggestedText = formatMinutes12h(pmCandidate);
        const msgEn = `End before start — did you mean ${suggestedText}?`;
        const msgBn = `শেষের সময় শুরুর আগে — এটি কি ${suggestedText} হবে?`;
        reasons.push(msgEn);
        pushFlag(flags, {
          code: "END_BEFORE_START_PM_FIX",
          severity: "amber",
          reasonEn: msgEn,
          reasonBn: msgBn,
          suggestedEndMinutes: pmCandidate,
        });
      } else {
        const msgEn = "Start time is not before end time";
        const msgBn = "শেষের সময় শুরুর সময়ের আগে";
        reasons.push(msgEn);
        blockingReasons.push(msgEn);
        isHardUnclear = true;
        pushFlag(flags, {
          code: "END_BEFORE_START",
          severity: "red",
          reasonEn: msgEn,
          reasonBn: msgBn,
        });
      }
    }

    // Rule 2: Time outside 06:00–22:00 -> amber; duration < 20m or > 4h (240m) -> amber
    if (!timeMissing) {
      const effectiveEndForBounds = endBeforeStartHandled ? startMinutes : parsedEnd;
      if (startMinutes < 6 * 60 || startMinutes > 22 * 60 || effectiveEndForBounds > 22 * 60) {
        const msgEn = "Time outside 06:00–22:00";
        const msgBn = "সময় সকাল ৬টা–রাত ১০টার বাইরে";
        reasons.push(msgEn);
        pushFlag(flags, {
          code: "TIME_OUT_OF_BOUNDS",
          severity: "amber",
          reasonEn: msgEn,
          reasonBn: msgBn,
        });
      }
      if (!endBeforeStartHandled) {
        const duration = parsedEnd - startMinutes;
        if (duration < 20 || duration > 240) {
          const msgEn = `Duration unusual (${duration}m)`;
          const msgBn = `অস্বাভাবিক সময়কাল (${duration} মিনিট)`;
          reasons.push(msgEn);
          pushFlag(flags, {
            code: "DURATION_OUT_OF_BOUNDS",
            severity: "amber",
            reasonEn: msgEn,
            reasonBn: msgBn,
          });
        }
      }
    }

    const resolvedRoom =
      entry.room && entry.room.trim()
        ? entry.room.trim()
        : inferRoomFromText(entry.subjectName, entry.sourceText);

    const trimmedName = entry.subjectName?.trim() || "";
    const trimmedCode = entry.subjectCode?.trim() || "";
    const resolvedSubjectName = trimmedName || trimmedCode || null;

    if (!resolvedSubjectName) {
      reasons.push("Subject name missing");
      blockingReasons.push("Unreadable entry");
      isHardUnclear = true;
      pushFlag(flags, {
        code: "MISSING_SUBJECT",
        severity: "red",
        reasonEn: "Subject name missing",
        reasonBn: "বিষয়ের নাম পাওয়া যায়নি",
      });
    } else {
      // Rule 6: Subject code printed in sourceText but empty after extraction, OR subject looks like teacher initials only -> amber
      if (!trimmedCode) {
        const printedCode = detectPrintedSubjectCode(entry.sourceText);
        if (printedCode) {
          const msgEn = `Subject code ("${printedCode}") printed in cell but not extracted`;
          const msgBn = `বিষয় কোড ("${printedCode}") আলাদাভাবে পড়া যায়নি`;
          reasons.push(msgEn);
          pushFlag(flags, {
            code: "MISSING_SUBJECT_CODE",
            severity: "amber",
            reasonEn: msgEn,
            reasonBn: msgBn,
          });
        }
      }
      if (looksLikeTeacherInitialsOnly(trimmedName, trimmedCode)) {
        const msgEn = `"${trimmedName}" looks like teacher initials, not a subject`;
        const msgBn = `"${trimmedName}" শিক্ষকের নামের সংক্ষিপ্ত রূপ মনে হচ্ছে`;
        reasons.push(msgEn);
        pushFlag(flags, {
          code: "SUBJECT_LOOKS_LIKE_TEACHER_INITIALS",
          severity: "amber",
          reasonEn: msgEn,
          reasonBn: msgBn,
        });
      }
    }

    if (typeof entry.confidence === "number" && entry.confidence < 0.6) {
      const pct = Math.round(entry.confidence * 100);
      reasons.push(`Unreadable confidence (${pct}%)`);
      blockingReasons.push("Unreadable entry");
      isHardUnclear = true;
      pushFlag(flags, {
        code: "UNREADABLE_CONFIDENCE",
        severity: "red",
        reasonEn: `Unreadable text (${pct}% confidence)`,
        reasonBn: `লেখা অস্পষ্ট (${pct}% নিশ্চিত)`,
      });
    } else if (typeof entry.confidence === "number" && entry.confidence < 0.85) {
      const pct = Math.round(entry.confidence * 100);
      reasons.push(`Low confidence (${pct}%)`);
      pushFlag(flags, {
        code: "LOW_CONFIDENCE",
        severity: "amber",
        reasonEn: `Low confidence (${pct}%) — check against photo`,
        reasonBn: `কম নিশ্চিত (${pct}%) — মূল ছবি মিলিয়ে নিন`,
      });
    }

    const isExamLike =
      raw.documentType === "exam_routine" ||
      raw.documentType === "exam_schedule" ||
      raw.documentType === "seat_plan" ||
      entry.kind === "exam";

    // Rule 1: Weekday–date consistency & non-Gregorian date without Gregorian date -> red (blocking)
    const normalizedIsoDateCandidate = normalizeDateForComparison(entry.date);
    const validEntryIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(normalizedIsoDateCandidate)
      ? normalizedIsoDateCandidate
      : null;

    const nonGregorianRaw =
      (entry.rawDateText?.trim() && !validEntryIsoDate ? entry.rawDateText.trim() : null) ||
      (!validEntryIsoDate && isNonGregorianDateText(entry.date) ? entry.date!.trim() : null);

    if (nonGregorianRaw) {
      const msgEn = `Bangla/Hijri date ("${nonGregorianRaw}") — enter Gregorian date`;
      const msgBn = `বঙ্গাব্দ/হিজরি তারিখ ("${nonGregorianRaw}") — ইংরেজি তারিখ দিন`;
      reasons.push(msgEn);
      blockingReasons.push(msgEn);
      isHardUnclear = true;
      pushFlag(flags, {
        code: "NON_GREGORIAN_DATE",
        severity: "red",
        reasonEn: msgEn,
        reasonBn: msgBn,
      });
    }

    if (validEntryIsoDate && normalizedDay) {
      const expectedWeekday = computeWeekdayFromIsoDate(validEntryIsoDate);
      if (expectedWeekday && expectedWeekday !== normalizedDay) {
        const msgEn = `Date ${validEntryIsoDate} is ${DAY_CODE_FULL_NAME[expectedWeekday]}, not ${DAY_CODE_FULL_NAME[normalizedDay]}`;
        const msgBn = `${validEntryIsoDate} তারিখটি ${DAY_CODE_BN_NAME[expectedWeekday]}, ${DAY_CODE_BN_NAME[normalizedDay]} নয়`;
        reasons.push(msgEn);
        blockingReasons.push(msgEn);
        isHardUnclear = true;
        pushFlag(flags, {
          code: "WEEKDAY_DATE_MISMATCH",
          severity: "red",
          reasonEn: msgEn,
          reasonBn: msgBn,
        });
      }
    }

    // Rule 5: Exam date in the past -> amber
    if (isExamLike && validEntryIsoDate && validEntryIsoDate < todayIso) {
      const msgEn = `Exam date (${validEntryIsoDate}) is in the past`;
      const msgBn = `পরীক্ষার তারিখ (${validEntryIsoDate}) পেরিয়ে গেছে`;
      reasons.push(msgEn);
      pushFlag(flags, {
        code: "EXAM_DATE_IN_PAST",
        severity: "amber",
        reasonEn: msgEn,
        reasonBn: msgBn,
      });
    }

    if (!isExamLike && !normalizedDay) {
      reasons.push("Day of week missing");
      blockingReasons.push("Missing day of week");
      isHardUnclear = true;
      pushFlag(flags, {
        code: "MISSING_DAY",
        severity: "red",
        reasonEn: "Day of week missing",
        reasonBn: "বার (দিন) পাওয়া যায়নি",
      });
    }
    if (isExamLike && !validEntryIsoDate && !entry.date?.trim() && !normalizedDay && !nonGregorianRaw) {
      reasons.push("Exam date missing");
      blockingReasons.push("Missing exam date");
      isHardUnclear = true;
      pushFlag(flags, {
        code: "MISSING_EXAM_DATE",
        severity: "red",
        reasonEn: "Exam date missing",
        reasonBn: "পরীক্ষার তারিখ পাওয়া যায়নি",
      });
    }

    // Info-only flags (never block, never escalate to amber): Friday entries & ditto-normalized entries
    if (normalizedDay === "FRI") {
      pushFlag(flags, {
        code: "FRIDAY_ENTRY",
        severity: "info",
        reasonEn: "Friday session — kept as printed",
        reasonBn: "শুক্রবারের ক্লাস — রুটিন অনুযায়ী রাখা হয়েছে",
      });
    }
    if (entry.isDittoNormalized) {
      pushFlag(flags, {
        code: "DITTO_NORMALIZED",
        severity: "info",
        reasonEn: 'Expanded from ditto mark ("ঐ"/") above',
        reasonBn: 'উপরের "ঐ" চিহ্ন থেকে পূরণ করা হয়েছে',
      });
    }

    if (isHardUnclear) hardUnclearCount++;

    const resolvedGroupTag = inferGroupTagFromText(
      entry.groupTag,
      entry.section,
      resolvedSubjectName,
      `${entry.groupLabel ?? ""} ${entry.sourceText ?? ""}`
    );
    const inferredSection =
      entry.section && entry.section.trim()
        ? entry.section.trim()
        : resolvedGroupTag
        ? resolvedGroupTag.charAt(0).toUpperCase()
        : null;

    const isCombinedGroup = Boolean(
      (resolvedGroupTag && /[/,&+]/.test(resolvedGroupTag)) ||
        (entry.groupLabel && /[/,&+]/.test(entry.groupLabel))
    );
    const baseKind: "class" | "lab" | "exam" =
      entry.kind === "exam"
        ? "exam"
        : entry.kind === "lab" || (entry.kind === "class" && Boolean(resolvedGroupTag))
        ? "lab"
        : "class";

    const normCodeKey = trimmedCode.toUpperCase().replace(/\s+/g, "");
    const normTitleKey = resolvedSubjectName ? resolvedSubjectName.toLowerCase() : "";
    let resolvedCreditHours: number | null = null;
    if (typeof entry.creditHours === "number" && entry.creditHours > 0 && entry.creditHours <= 12) {
      resolvedCreditHours = entry.creditHours;
    }
    if (resolvedCreditHours === null) {
      resolvedCreditHours = inferCreditHoursFromText(entry.subjectName, entry.sourceText);
    }
    if (resolvedCreditHours === null && normCodeKey) {
      const byCode = creditByCode.get(normCodeKey);
      if (typeof byCode === "number") resolvedCreditHours = byCode;
    }
    if (resolvedCreditHours === null && normTitleKey) {
      const byTitle = creditByTitle.get(normTitleKey);
      if (typeof byTitle === "number") resolvedCreditHours = byTitle;
    }

    const inferredAlt = inferAlternativeFromText(entry.subjectName, entry.sourceText);
    const mergedAlternatives = Array.from(
      new Set([
        ...(Array.isArray(entry.alternatives) ? entry.alternatives.map((a) => a.trim()).filter(Boolean) : []),
        ...inferredAlt.options,
      ])
    );
    const resolvedHasAlternative =
      Boolean(entry.hasAlternative) ||
      Boolean(entry.alternativeGroup?.trim()) ||
      inferredAlt.hasAlternative ||
      mergedAlternatives.length > 0;
    const resolvedAlternativeLabel =
      entry.alternativeLabel?.trim() ||
      inferredAlt.label ||
      (entry.alternativeGroup?.trim() ? `Alternative group ${entry.alternativeGroup.trim()}` : null) ||
      (resolvedHasAlternative ? "Alternative option" : null);

    const resolvedBiweekly =
      Boolean(entry.isBiweekly) ||
      entry.weekParity === "odd" ||
      entry.weekParity === "even" ||
      (resolvedCreditHours !== null && Math.abs(resolvedCreditHours - 0.75) < 0.01) ||
      /\b(?:odd\s*[/&]\s*even|even\s*[/&]\s*odd|odd\s*week|even\s*week|alt(?:ernate|ernative)?\s*week|bi-?weekly|fortnightly)\b/i.test(
        `${resolvedSubjectName ?? ""} ${entry.sourceText ?? ""} ${resolvedAlternativeLabel ?? ""}`
      );

    const verdictNeedsConfirm = entry.verdict === "uncertain" || entry.verdict === "not_in_image";
    const hasRedFlag = flags.some((f) => f.severity === "red");
    const hasAmberFlag = flags.some((f) => f.severity === "amber");
    const reviewTier: ReviewTier =
      hasRedFlag || blockingReasons.length > 0 || isHardUnclear || timeMissing
        ? "red"
        : hasAmberFlag ||
            reasons.length > 0 ||
            Boolean(entry.needsReview) ||
            resolvedHasAlternative ||
            verdictNeedsConfirm ||
            (typeof entry.confidence === "number" && entry.confidence < 0.85)
          ? "amber"
          : "info";

    if (reviewTier === "amber" && !hasAmberFlag) {
      pushFlag(flags, {
        code: resolvedHasAlternative ? "ALTERNATIVE_OPTION" : "NEEDS_REVIEW",
        severity: "amber",
        reasonEn: resolvedAlternativeLabel || "Please verify against the original photo",
        reasonBn: resolvedHasAlternative
          ? "বিকল্প কোর্স — আপনার কোর্সটি বেছে নিন"
          : "মূল ছবির সাথে মিলিয়ে নিন",
      });
    }

    if (reviewTier !== "info" && (!Array.isArray(entry.box_2d) || entry.box_2d.length !== 4)) {
      reasons.push("Source location missing — inspect the full image");
    }

    validated.push({
      ...entry,
      kind: baseKind,
      rawKind: entry.kind,
      dayOfWeek: normalizedDay,
      date: validEntryIsoDate ?? entry.date ?? null,
      subjectName: resolvedSubjectName,
      section: inferredSection,
      groupTag: resolvedGroupTag,
      isAmbiguous:
        Boolean(entry.isAmbiguous) ||
        (baseKind === "lab" && isCombinedGroup) ||
        resolvedHasAlternative,
      creditHours: resolvedCreditHours,
      isBiweekly: resolvedBiweekly,
      hasAlternative: resolvedHasAlternative,
      alternativeLabel: resolvedAlternativeLabel,
      alternatives: mergedAlternatives,
      room: resolvedRoom,
      startMinutes,
      endMinutes: endBeforeStartHandled ? parsedEnd : Math.max(parsedEnd, startMinutes + 20),
      timeMissing,
      isBlocking: blockingReasons.length > 0 || hasRedFlag,
      blockingReasons,
      reviewTier,
      flags,
      needsConfirmation: verdictNeedsConfirm,
      fieldDisagreements: [],
      needsReview:
        reviewTier === "amber" || reviewTier === "red",
      reviewReason:
        [...new Set(reasons)].join("; ") ||
        (resolvedHasAlternative ? resolvedAlternativeLabel : null),
    });
  }

  // Link entries sharing the same alternativeGroup ID
  const altGroups = new Map<string, ValidatedEntry[]>();
  for (const e of validated) {
    const gid = e.alternativeGroup?.trim();
    if (gid) {
      const list = altGroups.get(gid) ?? [];
      list.push(e);
      altGroups.set(gid, list);
    }
  }
  for (const [, groupEntries] of altGroups.entries()) {
    if (groupEntries.length < 2) continue;
    const names = groupEntries.map((item) =>
      item.subjectCode ? `${item.subjectCode} (${item.subjectName})` : item.subjectName ?? "Option"
    );
    for (const item of groupEntries) {
      const selfLabel = item.subjectCode
        ? `${item.subjectCode} (${item.subjectName})`
        : item.subjectName ?? "Option";
      item.hasAlternative = true;
      item.isAmbiguous = true;
      item.needsReview = true;
      if (item.reviewTier !== "red") item.reviewTier = "amber";
      item.alternatives = Array.from(new Set([...item.alternatives, ...names.filter((n) => n !== selfLabel)]));
    }
  }

  // Rule 4: Same group/section/shift/stream overlaps and duplicate-course-on-same-day checks.
  for (let i = 0; i < validated.length; i++) {
    const a = validated[i];

    for (let j = i + 1; j < validated.length; j++) {
      const b = validated[j];
      const sameSlot =
        a.date && b.date
          ? a.date === b.date
          : Boolean(a.dayOfWeek && b.dayOfWeek && a.dayOfWeek === b.dayOfWeek);
      const sameSection = (a.section ?? "").trim().toLowerCase() === (b.section ?? "").trim().toLowerCase();
      const sameShift = (a.shift ?? "").trim().toLowerCase() === (b.shift ?? "").trim().toLowerCase();
      const sameStream = (a.stream ?? "").trim().toLowerCase() === (b.stream ?? "").trim().toLowerCase();
      if (!sameSlot || !sameSection || !sameShift || !sameStream) continue;

      const aValidRange = !a.timeMissing && a.endMinutes > a.startMinutes;
      const bValidRange = !b.timeMissing && b.endMinutes > b.startMinutes;
      const overlaps = aValidRange && bValidRange && a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
      if (overlaps) {
        if (a.kind === "lab" && b.kind === "lab") {
          const aSingle = a.groupTag && !/[/,&+]/.test(a.groupTag);
          const bSingle = b.groupTag && !/[/,&+]/.test(b.groupTag);
          if (aSingle && bSingle && a.groupTag !== b.groupTag) {
            continue;
          }
          const combinedLabel =
            (a.groupTag && /[/,&+]/.test(a.groupTag) && a.groupTag) ||
            (b.groupTag && /[/,&+]/.test(b.groupTag) && b.groupTag) ||
            (a.section ? `${a.section}1/${a.section}2` : "Combined Lab");
          a.groupTag = a.groupTag || combinedLabel;
          b.groupTag = b.groupTag || combinedLabel;
          a.isAmbiguous = true;
          b.isAmbiguous = true;
          a.needsReview = true;
          b.needsReview = true;
          if (a.reviewTier !== "red") a.reviewTier = "amber";
          if (b.reviewTier !== "red") b.reviewTier = "amber";
          const msg = `Shared lab slot (${combinedLabel}) — confirm your sub-group`;
          const msgBn = `যৌথ ল্যাব স্লট (${combinedLabel}) — আপনার সাব-গ্রুপ নিশ্চিত করুন`;
          if (!a.reviewReason?.includes("Shared lab slot")) a.reviewReason = [a.reviewReason, msg].filter(Boolean).join("; ");
          if (!b.reviewReason?.includes("Shared lab slot")) b.reviewReason = [b.reviewReason, msg].filter(Boolean).join("; ");
          pushFlag(a.flags, { code: "SHARED_LAB_SLOT", severity: "amber", reasonEn: msg, reasonBn: msgBn });
          pushFlag(b.flags, { code: "SHARED_LAB_SLOT", severity: "amber", reasonEn: msg, reasonBn: msgBn });
          continue;
        }

        if (a.hasAlternative || b.hasAlternative) {
          const aName = a.subjectCode ? `${a.subjectCode} (${a.subjectName})` : a.subjectName ?? "Option 1";
          const bName = b.subjectCode ? `${b.subjectCode} (${b.subjectName})` : b.subjectName ?? "Option 2";
          a.hasAlternative = true;
          b.hasAlternative = true;
          a.isAmbiguous = true;
          b.isAmbiguous = true;
          a.alternatives = Array.from(new Set([...a.alternatives, bName]));
          b.alternatives = Array.from(new Set([...b.alternatives, aName]));
          a.needsReview = true;
          b.needsReview = true;
          if (a.reviewTier !== "red") a.reviewTier = "amber";
          if (b.reviewTier !== "red") b.reviewTier = "amber";
          const altMsg = "Alternative option at same slot — keep yours";
          const altMsgBn = "একই সময়ে বিকল্প কোর্স — আপনারটি রাখুন";
          if (!a.reviewReason?.includes("Alternative")) a.reviewReason = [a.reviewReason, altMsg].filter(Boolean).join("; ");
          if (!b.reviewReason?.includes("Alternative")) b.reviewReason = [b.reviewReason, altMsg].filter(Boolean).join("; ");
          pushFlag(a.flags, { code: "ALTERNATIVE_OPTION", severity: "amber", reasonEn: altMsg, reasonBn: altMsgBn });
          pushFlag(b.flags, { code: "ALTERNATIVE_OPTION", severity: "amber", reasonEn: altMsg, reasonBn: altMsgBn });
          continue;
        }

        // Different single sub-groups in same section don't overlap for a single student
        const aSingleGrp = a.groupTag && !/[/,&+]/.test(a.groupTag);
        const bSingleGrp = b.groupTag && !/[/,&+]/.test(b.groupTag);
        if (aSingleGrp && bSingleGrp && a.groupTag !== b.groupTag) {
          continue;
        }

        a.needsReview = true;
        b.needsReview = true;
        if (a.reviewTier !== "red") a.reviewTier = "amber";
        if (b.reviewTier !== "red") b.reviewTier = "amber";
        const aMsgEn = `Overlaps with ${b.subjectName ?? "another class"}`;
        const aMsgBn = `${b.subjectName ?? "অন্য ক্লাস"}-এর সাথে সময় মিলে গেছে`;
        const bMsgEn = `Overlaps with ${a.subjectName ?? "another class"}`;
        const bMsgBn = `${a.subjectName ?? "অন্য ক্লাস"}-এর সাথে সময় মিলে গেছে`;
        a.reviewReason = [a.reviewReason, aMsgEn].filter(Boolean).join("; ");
        b.reviewReason = [b.reviewReason, bMsgEn].filter(Boolean).join("; ");
        pushFlag(a.flags, { code: "OVERLAP", severity: "amber", reasonEn: aMsgEn, reasonBn: aMsgBn });
        pushFlag(b.flags, { code: "OVERLAP", severity: "amber", reasonEn: bMsgEn, reasonBn: bMsgBn });
      } else {
        // Same course twice on same day at different times -> Amber flag
        const sameGroup = (a.groupTag ?? "") === (b.groupTag ?? "");
        const aCourseKey = (a.subjectCode || a.subjectName || "").trim().toLowerCase();
        const bCourseKey = (b.subjectCode || b.subjectName || "").trim().toLowerCase();
        if (sameGroup && aCourseKey && aCourseKey === bCourseKey && a.kind === b.kind) {
          a.needsReview = true;
          b.needsReview = true;
          if (a.reviewTier !== "red") a.reviewTier = "amber";
          if (b.reviewTier !== "red") b.reviewTier = "amber";
          const dupMsg = "Appears twice on same day at different times";
          const dupMsgBn = "একই দিনে দুবার আছে — মিলিয়ে নিন";
          if (!a.reviewReason?.includes(dupMsg)) a.reviewReason = [a.reviewReason, dupMsg].filter(Boolean).join("; ");
          if (!b.reviewReason?.includes(dupMsg)) b.reviewReason = [b.reviewReason, dupMsg].filter(Boolean).join("; ");
          pushFlag(a.flags, { code: "DUPLICATE_SAME_DAY", severity: "amber", reasonEn: dupMsg, reasonBn: dupMsgBn });
          pushFlag(b.flags, { code: "DUPLICATE_SAME_DAY", severity: "amber", reasonEn: dupMsg, reasonBn: dupMsgBn });
        }
      }
    }
  }

  // Derive working days & gap-day warnings (no hard-coded weekend)
  const workingDaysSet = new Set<DayCode>();
  for (const e of validated) {
    if (e.dayOfWeek) workingDaysSet.add(e.dayOfWeek);
  }
  const workingDaysDetected = DAY_ORDER.filter((d) => workingDaysSet.has(d));
  const warnings = [...mergedDocWarnings];

  if (workingDaysDetected.length >= 2) {
    const firstIdx = DAY_ORDER.indexOf(workingDaysDetected[0]);
    const lastIdx = DAY_ORDER.indexOf(workingDaysDetected[workingDaysDetected.length - 1]);
    for (let idx = firstIdx + 1; idx < lastIdx; idx++) {
      const candidate = DAY_ORDER[idx];
      if (!workingDaysSet.has(candidate)) {
        warnings.push(`Gap day detected: ${DAY_CODE_FULL_NAME[candidate]} has 0 classes`);
      }
    }
  }

  // Build available_sections & available_groups
  const groupMap = new Map<string, Set<string>>();
  for (const item of raw.availableGroups ?? []) {
    const sec = item.section?.trim();
    if (!sec) continue;
    if (!groupMap.has(sec)) groupMap.set(sec, new Set());
    for (const g of item.groups ?? []) {
      if (g?.trim()) groupMap.get(sec)!.add(g.trim());
    }
  }
  const sectionSet = new Set<string>((raw.sectionsDetected ?? []).map((s) => s.trim()).filter(Boolean));
  for (const e of validated) {
    if (e.section) sectionSet.add(e.section);
    if (e.groupTag) {
      const tokens = e.groupTag.split(/[/,&+]+/).map((t) => t.trim()).filter(Boolean);
      const secKey = e.section || (tokens[0] ? tokens[0].charAt(0).toUpperCase() : "");
      if (secKey) {
        sectionSet.add(secKey);
        if (!groupMap.has(secKey)) groupMap.set(secKey, new Set());
        for (const tok of tokens) groupMap.get(secKey)!.add(tok);
      }
    }
  }

  const availableSections = Array.from(sectionSet);
  const availableGroups: Record<string, string[]> = {};
  for (const [sec, set] of groupMap.entries()) {
    if (set.size > 0) availableGroups[sec] = Array.from(set).sort();
  }

  // Credit Hours & Weekly Load summary
  const courseMap = new Map<string, Record<string, unknown> & {
    creditHours: number | null;
    weeklyHours: number;
    sessionsPerWeek: number;
    hasAlternative: boolean;
    alternativeLabel: string | null;
  }>();
  const altSummaries: Array<Record<string, unknown>> = [];
  let totalMinutes = 0;
  let theoryCount = 0;
  let labCount = 0;
  let examCount = 0;
  let biweeklyCount = 0;

  validated.forEach((e, idx) => {
    const dur = e.timeMissing ? 0 : Math.max(0, e.endMinutes - e.startMinutes);
    totalMinutes += dur;
    if (e.kind === "lab") labCount++;
    else if (e.kind === "exam") examCount++;
    else theoryCount++;
    if (e.isBiweekly) biweeklyCount++;

    const codeNorm = (e.subjectCode ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    const titleNorm = (e.subjectName ?? "").trim().toLowerCase();
    const courseKey = codeNorm ? `${codeNorm}|${e.kind}` : `${titleNorm}|${e.kind}`;
    const existing = courseMap.get(courseKey);
    if (existing) {
      existing.sessionsPerWeek += 1;
      existing.weeklyHours = Number((existing.weeklyHours + dur / 60).toFixed(2));
      if (existing.creditHours === null && typeof e.creditHours === "number") existing.creditHours = e.creditHours;
      if (e.hasAlternative) {
        existing.hasAlternative = true;
        if (!existing.alternativeLabel && e.alternativeLabel) existing.alternativeLabel = e.alternativeLabel;
      }
    } else {
      courseMap.set(courseKey, {
        key: courseKey,
        courseCode: e.subjectCode?.trim() || null,
        courseTitle: e.subjectName || e.subjectCode || "Untitled",
        creditHours: e.creditHours ?? null,
        weeklyHours: Number((dur / 60).toFixed(2)),
        sessionsPerWeek: 1,
        kind: e.kind,
        isBiweekly: Boolean(e.isBiweekly),
        hasAlternative: Boolean(e.hasAlternative),
        alternativeLabel: e.alternativeLabel ?? null,
      });
    }

    if (e.hasAlternative || e.alternatives.length > 0) {
      altSummaries.push({
        slotId: `slot_${idx + 1}`,
        day: e.dayOfWeek ? DAY_CODE_FULL_NAME[e.dayOfWeek] : e.date ?? null,
        time: `${formatMinutesHHmm(e.startMinutes)}-${formatMinutesHHmm(e.endMinutes)}`,
        primaryCourse: e.subjectCode ? `${e.subjectCode} (${e.subjectName})` : e.subjectName ?? "Untitled",
        options: e.alternatives,
        label: e.alternativeLabel ?? null,
      });
    }
  });

  const courses = Array.from(courseMap.values()).map((c) => ({
    ...c,
    weeklyHours: Number(c.weeklyHours.toFixed(1)),
  }));
  const creditNums = courses
    .map((c) => c.creditHours)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  const routineAnalysis = {
    hasCreditData: creditNums.length > 0,
    totalCreditHours:
      creditNums.length > 0 ? Number(creditNums.reduce((acc, v) => acc + v, 0).toFixed(2)) : null,
    totalWeeklyHours: Number((totalMinutes / 60).toFixed(1)),
    theoryCount,
    labCount,
    examCount,
    biweeklyCount,
    courses,
    alternatives: altSummaries,
  };

  const slots = validated.map((e, idx) => ({
    slot_id: `slot_${idx + 1}`,
    day: e.dayOfWeek ? DAY_CODE_FULL_NAME[e.dayOfWeek] : e.date ?? null,
    start_time: e.timeMissing ? null : formatMinutesHHmm(e.startMinutes),
    end_time: e.timeMissing ? null : formatMinutesHHmm(e.endMinutes),
    section: e.section ?? null,
    group_tag: e.groupTag ?? null,
    course_code: e.subjectCode ?? null,
    course_title: e.subjectName ?? null,
    room: e.room ?? null,
    type: e.kind === "lab" ? "LAB" : e.kind === "exam" ? "EXAM" : "CLASS",
    is_ambiguous: Boolean(e.isAmbiguous),
    credit_hours: e.creditHours ?? null,
    is_biweekly: Boolean(e.isBiweekly),
    has_alternative: Boolean(e.hasAlternative),
    alternative_label: e.alternativeLabel ?? null,
    alternatives: e.alternatives,
    box_2d: e.box_2d ?? null,
    needs_confirmation: e.needsConfirmation,
  }));

  const classes = validated.map((e, idx) => ({
    id: `slot_${idx + 1}`,
    day: e.dayOfWeek ? DAY_CODE_FULL_NAME[e.dayOfWeek] : e.date ?? null,
    start_time: e.timeMissing ? null : formatMinutes12h(e.startMinutes),
    end_time: e.timeMissing ? null : formatMinutes12h(e.endMinutes),
    course_code: e.subjectCode ?? null,
    course_name: e.subjectName ?? null,
    room: e.room ?? null,
    type: e.kind === "lab" ? "LAB" : e.kind === "exam" ? "EXAM" : "CLASS",
    section: e.section ?? null,
    group: e.groupTag ?? null,
    credit_hour: e.creditHours ?? null,
    is_biweekly: Boolean(e.isBiweekly),
    needs_user_choice: Boolean(e.isAmbiguous || e.needsConfirmation),
    box_2d: e.box_2d ?? null,
  }));

  const flaggedCount = validated.filter((e) => e.needsReview).length;
  const blockingCount = validated.filter((e) => e.isBlocking).length;
  const unclearRatio = validated.length > 0 ? hardUnclearCount / validated.length : 1;
  const isPhotoUnclear = validated.length === 0 || unclearRatio > 0.6;
  const hasLowConfidence = validated.some((e) => (e.confidence ?? 1) < 0.85);
  const isExamOrSeatPlan =
    raw.documentType === "exam_routine" ||
    raw.documentType === "exam_schedule" ||
    raw.documentType === "seat_plan";

  const hasIssuesRequiringVerification =
    flaggedCount > 0 ||
    isExamOrSeatPlan ||
    hasLowConfidence;

  return {
    entries: validated,
    flaggedCount,
    blockingCount,
    isPhotoUnclear,
    hasIssuesRequiringVerification,
    workingDaysDetected,
    availableSections,
    availableGroups,
    warnings: Array.from(new Set(warnings)),
    routineAnalysis,
    parsedSchedule: {
      sections: availableSections,
      lab_groups: availableGroups,
      working_days: workingDaysDetected,
      classes,
      available_sections: availableSections,
      available_groups: availableGroups,
      routine_analysis: routineAnalysis,
      slots,
    },
  };
}

/**
 * Diff Call 1 vs Call 2 validated entries field-by-field.
 * Agreement keeps the value. Disagreement keeps BOTH candidates and sets needsConfirmation = true.
 */
export function diffExtractionCalls(
  call1Entries: ValidatedEntry[],
  call2Entries: ValidatedEntry[],
  missedEntries: MissedEntryItem[] = []
): ValidatedEntry[] {
  if (call2Entries.length === 0 && missedEntries.length === 0) return call1Entries;

  const used2 = new Set<number>();

  const findMatchIndex = (e1: ValidatedEntry, idx1: number): number => {
    const src1 = (e1.sourceText ?? "").trim().toLowerCase();
    if (src1) {
      const m = call2Entries.findIndex(
        (e2, j) =>
          !used2.has(j) &&
          (e2.sourceText ?? "").trim().toLowerCase() === src1 &&
          ((e2.dayOfWeek && normalizedValuesEqual("dayOfWeek", e2.dayOfWeek, e1.dayOfWeek)) ||
            (e2.date && normalizedValuesEqual("date", e2.date, e1.date)) ||
            (!e1.dayOfWeek && !e1.date))
      );
      if (m >= 0) return m;
    }
    const key1 = `${e1.dayOfWeek ?? normalizeDateForComparison(e1.date)}|${normalizeCourseCodeForComparison(e1.subjectCode ?? e1.subjectName)}|${normalizeGroupForComparison(e1.section)}`;
    const m2 = call2Entries.findIndex(
      (e2, j) =>
        !used2.has(j) &&
        `${e2.dayOfWeek ?? normalizeDateForComparison(e2.date)}|${normalizeCourseCodeForComparison(e2.subjectCode ?? e2.subjectName)}|${normalizeGroupForComparison(e2.section)}` === key1
    );
    if (m2 >= 0) return m2;

    if (idx1 < call2Entries.length && !used2.has(idx1)) {
      const cand = call2Entries[idx1];
      if (
        (cand.subjectName ?? "").trim().toLowerCase() === (e1.subjectName ?? "").trim().toLowerCase() ||
        cand.startMinutes === e1.startMinutes
      ) {
        return idx1;
      }
    }
    return -1;
  };

  const merged: ValidatedEntry[] = call1Entries.map((e1, idx) => {
    const matchIdx = findMatchIndex(e1, idx);
    if (matchIdx < 0) {
      return {
        ...e1,
        needsConfirmation: true,
        needsReview: true,
        reviewTier: e1.reviewTier === "red" ? "red" : "amber",
        flags: [
          ...(e1.flags ?? []),
          {
            code: "FIRST_READ_ONLY",
            severity: "amber",
            reasonEn: "Only detected in first read — please verify",
            reasonBn: "শুধু প্রথম পাঠে পাওয়া গেছে — মূল ছবি মিলিয়ে নিন",
          },
        ],
        reviewReason: [e1.reviewReason, "Only detected in first read — please verify"].filter(Boolean).join("; "),
      };
    }

    used2.add(matchIdx);
    const e2 = call2Entries[matchIdx];
    const diffs: FieldDisagreement[] = [];

    const raw = (v?: string | null) => (v ?? "").trim();
    const timeValue = (entry: ValidatedEntry, minutes: number) =>
      entry.timeMissing ? null : formatMinutesHHmm(minutes);

    if (!normalizedValuesEqual("dayOfWeek", e1.dayOfWeek, e2.dayOfWeek)) {
      diffs.push({ field: "dayOfWeek", read1: e1.dayOfWeek ?? null, read2: e2.dayOfWeek ?? null });
    }
    if (!normalizedValuesEqual("date", e1.date, e2.date)) {
      diffs.push({ field: "date", read1: raw(e1.date) || null, read2: raw(e2.date) || null });
    }
    if (
      !normalizedValuesEqual(
        "startTime",
        timeValue(e1, e1.startMinutes),
        timeValue(e2, e2.startMinutes)
      )
    ) {
      diffs.push({
        field: "startTime",
        read1: e1.timeMissing ? null : formatMinutes12h(e1.startMinutes),
        read2: e2.timeMissing ? null : formatMinutes12h(e2.startMinutes),
      });
    }
    if (
      !normalizedValuesEqual(
        "endTime",
        timeValue(e1, e1.endMinutes),
        timeValue(e2, e2.endMinutes)
      )
    ) {
      diffs.push({
        field: "endTime",
        read1: e1.timeMissing ? null : formatMinutes12h(e1.endMinutes),
        read2: e2.timeMissing ? null : formatMinutes12h(e2.endMinutes),
      });
    }
    if (!normalizedValuesEqual("room", e1.room, e2.room)) {
      diffs.push({ field: "room", read1: raw(e1.room) || null, read2: raw(e2.room) || null });
    }
    if (!normalizedValuesEqual("subjectCode", e1.subjectCode, e2.subjectCode)) {
      diffs.push({ field: "subjectCode", read1: raw(e1.subjectCode) || null, read2: raw(e2.subjectCode) || null });
    }
    if (!normalizedValuesEqual("section", e1.section, e2.section)) {
      diffs.push({ field: "section", read1: raw(e1.section) || null, read2: raw(e2.section) || null });
    }
    if (!normalizedValuesEqual("groupTag", e1.groupTag, e2.groupTag)) {
      diffs.push({ field: "groupTag", read1: raw(e1.groupTag) || null, read2: raw(e2.groupTag) || null });
    }
    if (!normalizedValuesEqual("rollRange", e1.rollRange, e2.rollRange)) {
      diffs.push({ field: "rollRange", read1: raw(e1.rollRange) || null, read2: raw(e2.rollRange) || null });
    }

    const verdictUncertain = e2.verdict === "uncertain" || e2.verdict === "not_in_image";

    if (diffs.length === 0 && !verdictUncertain) {
      return {
        ...e1,
        verdict: e2.verdict ?? e1.verdict ?? null,
        box_2d: e1.box_2d?.length === 4 ? e1.box_2d : e2.box_2d ?? null,
        confidence: Math.max(e1.confidence ?? 0.8, e2.confidence ?? 0.8),
      };
    }

    const diffSummary = diffs
      .map((d) => `${d.field}: "${d.read1 ?? "—"}" vs "${d.read2 ?? "—"}"`)
      .join(", ");

    const verdictReason =
      e2.verdict === "not_in_image"
        ? "Auditor flagged entry as not found in image"
        : e2.verdict === "uncertain"
        ? "Auditor marked entry uncertain"
        : null;

    const nextFlags: ValidationFlag[] = [...(e1.flags ?? [])];
    if (verdictReason) {
      nextFlags.push({
        code: e2.verdict === "not_in_image" ? "AUDITOR_NOT_IN_IMAGE" : "AUDITOR_UNCERTAIN",
        severity: "amber",
        reasonEn: verdictReason,
        reasonBn:
          e2.verdict === "not_in_image"
            ? "দ্বিতীয় যাচাইয়ে ছবিতে পাওয়া যায়নি"
            : "দ্বিতীয় যাচাইয়ে অনিশ্চিত — মিলিয়ে নিন",
      });
    }
    if (diffSummary) {
      nextFlags.push({
        code: "CALL_DISAGREEMENT",
        severity: "amber",
        reasonEn: `Two reads differed (${diffSummary})`,
        reasonBn: `দুই পাঠে অমিল পাওয়া গেছে (${diffs.map((d) => d.field).join(", ")}) — সঠিকটি বেছে নিন`,
      });
    }

    return {
      ...e1,
      verdict: e2.verdict ?? e1.verdict ?? null,
      box_2d: e1.box_2d?.length === 4 ? e1.box_2d : e2.box_2d ?? null,
      needsConfirmation: true,
      needsReview: true,
      reviewTier: e1.reviewTier === "red" ? "red" : "amber",
      flags: nextFlags,
      fieldDisagreements: diffs,
      reviewReason: [
        e1.reviewReason,
        verdictReason,
        diffSummary ? `Two reads differed (${diffSummary})` : null,
      ]
        .filter(Boolean)
        .join("; "),
    };
  });

  // Include any extra slots caught ONLY by Call 2 for confirmation
  call2Entries.forEach((e2, j) => {
    if (!used2.has(j)) {
      merged.push({
        ...e2,
        needsConfirmation: true,
        needsReview: true,
        reviewTier: e2.reviewTier === "red" ? "red" : "amber",
        flags: [
          ...(e2.flags ?? []),
          {
            code: "SECOND_READ_ADDED",
            severity: "amber",
            reasonEn: "Added during second-pass check — please confirm",
            reasonBn: "দ্বিতীয় যাচাইয়ে নতুন পাওয়া গেছে — নিশ্চিত করুন",
          },
        ],
        reviewReason: [e2.reviewReason, "Added during second-pass check — please confirm"].filter(Boolean).join("; "),
      });
    }
  });

  // Convert any explicit missedEntries returned by Call 2 into validated confirmation entries
  if (missedEntries.length > 0) {
    const missedValidated = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: missedEntries.map((m) => ({
        kind: m.kind,
        dayOfWeek: m.dayOfWeek ?? null,
        daysOfWeek: m.daysOfWeek,
        date: m.date ?? null,
        startTime: m.startTime ?? null,
        endTime: m.endTime ?? null,
        subjectCode: m.subjectCode ?? null,
        subjectName: m.subjectName ?? null,
        room: m.room ?? null,
        building: m.building ?? null,
        section: m.section ?? null,
        groupTag: m.groupTag ?? null,
        groupLabel: m.groupLabel ?? null,
        creditHours: m.creditHours ?? null,
        isBiweekly: m.isBiweekly,
        weekParity: m.weekParity ?? null,
        pageIndex: m.pageIndex ?? null,
        box_2d: m.box_2d ?? null,
        sourceText: m.sourceText ?? null,
        confidence: 0.75,
        needsReview: true,
        reviewReason: m.reason || "Missed in first read — please confirm",
      })),
    });

    for (const mv of missedValidated.entries) {
      const alreadyPresent = merged.some(
        (existing) =>
          existing.dayOfWeek === mv.dayOfWeek &&
          existing.date === mv.date &&
          existing.startMinutes === mv.startMinutes &&
          (existing.subjectCode ?? existing.subjectName ?? "").toLowerCase() ===
            (mv.subjectCode ?? mv.subjectName ?? "").toLowerCase()
      );
      if (!alreadyPresent) {
        merged.push({
          ...mv,
          needsConfirmation: true,
          needsReview: true,
          reviewTier: mv.reviewTier === "red" ? "red" : "amber",
        });
      }
    }
  }

  return merged;
}

/**
 * Apply structured corrections[] emitted by Call-2 verification onto Call-2 entries
 * before validation & diffing, so auditor corrections are never orphaned.
 */
export function applyVerificationCorrections(raw: RawExtractedRoutine): RawExtractedRoutine {
  if (!Array.isArray(raw.corrections) || raw.corrections.length === 0 || !Array.isArray(raw.entries)) {
    return raw;
  }

  const fieldAlias: Record<string, keyof RawExtractedEntry> = {
    dayOfWeek: "dayOfWeek",
    day: "dayOfWeek",
    date: "date",
    startTime: "startTime",
    start_time: "startTime",
    endTime: "endTime",
    end_time: "endTime",
    room: "room",
    building: "building",
    subjectCode: "subjectCode",
    course_code: "subjectCode",
    subjectName: "subjectName",
    course_name: "subjectName",
    section: "section",
    groupTag: "groupTag",
    groupLabel: "groupLabel",
    group_label: "groupLabel",
    rollRange: "rollRange",
    roll_range: "rollRange",
    shift: "shift",
  };

  const clonedEntries = raw.entries.map((e) => ({ ...e }));

  for (const corr of raw.corrections) {
    if (typeof corr.entryIndex !== "number" || corr.entryIndex < 0 || corr.entryIndex >= clonedEntries.length) {
      continue;
    }
    const targetField = corr.field ? fieldAlias[corr.field.trim()] : undefined;
    if (!targetField || corr.newValue === undefined) continue;
    const entry = clonedEntries[corr.entryIndex] as unknown as Record<string, unknown>;
    entry[targetField] = corr.newValue;
  }

  return {
    ...raw,
    entries: clonedEntries,
  };
}
