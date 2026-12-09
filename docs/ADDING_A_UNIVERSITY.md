# Adding a New University / Institution Format

ClassBell keeps all parsing, validation, and test fixtures synchronized across **Web TypeScript**, **Cloudflare Worker**, and **Android Kotlin**. Follow these 5 steps whenever supporting a new Bangladeshi university or board format:

1. **Add a Synthetic Fixture (`tests/fixtures/`):**
   - Never commit private student photos into git (`tests/real-world/` is gitignored).
   - Add a synthetic HTML/SVG or test case in `tests/fixtures/` representing the new grid layout (day codes, room prefixes like `AB-4`, or roll-number format).
   - Render it cleanly via `npm run fixtures:render`.

2. **Update Shared Normalization Rules (if new day/room/date shorthand exists):**
   - Update `shared/routineValidator.ts` (`expandDayCodes`, `normalizedValuesEqual`, time/room normalizers).
   - Mirror the identical rule in `android-app/app/src/main/java/com/classbell/bd/engine/RoutineValidator.kt`.

3. **Add Shared Cross-Platform Test Vectors:**
   - Append the new input → expected output cases to `shared/shared-vectors.json` (`timeVectors`, `dayVectors`, `normalizationVectors`).

4. **Sync Shared Assets:**
   ```bash
   npm run sync:shared
   ```
   This updates `cloudflare-worker/src/generated-spec.ts`, `android-app/app/src/main/assets/`, and `android-app/app/src/test/resources/shared-vectors.json`.

5. **Run Both Test Suites:**
   - Web & Worker: `npm test && npm run lint && npm run preflight`
   - Android unit tests: `cd android-app && gradle testDebugUnitTest`
