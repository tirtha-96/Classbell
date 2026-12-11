import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  EXTRACTION_PROMPT,
  MODEL_CONFIG,
  ROUTINE_RESPONSE_SCHEMA_DEF,
  VERIFICATION_PROMPT,
} from "../shared/routine-config.ts";
import { ERROR_CODES } from "../shared/errorCodes.ts";
import { BD_CORE_KNOWLEDGE } from "../shared/bd-knowledge/core.ts";
import { BD_TYPE_MODULES } from "../shared/bd-knowledge/modules.ts";

const rootDir = process.cwd();

const knowledgeBundle = {
  core: BD_CORE_KNOWLEDGE,
  modules: BD_TYPE_MODULES,
};

const specCacheVersionInput = JSON.stringify({
  extractionPrompt: EXTRACTION_PROMPT,
  verificationPrompt: VERIFICATION_PROMPT,
  schema: ROUTINE_RESPONSE_SCHEMA_DEF,
  models: [MODEL_CONFIG.roles.call1, MODEL_CONFIG.roles.call2],
  knowledgeModules: knowledgeBundle,
});
const CACHE_VERSION = crypto
  .createHash("sha256")
  .update(specCacheVersionInput)
  .digest("hex")
  .slice(0, 12);

const workerOut = path.join(rootDir, "cloudflare-worker/src/generated-spec.ts");
const workerBanner = `// AUTO-GENERATED from shared/routine-config.ts & shared/bd-knowledge/ by scripts/sync-shared-config.mjs. Do NOT edit manually.\n`;
const workerBody = `${workerBanner}
export const CACHE_VERSION = ${JSON.stringify(CACHE_VERSION)} as const;

export const MODEL_CONFIG = ${JSON.stringify(MODEL_CONFIG, null, 2)} as const;

export const EXTRACTION_PROMPT = ${JSON.stringify(EXTRACTION_PROMPT)};

export const VERIFICATION_PROMPT = ${JSON.stringify(VERIFICATION_PROMPT)};

export const BD_CORE_KNOWLEDGE = ${JSON.stringify(BD_CORE_KNOWLEDGE)};

export const BD_TYPE_MODULES = ${JSON.stringify(BD_TYPE_MODULES, null, 2)} as const;

export const RESPONSE_SCHEMA = ${JSON.stringify(ROUTINE_RESPONSE_SCHEMA_DEF, null, 2)} as const;
`;

fs.mkdirSync(path.dirname(workerOut), { recursive: true });
fs.writeFileSync(workerOut, workerBody, "utf8");

// Sync self-contained BD knowledge composer for Cloudflare Worker
const bdKnowledgeIndexSrc = fs.readFileSync(path.join(rootDir, "shared/bd-knowledge/index.ts"), "utf8")
  .replace(/import \{ BD_CORE_KNOWLEDGE \} from "\.\/core";\s*\n/, "")
  .replace(/import \{ BD_TYPE_MODULES, type KnowledgeModuleId \} from "\.\/modules";\s*\n/, "")
  .replace(
    /export \{ BD_CORE_KNOWLEDGE, BD_TYPE_MODULES, type KnowledgeModuleId \};/,
    `import { BD_CORE_KNOWLEDGE, BD_TYPE_MODULES } from "./generated-spec";\nexport type KnowledgeModuleId = keyof typeof BD_TYPE_MODULES;\nexport { BD_CORE_KNOWLEDGE, BD_TYPE_MODULES };`
  );
fs.writeFileSync(
  path.join(rootDir, "cloudflare-worker/src/generated-bd-knowledge.ts"),
  `// AUTO-GENERATED from shared/bd-knowledge/ by scripts/sync-shared-config.mjs. Do NOT edit manually.\n${bdKnowledgeIndexSrc}`,
  "utf8"
);

const workerErrorsOut = path.join(rootDir, "cloudflare-worker/src/generated-error-codes.ts");
const workerErrorsBanner = `// AUTO-GENERATED from shared/errorCodes.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.\n`;
const workerErrorsBody = `${workerErrorsBanner}
export const ERROR_CODES = ${JSON.stringify(ERROR_CODES, null, 2)} as const;

export type ClassBellErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
`;
fs.writeFileSync(workerErrorsOut, workerErrorsBody, "utf8");

const cacheKeySrc = fs.readFileSync(path.join(rootDir, "shared/cacheKey.ts"), "utf8");
fs.writeFileSync(
  path.join(rootDir, "cloudflare-worker/src/generated-cache-key.ts"),
  `// AUTO-GENERATED from shared/cacheKey.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.\n${cacheKeySrc}`,
  "utf8"
);

const validatorSrc = fs.readFileSync(path.join(rootDir, "shared/routineValidator.ts"), "utf8");
fs.writeFileSync(
  path.join(rootDir, "cloudflare-worker/src/generated-validator.ts"),
  `// AUTO-GENERATED from shared/routineValidator.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.\n${validatorSrc}`,
  "utf8"
);

const androidAssetsDir = path.join(rootDir, "android-app/app/src/main/assets");
fs.mkdirSync(androidAssetsDir, { recursive: true });
fs.writeFileSync(
  path.join(androidAssetsDir, "routine-config.json"),
  JSON.stringify(
    {
      cacheVersion: CACHE_VERSION,
      modelConfig: MODEL_CONFIG,
      extractionPrompt: EXTRACTION_PROMPT,
      verificationPrompt: VERIFICATION_PROMPT,
      bdKnowledge: knowledgeBundle,
      responseSchema: ROUTINE_RESPONSE_SCHEMA_DEF,
    },
    null,
    2
  ),
  "utf8"
);

fs.writeFileSync(
  path.join(androidAssetsDir, "error-codes.json"),
  JSON.stringify(ERROR_CODES, null, 2),
  "utf8"
);

const vectorsSrc = path.join(rootDir, "tests/fixtures/shared-vectors.json");
if (fs.existsSync(vectorsSrc)) {
  const androidTestResDir = path.join(rootDir, "android-app/app/src/test/resources");
  fs.mkdirSync(androidTestResDir, { recursive: true });
  fs.copyFileSync(vectorsSrc, path.join(androidTestResDir, "shared-vectors.json"));
}

console.log("[sync-shared-config] Synced shared prompts, BD knowledge modules, models, schema, status codes, and test vectors.");
