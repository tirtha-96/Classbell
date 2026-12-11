import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeUpcomingWebTriggers,
  createWebAlarmScheduler,
} from "../src/utils/webAlarmScheduler";
import type { ClassEntry, Routine, UserSettings } from "../src/types/classbell";

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    language: "en",
    showBanglaDigits: false,
    leadTimeMinutes: 10,
    reminderMode: "notification_alarm",
    lockScreenPrivacy: "show_all",
    alarmEnabled: true,
    alarmScope: "all_classes",
    alarmLeadTimeMinutes: 10,
    prepTravelMinutes: 0,
    alarmAutoStopSeconds: 60,
    alarmGradualVolume: true,
    alarmVibrate: true,
    alarmVolumePercent: 85,
    classRingtoneId: "builtin:morning_bell",
    examRingtoneId: "builtin:exam_alert_tone",
    selectedAlarmCourseKeys: [],
    biweeklyWeekAStartDate: null,
    weekStartDay: "SAT",
    weekStartDayExplicit: true,
    clockAppFirstClassEnabled: false,
    snoozeMinutes: 5,
    vacationModeEnabled: false,
    vacationUntilDate: null,
    theme: "light",
    timeZone: "Asia/Dhaka",
    examLeadTimeMinutes: 60,
    examNightBeforeEnabled: false,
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
    id: "r1",
    title: "CSE 3-1",
    type: "weekly",
    createdAt: 1000,
    selectedSections: ["A"],
    sectionsDetected: ["A"],
    isActive: true,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<ClassEntry> = {}): ClassEntry {
  return {
    id: "e1",
    routineId: "r1",
    kind: "class",
    subjectName: "Algorithms",
    subjectCode: "CSE 3101",
    room: "7B04",
    section: "A",
    dayOfWeek: "SUN",
    startMinutes: 9 * 60, // 09:00 Asia/Dhaka
    endMinutes: 10 * 60,
    colorSeed: 1,
    enabled: true,
    needsReview: false,
    confidence: 1,
    ...overrides,
  };
}

