import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import JSZip from "jszip";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const PORT = 3000;
const MODEL_FALLBACK_ORDER = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"] as const;

const VISION_PROMPT_TEMPLATE = `You are an expert at reading timetables and routines from photos in Bangladesh (schools, colleges, madrasas, polytechnics, universities). The image may be a printed table, a hand-drawn table, a screenshot, or a photo of a notice board. It can be tilted, blurry, or cropped, and it can contain Bangla text, English text, or both. Today is {TODAY}, timezone Asia/Dhaka. Output JSON only, following the given schema.

Task: extract EVERY class, lab, or exam session.

Rules:

1. First decide the layout: days as rows and time slots as columns, or the reverse, or a plain list, or a period-numbered table where times appear once in a header or legend. Then read cell by cell. Never skip a cell and never mix the content of two cells.
2. A merged cell that spans several time slots (for example a 2.5 or 3-hour lab) is ONE entry: start of the first slot, end of the last slot.
3. A cell usually holds a course name or code, a teacher (name or initials) and a room. Keep the original spelling and script. Do NOT translate Bangla to English or English to Bangla.
4. Convert Bangla digits (০১২৩৪৫৬৭৮৯) to ASCII digits in times, dates and numbers.
5. Day Code Expansion (UNIVERSAL UNIVERSITY ROUTINE SUPPORT):
   - Convert university shorthand day codes into full day entries (one separate entry per day!):
     * "ST" -> ["SUN", "TUE"] (Sunday and Tuesday)
     * "MW" -> ["MON", "WED"] (Monday and Wednesday)
     * "RA" -> ["THU", "SAT"] (Thursday and Saturday)
     * Single letters: S = SUN (Sunday), M = MON (Monday), T = TUE (Tuesday), W = WED (Wednesday), R = THU (Thursday), A = SAT (Saturday), F = FRI (Friday).
   - Bangla days: শনি/শনিবার = SAT, রবি/রবিবার = SUN, সোম/সোমবার = MON, মঙ্গল/মঙ্গলবার = TUE, বুধ/বুধবার = WED, বৃহস্পতি/বৃহস্পতিবার/বৃহঃ = THU, শুক্র/শুক্রবার = FRI.
   - If full day names (e.g., "Monday") are written, map to SAT/SUN/MON/TUE/WED/THU/FRI. If a row lists "ST" or "MW" or "RA", either output two separate entries (one per day) OR populate daysOfWeek with each day.
6. Times: output 24-hour HH:mm (or AM/PM if explicitly written). If AM/PM is missing, use Bangladeshi common sense: hours 7 to 11 are morning, 12 is noon, 1 to 6 are afternoon (PM). Classes almost never start before 07:00 or after 21:00. Accept formats like 9:00-10:30, 09.00–10.30, ৯:৩০, 9am.
7. Period-numbered tables ("1st period", "২য় ঘণ্টা"): take the times from the header or legend and apply them to each period. If a period has no time anywhere, set the time to null and needsReview to true.
8. Ignore breaks, tiffin or lunch, prayer, assembly, cells marked Free/Off/dash, headers, logos, signatures and notices, unless they are a real class or exam.
9. Sections & Lab Sub-Groups (CRITICAL FOR UNIVERSITY ROUTINES):
   - Detect all sections (e.g., "A", "B", "C") and lab sub-groups (e.g., "A1", "A2", "B1", "B2") present in the image. Populate sectionsDetected and availableGroups (mapping each section to its sub-groups).
   - Explicit Lab Groups: If a lab slot explicitly specifies a single group (e.g., "A1" or "B2"), set groupTag to that exact group (e.g., "A1") and isAmbiguous to false.
   - Ambiguous / Shared Lab Groups: If two or more labs are scheduled at the exact same day and time slot for a combined group label (e.g., both say "B1/B2" or "A1/A2" without specifying which course belongs to which sub-group), extract BOTH sessions separately, set groupTag to the combined string (e.g., "B1/B2"), and mark isAmbiguous to true on both.
   - For standard lecture classes belonging to a section, set section (e.g., "B") and groupTag to null, isAmbiguous to false. Do NOT guess which section or group belongs to the user.
10. Credit Hours, Bi-Weekly Labs & Alternatives (CRITICAL IF PRESENT IN THE ROUTINE):
   - Credit Hours: If credit hours are printed anywhere in a cell (e.g. "3.0", "1.5", "0.75", "3.0 Cr", "৩ ক্রেডিট") OR in a course summary / legend table on the image, extract numeric creditHours for each matching course (convert Bangla digits to ASCII) AND populate courseCredits. Never invent credits if none appear.
   - Alternating / Bi-Weekly Labs: If creditHours is 0.75, OR the routine mentions "Odd/Even week", "Odd week", "Even week", "Alternate week", "Alt week", or "Bi-weekly", set isBiweekly to true (otherwise false).
   - Alternatives / Electives: If a cell or slot lists alternative courses (e.g. "CSE 4101 / CSE 4103", "Option I / Option II", "Elective", "OR") or alternative rooms/options ("Room 7A04 / 7A05", "Alt: 7A05"), set hasAlternative to true, set alternativeLabel (e.g. "Elective choice", "Alt room"), and list the other options in alternatives[]. If two alternative/elective courses share the exact same time slot, extract each as an entry with hasAlternative: true and list the other option in alternatives[].
11. Exam schedules: each exam has a date. Dates in Bangladesh are day/month/year (for example ১২/১২/২৬ means 12 December 2026). Bangla months: জানুয়ারি, ফেব্রুয়ারি, মার্চ, এপ্রিল, মে, জুন, জুলাই, আগস্ট, সেপ্টেম্বর, অক্টোবর, নভেম্বর, ডিসেম্বর. If the year is missing, choose the nearest upcoming date.
12. NEVER INVENT anything. If something is unreadable or missing, use null, set needsReview to true and give a short reviewReason. A flagged answer is better than a confident wrong one.
13. For every entry copy the exact text of its cell into sourceText so a human can verify it.
14. Give an honest confidence from 0.0 to 1.0. Use less than 0.8 when text is blurry, handwritten, cropped or ambiguous.
15. If the image is not a routine or schedule, return documentType "unknown" with an empty entries list.`;

