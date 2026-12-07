import type { ClassEntry, DayCode, Routine, UserSettings } from "../types/classbell";

export function jsDayToDayCode(jsDay: number): DayCode {
  // JS: 0=Sun .. 6=Sat
  const map: Record<number, DayCode> = {
    0: "SUN",
    1: "MON",
    2: "TUE",
    3: "WED",
    4: "THU",
    5: "FRI",
    6: "SAT",
  };
  return map[jsDay] ?? "SUN";
}

export function getNextClassOccurrence(
  routines: Routine[],
  entries: ClassEntry[],
  skippedKeys: Set<string>,
  settings: UserSettings,
  now = new Date()
): { entry: ClassEntry; routine: Routine; startDate: Date; leadMinutes: number } | null {
  const activeRoutineMap = new Map(routines.filter((r) => r.isActive).map((r) => [r.id, r]));
  const candidates: Array<{ entry: ClassEntry; routine: Routine; startDate: Date; leadMinutes: number }> = [];

  for (let offset = 0; offset < 14; offset++) {
    const d = new Date(now);
    d.setDate(now.getDate() + offset);
    const dateIso = d.toISOString().slice(0, 10);

    if (settings.vacationModeEnabled) {
      if (!settings.vacationUntilDate || dateIso <= settings.vacationUntilDate) {
        continue;
      }
    }

    const dayCode = jsDayToDayCode(d.getDay());

    for (const entry of entries) {
      if (!entry.enabled) continue;
      const routine = activeRoutineMap.get(entry.routineId);
      if (!routine) continue;
      if (routine.selectedSections.length > 0 && entry.section && !routine.selectedSections.includes(entry.section)) {
        continue;
      }

      const matches =
        entry.kind === "exam" && entry.date
          ? entry.date === dateIso
          : entry.dayOfWeek === dayCode;

      if (!matches) continue;
      if (skippedKeys.has(`${entry.id}|${dateIso}`)) continue;

      const start = new Date(d);
      start.setHours(Math.floor(entry.startMinutes / 60), entry.startMinutes % 60, 0, 0);

      if (start.getTime() > now.getTime()) {
        const leadMinutes =
          entry.leadMinutesOverride ??
          (entry.kind === "exam" ? settings.examLeadTimeMinutes : settings.leadTimeMinutes);
        candidates.push({ entry, routine, startDate: start, leadMinutes });
      }
    }
  }

  candidates.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  return candidates[0] ?? null;
}

async function loadDrawableImage(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  try {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  } catch {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not decode image"));
        el.src = objectUrl;
      });
      return {
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      };
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }
}

export async function preprocessImageFile(
  file: File,
  maxLongSide = 2048,
  quality = 0.85
): Promise<{ mimeType: string; base64: string; dataUrl: string; hash: string }> {
  const loaded = await loadDrawableImage(file);
  try {
    const longSide = Math.max(loaded.width, loaded.height);
    const scale = longSide > maxLongSide ? maxLongSide / longSide : 1;
    const w = Math.max(1, Math.round(loaded.width * scale));
    const h = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    loaded.draw(ctx, w, h);

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const base64 = dataUrl.split(",")[1] ?? "";

    const msgUint8 = new TextEncoder().encode(base64.slice(0, 8192) + base64.length);
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
    const hash = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    return { mimeType: "image/jpeg", base64, dataUrl, hash };
  } finally {
    loaded.cleanup();
  }
}

// 1-Tap CR Routine Share (Compact JSON + UTF-8 Base64URL payload)
export interface CrSharePayload {
  v: 1;
  title: string;
  type: "weekly" | "exam";
  sections: string[];
  entries: Array<{
    k: "class" | "lab" | "exam";
    n: string;
    c?: string | null;
    t?: string | null;
    r?: string | null;
    b?: string | null;
    s?: string | null;
    d?: DayCode | null;
    dt?: string | null;
    st: number;
    en: number;
    cs: number;
  }>;
}

export function encodeCrRoutineJson(routine: Routine, entries: ClassEntry[]): string {
  const relevant = entries.filter((e) => e.routineId === routine.id);
  const payload: CrSharePayload = {
    v: 1,
    title: routine.title,
    type: routine.type,
    sections: routine.selectedSections,
    entries: relevant.map((e) => ({
      k: e.kind,
      n: e.subjectName,
      c: e.subjectCode ?? undefined,
      t: e.teacher ?? undefined,
      r: e.room ?? undefined,
      b: e.building ?? undefined,
      s: e.section ?? undefined,
      d: e.dayOfWeek ?? undefined,
      dt: e.date ?? undefined,
      st: e.startMinutes,
      en: e.endMinutes,
      cs: e.colorSeed,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function encodeCrShareUrl(routine: Routine, entries: ClassEntry[]): string {
  const compactJson = JSON.stringify(JSON.parse(encodeCrRoutineJson(routine, entries)));
  const bytes = new TextEncoder().encode(compactJson);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  const base64url = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const origin = typeof window !== "undefined" ? window.location.origin : "https://classbell.bd";
  return `${origin}/#routine=${base64url}`;
}

export function decodeCrRoutineInput(raw: string): { routine: Routine; entries: ClassEntry[] } {
  let jsonStr = raw.trim();
  if (jsonStr.includes("#routine=") || jsonStr.includes("data=")) {
    const token = jsonStr.includes("#routine=")
      ? jsonStr.split("#routine=")[1].split("&")[0]
      : jsonStr.split("data=")[1].split("&")[0];
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const binary = atob(b64 + pad);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    jsonStr = new TextDecoder().decode(bytes);
  }

  const parsed = JSON.parse(jsonStr) as CrSharePayload;
  if (!parsed || !Array.isArray(parsed.entries) || !parsed.title) {
    throw new Error("Invalid routine payload");
  }
  const routineId = `cr-${Date.now().toString(36)}`;
  const sectionsDetected = [
    ...new Set(parsed.entries.map((e) => e.s).filter((s): s is string => Boolean(s))),
  ];
  const routine: Routine = {
    id: routineId,
    title: parsed.title,
    type: parsed.type === "exam" ? "exam" : "weekly",
    createdAt: Date.now(),
    selectedSections: parsed.sections?.length ? parsed.sections : sectionsDetected.slice(0, 1),
    sectionsDetected,
    isActive: true,
  };
  const entries: ClassEntry[] = parsed.entries.map((e, idx) => ({
    id: `${routineId}-${idx}`,
    routineId,
    kind: e.k || "class",
    subjectName: e.n,
    subjectCode: e.c ?? null,
    teacher: e.t ?? null,
    room: e.r ?? null,
    building: e.b ?? null,
    section: e.s ?? null,
    dayOfWeek: e.d ?? null,
    date: e.dt ?? null,
    startMinutes: e.st,
    endMinutes: e.en,
    colorSeed: e.cs ?? idx % 6,
    enabled: true,
    needsReview: false,
    confidence: 1,
  }));
  return { routine, entries };
}

class AlarmTonePlayer {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;

  start() {
    this.stop();
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      const ringOnce = () => {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1046.5, now + 0.16);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.48);
      };
      ringOnce();
      this.timer = window.setInterval(ringOnce, 1200);
    } catch {
      // Ignore if browser audio policy blocks autoplay before gesture
    }
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const alarmTonePlayer = new AlarmTonePlayer();
