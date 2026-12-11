import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import { ERROR_CODES } from "../shared/errorCodes";
import {
  readSafeLocalStorageArray,
  readSafeLocalStorageObject,
} from "../src/utils/safeLocalStorage";
import {
  MAX_CR_INPUT_CHARS,
  decodeCrRoutineInput,
  defaultWeekStartForInstitution,
  encodeCrShareUrl,
  getDateIsoInTimeZone,
  getDatePartsInTimeZone,
  getNextClassOccurrence,
  getWeekParityForDate,
  normalizeWeekParity,
  parseFullBackupJson,
  resolveEffectiveWeekStartDay,
  rollMatchesRange,
} from "../src/utils/routineEngine";
import {
  STRINGS,
  formatDigits,
  getGreetingAndTimeForTimeZone,
  normalizeBanglaDigits,
} from "../src/utils/i18n";
import type { ClassEntry, Routine, UserSettings } from "../src/types/classbell";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    language: "en",
    showBanglaDigits: false,
    leadTimeMinutes: 15,
    reminderMode: "notification",
    lockScreenPrivacy: "show_all",
    alarmEnabled: false,
    alarmScope: "first_class_only",
    alarmLeadTimeMinutes: 30,
    prepTravelMinutes: 0,
    alarmAutoStopSeconds: 60,
    alarmGradualVolume: true,
    alarmVibrate: true,
    alarmVolumePercent: 80,
    classRingtoneId: "gentle",
    examRingtoneId: "urgent",
    selectedAlarmCourseKeys: [],
    biweeklyWeekAStartDate: "2026-03-08", // Sunday = Week A
    clockAppFirstClassEnabled: false,
    snoozeMinutes: 5,
    vacationModeEnabled: false,
    vacationUntilDate: null,
    theme: "light",
    timeZone: "Asia/Dhaka",
    examLeadTimeMinutes: 60,
    examNightBeforeEnabled: true,
    onboardingCompleted: true,
    privacyConsentAccepted: true,
    selectedOem: "samsung",
    permissions: {
      notifications: true,
      exactAlarms: true,
      fullScreenIntent: true,
      batteryExcluded: true,
      oemAutostart: true,
    },
    ...overrides,
  };
}

function makeRoutine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: "r-1",
    title: "Test Routine",
    type: "weekly",
    createdAt: 1700000000000,
    selectedSections: ["A"],
    sectionsDetected: ["A"],
    isActive: true,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<ClassEntry> = {}): ClassEntry {
  return {
    id: "e-1",
    routineId: "r-1",
    kind: "class",
    subjectName: "Algorithms",
    subjectCode: "CSE 2201",
    room: "7B04",
    section: "A",
    dayOfWeek: "SUN",
    startMinutes: 8 * 60 + 30, // 08:30
    endMinutes: 9 * 60 + 30,
    colorSeed: 1,
    enabled: true,
    needsReview: false,
    confidence: 0.99,
    ...overrides,
  };
}

