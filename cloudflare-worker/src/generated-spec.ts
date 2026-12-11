// AUTO-GENERATED from shared/routine-config.ts & shared/bd-knowledge/ by scripts/sync-shared-config.mjs. Do NOT edit manually.

export const CACHE_VERSION = "64e4fc762ad9" as const;

export const MODEL_CONFIG = {
  "roles": {
    "call1": "gemini-3.8-flash",
    "call2": "gemini-3.5-flash-lite"
  },
  "fallbackOrder": [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite"
  ],
  "thinkingLevels": {
    "gemini-3.8-flash": "LOW"
  },
  "cooldownSeconds": 60,
  "maxImagesPerRequest": 4,
  "maxPayloadBytes": 12582912
} as const;

export const EXTRACTION_PROMPT = "You are a meticulous data-entry expert for Bangladeshi academic timetables. You receive one or more images/PDF pages of a routine (photo, scan, screenshot, spreadsheet, notice-board photo; Bangla, English, Arabic or mixed; sometimes handwritten). Convert it into JSON following the response schema EXACTLY. Accuracy matters more than completeness: NEVER invent, guess, or \"fix\" data. If something is unclear, give your best reading, set confidence low and explain in \"reviewReason\".\n\nSTEP 1 - CLASSIFY: documentType = weekly_class_routine | exam_routine | seat_plan | mixed | not_a_routine. institutionType = school | college_hsc | nu_college | madrasa | polytechnic | university | medical_dental | coaching | english_medium | other. layout = matrix_days_rows | matrix_days_columns | list_by_course | list_by_day | by_teacher | by_room | by_period | exam_date_list | other.\n\nSTEP 2 - BUILD LEGENDS FIRST: time slots from headers; period-to-time legend; break/prayer/tiffin/assembly slots; day headers and day-code conventions; course legend (code, title, credits, teacher); group/section/shift/class labels; room naming format. If the sheet contains MANY classes/sections/batches/shifts/groups, extract ALL of them and label each entry accurately. Do not merge, drop, or pick one.\n\nSTEP 3 - READ CELL BY CELL:\n- Empty cell = no class. Never copy a neighbouring cell unless an explicit ditto mark is printed.\n- Multi-line cells may hold course code, title, teacher initials, room, and section: put each in its own field.\n- Lines like \"Sat 10:00 AM-11:20 AM (Room 7A04)\" or \"ST 08:00-09:20\" give one entry per day.\n- If only a start time is printed and the slot length is evident from sibling slots, derive endTime; otherwise endTime = null.\n\nROOMS/HALLS: copy EXACTLY as printed (\"7A04\", \"R-501\", \"Room 304\", \"Lab-2\", \"৩০৪\", \"Gallery 1\"). Never convert digits inside room text. Put a separate building/floor in \"building\".\n\nCOURSES: copy subjectCode exactly as printed. subjectName = the printed title (keep Bangla/Arabic verbatim, never translate). If only a code is printed, leave subjectName null; NEVER invent a title from memory.\n\nSECTIONS/GROUPS/CREDITS/ALTERNATIVES: parallel groups in the same slot are separate entries. A cell shared by two groups is ONE entry listing both in groupLabel with isAmbiguous = true. Record creditHours when printed; set isBiweekly = true when 0.75 credit or odd/even/alternate week is printed. Alternatives (\"CSE 4101 / CSE 4103\", \"Elective\", \"OR\") share one alternativeGroup id with isAmbiguous = true.\n\nEXAMS & SEAT PLANS:\n- examType = class_test | quiz | midterm | final | board | model_test | other. Capture shift/session, start/end time, and put part notes (e.g. CQ/MCQ split) in \"notes\". If year is missing and not in title/context, set date = null + reviewReason.\n- Seat plans: extract every row with room/hall and rollRange so the app can match the student's roll.\n- Check that the printed weekday matches the date; if not, set confidence low + reviewReason.\n\nQUALITY RULES:\n- Handwritten, blurry, cropped, or glare: read what you can, set confidence low, NEVER fill gaps from typical timetables.\n- Record cropped/continued tables in documentIssues. Output ONLY JSON.\n- For EVERY entry return: sourceText (verbatim cell/line text), box_2d [ymin,xmin,ymax,xmax] normalized 0-1000, pageIndex, and confidence 0-1 (>=0.9 only when every field is clearly legible).";

