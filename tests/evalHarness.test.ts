import { describe, expect, it } from "vitest";
import {
  aggregateEvalReport,
  compareEvalReports,
  formatEvalComparison,
  scoreCase,
  stripStudentPiiFromEvalCase,
  type EvalExpectedCase,
} from "../eval/scorer";
import { validateExtractedRoutine } from "../shared/routineValidator";

describe("Evaluation harness scorer & SILENT ERROR RATE", () => {
  const sampleExpected: EvalExpectedCase = {
    caseId: "school/dhaka-class10",
    institutionType: "school",
    entries: [
      {
        kind: "class",
        dayOfWeek: "SUN",
        startTime: "08:00",
        endTime: "08:45",
        subjectName: "Bangla 1st Paper",
        subjectCode: "101",
        room: "201",
        section: "A",
      },
      {
        kind: "class",
        dayOfWeek: "SUN",
        startTime: "08:45",
        endTime: "09:30",
        subjectName: "Physics",
        subjectCode: "136",
        room: "201",
        section: "A",
      },
    ],
  };

  it("reports 100% accuracy and 0% SILENT ERROR RATE on a clean matching extraction", () => {
    const validated = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:00",
            endTime: "08:45",
            subjectName: "Bangla 1st Paper",
            subjectCode: "101",
            room: "Room 201",
            section: "Sec A",
            confidence: 0.96,
          },
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:45",
            endTime: "09:30",
            subjectName: "Physics",
            subjectCode: "136",
            room: "201",
            section: "A",
            confidence: 0.96,
          },
        ],
      },
      45,
      { todayIso: "2026-05-01" }
    );

    const res = scoreCase(sampleExpected, validated.entries);
    expect(res.entryRecall).toBe(1);
    expect(res.entryPrecision).toBe(1);
    expect(res.totalWrongFields).toBe(0);
    expect(res.silentWrongFields).toBe(0);
    expect(res.silentErrorRate).toBe(0);
  });

  it("counts unflagged wrong values as SILENT ERRORS while excluding amber/red flagged errors from silent errors", () => {
    const validated = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          // Entry 1: wrong room ("999" instead of "201"), HIGH confidence & NOT flagged -> SILENT ERROR!
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:00",
            endTime: "08:45",
            subjectName: "Bangla 1st Paper",
            subjectCode: "101",
            room: "999",
            section: "A",
            confidence: 0.96,
          },
          // Entry 2: wrong room ("888" instead of "201"), LOW confidence (0.72) -> FLAGGED amber -> NOT a silent error!
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:45",
            endTime: "09:30",
            subjectName: "Physics",
            subjectCode: "136",
            room: "888",
            section: "A",
            confidence: 0.72,
          },
        ],
      },
      45,
      { todayIso: "2026-05-01" }
    );

    const res = scoreCase(sampleExpected, validated.entries);
    expect(res.totalWrongFields).toBe(2);
    expect(res.flaggedWrongFields).toBe(1);
    expect(res.silentWrongFields).toBe(1);
    expect(res.unflaggedOfWrongRate).toBe(0.5);
    expect(res.silentErrorRate).toBeGreaterThan(0);
    expect(res.silentErrorDetails).toHaveLength(1);
    expect(res.silentErrorDetails[0].field).toBe("room");
  });

  it("strips student names, roll numbers, and seat info from exported eval fixtures", () => {
    const dirty = {
      institutionType: "school",
      studentName: "Rafiqul Islam",
      rollNumber: "102345",
      entries: [
        {
          subjectName: "Math",
          seatInfo: "Row 3 Seat 4",
          rollRange: "100-150",
          room: "105",
        },
      ],
    };

    const clean = stripStudentPiiFromEvalCase(dirty) as Record<string, unknown>;
    expect(clean.studentName).toBeUndefined();
    expect(clean.rollNumber).toBeUndefined();
    const first = (clean.entries as Array<Record<string, unknown>>)[0];
    expect(first.seatInfo).toBeUndefined();
    expect(first.rollRange).toBeUndefined();
    expect(first.subjectName).toBe("Math");
    expect(first.room).toBe("105");
  });

  it("aggregates by institution type and compares current report with previous report", () => {
    const validatedGood = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:00",
            endTime: "08:45",
            subjectName: "Bangla 1st Paper",
            subjectCode: "101",
            room: "201",
            section: "A",
            confidence: 0.95,
          },
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:45",
            endTime: "09:30",
            subjectName: "Physics",
            subjectCode: "136",
            room: "201",
            section: "A",
            confidence: 0.95,
          },
        ],
      },
      45
    );
    const validatedBad = validateExtractedRoutine(
      {
        documentType: "weekly_class_routine",
        entries: [
          {
            kind: "class",
            dayOfWeek: "SUN",
            startTime: "08:00",
            endTime: "08:45",
            subjectName: "Bangla 1st Paper",
            subjectCode: "101",
            room: "999",
            section: "A",
            confidence: 0.95,
          },
        ],
      },
      45
    );

    const prevReport = aggregateEvalReport([scoreCase(sampleExpected, validatedBad.entries)], {
      generatedAt: "2026-05-01T00:00:00.000Z",
    });
    const curReport = aggregateEvalReport([scoreCase(sampleExpected, validatedGood.entries)], {
      generatedAt: "2026-05-02T00:00:00.000Z",
    });

    expect(curReport.byInstitutionType.school.caseCount).toBe(1);
    const diff = compareEvalReports(curReport, prevReport);
    expect(diff.recallDelta).toBe(0.5);
    expect(diff.silentErrorRateDelta).toBeLessThan(0);

    const summary = formatEvalComparison(diff);
    expect(summary).toContain("Compare with last report");
    expect(summary).toContain("SILENT ERROR RATE");
  });
});