const ROUTINE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    documentType: {
      type: Type.STRING,
      enum: ["weekly_class_routine", "exam_schedule", "mixed", "unknown"],
    },
    title: { type: Type.STRING, nullable: true },
    institutionHint: { type: Type.STRING, nullable: true },
    weekendDaysDetected: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    sectionsDetected: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    availableGroups: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          section: { type: Type.STRING },
          groups: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["section", "groups"],
      },
    },
    courseCredits: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          courseCode: { type: Type.STRING, nullable: true },
          courseTitle: { type: Type.STRING, nullable: true },
          creditHours: { type: Type.NUMBER },
        },
        required: ["creditHours"],
      },
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    entries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kind: { type: Type.STRING, enum: ["class", "lab", "exam"] },
          dayOfWeek: { type: Type.STRING, nullable: true },
          daysOfWeek: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          date: { type: Type.STRING, nullable: true },
          startTime: { type: Type.STRING, nullable: true },
          endTime: { type: Type.STRING, nullable: true },
          subjectName: { type: Type.STRING, nullable: true },
          subjectCode: { type: Type.STRING, nullable: true },
          teacher: { type: Type.STRING, nullable: true },
          room: { type: Type.STRING, nullable: true },
          building: { type: Type.STRING, nullable: true },
          section: { type: Type.STRING, nullable: true },
          groupTag: { type: Type.STRING, nullable: true },
          isAmbiguous: { type: Type.BOOLEAN },
          creditHours: { type: Type.NUMBER, nullable: true },
          isBiweekly: { type: Type.BOOLEAN },
          hasAlternative: { type: Type.BOOLEAN },
          alternativeLabel: { type: Type.STRING, nullable: true },
          alternatives: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          periodNumber: { type: Type.INTEGER, nullable: true },
          confidence: { type: Type.NUMBER },
          needsReview: { type: Type.BOOLEAN },
          reviewReason: { type: Type.STRING, nullable: true },
          sourceText: { type: Type.STRING, nullable: true },
        },
        required: ["kind", "confidence", "needsReview"],
      },
    },
  },
  required: ["documentType", "sectionsDetected", "warnings", "entries"],
};

interface RawExtractedEntry {
  kind: "class" | "lab" | "exam";
  dayOfWeek?: string | null;
  daysOfWeek?: string[];
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacher?: string | null;
  room?: string | null;
  building?: string | null;
  section?: string | null;
  groupTag?: string | null;
  isAmbiguous?: boolean;
  creditHours?: number | null;
  isBiweekly?: boolean;
  hasAlternative?: boolean;
  alternativeLabel?: string | null;
  alternatives?: string[];
  periodNumber?: number | null;
  confidence: number;
  needsReview: boolean;
  reviewReason?: string | null;
  sourceText?: string | null;
}

interface RawExtractedRoutine {
  documentType: "weekly_class_routine" | "exam_schedule" | "mixed" | "unknown";
  title?: string | null;
  institutionHint?: string | null;
  weekendDaysDetected?: string[];
  sectionsDetected?: string[];
  availableGroups?: Array<{ section: string; groups: string[] }>;
  courseCredits?: Array<{ courseCode?: string | null; courseTitle?: string | null; creditHours: number }>;
  warnings?: string[];
  entries: RawExtractedEntry[];
}

function normalizeBanglaDigits(str: string): string {
  const map: Record<string, string> = {
    "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
    "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
  };
  return str.replace(/[০-৯]/g, (d) => map[d] ?? d);
}

function parseTimeMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const norm = normalizeBanglaDigits(raw.trim()).toLowerCase();
  const match = norm.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  let h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;

  const isPm = /\b(?:pm|p\.m\.)\b|দুপুর|বিকাল|বিকালে|সন্ধ্যা|রাত/.test(norm);
  const isAm = /\b(?:am|a\.m\.)\b|সকাল/.test(norm);

  if (isPm && h < 12) {
    h += 12;
  } else if (isAm && h === 12) {
    h = 0;
  } else if (!isAm && !isPm && h >= 1 && h <= 6) {
    // Bangladeshi classes/labs without AM/PM between 1:00 and 6:59 are afternoon
    h += 12;
  }

  return h * 60 + m;
}

function expandDayCodes(raw?: string | null): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Split explicit lists like "Sunday, Tuesday", "Sun/Tue", "S/T", "শনি/সোম"
  const parts = trimmed.split(/[/,&+|]+|\band\b/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    const out: string[] = [];
    for (const part of parts) {
      for (const d of expandDayCodes(part)) {
        if (!out.includes(d)) out.push(d);
      }
    }
    return out;
  }

  const upper = trimmed.toUpperCase();
  if (["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"].includes(upper)) {
    return [upper];
  }
  if (/^(SATURDAY|SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY)$/i.test(trimmed)) {
    const map: Record<string, string> = {
      SATURDAY: "SAT",
      SUNDAY: "SUN",
      MONDAY: "MON",
      TUESDAY: "TUE",
      WEDNESDAY: "WED",
      THURSDAY: "THU",
      FRIDAY: "FRI",
    };
    return [map[upper]];
  }
  if (upper.startsWith("SAT") || upper.includes("শনি")) return ["SAT"];
  if (upper.startsWith("SUN") || upper.includes("রবি")) return ["SUN"];
  if (upper.startsWith("MON") || upper.includes("সোম")) return ["MON"];
  if (upper.startsWith("TUE") || upper.includes("মঙ্গল")) return ["TUE"];
  if (upper.startsWith("WED") || upper.includes("বুধ")) return ["WED"];
  if (upper.startsWith("THU") || upper.includes("বৃহ")) return ["THU"];
  if (upper.startsWith("FRI") || upper.includes("শুক্র")) return ["FRI"];

  // University shorthand combinations: ST, MW, RA, or single letters S, M, T, W, R, A, F
  const cleanLetters = upper.replace(/[^A-Z]/g, "");
  if (/^[SMTWRAF]+$/.test(cleanLetters)) {
    const letterMap: Record<string, string> = {
      S: "SUN",
      M: "MON",
      T: "TUE",
      W: "WED",
      R: "THU",
      A: "SAT",
      F: "FRI",
    };
    const expanded: string[] = [];
    for (const ch of cleanLetters) {
      const code = letterMap[ch];
      if (code && !expanded.includes(code)) expanded.push(code);
    }
    if (expanded.length > 0) return expanded;
  }

  return [];
}

function normalizeDayCode(raw?: string | null): string | null {
  return expandDayCodes(raw)[0] ?? null;
}

function inferRoomFromText(subjectName?: string | null, sourceText?: string | null): string | null {
  const combined = `${subjectName ?? ""} ${sourceText ?? ""}`;
  const match = combined.match(/\b(?:Room|Rm|R|Hall|Lab|কক্ষ)\s*[-:.#]?\s*([A-Za-z0-9০-৯-]+(?:\s*[A-Za-z0-9])?)/i);
  if (match) {
    return match[0].trim();
  }
  return null;
}

function inferGroupTagFromText(
  groupTag?: string | null,
  section?: string | null,
  subjectName?: string | null,
  sourceText?: string | null
): string | null {
  if (groupTag && groupTag.trim()) {
    return groupTag.trim().replace(/\s+/g, "");
  }
  const combined = `${section ?? ""} ${subjectName ?? ""} ${sourceText ?? ""}`;
  const combinedMatch = combined.match(/\b([A-Z]\d)\s*[/&+]\s*([A-Z]\d)\b/i);
  if (combinedMatch) {
    return `${combinedMatch[1].toUpperCase()}/${combinedMatch[2].toUpperCase()}`;
  }
  const singleMatch = combined.match(/\b([A-Z][12])\b/);
  if (singleMatch) {
    return singleMatch[1].toUpperCase();
  }
  return null;
}

function inferCreditHoursFromText(
  subjectName?: string | null,
  sourceText?: string | null
): number | null {
  const combined = normalizeBanglaDigits(`${subjectName ?? ""} ${sourceText ?? ""}`);
  const match = combined.match(
    /(?:\(|\[|\b)(\d+(?:\.\d+)?)\s*(?:cr(?:edit)?s?|ক্র(?:েডিট)?)(?:\)|\]|\b)/i
  );
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0 && val <= 12) {
      return val;
    }
  }
  return null;
}

