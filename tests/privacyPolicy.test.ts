import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEVELOPER_GEMINI_TERMS_PLACEHOLDER,
  FIRST_SCAN_NOTICE,
  PRIVACY_POLICY_CONTENT,
  WORKER_D1_STATS_FIELDS,
} from "../src/data/privacyPolicy";

const ROOT = process.cwd();

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Privacy Policy disclosures & first-scan notice", () => {
  it("matches exact required Bengali first-scan notice and button labels", () => {
    expect(FIRST_SCAN_NOTICE.bn.body).toBe(
      "স্ক্যান করলে ছবিটা Google এর AI তে পাঠানো হবে। ছবিতে নাম বা রোল নম্বর থাকলে চাইলে আগে ঢেকে বা কেটে নিন।",
    );
    expect(FIRST_SCAN_NOTICE.bn.confirmBtn).toBe("বুঝেছি, স্ক্যান করুন");
    expect(FIRST_SCAN_NOTICE.bn.readPrivacyBtn).toBe("Privacy Policy পড়ুন");
    expect(FIRST_SCAN_NOTICE.en.body.length).toBeGreaterThan(20);
    expect(FIRST_SCAN_NOTICE.en.confirmBtn.length).toBeGreaterThan(3);
    expect(FIRST_SCAN_NOTICE.en.readPrivacyBtn).toContain("Privacy Policy");
  });

  it("includes the exact verbatim developer placeholder in in-app policy (en & bn), static /privacy page, markdown, and Android", () => {
    const expected =
      "[DEVELOPER: verify the current Gemini API Additional Terms regarding how Google may use data sent through unpaid/free-tier services, then write this section accordingly.]";
    expect(DEVELOPER_GEMINI_TERMS_PLACEHOLDER).toBe(expected);

    for (const lang of ["en", "bn"] as const) {
      const doc = PRIVACY_POLICY_CONTENT[lang];
      const sectionIds = doc.sections.map((s) => s.id);
      expect(sectionIds).toEqual([
        "local-storage",
        "image-transfer",
        "result-cache",
        "gemini-terms-placeholder",
        "d1-stats",
        "delete-data",
      ]);
      const placeholderSection = doc.sections.find((s) => s.id === "gemini-terms-placeholder");
      expect(placeholderSection?.isDeveloperPlaceholder).toBe(true);
      expect(placeholderSection?.paragraphs).toContain(expected);
    }

    const staticHtml = readText("public/privacy/index.html");
    expect(staticHtml).toContain(expected);
    expect(staticHtml).toContain('lang="en"');
    expect(staticHtml).toContain('id="policy-en"');
    expect(staticHtml).toContain('id="policy-bn"');

    const rootMd = readText("PRIVACY_POLICY.md");
    expect(rootMd).toContain(expected);

    const androidMain = readText("android-app/app/src/main/java/com/classbell/bd/MainActivity.kt");
    expect(androidMain).toContain(expected);
  });

  it("documents every D1 daily_stats metric actually recorded by cloudflare-worker/src/worker.ts", () => {
    const workerSource = readText("cloudflare-worker/src/worker.ts");
    const migrationSql = readText("cloudflare-worker/migrations/0001_init.sql");

    expect(migrationSql).toContain(`CREATE TABLE IF NOT EXISTS ${WORKER_D1_STATS_FIELDS.table}`);
    for (const col of WORKER_D1_STATS_FIELDS.columns) {
      expect(migrationSql).toContain(col);
    }

    const matches = [...workerSource.matchAll(/incrementStat\(\s*env\s*,\s*[^,]+\s*,\s*([^)]+?)\s*\)/g)];
    expect(matches.length).toBeGreaterThan(0);

    const observedMetrics = new Set<string>();
    for (const m of matches) {
      const arg = m[1].trim();
      if (arg.startsWith('"') && arg.endsWith('"')) {
        observedMetrics.add(arg.slice(1, -1));
      } else if (arg.startsWith("`model_fail:")) {
        observedMetrics.add("model_fail:<modelId>");
      } else if (arg === 'isVerify ? "call2" : "call1"') {
        observedMetrics.add("call1");
        observedMetrics.add("call2");
      } else {
        throw new Error(`Unexpected incrementStat metric expression in worker.ts: ${arg}`);
      }
    }

    expect([...observedMetrics].sort()).toEqual([...WORKER_D1_STATS_FIELDS.metrics].sort());

    const staticHtml = readText("public/privacy/index.html");
    for (const metric of WORKER_D1_STATS_FIELDS.metrics) {
      const escaped = metric.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      expect(staticHtml.includes(metric) || staticHtml.includes(escaped)).toBe(true);
    }
  });

  it("contains no unverified legal claims about Gemini Unpaid Services Terms or human reviewers", () => {
    const filesToCheck = [
      "src/data/privacyPolicy.ts",
      "src/utils/i18n.ts",
      "public/privacy/index.html",
      "PRIVACY_POLICY.md",
      "android-app/app/src/main/res/values/strings.xml",
      "android-app/app/src/main/res/values-bn/strings.xml",
      "android-app/app/src/main/java/com/classbell/bd/MainActivity.kt",
    ];
    for (const relPath of filesToCheck) {
      const content = readText(relPath);
      expect(content, `Unexpected claim in ${relPath}`).not.toMatch(/Unpaid Services Terms/i);
      expect(content, `Unexpected claim in ${relPath}`).not.toMatch(/human reviewers/i);
    }
  });

  it("keeps Android Bengali strings aligned with the exact first-scan notice and buttons", () => {
    const bnXml = readText("android-app/app/src/main/res/values-bn/strings.xml");
    expect(bnXml).toContain(
      "স্ক্যান করলে ছবিটা Google এর AI তে পাঠানো হবে। ছবিতে নাম বা রোল নম্বর থাকলে চাইলে আগে ঢেকে বা কেটে নিন।",
    );
    expect(bnXml).toContain("বুঝেছি, স্ক্যান করুন");
    expect(bnXml).toContain("Privacy Policy পড়ুন");
  });

  it("serves static /privacy page in server.ts and excludes /privacy from PWA navigate fallback", () => {
    const serverTs = readText("server.ts");
    const viteConfig = readText("vite.config.ts");
    expect(serverTs).toContain('"/privacy"');
    expect(viteConfig).toContain("privacy");
  });
});
