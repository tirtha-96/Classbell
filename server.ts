import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import JSZip from "jszip";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const PORT = 3000;
const MODEL_FALLBACK_ORDER = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"] as const;

const VISION_PROMPT_TEMPLATE = `You are an expert at reading timetables and routines from photos in Bangladesh (schools, colleges, madrasas, polytechnics, universities). The image may be a printed table, a hand-drawn table, a screenshot, or a photo of a notice board. It can be tilted, blurry, or cropped, and it can contain Bangla text, English text, or both. Today is {TODAY}, timezone Asia/Dhaka. Output JSON only, following the given schema.

Task: extract EVERY class or exam session.

Rules:

First decide the layout: days as rows and time slots as columns, or the reverse, or a plain list, or a period-numbered table where times appear once in a header or legend. Then read cell by cell. Never skip a cell and never mix the content of two cells.
A merged cell that spans several time slots (for example a 3-hour lab) is ONE entry: start of the first slot, end of the last slot.
A cell usually holds a course name or code, a teacher (name or initials) and a room. Keep the original spelling and script. Do NOT translate Bangla to English or English to Bangla.
Convert Bangla digits (০১২৩৪৫৬৭৮৯) to ASCII digits in times, dates and numbers.
Days: শনি/শনিবার = SAT, রবি/রবিবার = SUN, সোম/সোমবার = MON, মঙ্গল/মঙ্গলবার = TUE, বুধ/বুধবার = WED, বৃহস্পতি/বৃহস্পতিবার/বৃহঃ = THU, শুক্র/শুক্রবার = FRI. English: Sat, Sun, Mon, Tue/Tues, Wed, Thu/Thur/Thurs, Fri.
Times: output 24-hour HH:mm. If AM/PM is missing, use Bangladeshi common sense: hours 7 to 11 are morning, 12 is noon, 1 to 6 are afternoon (PM). Classes almost never start before 07:00 or after 21:00. Accept formats like 9:00-10:30, 09.00–10.30, ৯:৩০, 9am.
Period-numbered tables ("1st period", "২য় ঘণ্টা"): take the times from the header or legend and apply them to each period. If a period has no time anywhere, set the time to null and needsReview to true.
Ignore breaks, tiffin or lunch, prayer, assembly, cells marked Free/Off/dash, headers, logos, signatures and notices, unless they are a real class or exam.
If the sheet contains several sections, groups, batches, shifts or departments, output separate entries and fill the "section" field. Do NOT guess which one belongs to the user.
Exam schedules: each exam has a date. Dates in Bangladesh are day/month/year (for example ১২/১২/২৬ means 12 December 2026). Bangla months: জানুয়ারি, ফেব্রুয়ারি, মার্চ, এপ্রিল, মে, জুন, জুলাই, আগস্ট, সেপ্টেম্বর, অক্টোবর, নভেম্বর, ডিসেম্বর. If the year is missing, choose the nearest upcoming date.
NEVER INVENT anything. If something is unreadable or missing, use null, set needsReview to true and give a short reviewReason. A flagged answer is better than a confident wrong one.
For every entry copy the exact text of its cell into sourceText so a human can verify it.
Give an honest confidence from 0.0 to 1.0. Use less than 0.8 when text is blurry, handwritten, cropped or ambiguous.
If the image is not a routine or schedule, return documentType "unknown" with an empty entries list.`;

const ROUTINE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    documentType: {
      type: Type.STRING,
      enum: ["weekly_class_routine", "exam_schedule", "mixed", "unknown"],
    },
    title: { type: Type.STRING, nullable: true },
    institutionHint: { type: Type.STRING, nullable: true },
    weekendDaysDetected: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    sectionsDetected: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    entries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kind: { type: Type.STRING, enum: ["class", "lab", "exam"] },
          dayOfWeek: {
            type: Type.STRING,
            enum: ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"],
            nullable: true,
          },
          date: { type: Type.STRING, nullable: true },
          startTime: { type: Type.STRING, nullable: true },
          endTime: { type: Type.STRING, nullable: true },
          subjectName: { type: Type.STRING, nullable: true },
          subjectCode: { type: Type.STRING, nullable: true },
          teacher: { type: Type.STRING, nullable: true },
          room: { type: Type.STRING, nullable: true },
          building: { type: Type.STRING, nullable: true },
          section: { type: Type.STRING, nullable: true },
          periodNumber: { type: Type.INTEGER, nullable: true },
          confidence: { type: Type.NUMBER },
          needsReview: { type: Type.BOOLEAN },
          reviewReason: { type: Type.STRING, nullable: true },
          sourceText: { type: Type.STRING, nullable: true },
        },
        required: ["kind", "confidence", "needsReview"],
      },
    },
  },
  required: ["documentType", "sectionsDetected", "warnings", "entries"],
};