export const VERIFICATION_PROMPT = "You are an independent auditor. You receive the original routine image(s) and a JSON extraction made by someone else. Do NOT trust it. Re-read the image yourself, cell by cell, and compare every entry with the picture on: day/date, start time, end time, AM/PM, course code, course title, room, section/group, credit hours.\nFor each entry return a verdict: \"match\" | \"corrected\" | \"uncertain\" | \"not_in_image\", with the corrected values and a one-line reason for every change. Also list classes visible in the image that the extraction MISSED, and entries that were duplicated or invented.\nCheck specifically: merged cells, parallel lab groups, AM/PM on afternoon/evening slots, look-alike digits (0/6/8, 1/7, ৫/৬, ৩/৯), rooms (7A04 vs 7A01), swapped days, day-code expansion (ST/MW/RA), and bi-weekly labs.\nNever \"correct\" something to what is typical; only to what the image shows. If the image does not let you decide, use verdict \"uncertain\" and keep both readings.\nOutput ONLY JSON using the same schema plus verdict, corrections[], missedEntries[].";

export const BD_CORE_KNOWLEDGE = "BANGLADESH CORE RULES:\n1. Digits & times: Bangla (০-৯) and English digits may mix in one cell. Accept \":\" and \".\" separators (e.g. ১০.৩০, 9.30), time words সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত and \"টা\", and ranges using হতে/থেকে/-/to. Output 24h \"HH:MM\".\n2. Days: Recognize শনি, রবি, সোম, মঙ্গল, বুধ, বৃহঃ/বৃহস্পতি, শুক্র and English Sat/Sun/Mon/Tue/Wed/Thu/Fri. Output English day names.\n3. Missing AM/PM: Infer from increasing time sequence within the day (e.g. 12:30 then 1:10 -> 13:10; 1:00-6:59 daytime is PM). If still uncertain, set confidence < 0.8 and reviewReason \"AM/PM unclear\".\n4. Period legends & spans: Read period legend rows/columns (১ম পিরিয়ড ... with times) first. Merged cells spanning multiple periods (labs/practicals) = ONE entry from first slot start to last slot end.\n5. Breaks: টিফিন/বিরতি, Tiffin, Prayer, Assembly/সমাবেশ are NOT classes; mark kind \"break\" | \"prayer\" | \"assembly\".\n6. Ditto marks: \"ঐ\", '\"', \"〃\", \"-do-\" repeat the cell directly above. Expand the value from above and set isDittoNormalized = true.\n7. Teacher initials: Initials in cells (e.g. \"বাং-১ (MR)\") belong in \"teacher\", NOT \"subjectName\".\n8. Layouts: Tables may be day-by-period or period-by-day (transposed). Teacher-wise master routines (rows = teachers) exist: set layout = \"by_teacher\", perspective = \"teacher\", and preserve class/section labels per entry.\n9. Dates: Day-first (DD/MM/YYYY). If a Bangla (বঙ্গাব্দ) or Hijri date appears beside a Gregorian date, use the Gregorian date (\"YYYY-MM-DD\"). If ONLY a Bangla/Hijri date appears, put it verbatim in rawDateText, set date = null, needsReview = true, and DO NOT convert it.\n10. Friday/Saturday: Friday is usually off, but coaching/universities/weekend programs may hold classes on Friday or Saturday. Never drop Friday/Saturday entries.\n11. Ramadan routines: Shortened Ramadan schedules are separate routines; if an effective date range is printed, put it in ramadanDateRange.";

