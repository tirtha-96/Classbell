import fs from "fs";
import path from "path";
import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  ROUTINE_RESPONSE_SCHEMA_DEF,
  VERIFICATION_PROMPT,
} from "../shared/routine-config.ts";

const rootDir = process.cwd();

const workerOut = path.join(rootDir, "cloudflare-worker/src/generated-spec.ts");
const workerBanner = `// AUTO-GENERATED from shared/routine-config.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.\n`;
const workerBody = `${workerBanner}
export const MODEL_CONFIG = ${JSON.stringify(MODEL_CONFIG, null, 2)} as const;

export const EXTRACTION_PROMPT = ${JSON.stringify(EXTRACTION_PROMPT)};

export const VERIFICATION_PROMPT = ${JSON.stringify(VERIFICATION_PROMPT)};

export const RESPONSE_SCHEMA = ${JSON.stringify(ROUTINE_RESPONSE_SCHEMA_DEF, null, 2)} as const;
`;

fs.mkdirSync(path.dirname(workerOut), { recursive: true });
fs.writeFileSync(workerOut, workerBody, "utf8");

const androidAssetsDir = path.join(rootDir, "android-app/app/src/main/assets");
fs.mkdirSync(androidAssetsDir, { recursive: true });
fs.writeFileSync(
  path.join(androidAssetsDir, "routine-config.json"),
  JSON.stringify(
    {
      modelConfig: MODEL_CONFIG,
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      responseSchema: ROUTINE_RESPONSE_SCHEMA_DEF,
    },
    null,
    2
  ),
  "utf8"
);

const vectorsSrc = path.join(rootDir, "tests/fixtures/shared-vectors.json");
if (fs.existsSync(vectorsSrc)) {
  const androidTestResDir = path.join(rootDir, "android-app/app/src/test/resources");
  fs.mkdirSync(androidTestResDir, { recursive: true });
  fs.copyFileSync(vectorsSrc, path.join(androidTestResDir, "shared-vectors.json"));
}

console.log("[sync-shared-config] Synced shared prompts, models, schema, and test vectors.");
