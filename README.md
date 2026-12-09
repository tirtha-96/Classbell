# ClassBell (ক্লাসবেল)

Bangladeshi academic routine & exam-schedule reminder app (**Native Android Kotlin/Compose** + **Static PWA Web Preview** + **Cloudflare Worker Gemini Proxy**).

- **100% Free:** Zero login, zero ads, zero paid SDKs.
- **Bangladeshi Formats:** Supports university grids (`ST`/`MW`/`RA`), Bangla/mixed school/college/madrasa/polytechnic tables, exam schedules, and seat plans.
- **Zero Silent Mistakes:** Dual-pass Gemini extraction (`EXTRACTION_PROMPT` + `VERIFICATION_PROMPT`), normalized field-by-field diffing, and tiered review (`info` / `amber` / `red`).
- **Offline Classmate Sharing:** 1-tap CR JSON / QR code / deep link import with zero AI quota.

## Architecture

```mermaid
flowchart LR
  User["Student Device (Android APK / Web PWA)"]
  Local["On-Device Storage\n(Room SQLite / localStorage)\n+ Shared Validator"]
  Worker["Cloudflare Worker\n(classbell-proxy)\nStaging & Production"]
  KV["Cloudflare KV / D1\n(SHA-256 Cache, Cooldowns,\nCaps & Zero-PII Stats)"]
  Gemini["Google Gemini API\n(Free Tier Fallback Chain)"]
  GH["GitHub Releases\n(Signed APK, AAB,\nSHA-256, latest.json)"]

  User -->|Offline alarms, widgets, QR share| Local
  User -->|HTTPS + X-App-Secret or Locked Origin| Worker
  Worker --> KV
  Worker -->|x-goog-api-key| Gemini
  User -->|Check for updates + SHA-256 verify| GH
```

## Repository Structure

- `shared/` — Single source of truth for prompts, schema (`routine-config.ts`), validation/normalization (`routineValidator.ts`), and test vectors (`shared-vectors.json`). Sync via `npm run sync:shared`.
- `android-app/` — Native Kotlin + Jetpack Compose + Room + WorkManager + `AlarmManager` Android app (primary product).
- `cloudflare-worker/` — Stateless zero-PII proxy (`src/worker.ts`), D1 migrations (`migrations/`), and `wrangler.toml` staging/production environments.
- `src/` — React + Vite + Tailwind static SPA / PWA preview mirroring Android validation & review UX.
- `server.ts` — Local full-stack Express dev server for AI Studio / local Node preview.
- `docs/` — Format support matrix, university onboarding guide, release checklist, real-phone OEM checklist, and Play Store policy pack.

## Environment Variables

Copy `.env.example` to `.env` for local preview (`server.ts` or static SPA against Worker):

| Variable | Where Used | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | `server.ts` & Worker Secret | Free-tier Gemini API key (never shipped to APK or SPA) |
| `VITE_WORKER_BASE_URL` | Static SPA (`npm run build`) | Cloudflare Worker URL for Cloudflare Pages deployment |
| `DISABLE_AI` | `server.ts` & Worker Vars | Kill switch (`"true"` pauses AI calls gracefully) |
| `APP_SECRET` | Worker Secret & Android Build | Shared client header (`APP_SECRET_PREVIOUS` supported during rotation) |
| `ADMIN_TOKEN` | Worker Secret | Bearer token for zero-PII `GET /admin/stats` |
| `GLOBAL_DAILY_CAP` | Worker Vars | Daily request ceiling safely under Gemini free quota |

## Local Development

```bash
npm install
npm run sync:shared
npm test
npm run lint
npm run dev
```

For production deployment of Worker, Cloudflare Pages PWA, and signed Android GitHub Releases, follow **[DEPLOY.md](./DEPLOY.md)**.
