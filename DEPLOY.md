# ClassBell (ক্লাসবেল) — Zero-to-Production Free Deploy Guide

Follow this file from top to bottom. Every step clearly states whether it is a **Manual step (you do once)** or **Already automated**, and shows the **exact expected output / URL** after each step.

---

## Overview: What Is Automated vs. Manual

- **Already automated (in this repo):**
  - Shared prompt/schema/validator sync (`npm run sync:shared`)
  - Secret hygiene preflight (`npm run preflight`)
  - Worker staging + production environments (`cloudflare-worker/wrangler.toml`), D1 migrations (`0001_init.sql`), `GLOBAL_DAILY_CAP`, strict CORS, `APP_SECRET_PREVIOUS` overlap rotation, and `/admin/stats`
  - CI checks on every push/PR (`.github/workflows/ci.yml`)
  - Signed APK + AAB + SHA-256 + `latest.json` GitHub Releases on `v*` tags (`.github/workflows/release.yml`)
  - Static PWA build (`npm run build` → `dist/`) and bilingual APK download page (`/download.html`)
- **Manual steps (you do once):**
  1. Create a free Cloudflare account & log into `wrangler`
  2. Create Cloudflare KV + D1 resources and paste their IDs into `cloudflare-worker/wrangler.toml`
  3. Create a free Gemini API key in Google AI Studio and set Wrangler secrets
  4. Generate an outside-repo Android release keystore with `keytool`
  5. Deploy Cloudflare Pages (`dist/`) and push your repo to GitHub with Actions secrets
  6. Tag `v1.0.0` to trigger the first release APK and verify on a real phone

---

## Step 1 — Prerequisites & Secret Scan (Local)

**Manual step:** Install Node.js 22+, Git, and JDK 17 (for `keytool`). In the repo root:

```bash
npm install
npm run sync:shared
npm run preflight
npm test
```

**Expected output:**
- `[preflight] OK — no leaked secrets, keystores, local.properties, or real-world artifacts detected.`
- `3 passed (71)` Vitest tests passing.

---

## Step 2 — Cloudflare Account & Wrangler Login

**Manual step (once):**
1. Sign up for a free Cloudflare account at `https://dash.cloudflare.com`.
2. Authenticate Wrangler locally:

```bash
npx wrangler login
```

**Expected output:** Browser opens, asks to authorize Wrangler, terminal prints `Successfully logged in.`

---

## Step 3 — Create Cloudflare KV & D1 Resources + Apply Migrations

**Manual step (once):** Create staging & production KV namespaces and D1 databases:

```bash
npx wrangler kv namespace create CLASSBELL_CACHE --env staging
npx wrangler kv namespace create CLASSBELL_CACHE --env production
npx wrangler d1 create classbell-stats-staging
npx wrangler d1 create classbell-stats-prod
```

**Expected output:** Four printed IDs (`id = "..."` for KV, `database_id = "..."` for D1).

**Manual step:** Open `cloudflare-worker/wrangler.toml` and replace:
- `REPLACE_WITH_STAGING_KV_ID` / `REPLACE_WITH_STAGING_D1_ID`
- `REPLACE_WITH_PROD_KV_ID` / `REPLACE_WITH_PROD_D1_ID`
- Update `ALLOWED_ORIGIN` under `[env.production.vars]` once you know your Cloudflare Pages URL (Step 6).

Now run the remote D1 schema migrations:

```bash
npm run worker:migrate:staging
npm run worker:migrate
```

**Expected output:** `0001_init.sql` marked ✅ executed on both `classbell-stats-staging` and `classbell-stats-prod`.

---

## Step 4 — Get Free Gemini API Key & Set Worker Secrets

**Manual step (once):**
1. Open Google AI Studio (`https://aistudio.google.com/apikey`) and create a free-tier **Gemini API Key**.
2. Generate two strong random secrets (`APP_SECRET` and `ADMIN_TOKEN`):

