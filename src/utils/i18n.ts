import type { AppLanguage, DayCode } from "../types/classbell";

export const DAYS_ORDER: DayCode[] = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"];

export const DAY_LABELS: Record<DayCode, { en: string; shortEn: string; bn: string; shortBn: string }> = {
  SAT: { en: "Saturday", shortEn: "Sat", bn: "শনিবার", shortBn: "শনি" },
  SUN: { en: "Sunday", shortEn: "Sun", bn: "রবিবার", shortBn: "রবি" },
  MON: { en: "Monday", shortEn: "Mon", bn: "সোমবার", shortBn: "সোম" },
  TUE: { en: "Tuesday", shortEn: "Tue", bn: "মঙ্গলবার", shortBn: "মঙ্গল" },
  WED: { en: "Wednesday", shortEn: "Wed", bn: "বুধবার", shortBn: "বুধ" },
  THU: { en: "Thursday", shortEn: "Thu", bn: "বৃহস্পতিবার", shortBn: "বৃহঃ" },
  FRI: { en: "Friday", shortEn: "Fri", bn: "শুক্রবার", shortBn: "শুক্র" },
};

export const SUBJECT_ACCENTS = [
  { bg: "bg-blue-600", soft: "bg-blue-50 dark:bg-blue-950/40", text: "text-blue-700 dark:text-blue-300", border: "border-blue-200 dark:border-blue-800/60" },
  { bg: "bg-emerald-600", soft: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-300", border: "border-emerald-200 dark:border-emerald-800/60" },
  { bg: "bg-indigo-600", soft: "bg-indigo-50 dark:bg-indigo-950/40", text: "text-indigo-700 dark:text-indigo-300", border: "border-indigo-200 dark:border-indigo-800/60" },
  { bg: "bg-teal-600", soft: "bg-teal-50 dark:bg-teal-950/40", text: "text-teal-700 dark:text-teal-300", border: "border-teal-200 dark:border-teal-800/60" },
  { bg: "bg-sky-600", soft: "bg-sky-50 dark:bg-sky-950/40", text: "text-sky-700 dark:text-sky-300", border: "border-sky-200 dark:border-sky-800/60" },
  { bg: "bg-rose-600", soft: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-300", border: "border-rose-200 dark:border-rose-800/60" },
];

export function formatDigits(input: string | number, banglaDigits: boolean): string {
  const str = String(input);
  if (!banglaDigits) return str;
  const bn = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return str.replace(/[0-9]/g, (d) => bn[Number(d)] ?? d);
}

export function formatMinutes12h(totalMinutes: number, lang: AppLanguage, banglaDigits: boolean): string {
  const h24 = Math.floor(totalMinutes / 60) % 24;
  const min = totalMinutes % 60;
  const suffix =
    lang === "bn"
      ? h24 < 12
        ? "সকাল"
        : h24 < 16
        ? "দুপুর"
        : h24 < 19
        ? "বিকাল"
        : "রাত"
      : h24 >= 12
      ? "PM"
      : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const timeStr = `${h12}:${String(min).padStart(2, "0")}`;
  return lang === "bn"
    ? `${suffix} ${formatDigits(timeStr, banglaDigits)}`
    : `${formatDigits(timeStr, banglaDigits)} ${suffix}`;
}

export function formatRange(startMin: number, endMin: number, lang: AppLanguage, banglaDigits: boolean): string {
  return `${formatMinutes12h(startMin, lang, banglaDigits)} – ${formatMinutes12h(endMin, lang, banglaDigits)}`;
}

export const STRINGS = {
  en: {
    brand: "ClassBell",
    brandNative: "ক্লাসবেল",
    greetingMorning: "Good morning",
    greetingAfternoon: "Good afternoon",
    greetingEvening: "Good evening",
    greetingNight: "Good night",
    nextClass: "Next class",
    addRoutine: "Add routine",
    todayTimeline: "Today's timeline",
    weekView: "Week view",
    noClassesToday: "No classes left today",
    emptyTitle: "Your routine is empty",
    emptyDesc: "Snap or upload a photo of your routine, or import a classmate's CR link offline.",
    skipToday: "Skip today",
    skippedLabel: "Skipped today",
    vacationBanner: "Vacation mode active — reminders paused",
    permissionWarning: "Reminders may not work reliably. Open Reliability Checklist to fix permissions.",
    shareWithClassmates: "Share Routine with Classmates",
    crShareSub: "Exports a compact file & offline link so classmates import in 1 tap with zero AI quota.",
    copyShareLink: "Copy Messenger / WhatsApp Link",
    downloadJsonFile: "Download .json File",
    importRoutineBtn: "Import CR JSON / Link",
    looksRightBtn: "Looks right — set reminders",
    addMissingClass: "Add missing class",
    whichSection: "Which section or group is yours?",
    amberWarning: "Some entries are highlighted in amber. You can save now or tap any item to fix it.",
    privacyTitle: "Photo privacy notice",
    privacyBody:
      "ClassBell needs no account; your routines stay on this device. When you tap Analyze, your routine image is sent via our proxy to Google Gemini (free tier) only to parse the timetable. Under Google Gemini API Unpaid Services Terms, Google may use submitted inputs/outputs to improve products and human reviewers may inspect them disconnected from any account — do not include personal or confidential information.",
    keepPhotoLabel: "Keep original photo locally for quick zoom reference",
    continueBtn: "Continue",
    cancelBtn: "Cancel",
    analyzingSteps: [
      "Cleaning & rotating photo (3072 px max)",
      "Reading timetable cells & Bangla/English text",
      "Checking rooms, times, credits & overlaps",
      "Running second-pass audit on flagged entries",
    ],
    photoUnclearTitle: "Photo not clear enough",
    photoUnclearTips: [
      "Hold the phone flat directly above the page",
      "Use bright, even daylight without shadows or glare",
      "Include the entire table headers and day column",
    ],
    retakeBtn: "Choose another photo",
    tryAgainBtn: "Try again",
    continueAnywayBtn: "Continue to review anyway",
    testReminderBtn: "Send a test reminder in 1 minute",
    didItRing: "Did the pop-up or alarm fire?",
    yesWorked: "Yes, it worked",
    noShowFix: "No, show brand fix",
    onboardingSlides: [
      {
        title: "Snap any routine photo",
        desc: "Printed sheets, Facebook group screenshots, hand-drawn tables, Bangla or English — ClassBell reads them in seconds.",
      },
      {
        title: "Room, Class & Time upfront",
        desc: "Pop-up alerts put your Room Number in a high-contrast pill right above the Class Name and Time.",
      },
      {
        title: "Works 100% offline & zero setup",
        desc: "No login, no API key setup, no ads. Once saved or imported from a CR, alarms fire even without internet.",
      },
    ],
    downloadApkBtn: "Download Android APK",
    austCampusLabel: "Ahsanullah University of Science & Technology (AUST)",
    tabs: {
      home: "Home",
      routines: "Routines",
      reliable: "Reliable",
      settings: "Settings",
    },
  },
  bn: {
    brand: "ক্লাসবেল",
    brandNative: "ClassBell",
    greetingMorning: "শুভ সকাল",
    greetingAfternoon: "শুভ অপরাহ্ণ",
    greetingEvening: "শুভ সন্ধ্যা",
    greetingNight: "শুভ রাত্রি",
    nextClass: "পরবর্তী ক্লাস",
    addRoutine: "রুটিন যোগ করুন",
    todayTimeline: "আজকের ক্লাস তালিকা",
    weekView: "সাপ্তাহিক ভিউ",
    noClassesToday: "আজ আর কোনো ক্লাস নেই",
    emptyTitle: "এখনও কোনো রুটিন যোগ করা হয়নি",
    emptyDesc: "রুটিনের ছবি তুলুন বা আপলোড করুন, অথবা সহপাঠীর CR লিংক অফলাইনে ইম্পোর্ট করুন।",
    skipToday: "আজ বাদ দিন",
    skippedLabel: "আজকের জন্য বাদ",
    vacationBanner: "ছুটির মোড চালু — রিমাইন্ডার সাময়িক বন্ধ",
    permissionWarning: "রিমাইন্ডার ঠিকমতো কাজ নাও করতে পারে। অনুমতি ঠিক করতে রिलाয়্যাবিলিটি চেকলিস্ট দেখুন।",
    shareWithClassmates: "সহপাঠীদের সাথে রুটিন শেয়ার করুন",
    crShareSub: "ক্লাসের সবার জন্য ছোট .json ফাইল বা লিংক তৈরি হয় — ১ ট্যাপে অফলাইনে ইম্পোর্ট করা যায়, কোনো কোটা লাগে না।",
    copyShareLink: "মেসেঞ্জার / হোয়াটসঅ্যাপ লিংক কপি",
    downloadJsonFile: ".json ফাইল ডাউনলোড",
    importRoutineBtn: "CR ফাইল বা লিংক ইম্পোর্ট",
    looksRightBtn: "সব ঠিক আছে — রিমাইন্ডার সেট করুন",
    addMissingClass: "বাদ পড়া ক্লাস যোগ করুন",
    whichSection: "আপনার শাখা বা সেকশন কোনটি?",
    amberWarning: "হলুদ চিহ্নিত ক্লাসগুলো যাচাই করে নিলে ভালো হয়, তবে চাইলে এখনই সেভ করতে পারেন।",
    privacyTitle: "ছবির গোপনীয়তা তথ্য",
    privacyBody:
      "ক্লাসবেলে কোনো অ্যাকাউন্ট লাগে না এবং আপনার রুটিন এই ডিভাইসেই থাকে। স্ক্যান করলে রুটিনের ছবি কেবল টেবিল পড়ার জন্য আমাদের প্রক্সির মাধ্যমে Google Gemini (ফ্রি টিয়ার)-এ পাঠানো হয়। Google Gemini Unpaid Services শর্তানুযায়ী Google পণ্যের মানোন্নয়নে এটি ব্যবহার বা অ্যাকাউন্ট-বিহীনভাবে পর্যালোচনা করতে পারে — তাই ব্যক্তিগত বা গোপনীয় তথ্য যুক্ত করবেন না।",
    keepPhotoLabel: "জুম করে দেখার জন্য মূল ছবি ফোনে সংরক্ষণ করুন",
    continueBtn: "এগিয়ে যান",
    cancelBtn: "বাতিল",
    analyzingSteps: [
      "ছবি পরিষ্কার ও সোজা করা হচ্ছে (সর্বোচ্চ ৩০৭২ px)",
      "রুটিনের ঘর ও বাংলা/ইংরেজি লেখা পড়া হচ্ছে",
      "কক্ষ নম্বর, সময়, ক্রেডিট ও ওভারল্যাপ যাচাই হচ্ছে",
      "সন্দেহজনক ঘরগুলোতে দ্বিতীয় ধাপের নিরীক্ষা চলছে",
    ],
    photoUnclearTitle: "ছবিটি যথেষ্ট স্পষ্ট নয়",
    photoUnclearTips: [
      "ফোনটি কাগজের ঠিক ওপরে সোজা করে ধরুন",
      "উজ্জ্বল আলোয় ছায়া ও ঝলকানি এড়িয়ে ছবি তুলুন",
      "সময়ের হেডার ও দিনের কলামসহ পুরো টেবিল ফ্রেমে রাখুন",
    ],
    retakeBtn: "অন্য ছবি দিন",
    tryAgainBtn: "আবার চেষ্টা করুন",
    continueAnywayBtn: "তবুও রিভিউতে যান",
    testReminderBtn: "১ মিনিটে টেস্ট রিমাইন্ডার পাঠান",
    didItRing: "পপ-আপ বা অ্যালার্ম কি বেজেছে?",
    yesWorked: "হ্যাঁ, কাজ করেছে",
    noShowFix: "না, সমাধান দেখান",
    onboardingSlides: [
      {
        title: "যেকোনো রুটিনের ছবি দিন",
        desc: "প্রিন্ট করা রুটিন, ফেসবুক গ্রুপের স্ক্রিনশট, হাতে লেখা কাগজ, বাংলা বা ইংরেজি — ক্লাসবেল কয়েক সেকেন্ডেই পড়ে ফেলে।",
      },
      {
        title: "কক্ষ, ক্লাস ও সময় সবার আগে",
        desc: "পপ-আপ নোটিফিকেশনে কক্ষ নম্বর বড় করে দেখা যায়, সাথে ক্লাসের নাম ও সময়।",
      },
      {
        title: "সম্পূর্ণ অফলাইন ও কোনো সেটআপ ছাড়াই",
        desc: "লগইন, এপিআই কী বা বিজ্ঞাপন নেই। একবার সেভ বা CR থেকে ইম্পোর্ট করলে ইন্টারনেট ছাড়াই অ্যালার্ম বাজে।",
      },
    ],
    downloadApkBtn: "অ্যান্ড্রয়েড APK ডাউনলোড",
    austCampusLabel: "আহছানউল্লা বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয় (AUST)",
    tabs: {
      home: "হোম",
      routines: "রুটিন",
      reliable: "নির্ভরযোগ্যতা",
      settings: "সেটিংস",
    },
  },
};

export function getGreetingAndTimeForTimeZone(
  date: Date,
  timeZoneSetting: string | undefined,
  lang: AppLanguage,
  banglaDigits: boolean
): { greeting: string; formattedTime: string; timeZone: string } {
  const detectedZone =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka"
      : "Asia/Dhaka";
  const timeZone =
    !timeZoneSetting || timeZoneSetting === "auto" ? detectedZone : timeZoneSetting;

  let hour = date.getHours();
  let formattedTime = "";

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const hourPart = parts.find((p) => p.type === "hour")?.value;
    if (hourPart !== undefined) {
      const parsed = Number(hourPart);
      if (!Number.isNaN(parsed)) {
        hour = parsed === 24 ? 0 : parsed;
      }
    }

    const displayRaw = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
    formattedTime = formatDigits(displayRaw, banglaDigits);
  } catch {
    hour = date.getHours();
    formattedTime = formatMinutes12h(hour * 60 + date.getMinutes(), lang, banglaDigits);
  }

  const t = STRINGS[lang];
  let greeting: string;
  if (hour >= 5 && hour < 12) {
    greeting = t.greetingMorning;
  } else if (hour >= 12 && hour < 17) {
    greeting = t.greetingAfternoon;
  } else if (hour >= 17 && hour < 21) {
    greeting = t.greetingEvening;
  } else {
    greeting = t.greetingNight;
  }

  return { greeting, formattedTime, timeZone };
}
