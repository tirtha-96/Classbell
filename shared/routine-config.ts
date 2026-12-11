/**
 * SINGLE SOURCE OF TRUTH for ClassBell AI model configuration, prompts, and JSON schema.
 * Synced to cloudflare-worker/src/generated-spec.ts and android-app/app/src/main/assets/
 * via `npm run sync:shared` (also runs automatically before dev/build).
 */

export const MODEL_CONFIG = {
  roles: {
    call1: "gemini-3.8-flash",
    call2: "gemini-3.5-flash-lite",
  },
  fallbackOrder: ["gemini-3.8-flash", "gemini-3.5-flash-lite"] as const,
  thinkingLevels: {
    "gemini-3.8-flash": "LOW",
  } as Record<string, "LOW" | "MEDIUM" | "HIGH" | "MINIMAL">,
  cooldownSeconds: 60,
  maxImagesPerRequest: 4,
  maxPayloadBytes: 12 * 1024 * 1024,
} as const;

export const EXTRACTION_PROMPT = `You are a meticulous data-entry expert for Bangladeshi academic timetables. You receive one or more images/PDF pages of a routine (photo, scan, screenshot, spreadsheet, notice-board photo; Bangla, English, Arabic or mixed; sometimes handwritten). Convert it into JSON following the response schema EXACTLY. Accuracy matters more than completeness: NEVER invent, guess, or "fix" data. If something is unclear, give your best reading, set confidence low and explain in "reviewReason".

STEP 1 - CLASSIFY: documentType = weekly_class_routine | exam_routine | seat_plan | mixed | not_a_routine. institutionType = school | college_hsc | nu_college | madrasa | polytechnic | university | medical_dental | coaching | english_medium | other. layout = matrix_days_rows | matrix_days_columns | list_by_course | list_by_day | by_teacher | by_room | by_period | exam_date_list | other.

STEP 2 - BUILD LEGENDS FIRST: time slots from headers; period-to-time legend; break/prayer/tiffin/assembly slots; day headers and day-code conventions; course legend (code, title, credits, teacher); group/section/shift/class labels; room naming format. If the sheet contains MANY classes/sections/batches/shifts/groups, extract ALL of them and label each entry accurately. Do not merge, drop, or pick one.

STEP 3 - READ CELL BY CELL:
- Empty cell = no class. Never copy a neighbouring cell unless an explicit ditto mark is printed.
- Multi-line cells may hold course code, title, teacher initials, room, and section: put each in its own field.
- Lines like "Sat 10:00 AM-11:20 AM (Room 7A04)" or "ST 08:00-09:20" give one entry per day.
- If only a start time is printed and the slot length is evident from sibling slots, derive endTime; otherwise endTime = null.

ROOMS/HALLS: copy EXACTLY as printed ("7A04", "R-501", "Room 304", "Lab-2", "৩০৪", "Gallery 1"). Never convert digits inside room text. Put a separate building/floor in "building".

COURSES: copy subjectCode exactly as printed. subjectName = the printed title (keep Bangla/Arabic verbatim, never translate). If only a code is printed, leave subjectName null; NEVER invent a title from memory.

SECTIONS/GROUPS/CREDITS/ALTERNATIVES: parallel groups in the same slot are separate entries. A cell shared by two groups is ONE entry listing both in groupLabel with isAmbiguous = true. Record creditHours when printed; set isBiweekly = true when 0.75 credit or odd/even/alternate week is printed. Alternatives ("CSE 4101 / CSE 4103", "Elective", "OR") share one alternativeGroup id with isAmbiguous = true.

EXAMS & SEAT PLANS:
- examType = class_test | quiz | midterm | final | board | model_test | other. Capture shift/session, start/end time, and put part notes (e.g. CQ/MCQ split) in "notes". If year is missing and not in title/context, set date = null + reviewReason.
- Seat plans: extract every row with room/hall and rollRange so the app can match the student's roll.
- Check that the printed weekday matches the date; if not, set confidence low + reviewReason.

QUALITY RULES:
- Handwritten, blurry, cropped, or glare: read what you can, set confidence low, NEVER fill gaps from typical timetables.
- Record cropped/continued tables in documentIssues. Output ONLY JSON.
- For EVERY entry return: sourceText (verbatim cell/line text), box_2d [ymin,xmin,ymax,xmax] normalized 0-1000, pageIndex, and confidence 0-1 (>=0.9 only when every field is clearly legible).`;