```bash
openssl rand -hex 32   # copy as APP_SECRET
openssl rand -hex 32   # copy as ADMIN_TOKEN
```

3. Upload secrets to **staging** and **production** Workers (never commit these to git):

```bash
npx wrangler secret put GEMINI_API_KEY --env staging
npx wrangler secret put APP_SECRET --env staging
npx wrangler secret put ADMIN_TOKEN --env staging

npx wrangler secret put GEMINI_API_KEY --env production
npx wrangler secret put APP_SECRET --env production
npx wrangler secret put ADMIN_TOKEN --env production
```

**Expected output after each command:** `✨ Success! Uploaded secret ...`

---

## Step 5 — Deploy Worker (Staging First, Smoke Test, Then Production)

```bash
npm run deploy:worker:staging
```

**Expected output:**
`Published classbell-proxy-staging (https://classbell-proxy-staging.<your-subdomain>.workers.dev)`

Run the automated smoke test against staging:

```bash
WORKER_URL="https://classbell-proxy-staging.<your-subdomain>.workers.dev" \
APP_SECRET="<your-staging-APP_SECRET>" \
ADMIN_TOKEN="<your-staging-ADMIN_TOKEN>" \
node scripts/smoke-test-worker.mjs
```

**Expected output:**
- `[smoke] /health OK: { ok: true, service: 'classbell-proxy', aiEnabled: true }`
- `[smoke] /v1/analyze-routine HTTP 200 { modelUsed: 'gemini-4-hydrogen', entryCount: ... }`
- `[smoke] /admin/stats OK: { analyses: ..., successRate: 1, ... }`

Deploy production Worker:

```bash
npm run deploy:worker
```

**Expected output:**
`Published classbell-proxy (https://classbell-proxy.<your-subdomain>.workers.dev)`

Save this URL — it is your **`PROXY_BASE_URL`** and **`VITE_WORKER_BASE_URL`**.

---

## Step 6 — Deploy Static Web App + PWA to Cloudflare Pages

1. Build the static SPA + PWA locally to verify:

```bash
VITE_WORKER_BASE_URL="https://classbell-proxy.<your-subdomain>.workers.dev" npm run build
```

**Expected output:** `dist/` built cleanly containing `manifest.webmanifest`, `sw.js`, `download.html`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, and `apple-touch-icon.png`.

2. **Manual step:** Deploy `dist/` to Cloudflare Pages (either CLI or Git integration):

```bash
npx wrangler pages project create classbell --production-branch=main
npx wrangler pages deploy dist --project-name=classbell
```

**Expected output:**
`✨ Deployment complete! Take a peek over at https://classbell.pages.dev` (or your `.pages.dev` subdomain).

3. **Lock Worker CORS to your exact Pages origin:** Edit `cloudflare-worker/wrangler.toml` under `[env.production.vars]`:

```toml
ALLOWED_ORIGIN = "https://classbell.pages.dev"
```

Then redeploy production Worker:

```bash
npm run deploy:worker
```

---

## Step 7 — Generate Outside-Repo Android Keystore

**CRITICAL:** Keep the `.jks` keystore **outside** the repository folder (e.g., `~/keystores/`), and back it up safely (password manager + offline USB). If you lose it, existing users cannot update without uninstalling.

**Manual step (once):**

```bash
mkdir -p ~/keystores
keytool -genkeypair -v \
  -keystore ~/keystores/classbell-release.jks \
  -alias classbell \
  -keyalg RSA -keysize 4096 -validity 10000
```

Convert the keystore to a single-line base64 string for GitHub Actions:

```bash
base64 -w 0 ~/keystores/classbell-release.jks   # macOS: base64 -i ~/keystores/classbell-release.jks | tr -d '\n'
```

**Expected output:** `~/keystores/classbell-release.jks` created + a base64 string copied to your clipboard.

---

## Step 8 — Push to GitHub & Configure Release Secrets

