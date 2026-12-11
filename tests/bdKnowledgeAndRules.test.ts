import { describe, expect, it } from "vitest";
import {
  BD_CORE_KNOWLEDGE,
  BD_TYPE_MODULES,
  composeExtractionPrompt,
  estimatePromptTokens,
  normalizeScanHints,
  selectKnowledgeModuleIds,
  type InstitutionHintType,
} from "../shared/bd-knowledge";
import {
  buildRoutineCacheKey,
  computeHintsHash,
  computeSpecCacheVersion,
} from "../shared/cacheKey";
import { EXTRACTION_PROMPT, MODEL_CONFIG, ROUTINE_RESPONSE_SCHEMA_DEF, VERIFICATION_PROMPT } from "../shared/routine-config";
import {
  computeWeekdayFromIsoDate,
  detectPrintedSubjectCode,
  isNonGregorianDateText,
  looksLikeTeacherInitialsOnly,
  validateExtractedRoutine,
} from "../shared/routineValidator";

describe("Modular Bangladesh knowledge & prompt composition", () => {
  it("always includes CORE and selects only the relevant institution module(s)", () => {
    const promptSchool = composeExtractionPrompt(EXTRACTION_PROMPT, {
      today: "2026-05-10",
      hints: {
        institutionType: "school",
        classOrSemester: "Class 10",
        section: "A",
        group: "বিজ্ঞান",
        shift: "প্রভাতি",
      },
      routineTypeHint: "weekly",
    });

    expect(promptSchool).toContain("BANGLADESH CORE RULES:");
    expect(promptSchool).toContain("MODULE [SCHOOL]:");
    expect(promptSchool).not.toContain("MODULE [MADRASA]:");
    expect(promptSchool).not.toContain("MODULE [MEDICAL_DENTAL]:");
    expect(promptSchool).toContain("USER CONTEXT HINTS");
    expect(promptSchool).toContain("Class 10");
    expect(promptSchool).toContain("বিজ্ঞান");
    expect(promptSchool).toContain("2026-05-10");
  });

  it("adds board_exam module automatically when routineTypeHint is exam", () => {
    const mods = selectKnowledgeModuleIds({ institutionType: "college_hsc" }, "exam");
    expect(mods).toEqual(["college_hsc", "board_exam"]);

    const modsNoInst = selectKnowledgeModuleIds(null, "exam");
    expect(modsNoInst).toEqual(["board_exam"]);

    const modsAuto = selectKnowledgeModuleIds(null, "auto");
    expect(modsAuto).toEqual([]);
  });

  it("keeps every institution module defined and concise for free-tier token budgets", () => {
    const types: InstitutionHintType[] = [
      "school",
      "college_hsc",
      "nu_college",
      "madrasa",
      "polytechnic",
      "university",
      "medical_dental",
      "coaching",
      "english_medium",
    ];
    expect(estimatePromptTokens(BD_CORE_KNOWLEDGE).estimatedTokens).toBeLessThan(650);
    for (const t of types) {
      expect(BD_TYPE_MODULES[t]).toBeTruthy();
      expect(estimatePromptTokens(BD_TYPE_MODULES[t]).estimatedTokens).toBeLessThan(200);
    }
    expect(estimatePromptTokens(BD_TYPE_MODULES.board_exam).estimatedTokens).toBeLessThan(200);
  });

  it("normalizes empty hints to null", () => {
    expect(normalizeScanHints({})).toBeNull();
    expect(normalizeScanHints({ section: "   ", group: "" })).toBeNull();
    expect(normalizeScanHints({ institutionType: "madrasa", section: " ক " })).toEqual({
      institutionType: "madrasa",
      section: "ক",
    });
  });
});

