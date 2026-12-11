import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  diffExtractionCalls,
  expandDayCodes,
  normalizedValuesEqual,
  parseTimeMinutes,
  validateExtractedRoutine,
  type RawExtractedRoutine,
} from "../shared/routineValidator";

const vectorsPath = path.resolve(process.cwd(), "tests/fixtures/shared-vectors.json");
const vectors = JSON.parse(fs.readFileSync(vectorsPath, "utf8")) as {
  timeVectors: Array<{ label: string; input: string; expectedMinutes: number }>;
  dayVectors: Array<{ label: string; input: string; expectedDays: string[] }>;
  normalizationVectors: Array<{
    field: "dayOfWeek" | "date" | "startTime" | "endTime" | "room" | "subjectCode" | "section" | "groupTag" | "rollRange";
    left: string;
    right: string;
    equal: boolean;
  }>;
  routineVectors: Array<{
    name: string;
    routine: RawExtractedRoutine;
    expect: Record<string, unknown>;
  }>;
};

describe("Shared time parsing vectors", () => {
  for (const tv of vectors.timeVectors) {
    it(`parses ${tv.label} ("${tv.input}") -> ${tv.expectedMinutes}m`, () => {
      expect(parseTimeMinutes(tv.input)).toBe(tv.expectedMinutes);
    });
  }
});

describe("Shared day-code expansion vectors", () => {
  for (const dv of vectors.dayVectors) {
    it(`expands ${dv.label} ("${dv.input}") -> [${dv.expectedDays.join(", ")}]`, () => {
      expect(expandDayCodes(dv.input)).toEqual(dv.expectedDays);
    });
  }

  it("never expands letters inside free text or course titles", () => {
    expect(expandDayCodes("Monday Lab")).toEqual(["MON"]);
    expect(expandDayCodes("MAT 2101")).toEqual([]);
    expect(expandDayCodes("Software Engineering")).toEqual([]);
  });
});

describe("Shared normalized-diff vectors", () => {
  for (const vector of vectors.normalizationVectors) {
    it(`normalizes ${vector.field}: "${vector.left}" vs "${vector.right}"`, () => {
      expect(normalizedValuesEqual(vector.field, vector.left, vector.right)).toBe(vector.equal);
    });
  }
});