**Manual step:**
1. Create a GitHub repository (e.g. `https://github.com/<your-username>/ClassBell`).
2. Update `<your-username>/<your-repo>` placeholders in:
   - `public/download.html`
   - `android-app/app/build.gradle.kts` (`LATEST_RELEASE_JSON_URL` fallback)
   - `PRIVACY_POLICY.md` (`<your-email@example.com>`)
3. Push code to `main`:

```bash
git add .
git commit -m "Release engineering setup"
git remote add origin https://github.com/<your-username>/ClassBell.git
git push -u origin main
```

**Expected output:** **ClassBell CI** workflow runs on GitHub and turns green (`web-and-worker` + `android` jobs pass).

4. In GitHub → **Settings → Secrets and variables → Actions**, add these 6 repository secrets:
   - `ANDROID_KEYSTORE_BASE64` — base64 output from Step 7
   - `ANDROID_KEYSTORE_PASSWORD` — store password from `keytool`
   - `ANDROID_KEY_ALIAS` — `classbell`
   - `ANDROID_KEY_PASSWORD` — key password from `keytool`
   - `PROXY_BASE_URL` — `https://classbell-proxy.<your-subdomain>.workers.dev`
   - `APP_SECRET` — your production `APP_SECRET` from Step 4

---

## Step 9 — Cut Release `v1.0.0` (Automated APK + AAB + SHA-256 + `latest.json`)

```bash
git tag v1.0.0
git push origin v1.0.0
```

**Expected output:**
- **ClassBell Release** workflow completes (~3–5 min).
- `https://github.com/<your-username>/ClassBell/releases/tag/v1.0.0` contains:
  - `ClassBell.apk` & `ClassBell-v1.0.0.apk`
  - `ClassBell-v1.0.0.aab`
  - `ClassBell-v1.0.0.sha256`
  - `mapping-v1.0.0.txt` (save for de-obfuscating crashes)
  - `latest.json` (used by Android in-app **Settings → Check for updates**)

---

## Step 10 — Install & Verify on Real Android Phone

1. Open `https://classbell.pages.dev/download.html` on your phone (or download `ClassBell.apk` directly from GitHub Releases).
2. Allow **"Unknown apps"** from Chrome/Files when prompted; tap **Install anyway** if Play Protect asks for a first-time sideload scan.
3. Follow every check in **[docs/REAL_PHONE_CHECKLIST.md](./docs/REAL_PHONE_CHECKLIST.md)**.

---

## Operations Runbook

### Kill Switch (Pause AI Immediately)
If free-tier quota spikes or abuse occurs:
```bash
npx wrangler secret put DISABLE_AI --env production   # or set DISABLE_AI = "true" in wrangler.toml and redeploy
npm run deploy:worker
```
Offline OCR, manual routine entry, QR/JSON sharing, and alarms continue working 100%.

### Rollback Worker Deployment
```bash
npx wrangler deployments list --config cloudflare-worker/wrangler.toml --env production
npx wrangler rollback <DEPLOYMENT_ID> --config cloudflare-worker/wrangler.toml --env production
```

### Rotating `APP_SECRET` Without Breaking Existing APKs
1. Generate a new secret (`NEW_SECRET`).
2. Save the current production secret into `APP_SECRET_PREVIOUS` on the Worker first:
   ```bash
   npx wrangler secret put APP_SECRET_PREVIOUS --env production   # paste OLD secret
   npx wrangler secret put APP_SECRET --env production            # paste NEW secret
   ```
3. Update `APP_SECRET` in GitHub Repository Secrets and ship a new tag (`v1.0.1`). Both old and new APKs keep working during the overlap window.
4. Once users upgrade (e.g. after 7–14 days), remove the old secret:
   ```bash
   npx wrangler secret delete APP_SECRET_PREVIOUS --env production
   ```

### Checking Zero-PII Daily Metrics
```bash
curl -H "Authorization: Bearer <ADMIN_TOKEN>" \
  "https://classbell-proxy.<your-subdomain>.workers.dev/admin/stats"
```