describe("Hint-aware & knowledge-aware cache keys", () => {
  it("produces different cache keys when hints differ and identical keys when hints match", async () => {
    const ver = await computeSpecCacheVersion({
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      schema: ROUTINE_RESPONSE_SCHEMA_DEF,
      models: [MODEL_CONFIG.roles.call1, MODEL_CONFIG.roles.call2],
      knowledgeModules: { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES },
    });

    const h1 = await computeHintsHash({ institutionType: "school", section: "A" }, "weekly");
    const h2 = await computeHintsHash({ institutionType: "school", section: "B" }, "weekly");
    const h1Again = await computeHintsHash({ section: " a ", institutionType: "school" }, "weekly");
    const hEmpty = await computeHintsHash(null, "auto");

    expect(h1).not.toBe(h2);
    expect(h1).toBe(h1Again);
    expect(hEmpty).toBe("");

    const key1 = buildRoutineCacheKey(ver, "abc123", h1);
    const key2 = buildRoutineCacheKey(ver, "abc123", h2);
    const keyEmpty = buildRoutineCacheKey(ver, "abc123", hEmpty);

    expect(key1).not.toBe(key2);
    expect(key1).toBe(`rc:${ver}:abc123:${h1}`);
    expect(keyEmpty).toBe(`rc:${ver}:abc123`);
  });

  it("invalidates CACHE_VERSION when a BD knowledge module changes", async () => {
    const v1 = await computeSpecCacheVersion({
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      schema: ROUTINE_RESPONSE_SCHEMA_DEF,
      models: [MODEL_CONFIG.roles.call1],
      knowledgeModules: { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES },
    });
    const v2 = await computeSpecCacheVersion({
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      schema: ROUTINE_RESPONSE_SCHEMA_DEF,
      models: [MODEL_CONFIG.roles.call1],
      knowledgeModules: { core: `${BD_CORE_KNOWLEDGE}\n- Extra rule`, modules: BD_TYPE_MODULES },
    });
    expect(v1).not.toBe(v2);
  });
});

