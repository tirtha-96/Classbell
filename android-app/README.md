# ClassBell (ক্লাসবেল) — Native Android App

ClassBell converts photos of Bangladeshi school, college, madrasa, polytechnic, or university routines and exam schedules into reliable offline-first pop-up notifications and alarms.

## Architecture Highlights

- **100% Zero-Setup for Students**: No user login, no API key screen, no ads, and no paid dependencies.
- **Cloudflare Worker Proxy (`CloudflareProxyAnalyzer`)**: Routine images are sent to `BuildConfig.PROXY_BASE_URL` with an `X-App-Secret` header. The raw `GEMINI_API_KEY` stays strictly on your Cloudflare Worker so you can rotate keys or adjust prompts without releasing an APK update.
- **Swappable `RoutineAnalyzer`**:
  1. `CloudflareProxyAnalyzer` (default primary)
  2. `GeminiViaFirebaseAiLogic` (stub ready for Firebase AI Logic + Play Integrity App Check)
  3. `OfflineMlKitAnalyzer` (on-device ML Kit text-block clustering + Bangla-digit regex)
- **1-Tap CR Routine Share**: Class Representatives (CRs) can export any verified routine as a compact `.json` file or Messenger/WhatsApp share link so classmates import it in 1 tap completely offline with zero AI quota.
- **Bangladeshi OEM Reliability**: Built-in checklist + 3-step Bangla/English guidance for Xiaomi/Redmi/POCO, Samsung, Oppo/Realme, Vivo/iQOO, Infinix/Tecno/itel, and Walton/Symphony.

## Local Build Setup

1. Copy `local.properties.example` to `local.properties`.
2. Deploy `../cloudflare-worker` and fill in:
   ```properties
   PROXY_BASE_URL=https://classbell-proxy.<your-subdomain>.workers.dev
   APP_SECRET=your-shared-app-secret
   ```
3. Add `HindSiliguri-Regular.ttf`, `HindSiliguri-Medium.ttf`, and `HindSiliguri-Bold.ttf` into `app/src/main/res/font/` (downloadable from Google Fonts) and open `android-app/` in Android Studio Ladybug+.

> **Public Play Store Release Note**: Before shipping publicly on Google Play, move the proxy behind Firebase AI Logic with Play Integrity App Check (`GeminiViaFirebaseAiLogic`) or enforce strict Cloudflare rate-limiting + attestation so the endpoint cannot be abused outside the official APK.
