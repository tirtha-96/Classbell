# ClassBell Routine Extraction Evaluation Harness

This evaluation harness measures extraction accuracy across real Bangladeshi school, college, madrasa, polytechnic, National University, university, medical/dental, coaching, and English-medium routines — and tracks our primary safety metric:

> **SILENT ERROR RATE** — the percentage of extracted fields that are **wrong AND NOT flagged amber/red** in Review. ClassBell must never silently save a wrong time, day, date, room, or subject.

## Privacy Rule (Important)

- **Routine images are NEVER committed to Git.** `.gitignore` blocks `eval/cases/**/*.{png,jpg,jpeg,webp,pdf}` and `eval/.cache/`.
- Only sanitized `*.expected.json` ground-truth files, this README, and the scorer/runner are committed.
- Always strip student names, roll numbers, and seat numbers before saving a ground-truth file (the app's **Export Eval JSON (no PII)** button does this automatically).

## Step-by-Step: Adding a New Evaluation Case

1. **Scan the routine in the ClassBell app**
   - Open ClassBell → **Add Routine**.
   - Optionally select the **Institution & class hints** (matching how a real student would scan it).
   - Scan or upload the routine image/PDF.

2. **Fix every single entry carefully in Review**
   - Compare every red, amber, and certain card against the original routine image.
   - Correct any wrong day, date, start/end time, subject name, subject code, room, or section.
   - Add any missed rows using **Add missing class**.

3. **Export the sanitized ground-truth JSON**
   - On the Review screen, tap **Export Eval JSON (no PII)**.
   - This downloads `<name>.expected.json` with student names, roll numbers, and seat info stripped out.

4. **Place the ground-truth JSON and local image together**
   - Pick the institution folder under `eval/cases/<type>/`:
     `school`, `college_hsc`, `nu_college`, `madrasa`, `polytechnic`, `university`, `medical_dental`, `coaching`, or `english_medium`.
   - Save the exported JSON as:
     `eval/cases/<type>/<case-name>.expected.json`
   - Place the matching local image (gitignored) right next to it with the exact same stem:
     `eval/cases/<type>/<case-name>.jpg` (or `.png`, `.jpeg`, `.webp`, `.pdf`).

5. **Run the evaluation**
   ```bash
   GEMINI_API_KEY=your_key npm run eval
   ```
   - Results are cached locally in `eval/.cache/` (keyed by image SHA-256 + prompt/schema/knowledge spec version + hints hash), so re-running without prompt changes uses zero Gemini quota.
   - If you don't have local images or a valid `GEMINI_API_KEY`, `npm run eval` skips cleanly with a summary.

6. **Inspect the output & compare with the last report**
   - Each run prints per-institution-type metrics:
     - **Entry Recall & Precision**
     - **Field-level accuracy** (`day`, `date`, `start`, `end`, `room`, `subject`, `code`, `section`)
     - **SILENT ERROR RATE** (target: `0.0%`)
   - Reports are saved with timestamps in `eval/reports/eval-<timestamp>.json`.
   - When a previous report exists in `eval/reports/`, the runner automatically prints a **Compare with last report** delta table showing whether your prompt or validator change improved accuracy and reduced silent errors.