interface RawExtractedEntry {
  kind: "class" | "lab" | "exam";
  dayOfWeek?: string | null;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacher?: string | null;
  room?: string | null;
  building?: string | null;
  section?: string | null;
  periodNumber?: number | null;
  confidence: number;
  needsReview: boolean;
  reviewReason?: string | null;
  sourceText?: string | null;
}

interface RawExtractedRoutine {
  documentType: "weekly_class_routine" | "exam_schedule" | "mixed" | "unknown";
  title?: string | null;
  institutionHint?: string | null;
  weekendDaysDetected?: string[];
  sectionsDetected?: string[];
  warnings?: string[];
  entries: RawExtractedEntry[];
}

function normalizeBanglaDigits(str: string): string {
  const map: Record<string, string> = {
    "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
    "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
  };
  return str.replace(/[০-৯]/g, (d) => map[d] ?? d);
}

function parseTimeMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const norm = normalizeBanglaDigits(raw.trim());
  const match = norm.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function inferRoomFromText(subjectName?: string | null, sourceText?: string | null): string | null {
  const combined = `${subjectName ?? ""} ${sourceText ?? ""}`;
  const match = combined.match(/\b(?:Room|Rm|R|Hall|Lab|কক্ষ)\s*[-:.#]?\s*([A-Za-z0-9০-৯-]+(?:\s*[A-Za-z0-9])?)/i);
  if (match) {
    return match[0].trim();
  }
  return null;
}

function validateExtractedRoutine(raw: RawExtractedRoutine, defaultDuration = 50) {
  if (raw.documentType === "unknown" || !Array.isArray(raw.entries) || raw.entries.length === 0) {
    return {
      entries: [],
      flaggedCount: 0,
      isPhotoUnclear: true,
      hasIssuesRequiringVerification: true,
    };
  }

  // Deduplicate exact matches
  const seen = new Set<string>();
  const deduped: RawExtractedEntry[] = [];
  for (const e of raw.entries) {
    const key = [
      e.dayOfWeek ?? "",
      e.date ?? "",
      e.startTime ?? "",
      (e.subjectName ?? "").trim().toLowerCase(),
      (e.section ?? "").trim().toLowerCase(),
    ].join("|");
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(e);
    }
  }

  let hardUnclearCount = 0;

  const validated = deduped.map((entry) => {
    const reasons: string[] = [];
    let isHardUnclear = false;
    if (entry.needsReview && entry.reviewReason) reasons.push(entry.reviewReason);

    const parsedStart = parseTimeMinutes(entry.startTime);
    let parsedEnd = parseTimeMinutes(entry.endTime);

    const startMinutes = parsedStart ?? 9 * 60;
    if (parsedStart === null) {
      reasons.push("Start time missing");
      isHardUnclear = true;
    }

    if (parsedEnd === null) {
      parsedEnd = startMinutes + defaultDuration;
    }

    if (startMinutes >= parsedEnd) {
      reasons.push("Start time is not before end time");
      isHardUnclear = true;
    }
    const duration = parsedEnd - startMinutes;
    if (duration < 20 || duration > 240) {
      reasons.push(`Duration unusual (${duration}m)`);
    }
    if (startMinutes < 6 * 60 || parsedEnd > 22 * 60) {
      reasons.push("Time outside 06:00–22:00");
    }

    const resolvedRoom =
      entry.room && entry.room.trim()
        ? entry.room.trim()
        : inferRoomFromText(entry.subjectName, entry.sourceText);

    if (!entry.subjectName || !entry.subjectName.trim()) {
      reasons.push("Subject name missing");
      isHardUnclear = true;
    }

    if (typeof entry.confidence === "number" && entry.confidence < 0.7) {
      reasons.push(`Low confidence (${Math.round(entry.confidence * 100)}%)`);
      isHardUnclear = true;
    }

    if (raw.documentType !== "exam_schedule" && entry.kind !== "exam" && !entry.dayOfWeek) {
      reasons.push("Day of week missing");
      isHardUnclear = true;
    }

    if (isHardUnclear) {
      hardUnclearCount++;
    }

    return {
      ...entry,
      room: resolvedRoom,
      startMinutes,
      endMinutes: Math.max(parsedEnd, startMinutes + 20),
      needsReview: reasons.length > 0 || entry.needsReview,
      reviewReason: [...new Set(reasons)].join("; ") || null,
    };
  });

  // Same-section overlap check
  for (let i = 0; i < validated.length; i++) {
    for (let j = i + 1; j < validated.length; j++) {
      const a = validated[i];
      const b = validated[j];
      const sameSlot =
        (a.dayOfWeek && a.dayOfWeek === b.dayOfWeek) ||
        (a.date && a.date === b.date);
      const sameSection = (a.section ?? "") === (b.section ?? "");
      const overlaps = a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
      if (sameSlot && sameSection && overlaps) {
        a.needsReview = true;
        b.needsReview = true;
        a.reviewReason = [a.reviewReason, `Overlaps with ${b.subjectName ?? "another class"}`]
          .filter(Boolean)
          .join("; ");
        b.reviewReason = [b.reviewReason, `Overlaps with ${a.subjectName ?? "another class"}`]
          .filter(Boolean)
          .join("; ");
      }
    }
  }

  const flaggedCount = validated.filter((e) => e.needsReview).length;
  const isPhotoUnclear =
    validated.length === 0 || hardUnclearCount / validated.length > 0.4;

  return {
    entries: validated,
    flaggedCount,
    isPhotoUnclear,
    hasIssuesRequiringVerification: hardUnclearCount > 0,
  };
}

const analysisCache = new Map<string, { modelUsed: string; extracted: RawExtractedRoutine; validationReport: ReturnType<typeof validateExtractedRoutine> }>();

async function callGeminiWithFallback(
  ai: GoogleGenAI,
  systemInstruction: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>
): Promise<{ modelUsed: string; parsed: RawExtractedRoutine }> {
  let lastError: unknown = null;

  for (const modelId of MODEL_FALLBACK_ORDER) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const config: {
          systemInstruction: string;
          responseMimeType: string;
          responseSchema: typeof ROUTINE_RESPONSE_SCHEMA;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
        } = {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: ROUTINE_RESPONSE_SCHEMA,
        };
        if (modelId === "gemini-4-hydrogen") {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model: modelId,
          contents: { parts },
          config,
        });
        const rawText = (response.text ?? "{}")
          .trim()
          .replace(/^```json\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        const parsed = JSON.parse(rawText) as RawExtractedRoutine;
        return { modelUsed: modelId, parsed };
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        const isTransient =
          msg.includes("429") ||
          msg.includes("rate") ||
          msg.includes("503") ||
          msg.includes("unavailable") ||
          msg.includes("high demand") ||
          msg.includes("500") ||
          msg.includes("overloaded");

        if (msg.includes("404") || msg.includes("not found") || msg.includes("daily") || msg.includes("quota")) {
          break; // try next model immediately
        }
        if (isTransient && attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        // On second transient attempt or any model-specific error, fall back to the next model
        break;
      }
    }
  }
  throw lastError ?? new Error("MODEL_FAILED");
}

function walkCodeFiles(baseDir: string, prefix: string): Array<{ path: string; size: number }> {
  if (!fs.existsSync(baseDir)) return [];
  const results: Array<{ path: string; size: number }> = [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if ((entry.name.startsWith(".") && entry.name !== ".github") || entry.name === "build") continue;
    const full = path.join(baseDir, entry.name);
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...walkCodeFiles(full, rel));
    } else {
      const stat = fs.statSync(full);
      results.push({ path: rel, size: stat.size });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function resolveAllowedProjectFile(relPath: string): string | null {
  const clean = relPath.replace(/^\/+/, "");
  const roots = [
    { prefix: "android-app/", dir: path.resolve(process.cwd(), "android-app") },
    { prefix: "cloudflare-worker/", dir: path.resolve(process.cwd(), "cloudflare-worker") },
  ];
  for (const root of roots) {
    if (clean.startsWith(root.prefix)) {
      const sub = clean.slice(root.prefix.length);
      const resolved = path.resolve(root.dir, sub);
      if (resolved.startsWith(root.dir + path.sep) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    }
  }
  return null;
}

function resolveCompiledApkPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "public/ClassBell.apk"),
    path.resolve(process.cwd(), "public/downloads/ClassBell.apk"),
    path.resolve(process.cwd(), "android-app/app/build/outputs/apk/release/app-release.apk"),
    path.resolve(process.cwd(), "android-app/app/build/outputs/apk/debug/app-debug.apk"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "24mb" }));

  const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      })
    : null;

  app.post("/api/analyze-routine", async (req, res) => {
    try {
      const { images, routineTypeHint = "auto", today, defaultDurationMinutes = 50 } = req.body as {
        images?: Array<{ mimeType: string; base64: string }>;
        routineTypeHint?: "auto" | "weekly" | "exam";
        today?: string;
        defaultDurationMinutes?: number;
      };

      if (!Array.isArray(images) || images.length === 0 || images.length > 4) {
        return res.status(400).json({ errorCode: "INVALID_IMAGES", message: "Please select 1 to 4 routine images." });
      }

      const safeToday =
        typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today)
          ? today
          : new Date().toISOString().slice(0, 10);

      const hash = crypto
        .createHash("sha256")
        .update(JSON.stringify({ images: images.map((i) => i.base64.slice(0, 4096) + i.base64.length), routineTypeHint }))
        .digest("hex");

      const cached = analysisCache.get(hash);
      if (cached) {
        return res.json({ ...cached, callsMade: 0, cached: true });
      }

      if (!ai) {
        return res.status(503).json({
          errorCode: "AI_UNAVAILABLE",
          message: "Online AI extraction is not configured right now. You can add classes manually or import a CR routine.",
          fallbackRecommended: true,
        });
      }

      const systemInstruction = VISION_PROMPT_TEMPLATE.replace("{TODAY}", safeToday);
      const imageParts = images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: img.base64,
        },
      }));

      const hintInstruction =
        routineTypeHint !== "auto"
          ? `User indicated this is a ${routineTypeHint === "exam" ? "exam schedule" : "weekly class routine"}. Extract every entry following the schema.`
          : "Extract every class or exam session from the attached routine photo(s) following the schema.";

      // Call 1: Initial extraction
      const firstCall = await callGeminiWithFallback(ai, systemInstruction, [
        ...imageParts,
        { text: hintInstruction },
      ]);
      let extracted = firstCall.parsed;
      let modelUsed = firstCall.modelUsed;
      let validationReport = validateExtractedRoutine(extracted, defaultDurationMinutes);
      let callsMade = 1;

      // Call 2 (max 2 calls): Verification pass if validation found issues
      if (validationReport.hasIssuesRequiringVerification && extracted.entries?.length > 0) {
        try {
          const secondCall = await callGeminiWithFallback(ai, systemInstruction, [
            ...imageParts,
            {
              text:
                "Compare this extracted JSON cell by cell against the routine image(s). Fix any misread times, room numbers, days, or missed cells, and return the complete corrected JSON matching the schema:\n" +
                JSON.stringify(extracted),
            },
          ]);
          extracted = secondCall.parsed;
          modelUsed = secondCall.modelUsed;
          validationReport = validateExtractedRoutine(extracted, defaultDurationMinutes);
          callsMade = 2;
        } catch {
          // Keep Call 1 result gracefully if verification call fails
        }
      }

      const payload = { modelUsed, extracted, validationReport };
      analysisCache.set(hash, payload);
      return res.json({ ...payload, callsMade, cached: false });
    } catch {
      return res.status(502).json({
        errorCode: "ANALYSIS_FAILED",
        message: "Routine reader service is temporarily busy. Please try again or enter classes manually.",
        fallbackRecommended: true,
      });
    }
  });

  app.get("/api/android-tree", (_req, res) => {
    const androidFiles = walkCodeFiles(path.resolve(process.cwd(), "android-app"), "android-app");
    const workerFiles = walkCodeFiles(path.resolve(process.cwd(), "cloudflare-worker"), "cloudflare-worker");
    res.json({ files: [...workerFiles, ...androidFiles] });
  });

  app.get("/api/android-file", (req, res) => {
    const relPath = typeof req.query.path === "string" ? req.query.path : "";
    const resolved = resolveAllowedProjectFile(relPath);
    if (!resolved) {
      return res.status(404).json({ error: "File not found" });
    }
    const content = fs.readFileSync(resolved, "utf-8");
    res.json({ path: relPath, content });
  });

  app.get("/api/apk-status", (_req, res) => {
    const apkPath = resolveCompiledApkPath();
    if (!apkPath) {
      return res.json({ available: false });
    }
    const stat = fs.statSync(apkPath);
    return res.json({
      available: true,
      filename: "ClassBell.apk",
      sizeBytes: stat.size,
      downloadUrl: "/api/download-apk",
    });
  });

  app.get("/api/download-apk", (_req, res) => {
    const apkPath = resolveCompiledApkPath();
    if (!apkPath) {
      return res.status(404).json({
        available: false,
        message: "No precompiled ClassBell.apk binary is present on this server yet.",
      });
    }
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="ClassBell.apk"');
    return res.sendFile(apkPath);
  });

  app.get("/api/android-zip", async (_req, res) => {
    try {
      const zip = new JSZip();
      const allFiles = [
        ...walkCodeFiles(path.resolve(process.cwd(), "android-app"), "android-app"),
        ...walkCodeFiles(path.resolve(process.cwd(), "cloudflare-worker"), "cloudflare-worker"),
      ];
      for (const f of allFiles) {
        const resolved = resolveAllowedProjectFile(f.path);
        if (resolved) {
          zip.file(f.path, fs.readFileSync(resolved));
        }
      }
      const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="ClassBell-Android-Project.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: "Could not build ZIP archive" });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ClassBell server running on http://localhost:${PORT}`);
  });
}

startServer();