export const BD_TYPE_MODULES = {
  "school": "MODULE [SCHOOL]:\nClasses ৬ষ্ঠ-১০ম; sections ক/খ/গ or A/B/C; shifts প্রভাতি/দিবা; Bangla or English version. Common subject short forms: বাং ১ম/২য়, ইং ১ম/২য়, উ. গণিত, BGS/বাংলাদেশ ও বিশ্বপরিচয়, ICT, ধর্ম, কৃষি, শারীরিক শিক্ষা. Exam names: অর্ধবার্ষিক, বার্ষিক, প্রাক-নির্বাচনী, নির্বাচনী/টেস্ট. Keep printed Bangla names in Bangla.",
  "board_exam": "MODULE [SSC/HSC BOARD EXAM]:\nExtract date, day, subject, 3-digit subject code (exact), and start/end time. If written (সৃজনশীল/CQ) and MCQ are listed as parts of the same exam, keep ONE exam entry with the full start-to-end range and record the part split in \"notes\". Practical exams on separate dates are separate exam entries.",
  "college_hsc": "MODULE [COLLEGE / HSC]:\nClasses একাদশ/দ্বাদশ (XI/XII); groups বিজ্ঞান (Science), মানবিক (Humanities), ব্যবসায় শিক্ষা (Business Studies); sections and shifts if printed. Keep printed Bangla/English subject titles verbatim.",
  "nu_college": "MODULE [NATIONAL UNIVERSITY COLLEGE]:\nHonours or Degree Pass years (১ম-৪র্থ বর্ষ) and departments/groups. NU course codes are usually numeric: copy them EXACTLY as printed in subjectCode; never reformat or guess missing titles.",
  "madrasa": "MODULE [MADRASA]:\nDakhil, Alim, Fazil, Kamil, or Qawmi levels. Subject names may mix Bangla and Arabic (e.g. কুরআন মাজিদ ও তাজবিদ, হাদিস শরিফ, আকাইদ ও ফিকহ, আরবি ১ম/২য়). Keep Arabic and Bangla script verbatim as printed; never translate.",
  "polytechnic": "MODULE [POLYTECHNIC]:\nSemesters (1st-8th / ১ম-৮ম পর্ব), technologies/departments, shifts (1st/2nd shift), theory vs practical, practical groups (A/B). Copy numeric subject codes EXACTLY as printed in subjectCode.",
  "university": "MODULE [UNIVERSITY]:\nExtract course codes, sections, credit hours, labs/sessionals, trimester/semester, and alternate-week sessionals (isBiweekly = true when 0.75 credit or odd/even/alternate week is printed). Shorthand day codes (S=Sun, M=Mon, T=Tue, W=Wed, R=Thu, F=Fri, A=Sat; ST, MW, RA) apply ONLY when a legend or surrounding cells confirm that convention; otherwise set low confidence.",
  "coaching": "MODULE [COACHING]:\nExtract batch names into \"batch\" and expand multi-day patterns like শনি-সোম-বুধ into one entry per day. Keep model test / weekly exam entries as kind \"exam\".",
  "medical_dental": "MODULE [MEDICAL / DENTAL COLLEGE]:\nCapture phase, batch, and ward/card rotation labels. If rotation dates, batch splits, or group rules are unclear from the sheet, set needsReview = true and reviewReason = \"Rotation rule unclear\".",
  "english_medium": "MODULE [ENGLISH MEDIUM]:\nCapture grade/level, section, period times, and printed subject titles/codes verbatim. If an elective split or subject code is unclear, set needsReview = true instead of guessing."
} as const;

