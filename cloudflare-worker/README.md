# ClassBell Cloudflare Worker Proxy (Zero Key Exposure in APK)

This lightweight Cloudflare Worker acts as a free-tier relay between the ClassBell Android app and Google's Gemini API so `GEMINI_API_KEY` is never shipped inside the APK and can be rotated anytime without releasing an app update.

## Setup (Free Tier — 100,000 requests/day)

1. Install Wrangler:
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. Set your Gemini API key and a lightweight app shared secret:
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put APP_SECRET
   ```
3. Deploy:
   ```bash
   npx wrangler deploy
   ```
4. Verify your deployed URL (`https://classbell-proxy.<your-subdomain>.workers.dev`) and the matching `APP_SECRET` in `android-app/local.properties`.

> For public Play Store scale, pair this Worker with Cloudflare Rate Limiting rules or migrate to Firebase AI Logic + Play Integrity App Check via `GeminiViaFirebaseAiLogic.kt`.
