import type { AppLanguage } from "../types/classbell";

export const DEVELOPER_GEMINI_TERMS_PLACEHOLDER =
  "[DEVELOPER: verify the current Gemini API Additional Terms regarding how Google may use data sent through unpaid/free-tier services, then write this section accordingly.]";

export const WORKER_D1_STATS_FIELDS = {
  table: "daily_stats",
  columns: ["date", "metric", "count"] as const,
  metrics: [
    "analyses",
    "success",
    "failures",
    "call1",
    "call2",
    "flagged",
    "max_tokens",
    "rate_429",
    "model_fail:<modelId>",
  ] as const,
};

export interface PrivacyPolicySection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  isDeveloperPlaceholder?: boolean;
}

export interface PrivacyPolicyDocument {
  title: string;
  subtitle: string;
  staticUrlLabel: string;
  backToSettingsLabel: string;
  sections: PrivacyPolicySection[];
}

export { FIRST_SCAN_NOTICE } from "./firstScanNotice";

export const PRIVACY_POLICY_CONTENT: Record<AppLanguage, PrivacyPolicyDocument> = {
  bn: {
    title: "গোপনীয়তা নীতি (Privacy Policy)",
    subtitle: "ClassBell (ক্লাসবেল) কীভাবে আপনার ডেটা সংরক্ষণ ও প্রক্রিয়া করে — কোড অনুযায়ী বাস্তব তথ্য।",
    staticUrlLabel: "স্ট্যাটিক পেজ খুলুন (/privacy)",
    backToSettingsLabel: "সেটিংসে ফিরে যান",
    sections: [
      {
        id: "local-storage",
        heading: "১. রুটিন ডেটা শুধু আপনার ডিভাইসে থাকে",
        paragraphs: [
          "আপনার সব রুটিন, ক্লাস তালিকা, বাদ দেওয়া তারিখ, অ্যালার্ম সেটিংস, অফলাইন স্ক্যান কিউ এবং ঐচ্ছিক নিজের Gemini API key শুধুমাত্র আপনার ডিভাইসেই সংরক্ষিত থাকে (ওয়েব অ্যাপে ব্রাউজারের localStorage ও IndexedDB-তে, এবং Android অ্যাপে Room ডাটাবেজ, DataStore ও Android Keystore-এ)।",
          "অ্যাপটি ব্যবহার করতে কোনো অ্যাকাউন্ট বা সাইন-ইন বাধ্যতামূলক নয়। রুটিন ম্যানুয়ালি যোগ করা, CR ফাইল/লিংক/QR ইমপোর্ট, অ্যালার্ম ও ব্যাকআপ সবই অ্যাকাউন্ট ছাড়া অফলাইনে কাজ করে।",
        ],
      },
      {
        id: "image-transfer",
        heading: "২. ছবি কখন এবং কোথায় পাঠানো হয়",
        paragraphs: [
          "আপনি স্ক্যান শুরু না করা পর্যন্ত কোনো ছবি বা PDF আপনার ডিভাইসের বাইরে যায় না।",
          "সাধারণ ফ্রি স্ক্যান ব্যবহার করলে ছবিটি আমাদের Cloudflare Worker প্রক্সিতে পাঠানো হয়, যা কেবল রুটিনের টেবিল পড়ার জন্য সেটিকে Google Gemini API-তে ফরোয়ার্ড করে।",
          "আপনি যদি Settings থেকে আপনার নিজের Gemini API key সেট করেন, তাহলে ছবিটি আমাদের Cloudflare Worker-এ না গিয়ে সরাসরি আপনার ডিভাইস থেকে Google Gemini API-তে পাঠানো হয়। আপনার নিজের API key কখনোই আমাদের সার্ভারে পাঠানো হয় না।",
        ],
      },
      {
        id: "result-cache",
        heading: "৩. এক্সট্র্যাক্ট করা রুটিন টেক্সট ক্যাশ (সর্বোচ্চ ৬০ দিন)",
        paragraphs: [
          "একই রুটিন বারবার AI দিয়ে স্ক্যান হওয়া এড়াতে, সফলভাবে যাচাই হওয়া এক্সট্র্যাক্ট করা রুটিন JSON টেক্সট সর্বোচ্চ ৬০ দিন পর্যন্ত ক্যাশ করা হয়।",
          "এই ক্যাশটি ছবির SHA-256 ফিঙ্গারপ্রিন্ট এবং প্রম্পট/স্কিমা ভার্সন কী (`rc:{version}:{hash}`) দিয়ে সংরক্ষিত থাকে। মূল ছবি কখনোই ক্যাশে বা সার্ভারে সংরক্ষণ করা হয় না।",
        ],
      },
      {
        id: "gemini-terms-placeholder",
        heading: "৪. Google Gemini API ডেটা ব্যবহারের শর্তাবলী",
        paragraphs: [DEVELOPER_GEMINI_TERMS_PLACEHOLDER],
        isDeveloperPlaceholder: true,
      },
      {
        id: "d1-stats",
        heading: "৫. Cloudflare D1-এ সংরক্ষিত ব্যবহারের পরিসংখ্যান",
        paragraphs: [
          "আমাদের Cloudflare Worker-এর D1 ডাটাবেজের `daily_stats` টেবিলে শুধুমাত্র দৈনিক সামগ্রিক সংখ্যা রাখা হয় (কলাম: `date`, `metric`, `count`)। এতে কোনো ছবি, শিক্ষার্থীর নাম/রোল বা রুটিনের বিষয়বস্তু সংরক্ষণ করা হয় না।",
          "সংরক্ষিত মেট্রিকগুলো হলো:",
        ],
        bullets: [
          "`analyses` — মোট স্ক্যান অনুরোধের সংখ্যা",
          "`success` — সফলভাবে সম্পন্ন স্ক্যানের সংখ্যা",
          "`failures` — ব্যর্থ স্ক্যানের সংখ্যা",
          "`call1` এবং `call2` — প্রথম ধাপ ও দ্বিতীয় ধাপের যাচাই কলের সংখ্যা",
          "`flagged` — রিভিউ প্রয়োজন এমন ফলাফলের সংখ্যা",
          "`max_tokens` — আউটপুট লিমিটে পৌঁছানো কলের সংখ্যা",
          "`rate_429` — রেট-লিমিট বা দৈনিক সীমা পূর্ণ হওয়ার সংখ্যা",
          "`model_fail:<modelId>` — নির্দিষ্ট মডেল অনুযায়ী ব্যর্থতার সংখ্যা",
        ],
      },
      {
        id: "delete-data",
        heading: "৬. কীভাবে আপনার সব ডেটা মুছবেন",
        paragraphs: [
          "আপনি যেকোনো সময় Settings → Privacy Policy & Data Controls → Delete all data (অথবা Android-এ Settings → সব ডেটা মুছে ফেলুন) থেকে এই ডিভাইসের সব ডেটা স্থায়ীভাবে মুছে ফেলতে পারেন।",
          "এতে আপনার সব রুটিন, ক্লাস এন্ট্রি, বাদ দেওয়া তারিখ, সেটিংস, অফলাইন স্ক্যান কিউ, লোকাল ক্যাশ এবং সেভ করা নিজের API key মুছে যাবে।",
        ],
      },
    ],
  },
  en: {
    title: "Privacy Policy",
    subtitle: "What ClassBell actually stores and sends, based directly on the app and Worker code.",
    staticUrlLabel: "Open standalone page (/privacy)",
    backToSettingsLabel: "Back to Settings",
    sections: [
      {
        id: "local-storage",
        heading: "1. Routine data stays on your device",
        paragraphs: [
          "Your routines, class schedules, skipped dates, reminder settings, offline scan queue, and optional personal Gemini API key are stored only on your device (browser localStorage and IndexedDB on Web; Room database, DataStore, and Android Keystore on Android).",
          "No account is required to use ClassBell. Manual entry, CR file/link/QR import, saved schedules, reminders, and JSON backups all work locally without signing in.",
        ],
      },
      {
        id: "image-transfer",
        heading: "2. When and where images are sent",
        paragraphs: [
          "Images and PDFs never leave your device unless you actively tap scan.",
          "With the default shared free scan, the selected image is sent to our Cloudflare Worker proxy, which forwards it to the Google Gemini API solely to parse the timetable.",
          "If you configure your own optional Gemini API key in Settings, images are sent directly from your device to the Google Gemini API and never pass through our Cloudflare Worker. Your personal API key is never sent to our Worker.",
        ],
      },
      {
        id: "result-cache",
        heading: "3. Extracted routine text cache (up to 60 days)",
        paragraphs: [
          "To avoid repeat AI calls when classmates upload the same timetable, our proxy caches only the validated extracted routine JSON text (never images) for up to 60 days.",
          "Cached results are keyed by an image SHA-256 fingerprint and prompt/schema version (`rc:{version}:{hash}`). Your device also keeps a local JSON-only cache so re-scanning the same image makes zero network calls.",
        ],
      },
      {
        id: "gemini-terms-placeholder",
        heading: "4. Google Gemini API data usage terms",
        paragraphs: [DEVELOPER_GEMINI_TERMS_PLACEHOLDER],
        isDeveloperPlaceholder: true,
      },
      {
        id: "d1-stats",
        heading: "5. Aggregate usage statistics stored in Cloudflare D1",
        paragraphs: [
          "Our Cloudflare Worker stores only aggregate daily counters in the D1 `daily_stats` table with three columns: `date` (YYYY-MM-DD), `metric` (text), and `count` (integer). No images, no student names/roll numbers, and no routine content are stored in D1 statistics.",
          "The exact metrics recorded in `daily_stats` are:",
        ],
        bullets: [
          "`analyses` — total analysis requests",
          "`success` — completed extractions",
          "`failures` — failed extractions",
          "`call1` and `call2` — first-pass extraction and second-pass verification call counts",
          "`flagged` — extractions containing flagged/low-confidence entries",
          "`max_tokens` — responses hitting the output token limit",
          "`rate_429` — rate-limit or daily-cap rejections",
          "`model_fail:<modelId>` — failure count per Gemini model ID",
        ],
      },
      {
        id: "delete-data",
        heading: "6. How to delete all your data",
        paragraphs: [
          "Go to Settings → Privacy Policy & Data Controls → Delete all data (on Android: Settings → Delete all my data) at any time.",
          "This permanently clears all saved routines, class entries, skipped dates, settings, offline scan queue, local scan cache, AI pause state, and any optional personal Gemini API key stored on this device.",
        ],
      },
    ],
  },
};