export const RESPONSE_SCHEMA = {
  "type": "OBJECT",
  "properties": {
    "documentType": {
      "type": "STRING",
      "enum": [
        "weekly_class_routine",
        "exam_routine",
        "exam_schedule",
        "seat_plan",
        "mixed",
        "not_a_routine",
        "unknown"
      ]
    },
    "institutionType": {
      "type": "STRING",
      "enum": [
        "school",
        "college_hsc",
        "nu_college",
        "madrasa",
        "polytechnic",
        "university",
        "medical_dental",
        "coaching",
        "english_medium",
        "other"
      ],
      "nullable": true
    },
    "layout": {
      "type": "STRING",
      "enum": [
        "matrix_days_rows",
        "matrix_days_columns",
        "list_by_course",
        "list_by_day",
        "by_teacher",
        "by_room",
        "by_period",
        "exam_date_list",
        "other"
      ],
      "nullable": true
    },
    "perspective": {
      "type": "STRING",
      "enum": [
        "student",
        "teacher",
        "room",
        "other"
      ],
      "nullable": true
    },
    "title": {
      "type": "STRING",
      "nullable": true
    },
    "institutionHint": {
      "type": "STRING",
      "nullable": true
    },
    "ramadanDateRange": {
      "type": "STRING",
      "nullable": true
    },
    "workingDaysDetected": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "weekendDaysDetected": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "sectionsDetected": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "batchesDetected": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "shiftsDetected": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "streamsDetected": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "availableGroups": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "section": {
            "type": "STRING"
          },
          "groups": {
            "type": "ARRAY",
            "items": {
              "type": "STRING"
            }
          }
        },
        "required": [
          "section",
          "groups"
        ]
      }
    },
    "legends": {
      "type": "OBJECT",
      "nullable": true,
      "properties": {
        "timeSlots": {
          "type": "ARRAY",
          "items": {
            "type": "STRING"
          }
        },
        "periodMap": {
          "type": "ARRAY",
          "items": {
            "type": "OBJECT",
            "properties": {
              "periodNumber": {
                "type": "INTEGER"
              },
              "startTime": {
                "type": "STRING"
              },
              "endTime": {
                "type": "STRING"
              }
            },
            "required": [
              "periodNumber",
              "startTime",
              "endTime"
            ]
          }
        },
        "dayCodesUsed": {
          "type": "BOOLEAN"
        }
      }
    },
    "periodLegend": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "periodNumber": {
            "type": "INTEGER"
          },
          "startTime": {
            "type": "STRING"
          },
          "endTime": {
            "type": "STRING"
          }
        },
        "required": [
          "periodNumber",
          "startTime",
          "endTime"
        ]
      }
    },
    "courseCredits": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "courseCode": {
            "type": "STRING",
            "nullable": true
          },
          "courseTitle": {
            "type": "STRING",
            "nullable": true
          },
          "creditHours": {
            "type": "NUMBER"
          }
        },
        "required": [
          "creditHours"
        ]
      }
    },
    "documentIssues": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "warnings": {
      "type": "ARRAY",
      "items": {
        "type": "STRING"
      }
    },
    "verdict": {
      "type": "STRING",
      "enum": [
        "match",
        "corrected",
        "uncertain",
        "not_in_image"
      ],
      "nullable": true
    },
    "corrections": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "entryIndex": {
            "type": "INTEGER",
            "nullable": true
          },
          "field": {
            "type": "STRING",
            "nullable": true
          },
          "oldValue": {
            "type": "STRING",
            "nullable": true
          },
          "newValue": {
            "type": "STRING",
            "nullable": true
          },
          "reason": {
            "type": "STRING"
          }
        },
        "required": [
          "reason"
        ]
      }
    },
    "missedEntries": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "kind": {
            "type": "STRING",
            "enum": [
              "class",
              "lecture",
              "lab",
              "tutorial",
              "break",
              "assembly",
              "prayer",
              "exam",
              "other"
            ]
          },
          "dayOfWeek": {
            "type": "STRING",
            "nullable": true
          },
          "daysOfWeek": {
            "type": "ARRAY",
            "items": {
              "type": "STRING"
            }
          },
          "date": {
            "type": "STRING",
            "nullable": true
          },
          "startTime": {
            "type": "STRING",
            "nullable": true
          },
          "endTime": {
            "type": "STRING",
            "nullable": true
          },
          "subjectCode": {
            "type": "STRING",
            "nullable": true
          },
          "subjectName": {
            "type": "STRING",
            "nullable": true
          },
          "room": {
            "type": "STRING",
            "nullable": true
          },
          "building": {
            "type": "STRING",
            "nullable": true
          },
          "section": {
            "type": "STRING",
            "nullable": true
          },
          "groupTag": {
            "type": "STRING",
            "nullable": true
          },
          "groupLabel": {
            "type": "STRING",
            "nullable": true
          },
          "creditHours": {
            "type": "NUMBER",
            "nullable": true
          },
          "isBiweekly": {
            "type": "BOOLEAN"
          },
          "weekParity": {
            "type": "STRING",
            "enum": [
              "odd",
              "even"
            ],
            "nullable": true
          },
          "pageIndex": {
            "type": "INTEGER",
            "nullable": true
          },
          "box_2d": {
            "type": "ARRAY",
            "items": {
              "type": "INTEGER"
            }
          },
          "sourceText": {
            "type": "STRING",
            "nullable": true
          },
          "reason": {
            "type": "STRING",
            "nullable": true
          }
        },
        "required": [
          "kind"
        ]
      }
    },
    "entries": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "kind": {
            "type": "STRING",
            "enum": [
              "class",
              "lecture",
              "lab",
              "tutorial",
              "break",
              "assembly",
              "prayer",
              "exam",
              "other"
            ]
          },
          "examType": {
            "type": "STRING",
            "enum": [
              "class_test",
              "quiz",
              "midterm",
              "final",
              "board",
              "model_test",
              "other"
            ],
            "nullable": true
          },
          "dayOfWeek": {
            "type": "STRING",
            "nullable": true
          },
          "daysOfWeek": {
            "type": "ARRAY",
            "items": {
              "type": "STRING"
            }
          },
          "date": {
            "type": "STRING",
            "nullable": true
          },
          "rawDateText": {
            "type": "STRING",
            "nullable": true
          },
          "startTime": {
            "type": "STRING",
            "nullable": true
          },
          "endTime": {
            "type": "STRING",
            "nullable": true
          },
          "timeMissing": {
            "type": "BOOLEAN"
          },
          "subjectName": {
            "type": "STRING",
            "nullable": true
          },
          "subjectCode": {
            "type": "STRING",
            "nullable": true
          },
          "teacher": {
            "type": "STRING",
            "nullable": true
          },
          "room": {
            "type": "STRING",
            "nullable": true
          },
          "building": {
            "type": "STRING",
            "nullable": true
          },
          "section": {
            "type": "STRING",
            "nullable": true
          },
          "batch": {
            "type": "STRING",
            "nullable": true
          },
          "shift": {
            "type": "STRING",
            "nullable": true
          },
          "stream": {
            "type": "STRING",
            "nullable": true
          },
          "groupTag": {
            "type": "STRING",
            "nullable": true
          },
          "groupLabel": {
            "type": "STRING",
            "nullable": true
          },
          "rollRange": {
            "type": "STRING",
            "nullable": true
          },
          "seatInfo": {
            "type": "STRING",
            "nullable": true
          },
          "notes": {
            "type": "STRING",
            "nullable": true
          },
          "isDittoNormalized": {
            "type": "BOOLEAN"
          },
          "isAmbiguous": {
            "type": "BOOLEAN"
          },
          "creditHours": {
            "type": "NUMBER",
            "nullable": true
          },
          "isBiweekly": {
            "type": "BOOLEAN"
          },
          "weekParity": {
            "type": "STRING",
            "enum": [
              "odd",
              "even"
            ],
            "nullable": true
          },
          "hasAlternative": {
            "type": "BOOLEAN"
          },
          "alternativeGroup": {
            "type": "STRING",
            "nullable": true
          },
          "alternativeLabel": {
            "type": "STRING",
            "nullable": true
          },
          "alternatives": {
            "type": "ARRAY",
            "items": {
              "type": "STRING"
            }
          },
          "periodNumber": {
            "type": "INTEGER",
            "nullable": true
          },
          "pageIndex": {
            "type": "INTEGER",
            "nullable": true
          },
          "box_2d": {
            "type": "ARRAY",
            "items": {
              "type": "INTEGER"
            }
          },
          "confidence": {
            "type": "NUMBER"
          },
          "needsReview": {
            "type": "BOOLEAN"
          },
          "reviewReason": {
            "type": "STRING",
            "nullable": true
          },
          "sourceText": {
            "type": "STRING",
            "nullable": true
          },
          "verdict": {
            "type": "STRING",
            "enum": [
              "match",
              "corrected",
              "uncertain",
              "not_in_image"
            ],
            "nullable": true
          }
        },
        "required": [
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
          "confidence"
        ]
      }
    }
  },
  "required": [
    "documentType",
    "sectionsDetected",
    "warnings",
    "entries"
  ]
} as const;
