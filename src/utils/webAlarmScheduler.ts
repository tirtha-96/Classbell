import type { ClassEntry, Routine, UserSettings } from "../types/classbell";
import {
  getDatePartsInTimeZone,
  getWeekParityForDate,
  jsDayToDayCode,
  matchesSectionAndGroup,
  normalizeWeekParity,
  resolveEffectiveEntryForDate,
  resolveEffectiveWeekStartDay,
  resolveEffectiveTimeZone,
  zonedDateTimeToEpochMs,
} from "./routineEngine";

export interface ScheduledWebTrigger {
  key: string;
  kind: "popup" | "alarm";
  entry: ClassEntry;
  occurrenceDateIso: string;
  triggerMs: number;
  classStartMs: number;
  isNightBefore: boolean;
}

const FIRED_STORAGE_KEY = "classbell_fired_web_triggers_v1";
const GRACE_WINDOW_MS = 60_000;
const MAX_TIMER_STEP_MS = 60_000;

export function shouldWebAlarmFireForEntry(
  entry: ClassEntry,
  settings: UserSettings,
  isFirstClassOfDay: boolean
): boolean {
  if (entry.alarmOverride !== null && entry.alarmOverride !== undefined) {
    return entry.alarmOverride;
  }
  const alarmsOn = settings.alarmEnabled || settings.reminderMode === "notification_alarm";
  if (!alarmsOn) return false;
  switch (settings.alarmScope) {
    case "all_classes":
      return true;
    case "first_class_only":
      return isFirstClassOfDay || entry.kind === "exam";
    case "exams_only":
      return entry.kind === "exam";
    case "selected_courses": {
      const keys = new Set(
        (settings.selectedAlarmCourseKeys ?? [])
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean)
      );
      const codeKey = entry.subjectCode?.trim().toLowerCase() ?? "";
      const nameKey = entry.subjectName.trim().toLowerCase();
      return (Boolean(codeKey) && keys.has(codeKey)) || keys.has(nameKey);
    }
    default:
      return false;
  }
}

export function buildTriggerDedupeKey(
  entryId: string,
  occurrenceDateIso: string,
  kind: "popup" | "alarm",
  triggerMs: number,
  isNightBefore = false
): string {
  const triggerMinute = Math.floor(triggerMs / 60_000);
  return `${entryId}|${occurrenceDateIso}|${kind}|${isNightBefore ? "nb" : "main"}|${triggerMinute}`;
}

export function computeUpcomingWebTriggers(
  routines: Routine[],
  entries: ClassEntry[],
  skippedKeys: Set<string>,
  settings: UserSettings,
  now = new Date(),
  windowDays = 2
): ScheduledWebTrigger[] {
  const activeRoutineMap = new Map(routines.filter((r) => r.isActive).map((r) => [r.id, r]));
  if (activeRoutineMap.size === 0 || entries.length === 0) return [];

  const timeZone = resolveEffectiveTimeZone(settings.timeZone);
  const nowParts = getDatePartsInTimeZone(now, timeZone);
  const effectiveWeekStartDay = resolveEffectiveWeekStartDay(settings, routines);
  const nowMs = now.getTime();
  const minAcceptedMs = nowMs - GRACE_WINDOW_MS;

  const triggers: ScheduledWebTrigger[] = [];
  const seenOccurrenceKeys = new Set<string>();

  for (let offset = 0; offset < windowDays; offset++) {
    const cal = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + offset));
    const cy = cal.getUTCFullYear();
    const cm = cal.getUTCMonth() + 1;
    const cd = cal.getUTCDate();
    const dateIso = `${String(cy).padStart(4, "0")}-${String(cm).padStart(2, "0")}-${String(cd).padStart(2, "0")}`;

    if (settings.vacationModeEnabled) {
      if (!settings.vacationUntilDate || dateIso <= settings.vacationUntilDate) {
        continue;
      }
    }

    const dayCode = jsDayToDayCode(cal.getUTCDay());
    const currentParity = getWeekParityForDate(
      dateIso,
      settings.biweeklyWeekAStartDate,
      effectiveWeekStartDay
    );

    const dayEntries: ClassEntry[] = [];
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
        const expected = normalizeWeekParity(rawEntry.weekParity) ?? "A";
        if (expected !== currentParity) continue;
      }

      dayEntries.push(resolveEffectiveEntryForDate(rawEntry, dateIso));
    }

    dayEntries.sort((a, b) => a.startMinutes - b.startMinutes);
    const firstNonSkippedId = dayEntries.find((e) => !skippedKeys.has(`${e.id}|${dateIso}`))?.id;

    for (const entry of dayEntries) {
      if (skippedKeys.has(`${entry.id}|${dateIso}`)) continue;
      const dedupeOccurrence = `${dateIso}|${entry.startMinutes}|${entry.subjectName.trim().toLowerCase()}`;
      if (seenOccurrenceKeys.has(dedupeOccurrence)) continue;
      seenOccurrenceKeys.add(dedupeOccurrence);

      const startHour = Math.floor(entry.startMinutes / 60);
      const startMin = entry.startMinutes % 60;
      const classStartMs = zonedDateTimeToEpochMs(cy, cm, cd, startHour, startMin, timeZone);

      const notifLeadMin =
        entry.leadMinutesOverride ??
        (entry.kind === "exam" ? settings.examLeadTimeMinutes : settings.leadTimeMinutes);
      const notifTriggerMs = classStartMs - notifLeadMin * 60_000;

      const alarmEligible = shouldWebAlarmFireForEntry(
        entry,
        settings,
        entry.id === firstNonSkippedId
      );
      const alarmLeadMin = settings.alarmLeadTimeMinutes + settings.prepTravelMinutes;
      const alarmTriggerMs = classStartMs - alarmLeadMin * 60_000;

      const sameMinute = alarmEligible && Math.abs(notifTriggerMs - alarmTriggerMs) < 45_000;

      if (sameMinute) {
        if (alarmTriggerMs >= minAcceptedMs) {
          triggers.push({
            key: buildTriggerDedupeKey(entry.id, dateIso, "alarm", alarmTriggerMs, false),
            kind: "alarm",
            entry,
            occurrenceDateIso: dateIso,
            triggerMs: alarmTriggerMs,
            classStartMs,
            isNightBefore: false,
          });
        }
      } else {
        if (notifTriggerMs >= minAcceptedMs) {
          triggers.push({
            key: buildTriggerDedupeKey(entry.id, dateIso, "popup", notifTriggerMs, false),
            kind: "popup",
            entry,
            occurrenceDateIso: dateIso,
            triggerMs: notifTriggerMs,
            classStartMs,
            isNightBefore: false,
          });
        }
        if (alarmEligible && alarmTriggerMs >= minAcceptedMs) {
          triggers.push({
            key: buildTriggerDedupeKey(entry.id, dateIso, "alarm", alarmTriggerMs, false),
            kind: "alarm",
            entry,
            occurrenceDateIso: dateIso,
            triggerMs: alarmTriggerMs,
            classStartMs,
            isNightBefore: false,
          });
        }
      }

      // Exam 8 PM (20:00) night-before heads-up reminder
      if (entry.kind === "exam" && settings.examNightBeforeEnabled) {
        const prevCal = new Date(Date.UTC(cy, cm - 1, cd - 1));
        const prevMs = zonedDateTimeToEpochMs(
          prevCal.getUTCFullYear(),
          prevCal.getUTCMonth() + 1,
          prevCal.getUTCDate(),
          20,
          0,
          timeZone
        );
        if (prevMs >= minAcceptedMs) {
          triggers.push({
            key: buildTriggerDedupeKey(entry.id, dateIso, "popup", prevMs, true),
            kind: "popup",
            entry,
            occurrenceDateIso: dateIso,
            triggerMs: prevMs,
            classStartMs,
            isNightBefore: true,
          });
        }
      }
    }
  }

  triggers.sort((a, b) => a.triggerMs - b.triggerMs);
  return triggers;
}

