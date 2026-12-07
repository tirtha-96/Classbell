export interface Env {
  GEMINI_API_KEY: string;
  APP_SECRET: string;
  ALLOWED_ORIGIN?: string;
}

const MODEL_FALLBACK_ORDER = [
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
] as const;

const VISION_PROMPT_TEMPLATE = `You are an expert at reading timetables and routines from photos in Bangladesh (schools, colleges, madrasas, polytechnics, universities). The image may be a printed table, a hand-drawn table, a screenshot, or a photo of a notice board. It can be tilted, blurry, or cropped, and it can contain Bangla text, English text, or both. Today is {TODAY}, timezone Asia/Dhaka. Output JSON only, following the given schema.

Task: extract EVERY class or exam session.

Rules:

First decide the layout: days as rows and time slots as columns, or the reverse, or a plain list, or a period-numbered table where times appear once in a header or legend. Then read cell by cell. Never skip a cell and never mix the content of two cells.
A merged cell that spans several time slots (for example a 3-hour lab) is ONE entry: start of the first slot, end of the last slot.
A cell usually holds a course name or code, a teacher (name or initials) and a room. Keep the original spelling and script. Do NOT translate Bangla to English or English to Bangla.
Convert Bangla digits (০১২৩৪৫৬৭৮৯) to ASCII digits in times, dates and numbers.
Day Code Expansion:
- Convert university shorthand day codes into separate entries per day:
  * "ST" -> ["SUN", "TUE"] (Sunday, Tuesday)
  * "MW" -> ["MON", "WED"] (Monday, Wednesday)
  * "RA" -> ["THU", "SAT"] (Thursday, Saturday)
  * Single letters: S=SUN, M=MON, T=TUE, W=WED, R=THU, A=SAT, F=FRI.
- Bangla days: শনি/শনিবার = SAT, রবি/রবিবার = SUN, সোম/সোমবার = MON, মঙ্গল/মঙ্গলবার = TUE, বুধ/বুধবার = WED, বৃহস্পতি/বৃহস্পতিবার/বৃহঃ = THU, শুক্র/শুক্রবার = FRI.
Times: output 24-hour HH:mm. If AM/PM is missing, use Bangladeshi common sense: hours 7 to 11 are morning, 12 is noon, 1 to 6 are afternoon (PM). Classes almost never start before 07:00 or after 21:00. Accept formats like 9:00-10:30, 09.00–10.30, ৯:৩০, 9am.
Period-numbered tables ("1st period", "২য় ঘণ্টা"): take the times from the header or legend and apply them to each period. If a period has no time anywhere, set the time to null and needsReview to true.
Ignore breaks, tiffin or lunch, prayer, assembly, cells marked Free/Off/dash, headers, logos, signatures and notices, unless they are a real class or exam.
Sections & Lab Sub-Groups:
- Identify all sections (e.g., A, B) and lab sub-groups (e.g., A1, A2, B1, B2) present in the image and populate sectionsDetected and availableGroups.
- Explicit Lab Groups: If a lab slot explicitly specifies a single group (e.g., "A1" or "B2"), set groupTag to that exact group and isAmbiguous to false.
- Ambiguous / Shared Lab Groups: If two or more labs are scheduled at the exact same day and time slot for a combined group label (e.g., both say "B1/B2" or "A1/A2" without specifying which course belongs to which sub-group), extract both sessions separately, set groupTag to the combined string (e.g., "B1/B2"), and mark isAmbiguous to true on both.
- Do NOT guess which section or group belongs to the user.
Credit Hours, Bi-Weekly Labs & Alternatives (if present in the routine):
- Credit Hours: If credit hours appear in a cell (e.g., "3.0 Cr", "1.5", "0.75") or a course summary/legend on the sheet, extract numeric creditHours per course and populate courseCredits. Never invent credits if none appear.
- Bi-Weekly Labs: If creditHours is 0.75, or the routine mentions "Odd/Even week" or "Alternate week", set isBiweekly to true (otherwise false).
- Alternatives / Electives: If a slot lists alternative courses (e.g., "CSE 4101 / CSE 4103", "OR", "Elective", "Optional") or alternative rooms, set hasAlternative to true, alternativeLabel, and alternatives[].
Exam schedules: each exam has a date. Dates in Bangladesh are day/month/year (for example ১২/১২/২৬ means 12 December 2026). Bangla months: জানুয়ারি, ফেব্রুয়ারি, মার্চ, এপ্রিল, মে, জুন, জুলাই, আগস্ট, সেপ্টেম্বর, অক্টোবর, নভেম্বর, ডিসেম্বর. If the year is missing, choose the nearest upcoming date.
NEVER INVENT anything. If something is unreadable or missing, use null, set needsReview to true and give a short reviewReason. A flagged answer is better than a confident wrong one.
For every entry copy the exact text of its cell into sourceText so a human can verify it.
Give an honest confidence from 0.0 to 1.0. Use less than 0.8 when text is blurry, handwritten, cropped or ambiguous.
If the image is not a routine or schedule, return documentType "unknown" with an empty entries list.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    documentType: {
      type: "STRING",
      enum: ["weekly_class_routine", "exam_schedule", "mixed", "unknown"],
    },
    title: { type: "STRING", nullable: true },
    institutionHint: { type: "STRING", nullable: true },
    weekendDaysDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    sectionsDetected: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    availableGroups: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          section: { type: "STRING" },
          groups: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["section", "groups"],
      },
    },
    courseCredits: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          courseCode: { type: "STRING", nullable: true },
          courseTitle: { type: "STRING", nullable: true },
          creditHours: { type: "NUMBER" },
        },
        required: ["creditHours"],
      },
    },
    warnings: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    entries: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: ["class", "lab", "exam"] },
          dayOfWeek: { type: "STRING", nullable: true },
          daysOfWeek: { type: "ARRAY", items: { type: "STRING" } },
          date: { type: "STRING", nullable: true },
          startTime: { type: "STRING", nullable: true },
          endTime: { type: "STRING", nullable: true },
          subjectName: { type: "STRING", nullable: true },
          subjectCode: { type: "STRING", nullable: true },
          teacher: { type: "STRING", nullable: true },
          room: { type: "STRING", nullable: true },
          building: { type: "STRING", nullable: true },
          section: { type: "STRING", nullable: true },
          groupTag: { type: "STRING", nullable: true },
          isAmbiguous: { type: "BOOLEAN" },
          creditHours: { type: "NUMBER", nullable: true },
          isBiweekly: { type: "BOOLEAN" },
          hasAlternative: { type: "BOOLEAN" },
          alternativeLabel: { type: "STRING", nullable: true },
          alternatives: { type: "ARRAY", items: { type: "STRING" } },
          periodNumber: { type: "INTEGER", nullable: true },
          confidence: { type: "NUMBER" },
          needsReview: { type: "BOOLEAN" },
          reviewReason: { type: "STRING", nullable: true },
          sourceText: { type: "STRING", nullable: true },
        },
        required: ["kind", "confidence", "needsReview"],
      },
    },
  },
  required: ["documentType", "sectionsDetected", "warnings", "entries"],
};

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function callGeminiWithFallback(
  env: Env,
  systemInstruction: string,
  parts: Array<Record<string, unknown>>
): Promise<{ modelUsed: string; payload: unknown }> {
  let lastErrorStatus = 500;
  let lastErrorCode = "UPSTREAM_FAILED";

  for (const modelId of MODEL_FALLBACK_ORDER) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`;

    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      });

      if (response.ok) {
        const result = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = result.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
        return { modelUsed: modelId, payload: JSON.parse(rawText) };
      }

      lastErrorStatus = response.status;
      if (response.status === 429) {
        const text = await response.text();
        if (text.toLowerCase().includes("daily") || text.toLowerCase().includes("quota")) {
          lastErrorCode = "DAILY_QUOTA_EXCEEDED";
          break; // Try next fallback model
        }
        lastErrorCode = "RATE_LIMITED";
        const waitMs = Math.min(4000, 600 * Math.pow(2, attempt));
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      if (response.status === 503 || response.status === 500) {
        lastErrorCode = "UPSTREAM_UNAVAILABLE";
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        break; // Try next fallback model
      }

      if (response.status === 404) {
        lastErrorCode = "MODEL_NOT_FOUND";
        break; // Try next fallback model
      }

      lastErrorCode = "MODEL_REQUEST_FAILED";
      break;
    }
  }

  throw { status: lastErrorStatus, code: lastErrorCode };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true, service: "classbell-proxy" });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
    }

    const appSecret = request.headers.get("X-App-Secret") ?? "";
    if (!env.APP_SECRET || !constantTimeEquals(appSecret, env.APP_SECRET)) {
      return jsonResponse({ error: "UNAUTHORIZED_APP_CLIENT" }, 401);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: "PROXY_NOT_CONFIGURED" }, 503);
    }

    try {
      const body = (await request.json()) as {
        images?: Array<{ mimeType: string; base64: string }>;
        today?: string;
        routineTypeHint?: "auto" | "weekly" | "exam";
        previousJson?: unknown;
      };

      const images = body.images ?? [];
      if (!Array.isArray(images) || images.length === 0 || images.length > 4) {
        return jsonResponse({ error: "INVALID_IMAGE_COUNT" }, 400);
      }

      const today =
        typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today)
          ? body.today
          : new Date().toISOString().slice(0, 10);

      const systemInstruction = VISION_PROMPT_TEMPLATE.replace("{TODAY}", today);
      const parts: Array<Record<string, unknown>> = images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: img.base64,
        },
      }));

      if (url.pathname === "/v1/verify-routine" && body.previousJson) {
        parts.push({
          text:
            "Compare the extracted JSON cell by cell against the routine image(s). Fix any wrong times, rooms, dayOfWeek mappings, or missed cells, and return the complete corrected JSON matching the schema:\n" +
            JSON.stringify(body.previousJson),
        });
      } else {
        const hintText =
          body.routineTypeHint && body.routineTypeHint !== "auto"
            ? `User hint: this is likely a ${body.routineTypeHint} schedule. Extract all entries following the schema.`
            : "Extract all classes or exams from these routine image(s) following the schema.";
        parts.push({ text: hintText });
      }

      const { modelUsed, payload } = await callGeminiWithFallback(
        env,
        systemInstruction,
        parts
      );
      return jsonResponse({ modelUsed, result: payload });
    } catch (err: unknown) {
      const e = err as { status?: number; code?: string };
      return jsonResponse(
        {
          error: e?.code ?? "ANALYSIS_UNAVAILABLE",
          fallbackRecommended: true,
        },
        e?.status === 429 ? 429 : 502
      );
    }
  },
};
