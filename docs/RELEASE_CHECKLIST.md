# Pre-Release Checklist

Run before tagging any `v*` release:

- [ ] `npm run sync:shared` exits 0 with no uncommitted drift in generated files
- [ ] `npm run preflight` exits 0 (no `AIza...`, `APP_SECRET`, `local.properties`, keystores, personal subdomains, or `tests/real-world/` leaks)
- [ ] `bun audit` checked (0 unresolved high/critical runtime vulnerabilities)
- [ ] `npm run lint` (`tsc --noEmit`) passes with 0 errors
- [ ] `npm test` (`tests/validator.test.ts`, `tests/fixtures.test.ts`, `cloudflare-worker/src/worker.test.ts`) passes 100%
- [ ] `VITE_WORKER_BASE_URL=<prod-url> npm run build` succeeds and `dist/` contains `manifest.webmanifest`, `sw.js`, PNG icons, and `download.html`
- [ ] Staging Worker smoke test passed (`node scripts/smoke-test-worker.mjs`)
- [ ] `PRIVACY_POLICY.md` contact email and `public/download.html` + `build.gradle.kts` repository URLs contain real repository values (no `<your-...>` placeholders)
- [ ] Outside-repo Android release keystore backed up safely and GitHub Actions secrets verified
- [ ] Real-phone checklist (`docs/REAL_PHONE_CHECKLIST.md`) passed on the signed release APK