function loadFiredKeys(): Set<string> {
  if (typeof sessionStorage === "undefined") return new Set();
  try {
    const raw = sessionStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveFiredKeys(keys: Set<string>): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const trimmed = Array.from(keys).slice(-200);
    sessionStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Best-effort persistence
  }
}

export interface WebAlarmSchedulerOptions {
  getState: () => {
    routines: Routine[];
    entries: ClassEntry[];
    skippedKeys: Set<string>;
    settings: UserSettings;
  };
  onTriggerPopup: (entry: ClassEntry, trigger: ScheduledWebTrigger) => void;
  onTriggerAlarm: (entry: ClassEntry, trigger: ScheduledWebTrigger) => void;
  nowProvider?: () => number;
}

export interface WebAlarmSchedulerHandle {
  recalculate: () => void;
  dispose: () => void;
}

export function createWebAlarmScheduler(options: WebAlarmSchedulerOptions): WebAlarmSchedulerHandle {
  const firedKeys = loadFiredKeys();
  const nowProvider = options.nowProvider ?? (() => Date.now());
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const clearScheduledTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const recalculate = () => {
    if (disposed) return;
    clearScheduledTimer();

    const nowMs = nowProvider();
    const { routines, entries, skippedKeys, settings } = options.getState();
    const upcoming = computeUpcomingWebTriggers(
      routines,
      entries,
      skippedKeys,
      settings,
      new Date(nowMs),
      2
    );

    let nextFutureMs: number | null = null;
    let firedAny = false;

    for (const trig of upcoming) {
      if (firedKeys.has(trig.key)) continue;
      if (trig.triggerMs <= nowMs + 500) {
        firedKeys.add(trig.key);
        firedAny = true;
        if (trig.kind === "alarm") {
          options.onTriggerAlarm(trig.entry, trig);
        } else {
          options.onTriggerPopup(trig.entry, trig);
        }
      } else {
        nextFutureMs = trig.triggerMs;
        break;
      }
    }

    if (firedAny) {
      saveFiredKeys(firedKeys);
    }

    if (nextFutureMs !== null) {
      const waitMs = Math.max(250, Math.min(nextFutureMs - nowMs, MAX_TIMER_STEP_MS));
      timerId = setTimeout(() => {
        timerId = null;
        recalculate();
      }, waitMs);
    }
  };

  const onVisibilityOrFocus = () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    recalculate();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("focus", onVisibilityOrFocus);
  }

  recalculate();

  return {
    recalculate,
    dispose: () => {
      disposed = true;
      clearScheduledTimer();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onVisibilityOrFocus);
      }
    },
  };
}
