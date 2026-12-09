# Privacy Policy — ClassBell (ক্লাসবেল)

**Last updated:** 2026-12-09  
**Contact:** `<your-email@example.com>`

---

## English

### 1. Summary
ClassBell is a 100% free, ad-free academic timetable reminder app with **no user accounts and no login**. Your routines, classes, exams, ringtone preferences, and skipped dates are stored locally on your device (`Room` SQLite on Android; browser `localStorage` in the web preview).

### 2. What happens when you scan a routine image
- **Manual / Offline import:** If you enter classes manually, import a classmate's QR code / `.json` link, or restore a backup, **no data leaves your device**.
- **Cloud AI scan (opt-in when you tap Scan / Analyze):** The timetable image(s) you select are resized on-device and sent over HTTPS through our Cloudflare Worker proxy (or your local server) to the **Google Gemini API (Unpaid / Free Tier)** solely to extract structured schedule entries.
- **Google Gemini Unpaid Services Terms disclosure:** Because ClassBell uses the free-tier Gemini API to stay 100% free, under the *Google Gemini API Additional Terms of Service for Unpaid Services*, Google may use submitted inputs and generated outputs to provide, maintain, and improve Google products and services, and human reviewers may inspect content disconnected from any Google account. **Do not include sensitive personal information** (such as phone numbers, home addresses, NID numbers, or private IDs) in routine photos.
- **Proxy image handling:** The Cloudflare Worker does not log images, extracted course titles, or keys. A short-lived SHA-256 hash cache (`7 days` TTL) of identical uploaded requests may be stored in Cloudflare KV/D1 strictly to avoid duplicate Gemini calls and protect free-tier quota.

### 3. Anonymous usage counters & telemetry
- There are **no advertising SDKs, crash trackers, or user-identifying analytics**.
- The Cloudflare Worker stores **aggregate daily counters only** (total analyses, success count, failures, Call-1/Call-2 counts, flagged rate, `MAX_TOKENS` rate, `429` rate, per-model failures) inside Cloudflare D1/KV. These counters contain zero images, zero routine text, and zero user identifiers.

### 4. Device permissions (Android)
- **Notifications (`POST_NOTIFICATIONS`)**: Show class & exam alerts.
- **Exact Alarms (`USE_EXACT_ALARM` / `SCHEDULE_EXACT_ALARM`)**: Ring alarms on time in Doze mode.
- **Full-Screen Intent (`USE_FULL_SCREEN_INTENT`)**: Display the class alarm screen while locked.
- **Ignore Battery Optimizations**: Optional user-granted exemption so OEM task killers do not silence morning alarms.

### 5. Deleting your data
- **Android:** Open **Settings → Delete all my data**, or uninstall ClassBell / clear app storage in Android Settings.
- **Web Preview:** Open **Settings → Delete all my data**, or clear site data in your browser.

---

## বাংলা (Bangla)

### ১. সংক্ষিপ্ত বিবরণ
ক্লাসবেল (ClassBell) একটি সম্পূর্ণ ফ্রি এবং বিজ্ঞাপনবিহীন অ্যাপ। এতে **কোনো অ্যাকাউন্ট বা লগইন লাগে না**। আপনার রুটিন, ক্লাস, পরীক্ষা ও অ্যালার্ম সেটিংস আপনার ডিভাইসেই সংরক্ষিত থাকে।

### ২. রুটিনের ছবি স্ক্যান করলে কী হয়
- **অফলাইন / ম্যানুয়াল ব্যবহার:** ম্যানুয়ালি ক্লাস যোগ করলে বা সহপাঠীর QR / `.json` লিংক ইম্পোর্ট করলে কোনো তথ্য ইন্টারনেটে যায় না।
- **ক্লাউড AI স্ক্যান:** আপনি যখন **Analyze / Scan** চাপেন, কেবল রুটিনের টেবিল পড়ার জন্য ছবিটি HTTPS প্রক্সির মাধ্যমে **Google Gemini API (ফ্রি টিয়ার)**-এ পাঠানো হয়।
- **Google Gemini ফ্রি-টিয়ার শর্ত:** অ্যাপটি ১০০% ফ্রি রাখতে Gemini-এর Unpaid/Free টিয়ার ব্যবহার করা হয়েছে। Google-এর শর্তানুযায়ী, ফ্রি টিয়ারে পাঠানো ইনপুট/আউটপুট Google পণ্যের মানোন্নয়নে ব্যবহার করতে পারে এবং অ্যাকাউন্ট থেকে বিচ্ছিন্ন অবস্থায় মানব রিভিউয়ার তা পর্যালোচনা করতে পারেন। তাই ছবিতে **ব্যক্তিগত বা গোপন তথ্য রাখবেন না**।
- **প্রক্সি লগিং:** আমাদের Cloudflare Worker-এ কোনো ছবি, ক্লাসের নাম বা ব্যক্তিগত তথ্য লগ করা হয় না; কেবল ডুপ্লিকেট কোটা বাঁচাতে সাময়িক SHA-256 ক্যাশ এবং দৈনিক মোট সংখ্যার (অ্যানোনিমাস) হিসাব রাখা হয়।

### ৩. আপনার সব ডেটা মুছে ফেলা
- **অ্যান্ড্রয়েড বা ওয়েব অ্যাপ:** **Settings → Delete all my data (সব ডেটা মুছে ফেলুন)** চাপুন অথবা অ্যাপটি আনইনস্টল করুন।

### ৪. যোগাযোগ
গোপনীয়তা সংক্রান্ত যেকোনো প্রশ্নে যোগাযোগ করুন: `<your-email@example.com>`