describe("Web in-tab alarm & heads-up scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear();
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires each scheduled alarm/popup once and never double-fires on recalculation", () => {
    // Sunday 2026-03-15 08:49:30 Asia/Dhaka -> 09:00 class alarm (10m lead = 08:50:00) is 30s away
    let currentMs = Date.parse("2026-03-15T08:49:30+06:00");
    const routine = makeRoutine();
    const entry = makeEntry();
    const settings = makeSettings({
      alarmEnabled: true,
      alarmScope: "all_classes",
      alarmLeadTimeMinutes: 10,
      leadTimeMinutes: 5, // popup at 08:55, alarm at 08:50
    });

    const onPopup = vi.fn();
    const onAlarm = vi.fn();

    const scheduler = createWebAlarmScheduler({
      getState: () => ({ routines: [routine], entries: [entry], skippedKeys: new Set(), settings }),
      onTriggerPopup: onPopup,
      onTriggerAlarm: onAlarm,
      nowProvider: () => currentMs,
    });

    expect(onAlarm).not.toHaveBeenCalled();
    expect(onPopup).not.toHaveBeenCalled();

    // Advance 30s to 08:50:00 Asia/Dhaka -> alarm fires once
    currentMs += 30_000;
    vi.advanceTimersByTime(30_000);
    expect(onAlarm).toHaveBeenCalledTimes(1);
    expect(onAlarm.mock.calls[0][0].id).toBe("e1");
    expect(onPopup).not.toHaveBeenCalled();

    // Recalculate repeatedly (e.g. tab visibility change or unrelated settings re-render) -> must NOT double-fire
    scheduler.recalculate();
    scheduler.recalculate();
    expect(onAlarm).toHaveBeenCalledTimes(1);

    // Advance 5 minutes to 08:55:00 Asia/Dhaka -> heads-up popup fires once
    for (let i = 0; i < 5; i++) {
      currentMs += 60_000;
      vi.advanceTimersByTime(60_000);
    }
    expect(onPopup).toHaveBeenCalledTimes(1);
    expect(onAlarm).toHaveBeenCalledTimes(1);

    scheduler.dispose();
  });

  it("respects alarm scopes (first_class_only, exams_only, selected_courses), skip-today, vacation pause, and today overrides", () => {
    const routine = makeRoutine();
    const firstClass = makeEntry({ id: "c1", subjectName: "Math", subjectCode: "MAT 101", startMinutes: 9 * 60 });
    const secondClass = makeEntry({ id: "c2", subjectName: "Physics", subjectCode: "PHY 102", startMinutes: 11 * 60 });
    const exam = makeEntry({
      id: "ex1",
      kind: "exam",
      subjectName: "Final Exam",
      dayOfWeek: null,
      date: "2026-03-15",
      startMinutes: 14 * 60,
      endMinutes: 16 * 60,
    });
    const now = new Date("2026-03-15T08:00:00+06:00"); // Sunday 08:00 Dhaka

    // 1. first_class_only -> alarm fires for c1 and exam, popup only for c2
    const firstOnly = computeUpcomingWebTriggers(
      [routine],
      [firstClass, secondClass, exam],
      new Set(),
      makeSettings({ alarmScope: "first_class_only", leadTimeMinutes: 10, alarmLeadTimeMinutes: 20 }),
      now,
      1
    );
    expect(firstOnly.filter((t) => t.kind === "alarm").map((t) => t.entry.id)).toEqual(["c1", "ex1"]);

    // 2. Skip c1 today -> c2 becomes first class of day & gets alarm!
    const afterSkip = computeUpcomingWebTriggers(
      [routine],
      [firstClass, secondClass],
      new Set(["c1|2026-03-15"]),
      makeSettings({ alarmScope: "first_class_only", leadTimeMinutes: 10, alarmLeadTimeMinutes: 20 }),
      now,
      1
    );
    expect(afterSkip.filter((t) => t.kind === "alarm").map((t) => t.entry.id)).toEqual(["c2"]);

    // 3. selected_courses -> only PHY 102 gets alarm
    const selected = computeUpcomingWebTriggers(
      [routine],
      [firstClass, secondClass],
      new Set(),
      makeSettings({
        alarmScope: "selected_courses",
        selectedAlarmCourseKeys: ["PHY 102"],
        leadTimeMinutes: 10,
        alarmLeadTimeMinutes: 20,
      }),
      now,
      1
    );
    expect(selected.filter((t) => t.kind === "alarm").map((t) => t.entry.id)).toEqual(["c2"]);

    // 4. Vacation mode enabled -> zero triggers
    const paused = computeUpcomingWebTriggers(
      [routine],
      [firstClass, secondClass],
      new Set(),
      makeSettings({ vacationModeEnabled: true, vacationUntilDate: "2026-03-20" }),
      now,
      1
    );
    expect(paused).toHaveLength(0);

    // 5. Today quick override shifts start time and room
    const overridden = computeUpcomingWebTriggers(
      [routine],
      [
        {
          ...firstClass,
          todayOverrideDate: "2026-03-15",
          todayOverrideRoom: "Gallery-2",
          todayOverrideStartMinutes: 10 * 60, // 10:00 instead of 09:00
        },
      ],
      new Set(),
      makeSettings({ alarmLeadTimeMinutes: 15, prepTravelMinutes: 5, leadTimeMinutes: 10 }),
      now,
      1
    );
    const alarmTrigger = overridden.find((t) => t.kind === "alarm");
    expect(alarmTrigger?.entry.room).toBe("Gallery-2");
    expect(alarmTrigger?.triggerMs).toBe(Date.parse("2026-03-15T09:40:00+06:00")); // 10:00 - (15+5)m
  });
});