describe("Deterministic validator rules (PART C)", () => {
  it("Rule 1: flags weekday–date mismatch as red blocking and accepts consistent weekday–date", () => {
    // 2026-06-14 is Sunday (SUN)
    expect(computeWeekdayFromIsoDate("2026-06-14")).toBe("SUN");

    const mismatch = validateExtractedRoutine(
      {
        documentType: "exam_routine",
        entries: [
          {
            kind: "exam",
            dayOfWeek: "MON",
            date: "2026-06-14",
            startTime: "10:00",
            endTime: "13:00",
            subjectName: "Physics 1st Paper",
            subjectCode: "174",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );
    expect(mismatch.blockingCount).toBe(1);
    expect(mismatch.entries[0].isBlocking).toBe(true);
    expect(mismatch.entries[0].reviewTier).toBe("red");
    const mismatchFlag = mismatch.entries[0].flags.find((f) => f.code === "WEEKDAY_DATE_MISMATCH");
    expect(mismatchFlag?.severity).toBe("red");
    expect(mismatchFlag?.reasonEn).toContain("Sunday");
    expect(mismatchFlag?.reasonBn).toContain("রবিবার");

    const consistent = validateExtractedRoutine(
      {
        documentType: "exam_routine",
        entries: [
          {
            kind: "exam",
            dayOfWeek: "SUN",
            date: "2026-06-14",
            startTime: "10:00",
            endTime: "13:00",
            subjectName: "Physics 1st Paper",
            subjectCode: "174",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );
    expect(consistent.blockingCount).toBe(0);
    expect(consistent.flaggedCount).toBe(0);
  });

  it("Rule 1b: flags Bangla/Hijri date without Gregorian date as red blocking", () => {
    expect(isNonGregorianDateText("১৫ বৈশাখ ১৪৩৩")).toBe(true);
    expect(isNonGregorianDateText("10 Ramadan 1447")).toBe(true);
    expect(isNonGregorianDateText("2026-05-10")).toBe(false);

    const report = validateExtractedRoutine(
      {
        documentType: "exam_routine",
        entries: [
          {
            kind: "exam",
            dayOfWeek: "SUN",
            date: null,
            rawDateText: "১২ রমজান ১৪৪৭",
            startTime: "09:00",
            endTime: "12:00",
            subjectName: "Quran Majid",
            confidence: 0.92,
          },
        ],
      },
      50,
      { todayIso: "2026-02-01" }
    );

    expect(report.blockingCount).toBe(1);
    const flag = report.entries[0].flags.find((f) => f.code === "NON_GREGORIAN_DATE");
    expect(flag?.severity).toBe("red");
    expect(flag?.reasonBn).toContain("বঙ্গাব্দ/হিজরি");
  });

  it("Rule 2: flags times outside 06:00–22:00 and durations < 20m or > 4h as amber", () => {
    const report = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "05:15 AM",
            endTime: "06:00 AM",
            subjectName: "Too Early Class",
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "MON",
            startTime: "10:00",
            endTime: "10:10",
            subjectName: "Too Short Class",
            confidence: 0.95,
          },
          {
            kind: "lab",
            dayOfWeek: "TUE",
            startTime: "09:00",
            endTime: "13:30",
            subjectName: "Too Long Lab",
            confidence: 0.95,
          },
          {
            kind: "lab",
            dayOfWeek: "WED",
            startTime: "09:00",
            endTime: "12:00",
            subjectName: "Valid 3h Lab",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );

    expect(report.entries[0].flags.some((f) => f.code === "TIME_OUT_OF_BOUNDS" && f.severity === "amber")).toBe(true);
    expect(report.entries[1].flags.some((f) => f.code === "DURATION_OUT_OF_BOUNDS" && f.severity === "amber")).toBe(true);
    expect(report.entries[2].flags.some((f) => f.code === "DURATION_OUT_OF_BOUNDS" && f.severity === "amber")).toBe(true);
    expect(report.entries[3].needsReview).toBe(false);
    expect(report.blockingCount).toBe(0);
  });

  it("Rule 3: flags end-before-start as amber with suggestedEndMinutes if +12h PM fix is valid, otherwise red blocking", () => {
    const report = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            // Explicit AM on end makes parsedEnd=150 (02:30 AM) < start=780 (13:00), but +12h -> 870 (14:30), duration=90m -> amber PM fix
            startTime: "13:00",
            endTime: "02:30 AM",
            subjectName: "Afternoon Physics",
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "MON",
            // 10:00 -> 09:00: +12h -> 21:00 = 11h duration (> 4h), so cannot auto-fix -> red blocking
            startTime: "10:00",
            endTime: "09:00",
            subjectName: "Impossible Reverse Time",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );

    const fixEntry = report.entries[0];
    expect(fixEntry.isBlocking).toBe(false);
    expect(fixEntry.needsReview).toBe(true);
    expect(fixEntry.reviewTier).toBe("amber");
    const pmFlag = fixEntry.flags.find((f) => f.code === "END_BEFORE_START_PM_FIX");
    expect(pmFlag?.suggestedEndMinutes).toBe(14 * 60 + 30);
    expect(pmFlag?.reasonBn).toContain("02:30 PM");

    const badEntry = report.entries[1];
    expect(badEntry.isBlocking).toBe(true);
    expect(badEntry.reviewTier).toBe("red");
    expect(badEntry.flags.some((f) => f.code === "END_BEFORE_START" && f.severity === "red")).toBe(true);
  });

  it("Rule 4: flags same section/shift/stream overlaps as amber while ignoring distinct shifts, streams, or lab sub-groups", () => {
    const report = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          // Same section + shift + stream overlap -> amber
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "09:00",
            endTime: "10:00",
            subjectName: "Chemistry",
            section: "A",
            shift: "Morning",
            stream: "Science",
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "09:30",
            endTime: "10:30",
            subjectName: "Biology",
            section: "A",
            shift: "Morning",
            stream: "Science",
            confidence: 0.95,
          },
          // Different stream (Humanities) at same slot -> NOT flagged
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "09:00",
            endTime: "10:00",
            subjectName: "History",
            section: "A",
            shift: "Morning",
            stream: "Humanities",
            confidence: 0.95,
          },
          // Different single lab sub-groups A1 vs A2 -> NOT flagged
          {
            kind: "lab",
            dayOfWeek: "MON",
            startTime: "10:00",
            endTime: "12:00",
            subjectName: "Physics Lab",
            section: "A",
            groupTag: "A1",
            confidence: 0.95,
          },
          {
            kind: "lab",
            dayOfWeek: "MON",
            startTime: "10:00",
            endTime: "12:00",
            subjectName: "Chemistry Lab",
            section: "A",
            groupTag: "A2",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );

    expect(report.entries[0].flags.some((f) => f.code === "OVERLAP")).toBe(true);
    expect(report.entries[1].flags.some((f) => f.code === "OVERLAP")).toBe(true);
    expect(report.entries[2].needsReview).toBe(false);
    expect(report.entries[3].needsReview).toBe(false);
    expect(report.entries[4].needsReview).toBe(false);
  });

  it("Rule 5: flags past exam dates as amber and leaves future exam dates clean", () => {
    const report = validateExtractedRoutine(
      {
        documentType: "exam_routine",
        entries: [
          {
            kind: "exam",
            dayOfWeek: "SUN",
            date: "2026-04-05",
            startTime: "10:00",
            endTime: "13:00",
            subjectName: "Past Exam",
            subjectCode: "101",
            confidence: 0.95,
          },
          {
            kind: "exam",
            dayOfWeek: "SUN",
            date: "2026-06-14",
            startTime: "10:00",
            endTime: "13:00",
            subjectName: "Future Exam",
            subjectCode: "102",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-10" }
    );

    expect(report.entries[0].flags.some((f) => f.code === "EXAM_DATE_IN_PAST" && f.severity === "amber")).toBe(true);
    expect(report.entries[1].needsReview).toBe(false);
  });

  it("Rule 6: flags missing printed subject code and teacher-initials-only subject names as amber without false-flagging ICT/BGS", () => {
    expect(detectPrintedSubjectCode("CSE 2101 Data Structures R-302")).toBe("CSE 2101");
    expect(detectPrintedSubjectCode("পদার্থবিজ্ঞান (১৭৪) কক্ষ-২০১")).toBe("174");
    expect(looksLikeTeacherInitialsOnly("MR")).toBe(true);
    expect(looksLikeTeacherInitialsOnly("Dr. K.H.")).toBe(true);
    expect(looksLikeTeacherInitialsOnly("ICT")).toBe(false);
    expect(looksLikeTeacherInitialsOnly("BGS")).toBe(false);

    const report = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "09:00",
            endTime: "10:00",
            subjectName: "Data Structures",
            subjectCode: null,
            sourceText: "CSE 2101 Data Structures R-302",
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "MON",
            startTime: "09:00",
            endTime: "10:00",
            subjectName: "MR",
            subjectCode: null,
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "TUE",
            startTime: "09:00",
            endTime: "10:00",
            subjectName: "ICT",
            subjectCode: "275",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );

    expect(report.entries[0].flags.some((f) => f.code === "MISSING_SUBJECT_CODE" && f.severity === "amber")).toBe(true);
    expect(report.entries[1].flags.some((f) => f.code === "SUBJECT_LOOKS_LIKE_TEACHER_INITIALS" && f.severity === "amber")).toBe(true);
    expect(report.entries[2].needsReview).toBe(false);
  });

  it("Rule 7: flags periodNumber missing from periodLegend as red blocking, and resolves valid periodLegend", () => {
    const report = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        periodLegend: [{ periodNumber: 1, startTime: "08:00", endTime: "08:45" }],
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            periodNumber: 1,
            startTime: null,
            endTime: null,
            subjectName: "Bangla",
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "SUN",
            periodNumber: 5,
            startTime: null,
            endTime: null,
            subjectName: "English",
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );

    expect(report.entries[0].isBlocking).toBe(false);
    expect(report.entries[0].startMinutes).toBe(8 * 60);
    expect(report.entries[0].endMinutes).toBe(8 * 60 + 45);

    expect(report.entries[1].isBlocking).toBe(true);
    expect(report.entries[1].flags.some((f) => f.code === "PERIOD_LEGEND_MISSING" && f.severity === "red")).toBe(true);
  });

  it("Rule 8: emits bilingual bn/en reasons for every red/amber flag and info-only flags for Friday & ditto entries", () => {
    const report = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "FRI",
            startTime: "09:00",
            endTime: "10:00",
            subjectName: "Hadith Sharif",
            isDittoNormalized: true,
            confidence: 0.95,
          },
        ],
      },
      50,
      { todayIso: "2026-05-01" }
    );

    expect(report.entries[0].needsReview).toBe(false);
    expect(report.entries[0].isBlocking).toBe(false);
    expect(report.entries[0].flags.some((f) => f.code === "FRIDAY_ENTRY" && f.severity === "info")).toBe(true);
    expect(report.entries[0].flags.some((f) => f.code === "DITTO_NORMALIZED" && f.severity === "info")).toBe(true);
    for (const flag of report.entries[0].flags) {
      expect(flag.reasonEn.trim().length).toBeGreaterThan(0);
      expect(flag.reasonBn.trim().length).toBeGreaterThan(0);
    }
  });
});
