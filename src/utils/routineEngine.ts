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

export interface RoutineFilterSelection {
  selectedSections: string[];
  selectedGroups?: string[];
  selectedBatches?: string[];
  selectedShifts?: string[];
  selectedStreams?: string[];
  rollNumber?: string | null;
}

export function rollMatchesRange(rollInput?: string | null, rangeText?: string | null): boolean {
  if (!rollInput || !rollInput.trim() || !rangeText || !rangeText.trim()) return true;
  const rollNum = Number(rollInput.replace(/[^0-9]/g, ""));
  if (!Number.isFinite(rollNum) || rollNum <= 0) return true;
  const matches = rangeText.match(/\d+/g);
  if (!matches || matches.length === 0) return true;
  if (matches.length >= 2) {
    const low = Number(matches[0]);
    const high = Number(matches[1]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return rollNum >= Math.min(low, high) && rollNum <= Math.max(low, high);
    }
  }
  return matches.some((m) => Number(m) === rollNum);
}

export function matchesSectionAndGroup(
  entry: Pick<ClassEntry, "section" | "groupTag" | "batch" | "shift" | "stream" | "rollRange">,
  selectedSections: string[],
  selectedGroups?: string[],
  extra?: Partial<RoutineFilterSelection>
): boolean {
  if (selectedSections.length > 0 && entry.section) {
    const secNorm = entry.section.trim().toLowerCase();
    const matchesSec = selectedSections.some((s) => s.trim().toLowerCase() === secNorm);
    if (!matchesSec) return false;
  }

  if (selectedGroups && selectedGroups.length > 0 && entry.groupTag) {
    const tokens = entry.groupTag
      .split(/[/,&]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.length > 0) {
      const matchesGroup = selectedGroups.some((g) => tokens.includes(g.trim().toLowerCase()));
      if (!matchesGroup) return false;
    }
  }

  if (extra?.selectedBatches?.length && entry.batch) {
    const bNorm = entry.batch.trim().toLowerCase();
    if (!extra.selectedBatches.some((b) => b.trim().toLowerCase() === bNorm)) return false;
  }
  if (extra?.selectedShifts?.length && entry.shift) {
    const shNorm = entry.shift.trim().toLowerCase();
    if (!extra.selectedShifts.some((s) => s.trim().toLowerCase() === shNorm)) return false;
  }
  if (extra?.selectedStreams?.length && entry.stream) {
    const stNorm = entry.stream.trim().toLowerCase();
    if (!extra.selectedStreams.some((s) => s.trim().toLowerCase() === stNorm)) return false;
  }
  if (extra?.rollNumber && !rollMatchesRange(extra.rollNumber, entry.rollRange)) {
    return false;
  }

  return true;
}

