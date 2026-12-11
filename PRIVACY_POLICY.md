# Privacy Policy — ClassBell (ক্লাসবেল)

**Last updated:** 2026-12-10  
**Standalone static page:** `/privacy` (`public/privacy/index.html`)

---

## English

### 1. Routine data stays on your device
Your routines, class schedules, exam dates, skipped dates, reminder settings, offline scan queue, and optional personal Gemini API key are stored only on your device (browser `localStorage` and `IndexedDB` on Web; `Room`, `DataStore`, and `Android Keystore` on Android).

No account or sign-in is required to use ClassBell. Manual entry, CR file/link/QR import, saved schedules, reminders, and JSON backups all work locally without an account.

### 2. When and where images are sent
Images and PDFs never leave your device unless you actively tap scan.
- **Default shared scan:** Selected image(s) are sent over HTTPS to our Cloudflare Worker proxy, which forwards them to the Google Gemini API solely to parse the timetable.
- **Optional personal API key (BYOK):** If you save your own Gemini API key in Settings, images are sent directly from your device to the Google Gemini API and bypass our Cloudflare Worker. Your personal API key is never sent to our Worker.

### 3. Extracted routine text cache (up to 60 days)
To avoid repeat AI calls for the same timetable, our proxy caches only the validated extracted routine JSON text (never images) for up to **60 days**, keyed by an image SHA-256 fingerprint and prompt/schema version (`rc:{version}:{hash}`). Your device also keeps a local JSON-only cache so re-scanning the same image makes zero network calls.

### 4. Google Gemini API data usage terms
[DEVELOPER: verify the current Gemini API Additional Terms regarding how Google may use data sent through unpaid/free-tier services, then write this section accordingly.]

### 5. Aggregate usage statistics stored in Cloudflare D1
Our Cloudflare Worker stores only aggregate daily counters in the D1 `daily_stats` table with three columns: `date`, `metric`, and `count`. No images, student names/roll numbers, or routine content are stored in D1 statistics.

The exact metrics recorded in `daily_stats` are:
- `analyses` — total analysis requests
- `success` — completed extractions
- `failures` — failed extractions
- `call1` and `call2` — first-pass extraction and second-pass verification calls
- `flagged` — extractions containing flagged/low-confidence entries
- `max_tokens` — responses hitting the output token limit
- `rate_429` — rate-limit or daily-cap rejections
- `model_fail:<modelId>` — failure count per Gemini model ID

### 6. How to delete all your data
Go to **Settings → Privacy Policy & Data Controls → Delete all data** (on Android: **Settings → Delete all my data**) to permanently delete all routines, entries, skipped dates, settings, offline queue items, local cache, and any optional personal Gemini API key on this device.

---

## বাংলা (Bangla)

### ১. রুটিন ডেটা শুধু আপনার ডিভাইসে থাকে
আপনার সব রুটিন, ক্লাস তালিকা, পরীক্ষার তারিখ, বাদ দেওয়া তারিখ, অ্যালার্ম সেটিংস, অফলাইন স্ক্যান কিউ এবং ঐচ্ছিক নিজের Gemini API key শুধুমাত্র আপনার ডিভাইসেই সংরক্ষিত থাকে (ওয়েব অ্যাপে ব্রাউজারের `localStorage` ও `IndexedDB`-তে, এবং Android অ্যাপে `Room`, `DataStore` ও `Android Keystore`-এ)। ব্যবহারের জন্য কোনো অ্যাকাউন্ট বা লগইন বাধ্যতামূলক নয়।

### ২. ছবি কখন এবং কোথায় পাঠানো হয়
আপনি স্ক্যান শুরু না করা পর্যন্ত কোনো ছবি বা PDF আপনার ডিভাইসের বাইরে যায় না।
- **সাধারণ স্ক্যান:** ছবি আমাদের Cloudflare Worker প্রক্সিতে যায়, যা কেবল রুটিনের টেবিল পড়ার জন্য সেটিকে Google Gemini API-তে ফরোয়ার্ড করে।
- **নিজের API key (ঐচ্ছিক):** আপনি Settings-এ নিজের Gemini API key সেট করলে ছবি সরাসরি আপনার ডিভাইস থেকে Google Gemini API-তে যায় এবং আমাদের Worker-এ যায় না।

### ৩. এক্সট্র্যাক্ট করা রুটিন টেক্সট ক্যাশ (সর্বোচ্চ ৬০ দিন)
একই ছবি বারবার AI দিয়ে স্ক্যান হওয়া এড়াতে কেবল যাচাইকৃত এক্সট্র্যাক্ট করা রুটিন JSON টেক্সট (কখনোই ছবি নয়) সর্বোচ্চ **৬০ দিন** পর্যন্ত ক্যাশ করা হয়, ছবির SHA-256 ফিঙ্গারপ্রিন্ট কী (`rc:{version}:{hash}`) দিয়ে।

### ৪. Google Gemini API ডেটা ব্যবহারের শর্তাবলী
[DEVELOPER: verify the current Gemini API Additional Terms regarding how Google may use data sent through unpaid/free-tier services, then write this section accordingly.]

### ৫. Cloudflare D1-এ সংরক্ষিত ব্যবহারের পরিসংখ্যান
আমাদের Cloudflare Worker-এর D1 ডাটাবেজের `daily_stats` টেবিলে কেবল দৈনিক মোট সংখ্যা (`date`, `metric`, `count`) রাখা হয়: `analyses`, `success`, `failures`, `call1`, `call2`, `flagged`, `max_tokens`, `rate_429`, এবং `model_fail:<modelId>`। এতে কোনো ছবি বা রুটিনের বিষয়বস্তু সংরক্ষণ করা হয় না।

### ৬. সব ডেটা যেভাবে মুছবেন
**Settings → Privacy Policy & Data Controls → Delete all data** (Android-এ **Settings → সব ডেটা মুছে ফেলুন**) থেকে এই ডিভাইসের সব ডেটা স্থায়ীভাবে মুছে ফেলতে পারবেন।