describe("Shared routine validator vectors", () => {
  for (const rv of vectors.routineVectors) {
    it(`validates ${rv.name}`, () => {
      const report = validateExtractedRoutine(rv.routine, 50);
      const exp = rv.expect;

      if (typeof exp.entryCount === "number") {
        expect(report.entries.length).toBe(exp.entryCount);
      }
      if (typeof exp.blockingCount === "number") {
        expect(report.blockingCount).toBe(exp.blockingCount);
      }
      if (typeof exp.flaggedCount === "number") {
        expect(report.flaggedCount).toBe(exp.flaggedCount);
      }
      if (Array.isArray(exp.workingDays)) {
        expect(report.workingDaysDetected).toEqual(exp.workingDays);
      }
      if (typeof exp.firstStartMinutes === "number") {
        expect(report.entries[0].startMinutes).toBe(exp.firstStartMinutes);
      }
      if (typeof exp.firstEndMinutes === "number") {
        expect(report.entries[0].endMinutes).toBe(exp.firstEndMinutes);
      }
      if (typeof exp.secondStartMinutes === "number") {
        expect(report.entries[1].startMinutes).toBe(exp.secondStartMinutes);
      }
      if (typeof exp.secondEndMinutes === "number") {
        expect(report.entries[1].endMinutes).toBe(exp.secondEndMinutes);
      }
      if (typeof exp.firstTimeMissing === "boolean") {
        expect(report.entries[0].timeMissing).toBe(exp.firstTimeMissing);
      }
      if (typeof exp.firstIsBiweekly === "boolean") {
        expect(report.entries[0].isBiweekly).toBe(exp.firstIsBiweekly);
      }
      if (typeof exp.secondIsBiweekly === "boolean") {
        expect(report.entries[1].isBiweekly).toBe(exp.secondIsBiweekly);
      }
      if (typeof exp.thirdHasAlternative === "boolean") {
        expect(report.entries[2].hasAlternative).toBe(exp.thirdHasAlternative);
      }
      if (typeof exp.firstDayOfWeek === "string") {
        expect(report.entries[0].dayOfWeek).toBe(exp.firstDayOfWeek);
      }
      if (Array.isArray(exp.sections)) {
        expect(report.availableSections).toEqual(exp.sections);
      }
    });
  }

  it("flags amber rules without escalating harmless room labels or code-only titles", () => {
    const report = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [
        {
          kind: "class",
          dayOfWeek: "SUN",
          startTime: "10:00",
          endTime: "09:00", // end <= start
          subjectCode: "CSE 101",
          subjectName: "CSE 101",
          room: "301",
          confidence: 0.95,
          needsReview: false,
        },
        {
          kind: "class",
          dayOfWeek: "SUN",
          startTime: "11:00",
          endTime: "12:00",
          subjectCode: "CSE 101",
          subjectName: "CSE 101", // same course twice on same day
          room: "Auditorium",
          confidence: 0.95,
          needsReview: false,
        },
        {
          kind: "class",
          dayOfWeek: "TUE", // Monday is 0-class gap day between SUN and TUE
          startTime: "09:00",
          endTime: "10:00",
          subjectName: "Physics",
          room: "302",
          confidence: 0.95,
          needsReview: false,
        },
        {
          kind: "class",
          dayOfWeek: "WED",
          startTime: "09:00",
          endTime: "10:00",
          subjectName: "Chemistry",
          room: "303",
          confidence: 0.95,
          needsReview: false,
        },
      ],
    });

    expect(report.flaggedCount).toBeGreaterThanOrEqual(2);
    expect(report.entries[0].reviewReason).toContain("Start time is not before end time");
    expect(report.entries[1].reviewReason).toContain("Appears twice on same day");
    expect(report.entries[1].reviewTier).toBe("amber");
    expect(report.entries[1].room).toBe("Auditorium");
    expect(report.warnings.some((w) => w.includes("Gap day detected: Monday"))).toBe(true);
  });

  it("allows missing room/teacher without blocking activation", () => {
    const report = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [
        {
          kind: "class",
          dayOfWeek: "SAT",
          startTime: "09:00",
          endTime: "10:00",
          subjectName: "General Science",
          room: null,
          teacher: null,
          confidence: 0.95,
          needsReview: false,
        },
      ],
    });

    expect(report.blockingCount).toBe(0);
    expect(report.isPhotoUnclear).toBe(false);
  });

  it("keeps harmless labels informational and reserves amber/red for actionable review", () => {
    const report = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [
        {
          kind: "class",
          dayOfWeek: "SUN",
          startTime: "09:00",
          endTime: "10:00",
          subjectName: "Physics",
          room: "Physics Lab",
          sourceText: "Physics Lab",
          confidence: 0.95,
        },
        {
          kind: "class",
          dayOfWeek: "MON",
          startTime: "10:00",
          endTime: "11:00",
          subjectName: "Chemistry",
          room: "Gallery 1",
          sourceText: "Gallery 1",
          confidence: 0.84,
        },
        {
          kind: "class",
          startTime: "11:00",
          endTime: "12:00",
          subjectName: "Biology",
          confidence: 0.95,
        },
      ],
    });

    expect(report.entries.map((entry) => entry.reviewTier)).toEqual(["info", "amber", "red"]);
    expect(report.flaggedCount).toBe(2);
    expect(report.blockingCount).toBe(1);
    expect(report.entries[0].needsReview).toBe(false);
    expect(report.entries[1].isBlocking).toBe(false);
    expect(report.entries[2].isBlocking).toBe(true);
  });

  it("diffs Call 1 vs Call 2 per field and preserves both candidates when they disagree", () => {
    const call1 = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [
        {
          kind: "class",
          dayOfWeek: "MON",
          startTime: "10:00 AM",
          endTime: "11:00 AM",
          subjectCode: "CSE 2201",
          subjectName: "Algorithms",
          room: "7A01",
          sourceText: "CSE 2201 10:00 7A01",
          confidence: 0.82,
          needsReview: false,
        },
      ],
    });

    const call2 = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [
        {
          kind: "class",
          dayOfWeek: "MON",
          startTime: "11:00 AM",
          endTime: "12:00 PM",
          subjectCode: "CSE 2201",
          subjectName: "Algorithms",
          room: "7A04",
          sourceText: "CSE 2201 10:00 7A01",
          confidence: 0.88,
          needsReview: false,
        },
      ],
    });

    const merged = diffExtractionCalls(call1.entries, call2.entries);
    expect(merged[0].needsConfirmation).toBe(true);
    expect(merged[0].reviewTier).toBe("amber");
    expect(merged[0].fieldDisagreements).toEqual(
      expect.arrayContaining([
        { field: "startTime", read1: "10:00 AM", read2: "11:00 AM" },
        { field: "room", read1: "7A01", read2: "7A04" },
      ])
    );
  });

  it("does not flag equivalent normalized dates, times, rooms, codes, sections, groups, or rolls", () => {
    const makeEntry = (overrides: Partial<RawExtractedRoutine["entries"][number]>) =>
      validateExtractedRoutine({
        documentType: "seat_plan",
        entries: [
          {
            kind: "exam",
            dayOfWeek: "TUE",
            date: "2026-12-15",
            startTime: "16:00",
            endTime: "17:00",
            subjectCode: "CSE 3202",
            subjectName: "Database Systems",
            room: "R-501",
            section: "A",
            groupTag: "A1/B1",
            rollRange: "200101-200160",
            sourceText: "CSE 3202 Tue 16:00",
            confidence: 0.95,
            ...overrides,
          },
        ],
      }).entries;

    const call1 = makeEntry({});
    const call2 = makeEntry({
      dayOfWeek: "মঙ্গলবার",
      date: "১৫ ডিসেম্বর ২০২৬",
      startTime: "04:00 PM",
      endTime: "5:00 PM",
      subjectCode: "CSE3202",
      room: "r ৫০১",
      section: "a",
      groupTag: "a1 / b1",
      rollRange: "২০০১০১ – ২০০১৬০",
    });

    const result = diffExtractionCalls(call1, call2);
    expect(result).toHaveLength(1);
    expect(result[0].needsConfirmation).not.toBe(true);
    expect(result[0].reviewTier).toBe("info");
    expect(result[0].fieldDisagreements).toEqual([]);
  });

  it("supports new schema fields: legends.periodMap, documentIssues, break filtering, alternativeGroup, weekParity, exam_routine, not_a_routine, verdict & missedEntries", () => {
    const notRoutine = validateExtractedRoutine({
      documentType: "not_a_routine",
      documentIssues: ["Menu card, not an academic routine"],
      entries: [],
    });
    expect(notRoutine.isPhotoUnclear).toBe(true);
    expect(notRoutine.warnings).toContain("Menu card, not an academic routine");

    const parsed = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      institutionType: "college_hsc",
      layout: "matrix_days_rows",
      perspective: "student",
      documentIssues: ["University day codes confirmed by header legend"],
      legends: {
        timeSlots: ["09:00-09:50", "13:00-13:30", "02:00-03:00"],
        dayCodesUsed: true,
        periodMap: [{ periodNumber: 1, startTime: "09:00", endTime: "09:50" }],
      },
      entries: [
        {
          kind: "lecture",
          dayOfWeek: "S",
          periodNumber: 1,
          subjectCode: "PHY 101",
          subjectName: "Physics",
          groupLabel: "Class 11 Science",
          confidence: 0.95,
        },
        {
          kind: "break",
          dayOfWeek: "SUN",
          startTime: "13:00",
          endTime: "13:30",
          subjectName: "Tiffin Break",
          confidence: 0.95,
        },
        {
          kind: "lab",
          dayOfWeek: "SUN",
          startTime: "2:00",
          endTime: "4:00",
          subjectCode: "CSE 4101",
          subjectName: "AI Lab",
          groupLabel: "B1/B2",
          weekParity: "odd",
          alternativeGroup: "opt-1",
          confidence: 0.9,
        },
        {
          kind: "tutorial",
          dayOfWeek: "SUN",
          startTime: "2:00",
          endTime: "4:00",
          subjectCode: "CSE 4103",
          subjectName: "Graphics Lab",
          alternativeGroup: "opt-1",
          confidence: 0.9,
        },
      ],
    });

    // Break advances PM sequence and is excluded from scheduled classes
    expect(parsed.entries).toHaveLength(3);
    expect(parsed.entries[0].kind).toBe("class");
    expect(parsed.entries[0].startMinutes).toBe(9 * 60);
    expect(parsed.entries[1].isBiweekly).toBe(true);
    expect(parsed.entries[1].hasAlternative).toBe(true);
    expect(parsed.entries[1].alternatives).toContain("CSE 4103 (Graphics Lab)");
    expect(parsed.warnings).toContain("University day codes confirmed by header legend");

    const call2Diff = diffExtractionCalls(
      parsed.entries,
      parsed.entries.map((e, i) => (i === 0 ? { ...e, verdict: "uncertain" } : e)),
      [
        {
          kind: "exam",
          dayOfWeek: "THU",
          startTime: "10:00",
          endTime: "12:00",
          subjectName: "Quiz 1",
          reason: "Found in bottom row",
        },
      ]
    );
    expect(call2Diff[0].needsConfirmation).toBe(true);
    expect(call2Diff.some((e) => e.subjectName === "Quiz 1" && e.needsConfirmation)).toBe(true);
  });

  it("ensures EXTRACTION_PROMPT and VERIFICATION_PROMPT only reference properties that exist in ROUTINE_RESPONSE_SCHEMA_DEF", async () => {
    const {
      EXTRACTION_PROMPT,
      VERIFICATION_PROMPT,
      ROUTINE_RESPONSE_SCHEMA_DEF,
    } = await import("../shared/routine-config");

    const keys = new Set<string>();
    const enums = new Set<string>();
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const obj = node as Record<string, unknown>;
      if (Array.isArray(obj.enum)) {
        for (const v of obj.enum) enums.add(String(v));
      }
      if (obj.properties && typeof obj.properties === "object") {
        for (const [k, v] of Object.entries(obj.properties as Record<string, unknown>)) {
          keys.add(k);
          walk(v);
        }
      }
      if (obj.items) walk(obj.items);
    };
    walk(ROUTINE_RESPONSE_SCHEMA_DEF);

    for (const prompt of [EXTRACTION_PROMPT, VERIFICATION_PROMPT]) {
      const snakeTokens = prompt.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) ?? [];
      for (const tok of snakeTokens) {
        expect(tok === "box_2d" || enums.has(tok), `Unexpected snake_case token in prompt: ${tok}`).toBe(true);
      }
      const camelTokens = prompt.match(/\b[a-z][a-zA-Z0-9]*[A-Z][a-zA-Z0-9]*\b/g) ?? [];
      for (const tok of camelTokens) {
        expect(keys.has(tok), `Prompt mentions camelCase property missing from schema: ${tok}`).toBe(true);
      }
    }
    expect(EXTRACTION_PROMPT).not.toContain("Fields to ensure exist in the schema");
  });

  it("triggers Call 2 only for flagged, exam/seat-plan, or low-confidence entries — NOT >= 15 clear entries", () => {
    const days = ["SAT", "SUN", "MON", "TUE", "WED", "THU"];
    const slots = [
      ["08:00", "08:50"],
      ["09:00", "09:50"],
      ["10:00", "10:50"],
    ];
    const clearEntries = Array.from({ length: 16 }, (_, idx) => {
      const [startTime, endTime] = slots[idx % slots.length];
      return {
        kind: "class" as const,
        dayOfWeek: days[Math.floor(idx / slots.length)],
        startTime,
        endTime,
        subjectName: `Course ${idx + 1}`,
        room: `Room ${100 + idx}`,
        confidence: 0.95,
      };
    });

    const denseClearReport = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: clearEntries,
    });
    expect(denseClearReport.entries).toHaveLength(16);
    expect(denseClearReport.flaggedCount).toBe(0);
    expect(denseClearReport.hasIssuesRequiringVerification).toBe(false);

    const lowConfReport = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [{ ...clearEntries[0], confidence: 0.8 }],
    });
    expect(lowConfReport.hasIssuesRequiringVerification).toBe(true);

    const examReport = validateExtractedRoutine({
      documentType: "exam_routine",
      entries: [{ kind: "exam", date: "2026-12-20", startTime: "09:00", endTime: "12:00", subjectName: "CSE 101", confidence: 0.98 }],
    });
    expect(examReport.hasIssuesRequiringVerification).toBe(true);
  });
});
