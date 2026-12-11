/**
 * Always-sent Bangladesh routine extraction core knowledge.
 * Concise by design to conserve Gemini free-tier tokens.
 */
export const BD_CORE_KNOWLEDGE = `BANGLADESH CORE RULES:
1. Digits & times: Bangla (০-৯) and English digits may mix in one cell. Accept ":" and "." separators (e.g. ১০.৩০, 9.30), time words সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত and "টা", and ranges using হতে/থেকে/-/to. Output 24h "HH:MM".
2. Days: Recognize শনি, রবি, সোম, মঙ্গল, বুধ, বৃহঃ/বৃহস্পতি, শুক্র and English Sat/Sun/Mon/Tue/Wed/Thu/Fri. Output English day names.
3. Missing AM/PM: Infer from increasing time sequence within the day (e.g. 12:30 then 1:10 -> 13:10; 1:00-6:59 daytime is PM). If still uncertain, set confidence < 0.8 and reviewReason "AM/PM unclear".
4. Period legends & spans: Read period legend rows/columns (১ম পিরিয়ড ... with times) first. Merged cells spanning multiple periods (labs/practicals) = ONE entry from first slot start to last slot end.
5. Breaks: টিফিন/বিরতি, Tiffin, Prayer, Assembly/সমাবেশ are NOT classes; mark kind "break" | "prayer" | "assembly".
6. Ditto marks: "ঐ", '"', "〃", "-do-" repeat the cell directly above. Expand the value from above and set isDittoNormalized = true.
7. Teacher initials: Initials in cells (e.g. "বাং-১ (MR)") belong in "teacher", NOT "subjectName".
8. Layouts: Tables may be day-by-period or period-by-day (transposed). Teacher-wise master routines (rows = teachers) exist: set layout = "by_teacher", perspective = "teacher", and preserve class/section labels per entry.
9. Dates: Day-first (DD/MM/YYYY). If a Bangla (বঙ্গাব্দ) or Hijri date appears beside a Gregorian date, use the Gregorian date ("YYYY-MM-DD"). If ONLY a Bangla/Hijri date appears, put it verbatim in rawDateText, set date = null, needsReview = true, and DO NOT convert it.
10. Friday/Saturday: Friday is usually off, but coaching/universities/weekend programs may hold classes on Friday or Saturday. Never drop Friday/Saturday entries.
11. Ramadan routines: Shortened Ramadan schedules are separate routines; if an effective date range is printed, put it in ramadanDateRange.`;
