# Google Play Store Policy Pack (Optional Future Paid Step)

> **Cost Note:** GitHub Releases + `public/download.html` is **100% free**. Publishing on Google Play requires a **one-time $25 USD Google Play Console developer registration fee** and DUNS/identity verification depending on account type.

---

## 1. Release Bundle & Build Adjustments Required for Play

1. Upload the signed **Android App Bundle** (`ClassBell-vX.Y.Z.aab` built by `.github/workflows/release.yml`), **not** the `.apk`.
2. **In-App Updater Compliance:** Google Play forbids apps from downloading and installing `.apk` files outside Google Play (`REQUEST_INSTALL_PACKAGES` / sideloading).
   - `AndroidManifest.xml` intentionally does **not** declare `REQUEST_INSTALL_PACKAGES`.
   - Before uploading to Play Console, either remove/hide the "Check for updates" APK installer button via a `play` flavor flag or point users to Play Store updates only.
3. Retain `mapping-vX.Y.Z.txt` from the GitHub Release and upload it to Play Console → **App bundle explorer → ReTrace mapping file** so R8 stack traces are readable.
4. Keep `packaging { jniLibs { useLegacyPackaging = false } }` (already set in `build.gradle.kts`) to satisfy Google Play's **16 KB page-size alignment** requirement on Android 15+.

---

## 2. Privacy Policy URL

Host `PRIVACY_POLICY.md` publicly (e.g. `https://classbell.pages.dev/privacy` or `https://raw.githubusercontent.com/<user>/<repo>/main/PRIVACY_POLICY.md`) and paste that URL in Play Console → **App content → Privacy policy**.

---

## 3. Data Safety Form Answers

- **Does your app collect or share any of the required user data types?**  
  Yes — *Photos and videos* (transiently transmitted when the user initiates an AI routine scan).
- **Is all of the user data collected by your app encrypted in transit?**  
  **Yes** (HTTPS/TLS between Android app → Cloudflare Worker → Google Gemini API).
- **Do you provide a way for users to request that their data is deleted?**  
  **Yes** (In-app **Settings → Delete all my data** wipes local Room DB & DataStore; no account or permanent server database exists).
- **Data types:**
  - **Photos and videos → Photos:** Collected = No permanent developer retention (ephemeral processing); Ephemeral processing = Yes; User control = Optional (app works offline via manual/QR import); Purpose = App functionality (timetable extraction via Google Gemini API).
- **Accounts / Ads / Analytics SDKs:** None.

---

## 4. Sensitive Permissions Declarations

### `USE_EXACT_ALARM` & `SCHEDULE_EXACT_ALARM`
- **Declared category:** Alarm / Reminder utility (`AlarmManager.setAlarmClock` for exact class & exam alerts).
- **Justification:** Students rely on exact class start/lead-time alerts (`5–15 min` before class or exam) even while the phone is asleep in Doze mode. Inexact `WorkManager` alarms drift up to 15–60 minutes and cause missed classes or exams.

### `USE_FULL_SCREEN_INTENT`
- **Justification:** Core alarm functionality (`ClassAlertActivity` wakes the screen and displays the course title, room pill, time, Snooze, and Dismiss buttons when a class alarm triggers, matching standard alarm clock behavior on Android 14+).

### `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MEDIA_PLAYBACK`
- **Justification:** Plays the user-chosen alarm ringtone continuously (`AlarmForegroundService`) with audio focus until dismissed, snoozed, or auto-stopped (`60s` timeout) when an alarm triggers.

---

## 5. Content Rating & Target Audience
- **Content Rating (IARC):** Everyone / PEGI 3 (educational utility; no UGC feed, no violence, no ads, no in-app purchases).
- **Target Age Group:** 13+ / College & High School Students (avoids under-13 Families Policy obligations unless targeting primary schools explicitly).
