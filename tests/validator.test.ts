import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  diffExtractionCalls,
  expandDayCodes,
  parseTimeMinutes,
  validateExtractedRoutine,
  type RawExtractedRoutine,
} from "../shared/routineValidator";

const vectorsPath = path.resolve(process.cwd(), "tests/fixtures/shared-vectors.json");
const vectors = JSON.parse(fs.readFileSync(vectorsPath, "utf8")) as {
  timeVectors: Array<{ label: string; input: string; expectedMinutes: number }>;
  dayVectors: Array<{ label: string; input: string; expectedDays: string[] }>;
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

  it("flags amber rules: end<=start, duplicate course same day, room outlier, gap day, code-only", () => {
    const report = validateExtractedRoutine({
      documentType: "weekly_class_routine",
      entries: [
        {
          kind: "class",
          dayOfWeek: "SUN",
          startTime: "10:00",
          endTime: "09:00", // end <= start
          subjectCode: "CSE 101",
          subjectName: "CSE 101", // code with no descriptive name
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
          room: "Auditorium", // room format outlier compared to numeric rooms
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
    expect(report.entries[0].reviewReason).toContain("Course code only");
    expect(report.entries[1].reviewReason).toContain("Appears twice on same day");
    expect(report.entries[1].reviewReason).toContain("Room format unusual");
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
    expect(merged[0].fieldDisagreements).toEqual(
      expect.arrayContaining([
        { field: "startTime", read1: "10:00 AM", read2: "11:00 AM" },
        { field: "room", read1: "7A01", read2: "7A04" },
      ])
    );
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
});