describe("safeLocalStorage corruption recovery", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it("recovers from invalid JSON and preserves raw value under __corrupt_backup", () => {
    const raw = "{not valid json!!";
    localStorage.setItem("classbell_routines_v2", raw);
    const result = readSafeLocalStorageArray<Routine>("classbell_routines_v2", []);
    expect(result).toEqual([]);
    expect(localStorage.getItem("classbell_routines_v2__corrupt_backup")).toBe(raw);
  });

  it("recovers from wrong-shape JSON (object instead of array, array instead of object)", () => {
    localStorage.setItem("classbell_entries_v2", '{"oops":true}');
    const arr = readSafeLocalStorageArray<ClassEntry>("classbell_entries_v2", []);
    expect(arr).toEqual([]);
    expect(localStorage.getItem("classbell_entries_v2__corrupt_backup")).toBe('{"oops":true}');

    localStorage.setItem("classbell_settings_v2", "[1,2,3]");
    const obj = readSafeLocalStorageObject("classbell_settings_v2", { theme: "light" });
    expect(obj).toEqual({ theme: "light" });
    expect(localStorage.getItem("classbell_settings_v2__corrupt_backup")).toBe("[1,2,3]");
  });

  it("strips __proto__, constructor, and prototype keys when parsing objects", () => {
    localStorage.setItem(
      "classbell_settings_v2",
      '{"theme":"dark","__proto__":{"polluted":true},"constructor":{"bad":1}}'
    );
    const obj = readSafeLocalStorageObject("classbell_settings_v2", { theme: "light" });
    expect(obj.theme).toBe("dark");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("Timezone & bi-weekly alarm/next-class math", () => {
  it("resolves midnight boundary in Asia/Dhaka accurately (UTC+6)", () => {
    // 2026-03-14T18:30:00Z is 2026-03-15 00:30:00 in Asia/Dhaka (Sunday!)
    const afterDhakaMidnight = new Date("2026-03-14T18:30:00.000Z");
    const parts = getDatePartsInTimeZone(afterDhakaMidnight, "Asia/Dhaka");
    expect(parts.dateIso).toBe("2026-03-15");
    expect(parts.dayCode).toBe("SUN");
    expect(parts.hour).toBe(0);
    expect(parts.minute).toBe(30);

    // 2026-03-14T17:30:00Z is 2026-03-14 23:30:00 in Asia/Dhaka (Saturday!)
    const beforeDhakaMidnight = new Date("2026-03-14T17:30:00.000Z");
    const beforeParts = getDatePartsInTimeZone(beforeDhakaMidnight, "Asia/Dhaka");
    expect(beforeParts.dateIso).toBe("2026-03-14");
    expect(beforeParts.dayCode).toBe("SAT");
    expect(beforeParts.hour).toBe(23);
    expect(beforeParts.minute).toBe(30);
  });

  it("defaults weekStartDay to SUN for university and SAT for school/college/madrasa/polytechnic/coaching/unknown", () => {
    expect(defaultWeekStartForInstitution("university")).toBe("SUN");
    expect(defaultWeekStartForInstitution("school")).toBe("SAT");
    expect(defaultWeekStartForInstitution("college_hsc")).toBe("SAT");
    expect(defaultWeekStartForInstitution("madrasa")).toBe("SAT");
    expect(defaultWeekStartForInstitution("polytechnic")).toBe("SAT");
    expect(defaultWeekStartForInstitution("coaching")).toBe("SAT");
    expect(defaultWeekStartForInstitution(null)).toBe("SAT");
    expect(defaultWeekStartForInstitution(undefined)).toBe("SAT");

    const baseSettings = makeSettings({ weekStartDay: "SAT", weekStartDayExplicit: false });
    expect(
      resolveEffectiveWeekStartDay(baseSettings, [makeRoutine({ institutionType: "university" })])
    ).toBe("SUN");
    expect(
      resolveEffectiveWeekStartDay(
        makeSettings({ weekStartDay: "SAT", weekStartDayExplicit: true }),
        [makeRoutine({ institutionType: "university" })]
      )
    ).toBe("SAT");
    expect(
      resolveEffectiveWeekStartDay(baseSettings, [makeRoutine({ institutionType: "college_hsc" })])
    ).toBe("SAT");
  });

  it("handles Fri -> Sat -> Sun week boundaries for both Saturday-start and Sunday-start bi-weekly parity", () => {
    // Anchor 2026-03-08 (Sunday):
    // When weekStartDay = "SAT" (default for school/college):
    //   Week A = Sat 2026-03-07 .. Fri 2026-03-13
    //   Week B = Sat 2026-03-14 .. Fri 2026-03-20
    //   Week A = Sat 2026-03-21 .. Fri 2026-03-27
    expect(getWeekParityForDate("2026-03-13", "2026-03-08", "SAT")).toBe("A"); // Friday (end of Week A)
    expect(getWeekParityForDate("2026-03-14", "2026-03-08", "SAT")).toBe("B"); // Saturday (starts Week B!)
    expect(getWeekParityForDate("2026-03-15", "2026-03-08", "SAT")).toBe("B"); // Sunday (still Week B)
    expect(getWeekParityForDate("2026-03-20", "2026-03-08", "SAT")).toBe("B"); // Friday (end of Week B)
    expect(getWeekParityForDate("2026-03-21", "2026-03-08", "SAT")).toBe("A"); // Saturday (back to Week A)

    // When weekStartDay = "SUN" (university default):
    //   Week A = Sun 2026-03-08 .. Sat 2026-03-14
    //   Week B = Sun 2026-03-15 .. Sat 2026-03-21
    //   Week A = Sun 2026-03-22 .. Sat 2026-03-28
    expect(getWeekParityForDate("2026-03-13", "2026-03-08", "SUN")).toBe("A"); // Friday
    expect(getWeekParityForDate("2026-03-14", "2026-03-08", "SUN")).toBe("A"); // Saturday (still Week A!)
    expect(getWeekParityForDate("2026-03-15", "2026-03-08", "SUN")).toBe("B"); // Sunday (starts Week B!)
    expect(getWeekParityForDate("2026-03-21", "2026-03-08", "SUN")).toBe("B"); // Saturday (end of Week B)
    expect(getWeekParityForDate("2026-03-22", "2026-03-08", "SUN")).toBe("A"); // Sunday (back to Week A)

    expect(normalizeWeekParity("odd")).toBe("A");
    expect(normalizeWeekParity("even")).toBe("B");
    expect(normalizeWeekParity("A")).toBe("A");
    expect(normalizeWeekParity("B")).toBe("B");
  });

  it("finds next class occurrence across Asia/Dhaka midnight and respects weekStartDay & odd/even parity", () => {
    const routine = makeRoutine({ institutionType: "university" });
    const settings = makeSettings({
      timeZone: "Asia/Dhaka",
      biweeklyWeekAStartDate: "2026-03-08",
      weekStartDay: "SUN",
      weekStartDayExplicit: true,
    });

    // At 2026-03-14T18:30:00Z (Sunday 2026-03-15 00:30 Dhaka = Week B),
    // an "odd" (Week A) Sunday lab must be skipped until Sunday 2026-03-22,
    // while an "even" (Week B) Sunday lab fires today at 08:30 Dhaka (02:30Z).
    const oddLab = makeEntry({
      id: "lab-odd",
      kind: "lab",
      subjectName: "Physics Lab (Week A)",
      dayOfWeek: "SUN",
      isBiweekly: true,
      weekParity: "odd",
      startMinutes: 8 * 60 + 30,
      endMinutes: 11 * 60,
    });
    const evenLab = makeEntry({
      id: "lab-even",
      kind: "lab",
      subjectName: "Chem Lab (Week B)",
      dayOfWeek: "SUN",
      isBiweekly: true,
      weekParity: "even",
      startMinutes: 8 * 60 + 30,
      endMinutes: 11 * 60,
    });

    const now = new Date("2026-03-14T18:30:00.000Z"); // Sun 2026-03-15 00:30 Asia/Dhaka
    const nextBoth = getNextClassOccurrence([routine], [oddLab, evenLab], new Set(), settings, now);
    expect(nextBoth).not.toBeNull();
    expect(nextBoth!.entry.id).toBe("lab-even");
    expect(nextBoth!.occurrenceDateIso).toBe("2026-03-15");
    expect(nextBoth!.startDate.toISOString()).toBe("2026-03-15T02:30:00.000Z"); // 08:30 UTC+6

    const nextOddOnly = getNextClassOccurrence([routine], [oddLab], new Set(), settings, now);
    expect(nextOddOnly).not.toBeNull();
    expect(nextOddOnly!.occurrenceDateIso).toBe("2026-03-22");
    expect(nextOddOnly!.startDate.toISOString()).toBe("2026-03-22T02:30:00.000Z");

    // On Saturday 2026-03-14 at 07:00 Dhaka (01:00Z):
    // Under weekStartDay = "SAT", Sat 2026-03-14 is Week B -> even Saturday lab fires TODAY.
    // Under weekStartDay = "SUN", Sat 2026-03-14 is still Week A -> even Saturday lab waits until 2026-03-21.
    const satEvenLab = makeEntry({
      id: "sat-lab-even",
      kind: "lab",
      subjectName: "Sat Lab (Week B)",
      dayOfWeek: "SAT",
      isBiweekly: true,
      weekParity: "even",
      startMinutes: 9 * 60,
      endMinutes: 11 * 60,
    });
    const satMorning = new Date("2026-03-14T01:00:00.000Z"); // Sat 07:00 Asia/Dhaka
    const satStartNext = getNextClassOccurrence(
      [makeRoutine({ institutionType: "college_hsc" })],
      [satEvenLab],
      new Set(),
      makeSettings({
        timeZone: "Asia/Dhaka",
        biweeklyWeekAStartDate: "2026-03-08",
        weekStartDay: "SAT",
        weekStartDayExplicit: true,
      }),
      satMorning
    );
    expect(satStartNext?.occurrenceDateIso).toBe("2026-03-14");

    const sunStartNext = getNextClassOccurrence(
      [routine],
      [satEvenLab],
      new Set(),
      settings,
      satMorning
    );
    expect(sunStartNext?.occurrenceDateIso).toBe("2026-03-21");
  });

  it("supports timeZone 'auto' without throwing", () => {
    const routine = makeRoutine();
    const entry = makeEntry({ dayOfWeek: "MON", startMinutes: 9 * 60, endMinutes: 10 * 60 });
    const settings = makeSettings({ timeZone: "auto" });
    const iso = getDateIsoInTimeZone(new Date("2026-03-15T12:00:00Z"), "auto");
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const next = getNextClassOccurrence(
      [routine],
      [entry],
      new Set(),
      settings,
      new Date("2026-03-15T12:00:00Z")
    );
    expect(next).not.toBeNull();
  });
});

describe("Bangla numerals (০–৯) input parsing and display", () => {
  it("normalizes Bangla digits to ASCII and matches roll ranges with Bangla numerals", () => {
    expect(normalizeBanglaDigits("০১২৩৪৫৬৭৮৯")).toBe("0123456789");
    expect(rollMatchesRange("২৩১২০৫", "২৩১২০১-২৩১২৩০")).toBe(true);
    expect(rollMatchesRange("231205", "২৩১২০১ থেকে ২৩১২৩০")).toBe(true);
    expect(rollMatchesRange("২৩১২৯৯", "231201-231230")).toBe(false);
  });

  it("formats Bangla clock time cleanly without English AM/PM suffix", () => {
    // 2026-03-15T04:15:00Z = 10:15 AM in Asia/Dhaka
    const result = getGreetingAndTimeForTimeZone(
      new Date("2026-03-15T04:15:00.000Z"),
      "Asia/Dhaka",
      "bn",
      true
    );
    expect(result.formattedTime).not.toMatch(/AM|PM/i);
    expect(result.formattedTime).toContain("১০:১৫");
    expect(formatDigits("08:30", true)).toBe("০৮:৩০");
  });
});

describe("CR import & backup safety", () => {
  it("round-trips a valid CR share link", () => {
    const routine = makeRoutine();
    const entry = makeEntry();
    const shareUrl = encodeCrShareUrl(routine, [entry]);
    const decoded = decodeCrRoutineInput(shareUrl);
    expect(decoded.entries).toHaveLength(1);
    expect(decoded.entries[0].subjectName).toBe("Algorithms");
  });

  it("safely rejects huge #routine= hash, malformed base64, invalid JSON, and excessive entries", () => {
    const hugeHash = `#routine=${"A".repeat(MAX_CR_INPUT_CHARS + 50)}`;
    expect(() => decodeCrRoutineInput(hugeHash)).toThrow(/size/i);

    expect(() => decodeCrRoutineInput("#routine=!!!not_valid_base64!!!")).toThrow();

    expect(() => decodeCrRoutineInput('{"not":"a routine"}')).toThrow();

    const tooMany = JSON.stringify({
      v: 1,
      title: "Spam",
      type: "weekly",
      entries: Array.from({ length: 305 }, (_, i) => ({
        k: "class",
        n: `Sub ${i}`,
        d: "SUN",
        st: 500,
        en: 560,
      })),
    });
    expect(() => decodeCrRoutineInput(tooMany)).toThrow(/Invalid routine payload|too many/i);
  });

  it("rejects out-of-range entry times and prevents prototype pollution in CR import & backup", () => {
    const outOfRange = JSON.stringify({
      v: 1,
      title: "BadTime",
      type: "weekly",
      entries: [{ k: "class", n: "OverMidnight", d: "SUN", st: 1400, en: 1500 }],
    });
    expect(() => decodeCrRoutineInput(outOfRange)).toThrow(/time/i);

    const protoPayload =
      '{"v":1,"title":"Test","type":"weekly","__proto__":{"polluted":true},"entries":[' +
      '{"k":"class","n":"Valid","d":"SUN","st":510,"en":570}' +
      "]}";
    const res = decodeCrRoutineInput(protoPayload);
    expect(res.entries.map((e) => e.subjectName)).toEqual(["Valid"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    expect(() => parseFullBackupJson("x".repeat(2 * 1024 * 1024 + 10))).toThrow(
      /INVALID_BACKUP_FILE|size/i
    );
  });
});

describe("i18n parity and Android error-code alignment", () => {
  it("has identical keys in STRINGS.en and STRINGS.bn and zero Devanagari letters in Bangla", () => {
    expect(Object.keys(STRINGS.en).sort()).toEqual(Object.keys(STRINGS.bn).sort());
    expect(Object.keys(STRINGS.en.tabs).sort()).toEqual(Object.keys(STRINGS.bn.tabs).sort());
    expect(Object.keys(STRINGS.en.scanErrorActions).sort()).toEqual(
      Object.keys(STRINGS.bn.scanErrorActions).sort()
    );
    expect(Object.keys(STRINGS.en.scanErrors).sort()).toEqual(
      Object.keys(STRINGS.bn.scanErrors).sort()
    );
    expect(Object.keys(STRINGS.en.byok).sort()).toEqual(Object.keys(STRINGS.bn.byok).sort());

    // Exclude U+0964 (।) and U+0965 (॥) danda punctuation shared by Bangla
    const bnSerialized = JSON.stringify(STRINGS.bn);
    expect(bnSerialized).not.toMatch(/[\u0900-\u0963\u0966-\u097F]/);
  });

  it("handles every shared ERROR_CODE in Android CloudflareProxyAnalyzer and strings.xml (en + bn)", () => {
    const root = process.cwd();
    const analyzerSrc = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/engine/CloudflareProxyAnalyzer.kt"),
      "utf8"
    );
    const enXml = fs.readFileSync(
      path.join(root, "android-app/app/src/main/res/values/strings.xml"),
      "utf8"
    );
    const bnXml = fs.readFileSync(
      path.join(root, "android-app/app/src/main/res/values-bn/strings.xml"),
      "utf8"
    );

    const allCodes = Object.values(ERROR_CODES);
    for (const code of allCodes) {
      expect(analyzerSrc).toContain(`"${code}"`);
      const xmlKey = `scan_error_${code.toLowerCase()}`;
      expect(analyzerSrc).toContain(`R.string.${xmlKey}`);

      const enExpected = STRINGS.en.scanErrors[code].replace(/'/g, "\\'");
      const bnExpected = STRINGS.bn.scanErrors[code].replace(/'/g, "\\'");
      expect(enXml).toContain(`<string name="${xmlKey}">${enExpected}</string>`);
      expect(bnXml).toContain(`<string name="${xmlKey}">${bnExpected}</string>`);
    }
  });

  it("aligns Android RoutineAnalyzer, AlarmScheduler, and MainActivity with model defaults, weekStartDay, and soft small-image confirmation", () => {
    const root = process.cwd();
    const routineAnalyzerKt = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/engine/RoutineAnalyzer.kt"),
      "utf8"
    );
    const alarmSchedulerKt = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/alarm/AlarmScheduler.kt"),
      "utf8"
    );
    const mainActivityKt = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/MainActivity.kt"),
      "utf8"
    );
    const enXml = fs.readFileSync(
      path.join(root, "android-app/app/src/main/res/values/strings.xml"),
      "utf8"
    );
    const bnXml = fs.readFileSync(
      path.join(root, "android-app/app/src/main/res/values-bn/strings.xml"),
      "utf8"
    );

    const offlineWorkerKt = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/engine/OfflineRoutineQueueWorker.kt"),
      "utf8"
    );
    const entitiesKt = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/data/local/Entities.kt"),
      "utf8"
    );
    const dbKt = fs.readFileSync(
      path.join(root, "android-app/app/src/main/java/com/classbell/bd/data/local/ClassBellDatabase.kt"),
      "utf8"
    );

    expect(routineAnalyzerKt).toContain('"gemini-3.8-flash"');
    expect(routineAnalyzerKt).toContain('"gemini-3.5-flash-lite"');
    expect(routineAnalyzerKt).not.toContain("ImageTooSmallException");
    expect(routineAnalyzerKt).toContain("SmallImageWarning");
    expect(routineAnalyzerKt).toContain("fun findSmallImage");

    expect(alarmSchedulerKt).toContain("weekStartDay");
    expect(alarmSchedulerKt).toContain("DayOfWeek.SUNDAY");
    expect(alarmSchedulerKt).toContain("DayOfWeek.SATURDAY");

    expect(mainActivityKt).toContain("ImagePreprocessor.findSmallImage");
    expect(mainActivityKt).toContain("SmallImageWarning");
    expect(mainActivityKt).toContain("smallImageConfirmed = true");
    expect(mainActivityKt).toContain("smallImageConfirmed = queued.smallImageConfirmed");
    expect(entitiesKt).toContain("val smallImageConfirmed: Boolean = false");
    expect(dbKt).toContain("MIGRATION_2_3");
    expect(offlineWorkerKt).toContain("smallImageConfirmed = job.smallImageConfirmed");
    expect(offlineWorkerKt).toContain("runAnalysisWithoutDialog");
    expect(offlineWorkerKt).toContain("if (first is AnalysisOutcome.SmallImageWarning)");
    expect(enXml).toContain("Image is small, results may be inaccurate. Continue anyway?");
    expect(bnXml).toContain("ছবিটা ছোট, ফলাফল ভুল হতে পারে। তবুও চেষ্টা করবেন?");
  });
});
