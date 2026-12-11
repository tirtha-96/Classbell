/**
 * Factual, concise institution-specific Bangladesh prompt modules.
 * Only the matching module is appended when selected or detected.
 */
export const BD_TYPE_MODULES = {
  school: `MODULE [SCHOOL]:
Classes ৬ষ্ঠ-১০ম; sections ক/খ/গ or A/B/C; shifts প্রভাতি/দিবা; Bangla or English version. Common subject short forms: বাং ১ম/২য়, ইং ১ম/২য়, উ. গণিত, BGS/বাংলাদেশ ও বিশ্বপরিচয়, ICT, ধর্ম, কৃষি, শারীরিক শিক্ষা. Exam names: অর্ধবার্ষিক, বার্ষিক, প্রাক-নির্বাচনী, নির্বাচনী/টেস্ট. Keep printed Bangla names in Bangla.`,

  board_exam: `MODULE [SSC/HSC BOARD EXAM]:
Extract date, day, subject, 3-digit subject code (exact), and start/end time. If written (সৃজনশীল/CQ) and MCQ are listed as parts of the same exam, keep ONE exam entry with the full start-to-end range and record the part split in "notes". Practical exams on separate dates are separate exam entries.`,

  college_hsc: `MODULE [COLLEGE / HSC]:
Classes একাদশ/দ্বাদশ (XI/XII); groups বিজ্ঞান (Science), মানবিক (Humanities), ব্যবসায় শিক্ষা (Business Studies); sections and shifts if printed. Keep printed Bangla/English subject titles verbatim.`,

  nu_college: `MODULE [NATIONAL UNIVERSITY COLLEGE]:
Honours or Degree Pass years (১ম-৪র্থ বর্ষ) and departments/groups. NU course codes are usually numeric: copy them EXACTLY as printed in subjectCode; never reformat or guess missing titles.`,

  madrasa: `MODULE [MADRASA]:
Dakhil, Alim, Fazil, Kamil, or Qawmi levels. Subject names may mix Bangla and Arabic (e.g. কুরআন মাজিদ ও তাজবিদ, হাদিস শরিফ, আকাইদ ও ফিকহ, আরবি ১ম/২য়). Keep Arabic and Bangla script verbatim as printed; never translate.`,

  polytechnic: `MODULE [POLYTECHNIC]:
Semesters (1st-8th / ১ম-৮ম পর্ব), technologies/departments, shifts (1st/2nd shift), theory vs practical, practical groups (A/B). Copy numeric subject codes EXACTLY as printed in subjectCode.`,

  university: `MODULE [UNIVERSITY]:
Extract course codes, sections, credit hours, labs/sessionals, trimester/semester, and alternate-week sessionals (isBiweekly = true when 0.75 credit or odd/even/alternate week is printed). Shorthand day codes (S=Sun, M=Mon, T=Tue, W=Wed, R=Thu, F=Fri, A=Sat; ST, MW, RA) apply ONLY when a legend or surrounding cells confirm that convention; otherwise set low confidence.`,

  coaching: `MODULE [COACHING]:
Extract batch names into "batch" and expand multi-day patterns like শনি-সোম-বুধ into one entry per day. Keep model test / weekly exam entries as kind "exam".`,

  medical_dental: `MODULE [MEDICAL / DENTAL COLLEGE]:
Capture phase, batch, and ward/card rotation labels. If rotation dates, batch splits, or group rules are unclear from the sheet, set needsReview = true and reviewReason = "Rotation rule unclear".`,

  english_medium: `MODULE [ENGLISH MEDIUM]:
Capture grade/level, section, period times, and printed subject titles/codes verbatim. If an elective split or subject code is unclear, set needsReview = true instead of guessing.`,
} as const;

export type KnowledgeModuleId = keyof typeof BD_TYPE_MODULES;
