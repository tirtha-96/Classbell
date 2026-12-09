# Supported Academic Routine Formats

ClassBell supports Bangladeshi school, college/HSC, madrasa, polytechnic, coaching, and university timetables in **Bangla**, **English**, or **mixed scripts** across printed sheets, PDFs, screenshots, notice-board photos, and handwritten tables.

## Supported Document Types (`documentType`)
1. `weekly_class_routine` — Weekly recurring timetables (by day rows, day columns, course list, period numbers, teacher-wise, or room-wise).
2. `exam_routine` / `exam_schedule` — Date-specific midterm, final, class test, quiz, board (SSC/HSC/Alim/Diploma), and model test schedules (`DD/MM/YYYY`, `DD-Mon-YYYY`, Bangla numerals/months).
3. `seat_plan` — Exam room & roll-number allocations (`rollRange`, `seatInfo`, `room`, `building`, e.g., `Gallery 1`, `7A04`).
4. `mixed` — Notices combining class slots and upcoming exam dates.

## Automatic Normalization Rules
- **Day codes (`expandDayCodes`):**
  - `ST` → `Sunday`, `Tuesday`
  - `MW` → `Monday`, `Wednesday`
  - `RA` → `Thursday`, `Saturday`
  - `S/M/T/W/R/A/F` and Bangla day names (`শনি`..`শুক্র`) → canonical `SAT`..`FRI`
- **Bangla & English numerals:** `০-৯` normalized cleanly alongside `0-9`.
- **Day-first dates:** `05/12/2026` parses as `5 December 2026` (`DD/MM/YYYY`), never US `MM/DD`.
- **Credit hours & Bi-weekly labs:** `0.75` credit labs and `"Odd/Even Week"` notes mark `isBiweekly: true` with `weekParity` (`odd` / `even`).
- **Period legends:** Entries mentioning only `Period 1..N` resolve start/end times via `legends.periodMap` or fail visibly (`red` blocking tier) if no legend exists.
- **Ambiguous lab groups & alternatives:** Shared slots like `B1/B2` mark `isAmbiguous: true`; optional electives sharing `alternativeGroup` mark `hasAlternative: true`.

## Three-Tier Confidence & Review Model
| Tier | Meaning | Examples |
| --- | --- | --- |
| `info` | Informational only (not counted in review badge) | Printed non-numeric rooms (`Physics Lab`, `Gallery 1`), clean normalizations |
| `amber` | User should confirm before saving | Call-1 vs Call-2 field disagreement, `confidence < 0.85`, unresolved AM/PM, same-group overlap, duration outlier, missing `box_2d` |
| `red` | Blocking — must be fixed or removed before activating alarms | Unresolved missing time (`timeMissing`) or missing day/date |
