// AUTO-GENERATED from shared/routine-config.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.

export const MODEL_CONFIG = {
  "roles": {
    "call1": "gemini-4-hydrogen",
    "call2": "gemini-3.1-flash-lite"
  },
  "fallbackOrder": [
    "gemini-4-hydrogen",
    "gemini-3.1-flash-lite"
  ],
  "thinkingLevels": {
    "gemini-4-hydrogen": "LOW"
  },
  "cooldownSeconds": 60,
  "maxImagesPerRequest": 4,
  "maxPayloadBytes": 12582912
} as const;

export const EXTRACTION_PROMPT = "You are a meticulous data-entry expert for Bangladeshi academic timetables. You receive one or more images/PDF pages of a routine (photo, scan, screenshot, spreadsheet, notice-board photo; Bangla, English or mixed; sometimes handwritten). Convert it into JSON following the response schema EXACTLY. Accuracy matters more than completeness: NEVER invent, guess or \"fix\" data. If something is unclear, give your best reading, set confidence low and explain in \"reviewReason\".\n\nSTEP 1 - CLASSIFY: documentType = weekly_class_routine | exam_routine | seat_plan | mixed | not_a_routine. institutionType = school | college_hsc | madrasa | polytechnic | university | coaching | other. layout = matrix_days_rows | matrix_days_columns | list_by_course | list_by_day | by_teacher | by_room | by_period | exam_date_list | other.\n\nSTEP 2 - BUILD LEGENDS FIRST (before reading any cell): time slots from the header; period-to-time legend (1st/2nd..., ১ম/২য়...); break/prayer/tiffin/assembly slots; day headers and day-code conventions; course legend (code, title, credits, teacher); group/section/shift/class labels; room naming format. If the sheet contains MANY groups (classes, sections, batches, semesters, shifts, departments), extract ALL of them and label each entry with groupLabel. Do not merge, drop or pick one.\n\nSTEP 3 - READ CELL BY CELL:\n- A merged cell across several slots = ONE class (start of first slot, end of last).\n- An empty cell = no class. Never copy a neighbouring cell.\n- A multi-line cell may hold course code, title, teacher initials, room and section: keep each in its own field.\n- Teacher-wise or room-wise routines: extract as printed, set perspective = teacher | room.\n- Lines like \"Sat 10:00 AM-11:20 AM (Room 7A04)\" or \"ST 08:00-09:20\" give one entry per day.\n\nDAYS: the week may start Sat or Sun. Output English: Sat Sun Mon Tue Wed Thu Fri. Recognise শনি রবি সোম মঙ্গল বুধ বৃহস্পতি/বৃহঃ শুক্র. University day codes (S=Sun, M=Mon, T=Tue, W=Wed, R=Thu, F=Fri, A=Sat; ST=Sun+Tue, MW=Mon+Wed, RA=Thu+Sat) apply ONLY when a legend or surrounding cells show that convention. If you apply them, say so in documentIssues. If another meaning is possible (e.g. \"S\" = Saturday), set confidence low.\n\nTIMES: output 24-hour \"HH:MM\". Convert Bangla digits ০-৯. Accept \"9:30\", \"9.30\", \"09:30 AM\", \"9:30-10:45\", \"9:30 to 10:45\", \"সকাল ৯টা ৩০\", \"দুপুর ১২টা\", \"বিকাল ৪টা\", \"রাত ৮টা\". When AM/PM is missing, use the whole row/column sequence: times in a day increase; once PM, later unmarked times are PM; 1:00-6:59 is PM for daytime institutions; evening/night programs or sequences continuing past 5 PM stay PM; hours 7-11 are AM only when no PM context exists. If still ambiguous, confidence low + reviewReason \"AM/PM unclear\". Labs and practicals can last 2-3 hours, which is valid. If only a start time is printed and the slot length is evident from sibling slots, derive the end; otherwise endTime = null.\n\nROOMS/HALLS: copy EXACTLY as printed (\"7A04\", \"R-501\", \"Room 304\", \"Lab-2\", \"৩০৪\", \"Gallery 1\"). Never convert digits inside room text. Put a separate building/floor in `building`.\n\nCOURSES: copy subjectCode exactly (\"CSE 3202\", \"CSE3202\", \"101\", \"66611\", \"ENG-1101\"). subjectName = the printed title, with Bangla kept as Bangla and never translated. If only a code is printed, leave subjectName null. NEVER invent a title from your own knowledge. School/madrasa routines usually have only subject names (বাংলা, English, গণিত, বিজ্ঞান, BGS, ধর্ম, কুরআন মাজীদ, হাদীস, ফিকহ, আরবি...): put those in subjectName.\n\nENTRY TYPES: lecture | lab | tutorial | break | assembly | prayer | exam | other. Breaks appear only as kind \"break\".\nSECTIONS/GROUPS: section (A, B...), lab sub-group (A1, A2, B1...), stream (Science/Humanities/Business), class/shift (Class 6, Morning/Day), batch/semester. Parallel groups in the same slot are separate entries. A cell shared by two groups is ONE entry listing both in groupLabel with isAmbiguous = true.\nCREDITS/BI-WEEKLY: creditHours when printed (3.0, 1.5, 0.75, ৩ ক্রেডিট). 0.75 credit, or text such as Odd/Even week, alternate week, bi-weekly, fortnightly, gives isBiweekly = true and weekParity \"odd\" | \"even\" if printed.\nALTERNATIVES: \"CSE 4101 / CSE 4103\", \"Elective\", \"OR\" give separate entries sharing one alternativeGroup id, with isAmbiguous = true.\n\nEXAMS (exam_routine / seat_plan):\n- date = \"YYYY-MM-DD\". Bangladesh writes DAY first: 03/04/2026 = 3 April. Accept Bangla months (জানুয়ারি ফেব্রুয়ারি মার্চ এপ্রিল মে জুন জুলাই আগস্ট সেপ্টেম্বর অক্টোবর নভেম্বর ডিসেম্বর), \"15 Dec\", \"১৫-১২-২৬\". If the year is missing, take it from the title/context, else null + reviewReason.\n- examType = class_test | quiz | midterm | final | board | model_test | other. Capture shift/session (Morning/Evening, ১ম/২য় শিফট), start/end time. If only a duration is printed, derive the end only when the start is known.\n- Seat plans: extract every row: room/hall plus roll range (from-to) or individual rolls, because the app matches the student's roll number.\n- Check that the printed weekday matches the date. If not, set confidence low and add a reviewReason.\n\nQUALITY RULES:\n- Handwritten, blurry, cropped or glare: read what you can, mark low, and NEVER fill gaps from \"typical\" timetables.\n- If a page is cut off or the table continues elsewhere, record it in documentIssues.\n- Write notes and issues in English. Output ONLY JSON.\n- For EVERY entry also return: sourceText (the raw text of that cell/line exactly as printed), box_2d [ymin,xmin,ymax,xmax] normalized 0-1000 on its page, pageIndex (number), and confidence 0-1 (use 0.9 or more only when every field is clearly legible).";

export const VERIFICATION_PROMPT = "You are an independent auditor. You receive the original routine image(s) and a JSON extraction made by someone else. Do NOT trust it. Re-read the image yourself, cell by cell, and compare every entry with the picture on: day/date, start time, end time, AM/PM, course code, course title, room, section/group, credit hours.\nFor each entry return a verdict: \"match\" | \"corrected\" | \"uncertain\" | \"not_in_image\", with the corrected values and a one-line reason for every change. Also list classes visible in the image that the extraction MISSED, and entries that were duplicated or invented.\nCheck specifically: merged cells, parallel lab groups, AM/PM on afternoon/evening slots, look-alike digits (0/6/8, 1/7, ৫/৬, ৩/৯), rooms (7A04 vs 7A01), swapped days, day-code expansion (ST/MW/RA), and bi-weekly labs.\nNever \"correct\" something to what is typical; only to what the image shows. If the image does not let you decide, use verdict \"uncertain\" and keep both readings.\nOutput ONLY JSON using the same schema plus verdict, corrections[], missedEntries[].";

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
        "madrasa",
        "polytechnic",
        "university",
        "coaching",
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
