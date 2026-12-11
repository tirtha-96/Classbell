import fs from "fs";
import path from "path";

const ROOT = process.cwd();

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  ".classbell-cache",
  ".wrangler",
  "build",
  ".gradle",
]);

const FORBIDDEN_FILENAMES = new Set([
  "local.properties",
  "signing.properties",
  ".dev.vars",
  ".env",
  ".env.local",
  ".env.production",
]);

const FORBIDDEN_EXTENSIONS = [".jks", ".keystore", ".p12", ".apk", ".aab"];

const SECRET_PATTERNS = [
  { name: "Google API Key (AIza...)", regex: /AIza[0-9A-Za-z_-]{35}/g },
  { name: "Private Key PEM", regex: /-----BEGIN (?:RSA |EC |DSA )?PRIVATE KEY-----/g },
  { name: "GitHub Token", regex: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}/g },
  { name: "Cloudflare / Bearer Token literal", regex: /\bsk-[A-Za-z0-9]{20,}\b/g },
];

const SOURCE_ONLY_PATTERNS = [
  { name: "Personal workers.dev URL", regex: /sid211136\.workers\.dev/g },
];

const findings = [];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");

    if (entry.isDirectory()) {
      if (rel === "tests/real-world") {
        findings.push(`Private directory exists in repo: ${rel} (keep gitignored and outside dist/)`);
        continue;
      }
      walk(full);
      continue;
    }

    if (FORBIDDEN_FILENAMES.has(entry.name)) {
      findings.push(`Sensitive local file present: ${rel}`);
    }
    if (FORBIDDEN_EXTENSIONS.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      findings.push(`Binary/keystore artifact in repo: ${rel}`);
    }

    // Only scan text/source files
    const ext = path.extname(entry.name).toLowerCase();
    if ([".png", ".jpg", ".jpeg", ".webp", ".pdf", ".wav", ".jar", ".ico"].includes(ext)) {
      continue;
    }
    const stat = fs.statSync(full);
    if (stat.size > 1_000_000) continue;
    const content = fs.readFileSync(full, "utf8");
    for (const pat of [...SECRET_PATTERNS, ...SOURCE_ONLY_PATTERNS]) {
      if (rel === "scripts/preflight-check.mjs") continue;
      pat.regex.lastIndex = 0;
      if (pat.regex.test(content)) {
        findings.push(`${pat.name} detected in ${rel}`);
      }
    }
  }
}

walk(ROOT);

// Verify tests/real-world cannot enter dist/ and no API keys leaked into dist/
const distDir = path.join(ROOT, "dist");
const distRealWorld = path.join(distDir, "tests", "real-world");
if (fs.existsSync(distRealWorld)) {
  findings.push("tests/real-world was copied into dist/ production bundle!");
}
if (fs.existsSync(distDir)) {
  const scanDist = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDist(full);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (![".js", ".mjs", ".cjs", ".html", ".json", ".css"].includes(ext)) continue;
      const rel = path.relative(ROOT, full).replace(/\\/g, "/");
      const content = fs.readFileSync(full, "utf8");
      for (const pat of SECRET_PATTERNS) {
        pat.regex.lastIndex = 0;
        if (pat.regex.test(content)) {
          findings.push(`${pat.name} leaked in built bundle ${rel}`);
        }
      }
    }
  };
  scanDist(distDir);
}

// Verify build.gradle.kts does not bake default secret/URL
const gradleFile = path.join(ROOT, "android-app", "app", "build.gradle.kts");
if (fs.existsSync(gradleFile)) {
  const gradleSrc = fs.readFileSync(gradleFile, "utf8");
  const propAppSecretMatch = gradleSrc.match(/val\s+appSecret\s*=\s*propOrEnv\(\s*"APP_SECRET"\s*,\s*"([^"]+)"\s*\)/);
  const directLiteralMatch = gradleSrc.match(/buildConfigField\(\s*"String"\s*,\s*"APP_SECRET"\s*,\s*"([^"$]+)"\s*\)/);
  if (propAppSecretMatch || directLiteralMatch) {
    findings.push("build.gradle.kts appears to hardcode a non-empty fallback APP_SECRET");
  }
}

if (findings.length > 0) {
  console.error("[preflight] FAILED with findings:");
  for (const f of findings) console.error(" -", f);
  process.exit(1);
}

console.log("[preflight] OK — no leaked secrets, keystores, local.properties, or real-world artifacts detected.");