export function getWeekParityForDate(
  dateIso: string,
  weekAStartIso?: string | null
): "A" | "B" | null {
  if (!weekAStartIso) return null;
  const anchor = new Date(`${weekAStartIso}T00:00:00`);
  const target = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(anchor.getTime()) || Number.isNaN(target.getTime())) return null;
  // Align both to Sunday-based week start (Bangladesh week starts Sunday/Saturday)
  const alignSunday = (d: Date) => {
    const c = new Date(d);
    c.setDate(c.getDate() - c.getDay());
    c.setHours(0, 0, 0, 0);
    return c;
  };
  const aSun = alignSunday(anchor);
  const tSun = alignSunday(target);
  const weeksDiff = Math.round((tSun.getTime() - aSun.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return Math.abs(weeksDiff) % 2 === 0 ? "A" : "B";
}

export function resolveEffectiveEntryForDate(
  entry: ClassEntry,
  dateIso: string
): ClassEntry {
  if (entry.todayOverrideDate !== dateIso) return entry;
  return {
    ...entry,
    room: entry.todayOverrideRoom ?? entry.room,
    startMinutes: entry.todayOverrideStartMinutes ?? entry.startMinutes,
    endMinutes: entry.todayOverrideEndMinutes ?? entry.endMinutes,
  };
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
  const seenOccurrenceKeys = new Set<string>();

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
    const currentParity = getWeekParityForDate(dateIso, settings.biweeklyWeekAStartDate);

    for (const rawEntry of entries) {
      if (!rawEntry.enabled || rawEntry.timeMissing || rawEntry.isBlocking) continue;
      const routine = activeRoutineMap.get(rawEntry.routineId);
      if (!routine) continue;
      if (
        !matchesSectionAndGroup(rawEntry, routine.selectedSections, routine.selectedGroups, {
          selectedBatches: routine.selectedBatches,
          selectedShifts: routine.selectedShifts,
          selectedStreams: routine.selectedStreams,
          rollNumber: routine.rollNumber,
        })
      ) {
        continue;
      }

      const matches =
        rawEntry.kind === "exam" && rawEntry.date
          ? rawEntry.date === dateIso
          : rawEntry.dayOfWeek === dayCode;

      if (!matches) continue;
      if (rawEntry.isBiweekly && currentParity) {
        const expected = rawEntry.weekParity ?? "A";
        if (expected !== currentParity) continue;
      }
      if (skippedKeys.has(`${rawEntry.id}|${dateIso}`)) continue;

      const entry = resolveEffectiveEntryForDate(rawEntry, dateIso);
      const dedupeKey = `${dateIso}|${entry.startMinutes}|${entry.subjectName.trim().toLowerCase()}`;
      if (seenOccurrenceKeys.has(dedupeKey)) continue;
      seenOccurrenceKeys.add(dedupeKey);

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

export interface FullBackupPackage {
  schemaVersion: 1;
  exportedAt: number;
  routines: Routine[];
  entries: ClassEntry[];
  skippedKeys: string[];
  settings: UserSettings;
}

export function exportFullBackupJson(
  routines: Routine[],
  entries: ClassEntry[],
  skippedKeys: string[],
  settings: UserSettings
): string {
  const cleanRoutines = routines.map((r) => ({ ...r, keptPhotoDataUrl: null }));
  const pkg: FullBackupPackage = {
    schemaVersion: 1,
    exportedAt: Date.now(),
    routines: cleanRoutines,
    entries,
    skippedKeys,
    settings,
  };
  return JSON.stringify(pkg, null, 2);
}

export function parseFullBackupJson(raw: string): FullBackupPackage {
  const parsed = JSON.parse(raw) as Partial<FullBackupPackage>;
  if (!parsed || !Array.isArray(parsed.routines) || !Array.isArray(parsed.entries)) {
    throw new Error("INVALID_BACKUP_FILE");
  }
  return {
    schemaVersion: 1,
    exportedAt: typeof parsed.exportedAt === "number" ? parsed.exportedAt : Date.now(),
    routines: parsed.routines,
    entries: parsed.entries,
    skippedKeys: Array.isArray(parsed.skippedKeys) ? parsed.skippedKeys : [],
    settings: (parsed.settings ?? {}) as UserSettings,
  };
}

async function loadDrawableImage(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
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

async function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.split(",")[1] ?? "");
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export async function preprocessImageFile(
  file: File,
  maxLongSide = 3072,
  quality = 0.85
): Promise<{ mimeType: string; base64: string; dataUrl: string; hash: string }> {
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

  if (isPdf) {
    const base64 = await readFileAsBase64(file);
    const dataUrl = `data:application/pdf;base64,${base64}`;
    const msgUint8 = new TextEncoder().encode(base64.slice(0, 8192) + base64.length);
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
    const hash = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return { mimeType: "application/pdf", base64, dataUrl, hash };
  }

  const loaded = await loadDrawableImage(file);
  try {
    const longSide = Math.max(loaded.width, loaded.height);
    if (longSide < 800) {
      throw new Error(`IMAGE_TOO_SMALL:${loaded.width}x${loaded.height}`);
    }
    const scale = longSide > maxLongSide ? maxLongSide / longSide : 1;
    let w = Math.max(1, Math.round(loaded.width * scale));
    let h = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    loaded.draw(ctx, w, h);

    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length > 5_200_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.74);
    }
    if (dataUrl.length > 5_200_000) {
      const shrink = 2400 / Math.max(w, h);
      if (shrink < 1) {
        w = Math.round(w * shrink);
        h = Math.round(h * shrink);
        canvas.width = w;
        canvas.height = h;
        loaded.draw(ctx, w, h);
      }
      dataUrl = canvas.toDataURL("image/jpeg", 0.68);
    }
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
  groups?: string[];
  availableGroups?: Record<string, string[]>;
  entries: Array<{
    k: "class" | "lab" | "exam";
    n: string;
    c?: string | null;
    t?: string | null;
    r?: string | null;
    b?: string | null;
    s?: string | null;
    g?: string | null;
    a?: boolean;
    cr?: number | null;
    bw?: boolean;
    ha?: boolean;
    al?: string | null;
    alts?: string[];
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
    groups: routine.selectedGroups?.length ? routine.selectedGroups : undefined,
    availableGroups: routine.availableGroups,
    entries: relevant.map((e) => ({
      k: e.kind,
      n: e.subjectName,
      c: e.subjectCode ?? undefined,
      t: e.teacher ?? undefined,
      r: e.room ?? undefined,
      b: e.building ?? undefined,
      s: e.section ?? undefined,
      g: e.groupTag ?? undefined,
      a: e.isAmbiguous || undefined,
      cr: typeof e.creditHours === "number" ? e.creditHours : undefined,
      bw: e.isBiweekly || undefined,
      ha: e.hasAlternative || undefined,
      al: e.alternativeLabel ?? undefined,
      alts: e.alternatives?.length ? e.alternatives : undefined,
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
    availableGroups: parsed.availableGroups,
    selectedGroups: parsed.groups ?? [],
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
    groupTag: e.g ?? null,
    isAmbiguous: Boolean(e.a),
    creditHours: typeof e.cr === "number" ? e.cr : null,
    isBiweekly: Boolean(e.bw),
    hasAlternative: Boolean(e.ha),
    alternativeLabel: e.al ?? null,
    alternatives: Array.isArray(e.alts) ? e.alts : undefined,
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

export interface CourseLoadSummary {
  key: string;
  courseCode: string | null;
  courseTitle: string;
  creditHours: number | null;
  weeklyHours: number;
  sessionsPerWeek: number;
  kind: "class" | "lab" | "exam";
  isBiweekly: boolean;
  hasAlternative: boolean;
  alternativeLabel: string | null;
}

export interface AlternativeSlotSummary {
  id: string;
  dayOfWeek?: DayCode | null;
  date?: string | null;
  startMinutes: number;
  endMinutes: number;
  primaryCourse: string;
  options: string[];
  label: string | null;
}

export interface RoutineCreditAndAltAnalysis {
  hasCreditData: boolean;
  totalCreditHours: number | null;
  totalWeeklyHours: number;
  theoryCount: number;
  labCount: number;
  examCount: number;
  biweeklyCount: number;
  courses: CourseLoadSummary[];
  alternatives: AlternativeSlotSummary[];
}

export function computeRoutineAnalysis(entries: ClassEntry[]): RoutineCreditAndAltAnalysis {
  const courseMap = new Map<string, CourseLoadSummary>();
  const alternatives: AlternativeSlotSummary[] = [];

  let totalMinutes = 0;
  let theoryCount = 0;
  let labCount = 0;
  let examCount = 0;
  let biweeklyCount = 0;

  for (const e of entries) {
    if (!e.enabled) continue;
    const durationMins = Math.max(0, e.endMinutes - e.startMinutes);
    totalMinutes += durationMins;

    if (e.kind === "lab") labCount++;
    else if (e.kind === "exam") examCount++;
    else theoryCount++;

    if (e.isBiweekly) biweeklyCount++;

    const normCode = (e.subjectCode ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    const normTitle = (e.subjectName ?? "").trim().toLowerCase();
    const key = normCode ? `${normCode}|${e.kind}` : `${normTitle}|${e.kind}`;

    const existing = courseMap.get(key);
    const credit =
      typeof e.creditHours === "number" && Number.isFinite(e.creditHours) && e.creditHours > 0
        ? e.creditHours
        : null;

    if (existing) {
      existing.sessionsPerWeek += 1;
      existing.weeklyHours = Number((existing.weeklyHours + durationMins / 60).toFixed(2));
      if (existing.creditHours === null && credit !== null) {
        existing.creditHours = credit;
      }
      if (e.isBiweekly) existing.isBiweekly = true;
      if (e.hasAlternative) {
        existing.hasAlternative = true;
        if (!existing.alternativeLabel && e.alternativeLabel) {
          existing.alternativeLabel = e.alternativeLabel;
        }
      }
    } else {
      courseMap.set(key, {
        key,
        courseCode: e.subjectCode?.trim() || null,
        courseTitle: e.subjectName || e.subjectCode || "Untitled",
        creditHours: credit,
        weeklyHours: Number((durationMins / 60).toFixed(2)),
        sessionsPerWeek: 1,
        kind: e.kind,
        isBiweekly: Boolean(e.isBiweekly),
        hasAlternative: Boolean(e.hasAlternative),
        alternativeLabel: e.alternativeLabel ?? null,
      });
    }

    if (e.hasAlternative || (e.alternatives && e.alternatives.length > 0)) {
      alternatives.push({
        id: e.id,
        dayOfWeek: e.dayOfWeek,
        date: e.date,
        startMinutes: e.startMinutes,
        endMinutes: e.endMinutes,
        primaryCourse: e.subjectCode ? `${e.subjectCode} (${e.subjectName})` : e.subjectName,
        options: e.alternatives ?? [],
        label: e.alternativeLabel ?? null,
      });
    }
  }

  const courses = Array.from(courseMap.values()).map((c) => ({
    ...c,
    weeklyHours: Number(c.weeklyHours.toFixed(1)),
  }));

  const creditValues = courses
    .map((c) => c.creditHours)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const hasCreditData = creditValues.length > 0;
  const totalCreditHours = hasCreditData
    ? Number(creditValues.reduce((acc, v) => acc + v, 0).toFixed(2))
    : null;

  return {
    hasCreditData,
    totalCreditHours,
    totalWeeklyHours: Number((totalMinutes / 60).toFixed(1)),
    theoryCount,
    labCount,
    examCount,
    biweeklyCount,
    courses,
    alternatives,
  };
}

export interface BuiltinRingtoneMeta {
  id: string;
  labelEn: string;
  labelBn: string;
  rawResName: string;
}

export const BUILTIN_RINGTONES: BuiltinRingtoneMeta[] = [
  { id: "builtin:morning_bell", labelEn: "Morning Bell (Default)", labelBn: "মর্নিং বেল (ডিফল্ট)", rawResName: "morning_bell" },
  { id: "builtin:soft_chime", labelEn: "Soft Marimba Chime", labelBn: "সফট মারিম্বা", rawResName: "soft_chime" },
  { id: "builtin:campus_pulse", labelEn: "Campus Pulse", labelBn: "ক্যাম্পাস পালস", rawResName: "campus_pulse" },
  { id: "builtin:calm_marimba", labelEn: "Calm Arpeggio", labelBn: "শান্ত আর্পেজিও", rawResName: "calm_marimba" },
  { id: "builtin:dawn_breeze", labelEn: "Dawn Breeze", labelBn: "ভোরের সুর", rawResName: "dawn_breeze" },
  { id: "builtin:exam_alert_tone", labelEn: "Exam Priority Bell", labelBn: "পরীক্ষার সতর্ক বেল", rawResName: "exam_alert_tone" },
];

class AlarmTonePlayer {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;

  start(options?: { toneId?: string; volume?: number; gradual?: boolean; singlePreview?: boolean }) {
    this.stop();
    const toneId = options?.toneId ?? "builtin:morning_bell";
    const targetVol = Math.max(0.05, Math.min(0.45, (options?.volume ?? 0.85) * 0.32));
    const gradual = options?.gradual ?? true;
    let ringCount = 0;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      const ringOnce = () => {
        if (!this.ctx) return;
        ringCount++;
        const rampFactor = gradual && !options?.singlePreview ? Math.min(1, 0.35 + ringCount * 0.16) : 1;
        const peak = targetVol * rampFactor;
        const now = this.ctx.currentTime;

        const freqs =
          toneId === "builtin:soft_chime"
            ? [523.25, 659.25, 783.99]
            : toneId === "builtin:campus_pulse"
            ? [880, 1174.66]
            : toneId === "builtin:calm_marimba"
            ? [440, 554.37, 659.25, 880]
            : toneId === "builtin:dawn_breeze"
            ? [392, 493.88, 587.33]
            : toneId === "builtin:exam_alert_tone"
            ? [987.77, 1318.5, 987.77]
            : [783.99, 1046.5];

        freqs.forEach((freq, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = toneId === "builtin:dawn_breeze" || toneId === "builtin:soft_chime" ? "sine" : "triangle";
          const t0 = now + idx * 0.14;
          osc.frequency.setValueAtTime(freq, t0);
          gain.gain.setValueAtTime(0.001, t0);
          gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(t0);
          osc.stop(t0 + 0.45);
        });
      };

      ringOnce();
      if (options?.singlePreview) {
        this.timer = window.setTimeout(() => this.stop(), 1100);
      } else {
        this.timer = window.setInterval(ringOnce, 1400);
      }
    } catch {
      // Ignore if browser audio policy blocks autoplay before gesture
    }
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const alarmTonePlayer = new AlarmTonePlayer();
