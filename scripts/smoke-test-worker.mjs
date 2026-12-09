import fs from "fs";
import path from "path";

const WORKER_URL = (process.env.WORKER_URL || "").replace(/\/$/, "");
const APP_SECRET = process.env.APP_SECRET || "";
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";

if (!WORKER_URL) {
  console.error("Usage: WORKER_URL=https://classbell-proxy-staging.<subdomain>.workers.dev APP_SECRET=... ADMIN_TOKEN=... node scripts/smoke-test-worker.mjs");
  process.exit(1);
}

async function run() {
  // 1. /health
  const healthRes = await fetch(`${WORKER_URL}/health`);
  const health = await healthRes.json();
  if (!healthRes.ok || !health.ok) {
    throw new Error(`/health failed (${healthRes.status}): ${JSON.stringify(health)}`);
  }
  console.log("[smoke] /health OK:", health);

  // 2. Analyze rendered university fixture if APP_SECRET is provided
  const fixturePath = path.join(process.cwd(), "tests", "fixtures", "rendered", "university_st_mw_ra.png");
  if (!APP_SECRET) {
    console.warn("[smoke] Skipping /v1/analyze-routine (APP_SECRET not set).");
  } else if (!fs.existsSync(fixturePath)) {
    console.warn(`[smoke] Fixture not found at ${fixturePath}, skipping analyze test.`);
  } else {
    const base64 = fs.readFileSync(fixturePath).toString("base64");
    const analyzeRes = await fetch(`${WORKER_URL}/v1/analyze-routine`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-App-Secret": APP_SECRET,
        "X-Install-Id": `smoke-${Date.now()}`,
      },
      body: JSON.stringify({
        today: new Date().toISOString().slice(0, 10),
        routineTypeHint: "weekly",
        images: [{ mimeType: "image/png", base64 }],
      }),
    });
    const analyzeBody = await analyzeRes.json();
    console.log(`[smoke] /v1/analyze-routine HTTP ${analyzeRes.status}`, {
      modelUsed: analyzeBody.modelUsed,
      entryCount: analyzeBody.result?.entries?.length ?? 0,
      error: analyzeBody.error,
    });
    if (analyzeRes.status !== 200 && analyzeRes.status !== 429 && analyzeRes.status !== 503) {
      throw new Error(`Unexpected analyze status ${analyzeRes.status}: ${JSON.stringify(analyzeBody)}`);
    }
  }

  // 3. /admin/stats auth & counter readback
  const unauthStats = await fetch(`${WORKER_URL}/admin/stats`);
  if (unauthStats.status !== 401) {
    throw new Error(`Expected /admin/stats without token to return 401, got ${unauthStats.status}`);
  }
  if (ADMIN_TOKEN) {
    const statsRes = await fetch(`${WORKER_URL}/admin/stats`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    const stats = await statsRes.json();
    if (!statsRes.ok) {
      throw new Error(`/admin/stats failed (${statsRes.status}): ${JSON.stringify(stats)}`);
    }
    console.log("[smoke] /admin/stats OK:", stats);
  } else {
    console.warn("[smoke] ADMIN_TOKEN not set; verified /admin/stats rejects unauthenticated requests.");
  }

  console.log("[smoke] Worker smoke test complete.");
}

run().catch((err) => {
  console.error("[smoke] FAILED:", err);
  process.exit(1);
});