export const VERIFICATION_PROMPT = `You are an independent auditor. You receive the original routine image(s) and a JSON extraction made by someone else. Do NOT trust it. Re-read the image yourself, cell by cell, and compare every entry with the picture on: day/date, start time, end time, AM/PM, course code, course title, room, section/group, credit hours.
For each entry return a verdict: "match" | "corrected" | "uncertain" | "not_in_image", with the corrected values and a one-line reason for every change. Also list classes visible in the image that the extraction MISSED, and entries that were duplicated or invented.
Check specifically: merged cells, parallel lab groups, AM/PM on afternoon/evening slots, look-alike digits (0/6/8, 1/7, ৫/৬, ৩/৯), rooms (7A04 vs 7A01), swapped days, day-code expansion (ST/MW/RA), and bi-weekly labs.
Never "correct" something to what is typical; only to what the image shows. If the image does not let you decide, use verdict "uncertain" and keep both readings.
Output ONLY JSON using the same schema plus verdict, corrections[], missedEntries[].`;

export const ROUTINE_RESPONSE_SCHEMA_DEF = {
  type: "OBJECT",
  properties: {
    documentType: {
      type: "STRING",
      enum: [
        "weekly_class_routine",
        "exam_routine",
        "exam_schedule",
        "seat_plan",
        "mixed",
        "not_a_routine",
        "unknown",
      ],
    },
    institutionType: {
      type: "STRING",
      enum: [
        "school",
        "college_hsc",
        "nu_college",
        "madrasa",
        "polytechnic",
        "university",
        "medical_dental",
        "coaching",
        "english_medium",
        "other",
      ],
      nullable: true,
    },
    layout: {
      type: "STRING",
      enum: [
        "matrix_days_rows",
        "matrix_days_columns",
        "list_by_course",
        "list_by_day",
        "by_teacher",
        "by_room",
        "by_period",
        "exam_date_list",
        "other",
      ],
      nullable: true,
    },
    perspective: {
      type: "STRING",
      enum: ["student", "teacher", "room", "other"],
      nullable: true,
    },
    title: { type: "STRING", nullable: true },
    institutionHint: { type: "STRING", nullable: true },
    ramadanDateRange: { type: "STRING", nullable: true },
    workingDaysDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    weekendDaysDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    sectionsDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    batchesDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    shiftsDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    streamsDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    availableGroups: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          section: { type: "STRING" },
          groups: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
        },
        required: ["section", "groups"],
      },
    },
    legends: {
      type: "OBJECT",
      nullable: true,
      properties: {
        timeSlots: {
          type: "ARRAY",
          items: { type: "STRING" },
        },
        periodMap: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              periodNumber: { type: "INTEGER" },
              startTime: { type: "STRING" },
              endTime: { type: "STRING" },
            },
            required: ["periodNumber", "startTime", "endTime"],
          },
        },
        dayCodesUsed: { type: "BOOLEAN" },
      },
    },
    periodLegend: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          periodNumber: { type: "INTEGER" },
          startTime: { type: "STRING" },
          endTime: { type: "STRING" },
        },
        required: ["periodNumber", "startTime", "endTime"],
      },
    },
    courseCredits: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          courseCode: { type: "STRING", nullable: true },
          courseTitle: { type: "STRING", nullable: true },
          creditHours: { type: "NUMBER" },
        },
        required: ["creditHours"],
      },
    },
    documentIssues: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    warnings: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    verdict: {
      type: "STRING",
      enum: ["match", "corrected", "uncertain", "not_in_image"],
      nullable: true,
    },
    corrections: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          entryIndex: { type: "INTEGER", nullable: true },
          field: { type: "STRING", nullable: true },
          oldValue: { type: "STRING", nullable: true },
          newValue: { type: "STRING", nullable: true },
          reason: { type: "STRING" },
        },
        required: ["reason"],
      },
    },
    missedEntries: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: {
            type: "STRING",
            enum: ["class", "lecture", "lab", "tutorial", "break", "assembly", "prayer", "exam", "other"],
          },
          dayOfWeek: { type: "STRING", nullable: true },
          daysOfWeek: { type: "ARRAY", items: { type: "STRING" } },
          date: { type: "STRING", nullable: true },
          startTime: { type: "STRING", nullable: true },
          endTime: { type: "STRING", nullable: true },
          subjectCode: { type: "STRING", nullable: true },
          subjectName: { type: "STRING", nullable: true },
          room: { type: "STRING", nullable: true },
          building: { type: "STRING", nullable: true },
          section: { type: "STRING", nullable: true },
          groupTag: { type: "STRING", nullable: true },
          groupLabel: { type: "STRING", nullable: true },
          creditHours: { type: "NUMBER", nullable: true },
          isBiweekly: { type: "BOOLEAN" },
          weekParity: { type: "STRING", enum: ["odd", "even"], nullable: true },
          pageIndex: { type: "INTEGER", nullable: true },
          box_2d: { type: "ARRAY", items: { type: "INTEGER" } },
          sourceText: { type: "STRING", nullable: true },
          reason: { type: "STRING", nullable: true },
        },
        required: ["kind"],
      },
    },
    entries: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: {
            type: "STRING",
            enum: ["class", "lecture", "lab", "tutorial", "break", "assembly", "prayer", "exam", "other"],
          },
          examType: {
            type: "STRING",
            enum: ["class_test", "quiz", "midterm", "final", "board", "model_test", "other"],
            nullable: true,
          },
          dayOfWeek: { type: "STRING", nullable: true },
          daysOfWeek: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          date: { type: "STRING", nullable: true },
          rawDateText: { type: "STRING", nullable: true },
          startTime: { type: "STRING", nullable: true },
          endTime: { type: "STRING", nullable: true },
          timeMissing: { type: "BOOLEAN" },
          subjectName: { type: "STRING", nullable: true },
          subjectCode: { type: "STRING", nullable: true },
          teacher: { type: "STRING", nullable: true },
          room: { type: "STRING", nullable: true },
          building: { type: "STRING", nullable: true },
          section: { type: "STRING", nullable: true },
          batch: { type: "STRING", nullable: true },
          shift: { type: "STRING", nullable: true },
          stream: { type: "STRING", nullable: true },
          groupTag: { type: "STRING", nullable: true },
          groupLabel: { type: "STRING", nullable: true },
          rollRange: { type: "STRING", nullable: true },
          seatInfo: { type: "STRING", nullable: true },
          notes: { type: "STRING", nullable: true },
          isDittoNormalized: { type: "BOOLEAN" },
          isAmbiguous: { type: "BOOLEAN" },
          creditHours: { type: "NUMBER", nullable: true },
          isBiweekly: { type: "BOOLEAN" },
          weekParity: {
            type: "STRING",
            enum: ["odd", "even"],
            nullable: true,
          },
          hasAlternative: { type: "BOOLEAN" },
          alternativeGroup: { type: "STRING", nullable: true },
          alternativeLabel: { type: "STRING", nullable: true },
          alternatives: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          periodNumber: { type: "INTEGER", nullable: true },
          pageIndex: { type: "INTEGER", nullable: true },
          box_2d: {
            type: "ARRAY",
            items: { type: "INTEGER" },
          },
          confidence: { type: "NUMBER" },
          needsReview: { type: "BOOLEAN" },
          reviewReason: { type: "STRING", nullable: true },
          sourceText: { type: "STRING", nullable: true },
          verdict: {
            type: "STRING",
            enum: ["match", "corrected", "uncertain", "not_in_image"],
            nullable: true,
          },
        },
        required: [
          "kind",
          "dayOfWeek",
          "date",
          "startTime",
          "endTime",
          "subjectCode",
          "subjectName",
          "room",
          "section",
          "groupLabel",
          "creditHours",
          "isBiweekly",
          "rollRange",
          "pageIndex",
          "box_2d",
          "sourceText",
          "confidence",
        ],
      },
    },
  },
  required: ["documentType", "sectionsDetected", "warnings", "entries"],
} as const;