function inferAlternativeFromText(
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
  const slashCourseMatch = text.match(
    /\b([A-Z]{2,5}\s*-?\s*\d{3,4}[A-Z]?)\s*(?:\/|\bor\b)\s*([A-Z]{2,5}\s*-?\s*\d{3,4}[A-Z]?)\b/i
  );
  if (slashCourseMatch) {
    return {
      hasAlternative: true,
      label: "Alternative courses",
      options: [slashCourseMatch[1].trim(), slashCourseMatch[2].trim()],
    };
  }
  return { hasAlternative: false, label: null, options: [] };
}

function formatMinutesHHmm(mins: number): string {
  const h = String(Math.floor(mins / 60) % 24).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function formatMinutes12h(mins: number): string {
  const totalH = Math.floor(mins / 60) % 24;
  const m = String(mins % 60).padStart(2, "0");
  const period = totalH >= 12 ? "PM" : "AM";
  const h12 = totalH % 12 === 0 ? 12 : totalH % 12;
  return `${String(h12).padStart(2, "0")}:${m} ${period}`;
}

const DAY_CODE_FULL_NAME: Record<string, string> = {
  SAT: "Saturday",
  SUN: "Sunday",
  MON: "Monday",
  TUE: "Tuesday",
  WED: "Wednesday",
  THU: "Thursday",
  FRI: "Friday",
};

function validateExtractedRoutine(raw: RawExtractedRoutine, defaultDuration = 50) {
  const emptyAnalysis = {
    hasCreditData: false,
    totalCreditHours: null as number | null,
    totalWeeklyHours: 0,
    theoryCount: 0,
    labCount: 0,
    examCount: 0,
    courses: [] as Array<Record<string, unknown>>,
    alternatives: [] as Array<Record<string, unknown>>,
  };

  if (raw.documentType === "unknown" || !Array.isArray(raw.entries) || raw.entries.length === 0) {
    return {
      entries: [],
      flaggedCount: 0,
      isPhotoUnclear: true,
      hasIssuesRequiringVerification: true,
      availableSections: [] as string[],
      availableGroups: {} as Record<string, string[]>,
      routineAnalysis: emptyAnalysis,
      parsedSchedule: {
        sections: [] as string[],
        lab_groups: {} as Record<string, string[]>,
        classes: [] as Array<Record<string, unknown>>,
        available_sections: [] as string[],
        available_groups: {} as Record<string, string[]>,
        routine_analysis: emptyAnalysis,
        slots: [] as Array<Record<string, unknown>>,
      },
    };
  }

  // Build legend credit-hour lookup from courseCredits and any entries that explicitly mention credits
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
      if (e.subjectCode?.trim()) {
        creditByCode.set(e.subjectCode.trim().toUpperCase().replace(/\s+/g, ""), ch);
      }
      if (e.subjectName?.trim()) {
        creditByTitle.set(e.subjectName.trim().toLowerCase(), ch);
      }
    }
  }

  // Expand shorthand multi-day codes (e.g. ST -> SUN+TUE, MW -> MON+WED, RA -> THU+SAT) & daysOfWeek arrays
  const expandedRawEntries: RawExtractedEntry[] = [];
  for (const e of raw.entries) {
    const collectedDays: string[] = [];
    if (Array.isArray(e.daysOfWeek)) {
      for (const d of e.daysOfWeek) {
        for (const code of expandDayCodes(d)) {
          if (!collectedDays.includes(code)) collectedDays.push(code);
        }
      }
    }
    if (e.dayOfWeek) {
      for (const code of expandDayCodes(e.dayOfWeek)) {
        if (!collectedDays.includes(code)) collectedDays.push(code);
      }
    }
    if (collectedDays.length === 0 && e.sourceText) {
      const tokenMatch = e.sourceText.match(/\b(ST|MW|RA|[SMTWRA])\b/);
      if (tokenMatch) {
        for (const code of expandDayCodes(tokenMatch[1])) {
          if (!collectedDays.includes(code)) collectedDays.push(code);
        }
      }
    }

    if (collectedDays.length > 0) {
      for (const code of collectedDays) {
        expandedRawEntries.push({ ...e, dayOfWeek: code });
      }
    } else {
      expandedRawEntries.push(e);
    }
  }

  // Deduplicate exact matches (including courseCode/room/groupTag so dual B1/B2 labs are preserved!)
  const seen = new Set<string>();
  const deduped: RawExtractedEntry[] = [];
  for (const e of expandedRawEntries) {
    const key = [
      e.dayOfWeek ?? "",
      e.date ?? "",
      e.startTime ?? "",
      (e.subjectCode ?? "").trim().toLowerCase(),
      (e.subjectName ?? "").trim().toLowerCase(),
      (e.section ?? "").trim().toLowerCase(),
      (e.groupTag ?? "").trim().toLowerCase(),
      (e.room ?? "").trim().toLowerCase(),
    ].join("|");
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(e);
    }
  }

  let hardUnclearCount = 0;

  const validated = deduped.map((entry) => {
    const reasons: string[] = [];
    let isHardUnclear = false;
    if (entry.needsReview && entry.reviewReason) reasons.push(entry.reviewReason);

    const normalizedDay = normalizeDayCode(entry.dayOfWeek);
    const parsedStart = parseTimeMinutes(entry.startTime);
    let parsedEnd = parseTimeMinutes(entry.endTime);

    const startMinutes = parsedStart ?? 9 * 60;
    if (parsedStart === null) {
      reasons.push("Start time missing");
      isHardUnclear = true;
    }

    if (parsedEnd === null) {
      parsedEnd = startMinutes + defaultDuration;
    } else if (startMinutes >= parsedEnd && parsedEnd < 12 * 60) {
      // Handle cases like 12:00 - 01:30 where end hour lacked PM indicator
      parsedEnd += 12 * 60;
    }

    if (startMinutes >= parsedEnd) {
      reasons.push("Start time is not before end time");
      isHardUnclear = true;
    }
    const duration = parsedEnd - startMinutes;
    if (duration < 20 || duration > 300) {
      reasons.push(`Duration unusual (${duration}m)`);
    }
    if (startMinutes < 6 * 60 || parsedEnd > 22 * 60) {
      reasons.push("Time outside 06:00–22:00");
    }

    const resolvedRoom =
      entry.room && entry.room.trim()
        ? entry.room.trim()
        : inferRoomFromText(entry.subjectName, entry.sourceText);

    const resolvedSubjectName =
      entry.subjectName?.trim() || entry.subjectCode?.trim() || null;

    if (!resolvedSubjectName) {
      reasons.push("Subject name missing");
      isHardUnclear = true;
    }

    if (typeof entry.confidence === "number" && entry.confidence < 0.6) {
      reasons.push(`Low confidence (${Math.round(entry.confidence * 100)}%)`);
      isHardUnclear = true;
    }

    if (raw.documentType !== "exam_schedule" && entry.kind !== "exam" && !normalizedDay) {
      reasons.push("Day of week missing");
      isHardUnclear = true;
    }

    if (isHardUnclear) {
      hardUnclearCount++;
    }

    entry.dayOfWeek = normalizedDay ?? entry.dayOfWeek;

    const resolvedGroupTag = inferGroupTagFromText(
      entry.groupTag,
      entry.section,
      resolvedSubjectName,
      entry.sourceText
    );

    const inferredSection =
      entry.section && entry.section.trim()
        ? entry.section.trim()
        : resolvedGroupTag
        ? resolvedGroupTag.charAt(0).toUpperCase()
        : null;

    const isCombinedGroup = Boolean(resolvedGroupTag && /[/,&+]/.test(resolvedGroupTag));
    const resolvedKind =
      entry.kind === "class" && resolvedGroupTag ? "lab" : entry.kind;

    const normCodeKey = (entry.subjectCode ?? "").trim().toUpperCase().replace(/\s+/g, "");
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
      Boolean(entry.hasAlternative) || inferredAlt.hasAlternative || mergedAlternatives.length > 0;
    const resolvedAlternativeLabel =
      entry.alternativeLabel?.trim() || inferredAlt.label || (resolvedHasAlternative ? "Alternative option" : null);

    const resolvedBiweekly =
      Boolean(entry.isBiweekly) ||
      (resolvedCreditHours !== null && Math.abs(resolvedCreditHours - 0.75) < 0.01) ||
      /\b(?:odd\s*[/&]\s*even|even\s*[/&]\s*odd|odd\s*week|even\s*week|alt(?:ernate|ernative)?\s*week|bi-?weekly|fortnightly)\b/i.test(
        `${resolvedSubjectName ?? ""} ${entry.sourceText ?? ""} ${resolvedAlternativeLabel ?? ""}`
      );

    return {
      ...entry,
      subjectName: resolvedSubjectName,
      kind: resolvedKind,
      section: inferredSection,
      groupTag: resolvedGroupTag,
      isAmbiguous:
        Boolean(entry.isAmbiguous) ||
        (resolvedKind === "lab" && isCombinedGroup) ||
        resolvedHasAlternative,
      creditHours: resolvedCreditHours,
      isBiweekly: resolvedBiweekly,
      hasAlternative: resolvedHasAlternative,
      alternativeLabel: resolvedAlternativeLabel,
      alternatives: mergedAlternatives,
      room: resolvedRoom,
      startMinutes,
      endMinutes: Math.max(parsedEnd, startMinutes + 20),
      needsReview: reasons.length > 0 || entry.needsReview || resolvedHasAlternative,
      reviewReason: [...new Set(reasons)].join("; ") || (resolvedHasAlternative ? resolvedAlternativeLabel : null),
    };
  });

  // Detect explicit vs ambiguous/shared lab slots & same-section non-lab overlaps
  for (let i = 0; i < validated.length; i++) {
    for (let j = i + 1; j < validated.length; j++) {
      const a = validated[i];
      const b = validated[j];
      const sameSlot =
        (a.dayOfWeek && a.dayOfWeek === b.dayOfWeek) ||
        (a.date && a.date === b.date);
      const sameSection = (a.section ?? "") === (b.section ?? "");
      const overlaps = a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
      if (!sameSlot || !sameSection || !overlaps) continue;

      if (a.kind === "lab" && b.kind === "lab") {
        const aSingle = a.groupTag && !/[/,&+]/.test(a.groupTag);
        const bSingle = b.groupTag && !/[/,&+]/.test(b.groupTag);
        if (aSingle && bSingle && a.groupTag !== b.groupTag) {
          // Separate explicit lab sub-groups (e.g. B1 and B2 in parallel) -> NOT ambiguous, NOT an error!
          continue;
        }
        // Combined/shared lab group at exact same time slot (Rule 3)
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
        const msg = `Shared lab slot (${combinedLabel}) — confirm your sub-group`;
        if (!a.reviewReason?.includes("Shared lab slot")) {
          a.reviewReason = [a.reviewReason, msg].filter(Boolean).join("; ");
        }
        if (!b.reviewReason?.includes("Shared lab slot")) {
          b.reviewReason = [b.reviewReason, msg].filter(Boolean).join("; ");
        }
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
        a.alternativeLabel = a.alternativeLabel || "Alternative course at same slot";
        b.alternativeLabel = b.alternativeLabel || "Alternative course at same slot";
        a.needsReview = true;
        b.needsReview = true;
        const altMsg = "Alternative option at same slot — keep yours";
        if (!a.reviewReason?.includes("Alternative")) {
          a.reviewReason = [a.reviewReason, altMsg].filter(Boolean).join("; ");
        }
        if (!b.reviewReason?.includes("Alternative")) {
          b.reviewReason = [b.reviewReason, altMsg].filter(Boolean).join("; ");
        }
        continue;
      }

      a.needsReview = true;
      b.needsReview = true;
      a.reviewReason = [a.reviewReason, `Overlaps with ${b.subjectName ?? "another class"}`]
        .filter(Boolean)
        .join("; ");
      b.reviewReason = [b.reviewReason, `Overlaps with ${a.subjectName ?? "another class"}`]
        .filter(Boolean)
        .join("; ");
    }
  }

  // Build available_sections & available_groups map
  const groupMap = new Map<string, Set<string>>();
  for (const item of raw.availableGroups ?? []) {
    const sec = item.section?.trim();
    if (!sec) continue;
    if (!groupMap.has(sec)) groupMap.set(sec, new Set());
    for (const g of item.groups ?? []) {
      if (g?.trim()) groupMap.get(sec)!.add(g.trim());
    }
  }
  const sectionSet = new Set<string>(
    (raw.sectionsDetected ?? []).map((s) => s.trim()).filter(Boolean)
  );
  for (const e of validated) {
    if (e.section) sectionSet.add(e.section);
    if (e.groupTag) {
      const tokens = e.groupTag
        .split(/[/,&+]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const secKey = e.section || (tokens[0] ? tokens[0].charAt(0).toUpperCase() : "");
      if (secKey) {
        sectionSet.add(secKey);
        if (!groupMap.has(secKey)) groupMap.set(secKey, new Set());
        for (const tok of tokens) {
          groupMap.get(secKey)!.add(tok);
        }
      }
    }
  }

  const availableSections = Array.from(sectionSet);
  const availableGroups: Record<string, string[]> = {};
  for (const [sec, set] of groupMap.entries()) {
    if (set.size > 0) {
      availableGroups[sec] = Array.from(set).sort();
    }
  }

  // Compute Credit Hours & Alternatives Analysis Summary
  const courseMap = new Map<
    string,
    {
      key: string;
      courseCode: string | null;
      courseTitle: string;
      creditHours: number | null;
      weeklyHours: number;
      sessionsPerWeek: number;
      kind: "class" | "lab" | "exam";
      hasAlternative: boolean;
      alternativeLabel: string | null;
    }
  >();
  const altSummaries: Array<{
    slotId: string;
    day: string | null;
    time: string;
    primaryCourse: string;
    options: string[];
    label: string | null;
  }> = [];

  let totalMinutes = 0;
  let theoryCount = 0;
  let labCount = 0;
  let examCount = 0;

  validated.forEach((e, idx) => {
    const dur = Math.max(0, e.endMinutes - e.startMinutes);
    totalMinutes += dur;
    if (e.kind === "lab") labCount++;
    else if (e.kind === "exam") examCount++;
    else theoryCount++;

    const codeNorm = (e.subjectCode ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    const titleNorm = (e.subjectName ?? "").trim().toLowerCase();
    const courseKey = codeNorm ? `${codeNorm}|${e.kind}` : `${titleNorm}|${e.kind}`;
    const existing = courseMap.get(courseKey);
    if (existing) {
      existing.sessionsPerWeek += 1;
      existing.weeklyHours = Number((existing.weeklyHours + dur / 60).toFixed(2));
      if (existing.creditHours === null && e.creditHours !== null) {
        existing.creditHours = e.creditHours;
      }
      if (e.hasAlternative) {
        existing.hasAlternative = true;
        if (!existing.alternativeLabel && e.alternativeLabel) {
          existing.alternativeLabel = e.alternativeLabel;
        }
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
        hasAlternative: Boolean(e.hasAlternative),
        alternativeLabel: e.alternativeLabel ?? null,
      });
    }

    if (e.hasAlternative || e.alternatives.length > 0) {
      altSummaries.push({
        slotId: `slot_${idx + 1}`,
        day: e.dayOfWeek ? DAY_CODE_FULL_NAME[e.dayOfWeek] ?? e.dayOfWeek : e.date ?? null,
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
      creditNums.length > 0
        ? Number(creditNums.reduce((acc, v) => acc + v, 0).toFixed(2))
        : null,
    totalWeeklyHours: Number((totalMinutes / 60).toFixed(1)),
    theoryCount,
    labCount,
    examCount,
    courses,
    alternatives: altSummaries,
  };

  const slots = validated.map((e, idx) => ({
    slot_id: `slot_${idx + 1}`,
    day: e.dayOfWeek ? DAY_CODE_FULL_NAME[e.dayOfWeek] ?? e.dayOfWeek : e.date ?? null,
    start_time: formatMinutesHHmm(e.startMinutes),
    end_time: formatMinutesHHmm(e.endMinutes),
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
  }));

  const classes = validated.map((e, idx) => ({
    id: `slot_${idx + 1}`,
    day: e.dayOfWeek ? DAY_CODE_FULL_NAME[e.dayOfWeek] ?? e.dayOfWeek : e.date ?? null,
    start_time: formatMinutes12h(e.startMinutes),
    end_time: formatMinutes12h(e.endMinutes),
    course_code: e.subjectCode ?? null,
    course_name: e.subjectName ?? null,
    room: e.room ?? null,
    type: e.kind === "lab" ? "LAB" : e.kind === "exam" ? "EXAM" : "CLASS",
    section: e.section ?? null,
    group: e.groupTag ?? null,
    credit_hour: e.creditHours ?? null,
    is_biweekly: Boolean(e.isBiweekly),
    needs_user_choice: Boolean(e.isAmbiguous),
  }));

  const flaggedCount = validated.filter((e) => e.needsReview).length;
  const unclearRatio = validated.length > 0 ? hardUnclearCount / validated.length : 1;
  const isPhotoUnclear = validated.length === 0 || unclearRatio > 0.6;
  const hasIssuesRequiringVerification =
    validated.length === 0 || unclearRatio > 0.25;

  return {
    entries: validated,
    flaggedCount,
    isPhotoUnclear,
    hasIssuesRequiringVerification,
    availableSections,
    availableGroups,
    routineAnalysis,
    parsedSchedule: {
      sections: availableSections,
      lab_groups: availableGroups,
      classes,
      available_sections: availableSections,
      available_groups: availableGroups,
      routine_analysis: routineAnalysis,
      slots,
    },
  };
}

const analysisCache = new Map<
  string,
  {
    modelUsed: string;
    extracted: RawExtractedRoutine;
    validationReport: ReturnType<typeof validateExtractedRoutine>;
    parsedSchedule: ReturnType<typeof validateExtractedRoutine>["parsedSchedule"];
  }
>();

const modelCooldownUntil = new Map<string, number>();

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
    // Attempt cleanup of trailing commas or minor truncated wrapper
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

async function callGeminiWithFallback(
  ai: GoogleGenAI,
  systemInstruction: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  preferredModel?: string
): Promise<{ modelUsed: string; parsed: RawExtractedRoutine }> {
  let lastError: unknown = null;
  const now = Date.now();

  const orderedModels = preferredModel
    ? [
        preferredModel,
        ...MODEL_FALLBACK_ORDER.filter((m) => m !== preferredModel),
      ]
    : [...MODEL_FALLBACK_ORDER];

  const activeModels = orderedModels.filter(
    (m) => (modelCooldownUntil.get(m) ?? 0) <= now
  );
  const candidates = activeModels.length > 0 ? activeModels : orderedModels;

  for (const modelId of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const config: {
          systemInstruction: string;
          responseMimeType: string;
          responseSchema: typeof ROUTINE_RESPONSE_SCHEMA;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
        } = {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: ROUTINE_RESPONSE_SCHEMA,
        };
        if (modelId === "gemini-4-hydrogen") {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model: modelId,
          contents: { parts },
          config,
        });
        const rawText = response.text ?? "{}";
        const parsed = safeParseRoutineJson(rawText);
        return { modelUsed: modelId, parsed };
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        console.error(`[ClassBell Gemini] model=${modelId} attempt=${attempt + 1}:`, msg.slice(0, 240));

        const isOverloaded =
          msg.includes("503") ||
          msg.includes("unavailable") ||
          msg.includes("high demand") ||
          msg.includes("overloaded") ||
          msg.includes("500");

        if (
          isOverloaded ||
          msg.includes("404") ||
          msg.includes("not found") ||
          msg.includes("daily") ||
          msg.includes("quota")
        ) {
          // Put overloaded/unavailable model on a 60s cooldown so fallback happens immediately
          modelCooldownUntil.set(modelId, Date.now() + 60_000);
          break;
        }

        if ((msg.includes("429") || msg.includes("rate")) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "24mb" }));

  const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      })
    : null;

  app.post("/api/analyze-routine", async (req, res) => {
    try {
      const { images, routineTypeHint = "auto", today, defaultDurationMinutes = 50 } = req.body as {
        images?: Array<{ mimeType: string; base64: string }>;
        routineTypeHint?: "auto" | "weekly" | "exam";
        today?: string;
        defaultDurationMinutes?: number;
      };

      if (!Array.isArray(images) || images.length === 0 || images.length > 4) {
        return res.status(400).json({ errorCode: "INVALID_IMAGES", message: "Please select 1 to 4 routine images." });
      }

      const safeToday =
        typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today)
          ? today
          : new Date().toISOString().slice(0, 10);

      const hash = crypto
        .createHash("sha256")
        .update(JSON.stringify({ images: images.map((i) => `${i.mimeType}:${i.base64}`), routineTypeHint }))
        .digest("hex");

      const cached = analysisCache.get(hash);
      if (cached) {
        return res.json({ ...cached, callsMade: 0, cached: true });
      }

      if (!ai) {
        return res.status(503).json({
          errorCode: "AI_UNAVAILABLE",
          message: "Online AI extraction is not configured right now. You can add classes manually or import a CR routine.",
          fallbackRecommended: true,
        });
      }

      const systemInstruction = VISION_PROMPT_TEMPLATE.replace("{TODAY}", safeToday);
      const imageParts = images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: img.base64,
        },
      }));

      const hintInstruction =
        routineTypeHint !== "auto"
          ? `User indicated this is a ${routineTypeHint === "exam" ? "exam schedule" : "weekly class routine"}. Extract every entry following the schema.`
          : "Extract every class or exam session from the attached routine photo(s) following the schema.";

      // Call 1: Initial extraction
      const firstCall = await callGeminiWithFallback(ai, systemInstruction, [
        ...imageParts,
        { text: hintInstruction },
      ]);
      let extracted = firstCall.parsed;
      let modelUsed = firstCall.modelUsed;
      let validationReport = validateExtractedRoutine(extracted, defaultDurationMinutes);
      let callsMade = 1;

      // Call 2 (max 2 calls): Only run verification pass when entries are missing or >25% need heavy repair
      if (validationReport.hasIssuesRequiringVerification && extracted.entries?.length > 0) {
        try {
          const secondCall = await callGeminiWithFallback(
            ai,
            systemInstruction,
            [
              ...imageParts,
              {
                text:
                  "Compare this extracted JSON cell by cell against the routine image(s). Fix any misread times, room numbers, days, or missed cells, and return the complete corrected JSON matching the schema:\n" +
                  JSON.stringify(extracted),
              },
            ],
            modelUsed
          );
          const verifiedReport = validateExtractedRoutine(secondCall.parsed, defaultDurationMinutes);
          if (verifiedReport.entries.length >= validationReport.entries.length) {
            extracted = secondCall.parsed;
            modelUsed = secondCall.modelUsed;
            validationReport = verifiedReport;
          }
          callsMade = 2;
        } catch {
          // Keep Call 1 result gracefully if verification call fails
        }
      }

      const payload = {
        modelUsed,
        extracted,
        validationReport,
        parsedSchedule: validationReport.parsedSchedule,
      };
      if (validationReport.entries.length > 0 && !validationReport.isPhotoUnclear) {
        analysisCache.set(hash, payload);
      }
      return res.json({ ...payload, callsMade, cached: false });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[ClassBell /api/analyze-routine ERROR]:", msg);
      const isQuota = msg.toLowerCase().includes("429") || msg.toLowerCase().includes("quota");
      return res.status(isQuota ? 429 : 502).json({
        errorCode: isQuota ? "RATE_LIMITED" : "ANALYSIS_FAILED",
        message: isQuota
          ? "Too many routine scans right now. Please wait a few seconds and tap Try again, or enter classes manually."
          : "Routine reader service is temporarily busy. Please try again or enter classes manually.",
        fallbackRecommended: true,
      });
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

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ClassBell server running on http://localhost:${PORT}`);
  });
}

startServer();
