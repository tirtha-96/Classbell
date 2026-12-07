import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BellOff,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  DoorOpen,
  Download,
  ImagePlus,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  Share2,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { ApkDownloadModal } from "./ApkDownloadModal";
import { ASSETS, OEM_GUIDES } from "../data/samples";
import type {
  ClassEntry,
  DayCode,
  MobileScreen,
  OemBrand,
  PendingReviewState,
  Routine,
  RoutineType,
  UserSettings,
} from "../types/classbell";
import {
  DAY_LABELS,
  DAYS_ORDER,
  formatDigits,
  formatRange,
  getGreetingAndTimeForTimeZone,
  STRINGS,
  SUBJECT_ACCENTS,
} from "../utils/i18n";
import {
  computeRoutineAnalysis,
  getNextClassOccurrence,
  jsDayToDayCode,
  matchesSectionAndGroup,
} from "../utils/routineEngine";
import { ClassEditSheet, ReviewGridScreen } from "./ReviewAndEditView";

interface ClassBellWebViewsProps {
  screen: MobileScreen;
  onNavigate: (s: MobileScreen) => void;
  routines: Routine[];
  entries: ClassEntry[];
  skippedKeys: Set<string>;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onAnalyzeFiles: (files: File[], typeHint: "auto" | RoutineType, keepPhoto: boolean) => void;
  onStartManualRoutine: (typeHint: "auto" | RoutineType) => void;
  analysisError: string | null;
  onClearAnalysisError: () => void;
  analyzingStep: number;
  pendingReview: PendingReviewState | null;
  onUpdatePendingReview: (next: PendingReviewState) => void;
  onConfirmReview: () => void;
  onCancelReview: () => void;
  onRetryAnalysis: () => void;
  onToggleRoutineActive: (id: string) => void;
  onRenameRoutine: (id: string, title: string) => void;
  onDeleteRoutine: (id: string) => void;
  onSkipToday: (entryId: string, dateIso: string) => void;
  onUpdateEntry: (entry: ClassEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onAddManualEntry: (entry: ClassEntry, multiDays?: DayCode[]) => void;
  onOpenCrShare: (routine: Routine, entries: ClassEntry[]) => void;
  onOpenCrImport: () => void;
  onTriggerPopup: (entry: ClassEntry) => void;
  onTriggerAlarm: (entry: ClassEntry) => void;
}

export const ClassBellWebViews: React.FC<ClassBellWebViewsProps> = ({
  screen,
  onNavigate,
  routines,
  entries,
  skippedKeys,
  settings,
  onUpdateSettings,
  onAnalyzeFiles,
  onStartManualRoutine,
  analysisError,
  onClearAnalysisError,
  analyzingStep,
  pendingReview,
  onUpdatePendingReview,
  onConfirmReview,
  onCancelReview,
  onRetryAnalysis,
  onToggleRoutineActive,
  onRenameRoutine,
  onDeleteRoutine,
  onSkipToday,
  onUpdateEntry,
  onDeleteEntry,
  onAddManualEntry,
  onOpenCrShare,
  onOpenCrImport,
  onTriggerPopup,
  onTriggerAlarm,
}) => {
  const lang = settings.language;
  const bnDigits = settings.showBanglaDigits;
  const t = STRINGS[lang];

  const [now, setNow] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState<DayCode>(() => jsDayToDayCode(new Date().getDay()));
  const [homeViewTab, setHomeViewTab] = useState<"today" | "week">("today");
  const [editingEntry, setEditingEntry] = useState<ClassEntry | null>(null);
  const [addingManual, setAddingManual] = useState(false);

  // Add routine state
  const [routineTypeHint, setRoutineTypeHint] = useState<"auto" | RoutineType>("auto");
  const [keepPhotoLocally, setKeepPhotoLocally] = useState(true);
  const [showPrivacyConsent, setShowPrivacyConsent] = useState(false);
  const [pendingUploadAction, setPendingUploadAction] = useState<(() => void) | null>(null);

  // Test reminder state
  const [testCountdown, setTestCountdown] = useState<number | null>(null);
  const [testResultPrompt, setTestResultPrompt] = useState(false);
  const [showDeepBrandFix, setShowDeepBrandFix] = useState(false);

  // Rename routine inline state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [austImgError, setAustImgError] = useState(false);

  // Android APK download state
  const [apkModal, setApkModal] = useState<{
    open: boolean;
    available: boolean;
    sizeBytes?: number;
  }>({ open: false, available: false });
  const [checkingApk, setCheckingApk] = useState(false);

  const handleDownloadApk = async () => {
    setCheckingApk(true);
    try {
      const res = await fetch("/api/apk-status");
      const data = (await res.json()) as {
        available?: boolean;
        sizeBytes?: number;
      };
      if (data.available) {
        const a = document.createElement("a");
        a.href = "/api/download-apk";
        a.download = "ClassBell.apk";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setApkModal({ open: true, available: true, sizeBytes: data.sizeBytes });
      } else {
        setApkModal({ open: true, available: false });
      }
    } catch {
      setApkModal({ open: true, available: false });
    } finally {
      setCheckingApk(false);
    }
  };

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (testCountdown === null) return;
    if (testCountdown <= 0) {
      setTestCountdown(null);
      setTestResultPrompt(true);
      const sampleTarget =
        entries[0] ??
        ({
          id: "test-1",
          routineId: "test",
          kind: "class",
          subjectName: "Data Structures & Algorithms",
          subjectCode: "CSE 203",
          teacher: "Dr. Mahmudul Hasan",
          room: "Room 304",
          building: "ECE Building",
          section: "Sec A",
          dayOfWeek: "SUN",
          startMinutes: 10 * 60,
          endMinutes: 11 * 60 + 20,
          colorSeed: 0,
          enabled: true,
          needsReview: false,
          confidence: 1,
        } satisfies ClassEntry);
      if (settings.reminderMode === "notification_alarm") {
        onTriggerAlarm(sampleTarget);
      } else {
        onTriggerPopup(sampleTarget);
      }
      return;
    }
    const timer = window.setTimeout(
      () => setTestCountdown((c) => (c !== null ? c - 1 : null)),
      1000
    );
    return () => window.clearTimeout(timer);
  }, [testCountdown, entries, settings.reminderMode, onTriggerAlarm, onTriggerPopup]);

  const activeRoutineIds = useMemo(
    () => new Set(routines.filter((r) => r.isActive).map((r) => r.id)),
    [routines]
  );

  const visibleActiveEntries = useMemo(() => {
    const routineById = new Map(routines.map((r) => [r.id, r]));
    return entries.filter((e) => {
      if (!e.enabled || !activeRoutineIds.has(e.routineId)) return false;
      const r = routineById.get(e.routineId);
      if (r && !matchesSectionAndGroup(e, r.selectedSections, r.selectedGroups)) {
        return false;
      }
      return true;
    });
  }, [entries, routines, activeRoutineIds]);

  const activeAnalysis = useMemo(
    () => computeRoutineAnalysis(visibleActiveEntries),
    [visibleActiveEntries]
  );

  const nextClass = useMemo(
    () => getNextClassOccurrence(routines, entries, skippedKeys, settings, now),
    [routines, entries, skippedKeys, settings, now]
  );

  const todayIso = now.toISOString().slice(0, 10);
  const todayDayCode = jsDayToDayCode(now.getDay());
  const todayTimeline = useMemo(
    () =>
      visibleActiveEntries
        .filter((e) => (e.kind === "exam" && e.date ? e.date === todayIso : e.dayOfWeek === todayDayCode))
        .sort((a, b) => a.startMinutes - b.startMinutes),
    [visibleActiveEntries, todayIso, todayDayCode]
  );

  const criticalPermissionsMissing =
    !settings.permissions.notifications || !settings.permissions.exactAlarms;

  const requestWithPrivacyConsent = (action: () => void) => {
    if (settings.privacyConsentAccepted) {
      action();
    } else {
      setPendingUploadAction(() => action);
      setShowPrivacyConsent(true);
    }
  };

  const formatCountdown = (target: Date) => {
    const diffSec = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    const raw =
      hrs > 0
        ? `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`
        : `${mins}m ${String(secs).padStart(2, "0")}s`;
    return formatDigits(raw, bnDigits);
  };

  const timeStatus = useMemo(
    () => getGreetingAndTimeForTimeZone(now, settings.timeZone, lang, bnDigits),
    [now, settings.timeZone, lang, bnDigits]
  );

  const oemGuide = OEM_GUIDES[settings.selectedOem];

  return (
    <>
      {screen === "home" && (
        <div className="space-y-6">
          {criticalPermissionsMissing && (
            <button
              type="button"
              onClick={() => onNavigate("reliability")}
              className="w-full p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-left flex items-center gap-3"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span className="text-sm font-semibold text-rose-800 dark:text-rose-200 flex-1">
                {t.permissionWarning}
              </span>
              <ChevronRight className="w-5 h-5 text-rose-500 shrink-0" />
            </button>
          )}

          {settings.vacationModeEnabled && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BellOff className="w-5 h-5 text-amber-600" />
                <span className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                  {t.vacationBanner}
                  {settings.vacationUntilDate ? ` (${settings.vacationUntilDate})` : ""}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSettings({ vacationModeEnabled: false })}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
              >
                {lang === "bn" ? "চালু করুন" : "Resume"}
              </button>
            </div>
          )}

          {routines.length === 0 ? (
            /* Clean Web App Empty State */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-10">
              <div className="lg:col-span-6 space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {timeStatus.greeting} · {timeStatus.formattedTime} · {timeStatus.timeZone}
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
                    {t.emptyTitle}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t.emptyDesc}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate("add")}
                    className="h-12 px-6 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    {t.addRoutine}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCrImport}
                    className="h-12 px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-4 h-4" />
                    {t.importRoutineBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadApk}
                    disabled={checkingApk}
                    className="h-12 px-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4 text-blue-600" />
                    {t.downloadApkBtn}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[4/3] bg-slate-100 dark:bg-slate-800">
                  {!austImgError ? (
                    <img
                      src={ASSETS.frontHero}
                      alt="Cartoon illustration of school students walking to class while one checks the time on a wristwatch"
                      referrerPolicy="no-referrer"
                      onError={() => setAustImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900">
                      <Smartphone className="w-10 h-10 text-blue-600 mb-2" />
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        {t.brand}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Next Class Hero + Timeline */}
              <div className="lg:col-span-8 space-y-6">
                {/* Next Class Hero Card */}
                {nextClass ? (
                  <div className="rounded-3xl bg-slate-900 dark:bg-slate-900 text-white p-6 sm:p-7 space-y-4 border border-slate-800 shadow-lg">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-blue-300 tabular-nums">
                        {timeStatus.greeting} · {timeStatus.formattedTime} ({timeStatus.timeZone})
                      </span>
                      <span className="px-3 py-1 rounded-xl bg-blue-600/30 border border-blue-500/40 text-blue-200 text-sm font-mono font-bold tabular-nums">
                        {formatCountdown(nextClass.startDate)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {nextClass.entry.room && (
                        <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-600 text-white text-base font-extrabold tabular-nums">
                          <DoorOpen className="w-5 h-5" />
                          {formatDigits(nextClass.entry.room, bnDigits)}
                        </span>
                      )}
                      {nextClass.entry.kind === "exam" && (
                        <span className="px-3 py-1 rounded-xl bg-rose-600 text-white text-xs font-bold">
                          {lang === "bn" ? "পরীক্ষা" : "EXAM"}
                        </span>
                      )}
                    </div>

                    <div>
                      <h1 className="text-2xl sm:text-3xl font-bold leading-snug">
                        {nextClass.entry.subjectName}
                        {nextClass.entry.subjectCode ? (
                          <span className="ml-2 text-base font-medium text-slate-400">
                            {nextClass.entry.subjectCode}
                          </span>
                        ) : null}
                      </h1>
                      <p className="text-sm text-slate-300 mt-1.5 tabular-nums">
                        {formatRange(nextClass.entry.startMinutes, nextClass.entry.endMinutes, lang, bnDigits)}
                        {nextClass.entry.dayOfWeek
                          ? ` · ${lang === "bn" ? DAY_LABELS[nextClass.entry.dayOfWeek].bn : DAY_LABELS[nextClass.entry.dayOfWeek].en}`
                          : nextClass.entry.date
                          ? ` · ${nextClass.entry.date}`
                          : ""}
                      </p>
                      {(nextClass.entry.teacher || nextClass.entry.building || nextClass.entry.section) && (
                        <p className="text-xs text-slate-400 mt-1">
                          {[nextClass.entry.teacher, nextClass.entry.building, nextClass.entry.section]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSkipToday(nextClass.entry.id, nextClass.startDate.toISOString().slice(0, 10))
                        }
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
                      >
                        {t.skipToday}
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onTriggerPopup(nextClass.entry)}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-blue-300 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          {lang === "bn" ? "পপ-আপ দেখুন" : "Preview pop-up"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onTriggerAlarm(nextClass.entry)}
                          className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          {lang === "bn" ? "অ্যালার্ম দেখুন" : "Test alarm"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center">
                    <p className="text-base font-semibold text-slate-700 dark:text-slate-300">
                      {t.noClassesToday}
                    </p>
                  </div>
                )}

                {/* Today / Week Schedule Panel */}
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setHomeViewTab("today")}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                          homeViewTab === "today"
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {t.todayTimeline}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHomeViewTab("week")}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                          homeViewTab === "week"
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {t.weekView}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAddingManual(true);
                        setEditingEntry({
                          id: `manual-${Date.now()}`,
                          routineId: routines[0].id,
                          kind: "class",
                          subjectName: "",
                          room: "",
                          dayOfWeek: selectedDay,
                          startMinutes: 9 * 60,
                          endMinutes: 10 * 60,
                          colorSeed: entries.length % 6,
                          enabled: true,
                          needsReview: false,
                          confidence: 1,
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400"
                    >
                      + {lang === "bn" ? "ক্লাস যোগ করুন" : "Add class"}
                    </button>
                  </div>

                  {homeViewTab === "week" && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {DAYS_ORDER.map((d) => {
                        const active = selectedDay === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setSelectedDay(d)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors ${
                              active
                                ? "bg-slate-900 dark:bg-blue-600 text-white"
                                : "bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {lang === "bn" ? DAY_LABELS[d].shortBn : DAY_LABELS[d].shortEn}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {(homeViewTab === "today"
                      ? todayTimeline
                      : visibleActiveEntries
                          .filter((e) => e.dayOfWeek === selectedDay)
                          .sort((a, b) => a.startMinutes - b.startMinutes)
                    ).map((entry) => {
                      const accent = SUBJECT_ACCENTS[entry.colorSeed % SUBJECT_ACCENTS.length];
                      const isSkipped = skippedKeys.has(`${entry.id}|${todayIso}`);
                      return (
                        <div
                          key={entry.id}
                          className={`rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4 ${
                            isSkipped ? "opacity-50" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setAddingManual(false);
                              setEditingEntry(entry);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent.bg}`} />
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {entry.subjectName}
                              </p>
                              {entry.subjectCode && (
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {entry.subjectCode}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                              {formatRange(entry.startMinutes, entry.endMinutes, lang, bnDigits)}
                              {entry.groupTag ? ` · ${entry.groupTag}` : ""}
                              {typeof entry.creditHours === "number" && entry.creditHours > 0
                                ? ` · ${formatDigits(entry.creditHours, bnDigits)} Cr`
                                : ""}
                              {entry.isBiweekly ? ` · ${lang === "bn" ? "পাক্ষিক" : "Bi-weekly"}` : ""}
                              {entry.teacher ? ` · ${entry.teacher}` : ""}
                            </p>
                          </button>

                          <div className="flex items-center gap-3 shrink-0">
                            {entry.room && (
                              <span className="px-3 py-1 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold tabular-nums">
                                {formatDigits(entry.room, bnDigits)}
                              </span>
                            )}
                            {homeViewTab === "today" && !isSkipped && (
                              <button
                                type="button"
                                onClick={() => onSkipToday(entry.id, todayIso)}
                                className="text-xs font-semibold text-slate-500 hover:text-rose-600"
                              >
                                {t.skipToday}
                              </button>
                            )}
                            {isSkipped && (
                              <span className="text-xs font-semibold text-amber-600">
                                {t.skippedLabel}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {homeViewTab === "today" && todayTimeline.length === 0 && (
                      <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                        {t.noClassesToday} —{" "}
                        {lang === "bn"
                          ? "অন্য দিনের ক্লাস দেখতে সাপ্তাহিক ভিউ বাটন চাপুন।"
                          : "Switch to Week view to inspect other days."}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Sidebar: Quick Student Tools */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {lang === "bn" ? "দ্রুত কাজ" : "Quick actions"}
                  </h2>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => onNavigate("add")}
                      className="w-full py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-between transition-colors"
                    >
                      <span>{t.addRoutine}</span>
                      <Plus className="w-4 h-4" />
                    </button>

                    {routines[0] && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCrShare(
                            routines[0],
                            entries.filter((e) => e.routineId === routines[0].id)
                          )
                        }
                        className="w-full py-2.5 px-4 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-between hover:bg-blue-100/70 transition-colors"
                      >
                        <span>{t.shareWithClassmates}</span>
                        <Share2 className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onOpenCrImport}
                      className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-between hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    >
                      <span>{t.importRoutineBtn}</span>
                      <Upload className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadApk}
                      disabled={checkingApk}
                      className="w-full py-2.5 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-between hover:border-blue-500 transition-colors"
                    >
                      <span>{t.downloadApkBtn}</span>
                      <Download className="w-4 h-4 text-blue-600" />
                    </button>
                  </div>
                </div>

                {/* Credit Hours & Weekly Load Card */}
                {visibleActiveEntries.length > 0 && (
                  <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === "bn" ? "ক্রেডিট ও সাপ্তাহিক লোড" : "Routine analysis"}
                      </h2>
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                        {formatDigits(activeAnalysis.totalWeeklyHours, bnDigits)}{" "}
                        {lang === "bn" ? "ঘণ্টা/সপ্তাহ" : "hrs/wk"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {lang === "bn" ? "মোট ক্রেডিট" : "Total credits"}
                        </p>
                        <p className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                          {activeAnalysis.hasCreditData && activeAnalysis.totalCreditHours !== null
                            ? `${formatDigits(activeAnalysis.totalCreditHours, bnDigits)} Cr`
                            : lang === "bn"
                            ? "উল্লেখ নেই"
                            : "Not listed"}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {lang === "bn" ? "বিকল্প" : "Alternatives"}
                        </p>
                        <p className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                          {activeAnalysis.alternatives.length > 0
                            ? `${formatDigits(activeAnalysis.alternatives.length, bnDigits)} ${
                                lang === "bn" ? "টি" : "noted"
                              }`
                            : lang === "bn"
                            ? "নেই"
                            : "None"}
                        </p>
                      </div>
                    </div>

                    {activeAnalysis.courses.length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                        {activeAnalysis.courses.slice(0, 5).map((course) => (
                          <div key={course.key} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-slate-700 dark:text-slate-300 truncate">
                              {course.courseCode ? `${course.courseCode} · ` : ""}
                              {course.courseTitle}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                              {course.creditHours !== null
                                ? `${formatDigits(course.creditHours, bnDigits)} Cr`
                                : `${formatDigits(course.weeklyHours, bnDigits)}h`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {screen === "add" && (
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t.addRoutine}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === "bn"
                  ? "রুটিনের ছবি দিন অথবা CR শেয়ার করা ফাইল ইম্পোর্ট করুন"
                  : "Upload a timetable photo, scan, or import a classmate's CR routine"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClearAnalysisError();
                onNavigate("home");
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
            >
              {t.cancelBtn}
            </button>
          </div>

          {analysisError && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-semibold text-rose-900 dark:text-rose-200 leading-relaxed">
                  {analysisError}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onRetryAnalysis}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  {t.tryAgainBtn}
                </button>
                <button
                  type="button"
                  onClick={() => onStartManualRoutine(routineTypeHint)}
                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  {lang === "bn" ? "ম্যানুয়ালি ক্লাস যোগ করুন" : "Enter classes manually"}
                </button>
              </div>
            </div>
          )}

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === "bn" ? "রুটিনের ধরন" : "Routine type"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "auto", label: lang === "bn" ? "অটো-ডিটেক্ট" : "Auto-detect" },
                  { id: "weekly", label: lang === "bn" ? "সাপ্তাহিক" : "Weekly routine" },
                  { id: "exam", label: lang === "bn" ? "পরীক্ষা" : "Exam schedule" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRoutineTypeHint(opt.id)}
                  className={`py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    routineTypeHint === opt.id
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block rounded-3xl bg-blue-600 hover:bg-blue-700 text-white p-5 cursor-pointer transition-colors">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []).slice(0, 4);
                  e.target.value = "";
                  if (files.length > 0) {
                    requestWithPrivacyConsent(() =>
                      onAnalyzeFiles(files, routineTypeHint, keepPhotoLocally)
                    );
                  }
                }}
              />
              <div className="flex items-center gap-3.5">
                <Camera className="w-6 h-6 shrink-0" />
                <div>
                  <p className="text-sm font-bold">
                    {lang === "bn" ? "ক্যামেরা দিয়ে স্ক্যান করুন" : "Scan with camera"}
                  </p>
                  <p className="text-xs text-blue-100 mt-0.5">
                    {lang === "bn" ? "সরাসরি রুটিন ছবি তুলুন" : "Take a photo of your printed sheet"}
                  </p>
                </div>
              </div>
            </label>

            <label className="block rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 cursor-pointer hover:border-blue-500 transition-colors">
              <input
                type="file"
                accept="image/*,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []).slice(0, 4);
                  e.target.value = "";
                  if (files.length > 0) {
                    requestWithPrivacyConsent(() =>
                      onAnalyzeFiles(files, routineTypeHint, keepPhotoLocally)
                    );
                  }
                }}
              />
              <div className="flex items-center gap-3.5">
                <ImagePlus className="w-6 h-6 text-blue-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {lang === "bn" ? "গ্যালারি থেকে ১–৪টি ছবি বা PDF দিন" : "Pick 1 to 4 photos or PDF"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === "bn" ? "মেসেঞ্জার/ফেসবুক স্ক্রিনশট বা PDF" : "Messenger, Facebook screenshots, or PDF"}
                  </p>
                </div>
              </div>
            </label>

            <button
              type="button"
              onClick={onOpenCrImport}
              className="text-left rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-blue-500 transition-colors flex items-center gap-3.5"
            >
              <Share2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{t.importRoutineBtn}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {lang === "bn"
                    ? "সহপাঠীর লিংক বা .json অফলাইনে নিন"
                    : "1-tap offline import from classmate"}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onStartManualRoutine(routineTypeHint)}
              className="text-left rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-blue-500 transition-colors flex items-center gap-3.5"
            >
              <Plus className="w-6 h-6 text-blue-600 shrink-0" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {lang === "bn" ? "ম্যানুয়ালি রুটিন তৈরি করুন" : "Enter classes manually"}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {lang === "bn"
                    ? "ছবি ছাড়াই নিজে ক্লাস ও সময় যোগ করুন"
                    : "Build your schedule without uploading a photo"}
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {screen === "analyzing" && (
        <div className="max-w-lg mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 flex flex-col items-center text-center space-y-6">
          <div className="w-16 h-16 rounded-3xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
            <RefreshCw className="w-8 h-8 text-blue-600 animate-spin" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "রুটিন পড়া হচ্ছে..." : "Reading your routine..."}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === "bn" ? "সর্বোচ্চ ২টি যাচাই ধাপ" : "Checking cells & Bangla/English times"}
            </p>
          </div>
          <div className="w-full space-y-2.5 text-left">
            {t.analyzingSteps.map((label, idx) => {
              const done = analyzingStep > idx;
              const active = analyzingStep === idx;
              return (
                <div
                  key={label}
                  className={`p-3.5 rounded-2xl border flex items-center gap-3 text-xs ${
                    done
                      ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                      : active
                      ? "bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700 text-blue-900 dark:text-blue-100 font-semibold"
                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {screen === "photo_unclear" && (
        <div className="max-w-xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-video bg-white">
            <img
              src={ASSETS.photoGuide}
              alt="How to capture a clear routine photo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.photoUnclearTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pendingReview?.usedFallbackNotice ||
                (lang === "bn"
                  ? "ছবিতে কোনো স্পষ্ট ক্লাস রুটিন বা সময়সূচি পাওয়া যায়নি।"
                  : "No clear timetable cells or class times could be read from this image.")}
            </p>
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
            {t.photoUnclearTips.map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("add")}
              className="flex-1 h-11 px-4 rounded-2xl bg-blue-600 text-white text-xs font-bold"
            >
              {t.retakeBtn}
            </button>
            <button
              type="button"
              onClick={onRetryAnalysis}
              className="h-11 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
            >
              {t.tryAgainBtn}
            </button>
            {pendingReview && pendingReview.entries.length > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate("review")}
                className="h-11 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {t.continueAnywayBtn}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStartManualRoutine(routineTypeHint)}
                className="h-11 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {lang === "bn" ? "ম্যানুয়ালি যোগ করুন" : "Enter manually"}
              </button>
            )}
          </div>
        </div>
      )}

      {screen === "review" && pendingReview && (
        <ReviewGridScreen
          review={pendingReview}
          language={lang}
          banglaDigits={bnDigits}
          onUpdateReview={onUpdatePendingReview}
          onConfirmSave={onConfirmReview}
          onCancel={onCancelReview}
          onOpenCrShare={onOpenCrShare}
        />
      )}

      {screen === "routines" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                {lang === "bn" ? "রুটিন ম্যানেজার" : "Routine manager"}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === "bn"
                  ? "সক্রিয় রুটিন, CR শেয়ার এবং ছুটির মোড পরিচালনা করুন"
                  : "Activate, rename, share with classmates, or pause during vacation"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenCrImport}
                className="px-4 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                {t.importRoutineBtn}
              </button>
              <button
                type="button"
                onClick={() => onNavigate("add")}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {t.addRoutine}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-3">
              {routines.length === 0 ? (
                <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t.emptyTitle}</p>
                  <button
                    type="button"
                    onClick={() => onNavigate("add")}
                    className="px-5 py-2.5 rounded-2xl bg-blue-600 text-white text-xs font-bold"
                  >
                    {t.addRoutine}
                  </button>
                </div>
              ) : (
                routines.map((r) => {
                  const rEntries = entries.filter((e) => e.routineId === r.id);
                  const rAnalysis = computeRoutineAnalysis(rEntries);
                  return (
                    <div
                      key={r.id}
                      className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {renamingId === r.id ? (
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                className="flex-1 h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (renameValue.trim()) onRenameRoutine(r.id, renameValue.trim());
                                  setRenamingId(null);
                                }}
                                className="px-3 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(r.id);
                                setRenameValue(r.title);
                              }}
                              className="text-left"
                            >
                              <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug hover:text-blue-600">
                                {r.title}
                              </h3>
                            </button>
                          )}
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                            {r.type === "exam"
                              ? lang === "bn"
                                ? "পরীক্ষার সময়সূচি"
                                : "Exam schedule"
                              : lang === "bn"
                              ? "সাপ্তাহিক রুটিন"
                              : "Weekly routine"}{" "}
                            · {formatDigits(rEntries.length, bnDigits)}{" "}
                            {lang === "bn" ? "টি এন্ট্রি" : "entries"}
                            {" · "}
                            {formatDigits(rAnalysis.totalWeeklyHours, bnDigits)}{" "}
                            {lang === "bn" ? "ঘণ্টা/সপ্তাহ" : "hrs/wk"}
                            {rAnalysis.hasCreditData && rAnalysis.totalCreditHours !== null
                              ? ` · ${formatDigits(rAnalysis.totalCreditHours, bnDigits)} Cr`
                              : ""}
                            {rAnalysis.alternatives.length > 0
                              ? ` · ${formatDigits(rAnalysis.alternatives.length, bnDigits)} ${
                                  lang === "bn" ? "বিকল্প" : "alt"
                                }`
                              : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onToggleRoutineActive(r.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                            r.isActive
                              ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                          }`}
                        >
                          {r.isActive ? (lang === "bn" ? "সক্রিয়" : "Active") : lang === "bn" ? "বন্ধ" : "Paused"}
                        </button>
                      </div>

                      {(rAnalysis.hasCreditData || rAnalysis.alternatives.length > 0) && (
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px]">
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
                            {rAnalysis.courses
                              .filter((c) => c.creditHours !== null)
                              .map((c) => (
                                <span key={c.key} className="tabular-nums">
                                  <span className="font-semibold">{c.courseCode || c.courseTitle}</span>:{" "}
                                  {formatDigits(c.creditHours ?? 0, bnDigits)} Cr
                                </span>
                              ))}
                          </div>
                          {rAnalysis.alternatives.length > 0 && (
                            <p className="text-amber-700 dark:text-amber-300 font-medium">
                              {lang === "bn" ? "বিকল্প:" : "Alternatives:"}{" "}
                              {rAnalysis.alternatives
                                .map((a) => `${a.primaryCourse}${a.options.length ? ` / ${a.options.join(", ")}` : ""}`)
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => onOpenCrShare(r, rEntries)}
                          className="flex-1 py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                        >
                          <Share2 className="w-4 h-4" />
                          {t.shareWithClassmates}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRoutine(r.id)}
                          className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100"
                          aria-label="Delete routine"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {lang === "bn" ? "ছুটির মোড" : "Vacation mode"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === "bn"
                      ? "নির্দিষ্ট তারিখ পর্যন্ত অ্যালার্ম বিরতি"
                      : "Pause all reminders until a chosen date"}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.vacationModeEnabled}
                  onChange={(e) => onUpdateSettings({ vacationModeEnabled: e.target.checked })}
                  className="w-5 h-5 accent-blue-600"
                />
              </div>
              {settings.vacationModeEnabled && (
                <input
                  type="date"
                  value={settings.vacationUntilDate ?? ""}
                  onChange={(e) => onUpdateSettings({ vacationUntilDate: e.target.value || null })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {screen === "reliability" && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {lang === "bn" ? "রিমাইন্ডার নির্ভরযোগ্য করুন" : "Make reminders reliable"}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === "bn"
                ? "বাংলাদেশি ফোনে ব্যাকগ্রাউন্ড অ্যালার্ম চালু রাখতে নিচের ধাপগুলো যাচাই করুন"
                : "Ensure alarms fire on time across Xiaomi, Samsung, Oppo, Realme, Vivo, Infinix, Tecno, Walton & Symphony"}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {[
                {
                  key: "notifications" as const,
                  title: lang === "bn" ? "নোটিফিকেশন অনুমতি (Android 13+)" : "Notification permission (Android 13+)",
                  desc: lang === "bn" ? "ক্লাসের পপ-আপ কার্ড দেখানোর জন্য" : "Required to show Room & Class pop-up alerts",
                },
                {
                  key: "exactAlarms" as const,
                  title: lang === "bn" ? "সঠিক সময়ে অ্যালার্ম অনুমতি" : "Exact alarm access",
                  desc: lang === "bn" ? "Doze মোডেও ঠিক ১০ মিনিট আগে বাজার জন্য" : "Fires on time during Doze & standby",
                },
                {
                  key: "fullScreenIntent" as const,
                  title: lang === "bn" ? "লক-স্ক্রিন অ্যালার্ট অনুমতি (Android 14+)" : "Full-screen alert (Android 14+)",
                  desc: lang === "bn" ? "ফোন লক থাকলেও স্ক্রিনে অ্যালার্ম দেখায়" : "Shows Class Alert over your lock screen",
                },
                {
                  key: "batteryExcluded" as const,
                  title: lang === "bn" ? "ব্যাটারি সেভার থেকে বাদ দিন" : "Exclude from battery optimization",
                  desc: lang === "bn" ? "সিস্টেম যেন অ্যাপ বন্ধ না করে" : "Stops phone from killing background timers",
                },
              ].map((item) => {
                const granted = settings.permissions[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        permissions: { ...settings.permissions, [item.key]: !granted },
                      })
                    }
                    className="w-full p-4 text-left flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
                    </div>
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        granted
                          ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-blue-600" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {lang === "bn" ? "ফোনের ব্র্যান্ড অনুযায়ী গাইড" : "Phone brand guide"}
                    </span>
                  </div>
                  <select
                    value={settings.selectedOem}
                    onChange={(e) => {
                      onUpdateSettings({ selectedOem: e.target.value as OemBrand });
                      setShowDeepBrandFix(false);
                    }}
                    className="text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5"
                  >
                    {Object.entries(OEM_GUIDES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {oemGuide.name} · {oemGuide.uiSkin}
                </p>

                <ol className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
                  {(lang === "bn" ? oemGuide.stepsBn : oemGuide.stepsEn).map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 text-[11px] font-bold flex items-center justify-center shrink-0">
                        {formatDigits(i + 1, bnDigits)}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-3xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setTestResultPrompt(false);
                    setTestCountdown(5);
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
                >
                  {testCountdown !== null
                    ? lang === "bn"
                      ? `টেস্ট অ্যালার্ট আসছে (${formatDigits(testCountdown, bnDigits)} সে.)...`
                      : `Firing test reminder in ${testCountdown}s...`
                    : t.testReminderBtn}
                </button>

                {testResultPrompt && (
                  <div className="pt-2 border-t border-blue-200 dark:border-blue-800 space-y-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{t.didItRing}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTestResultPrompt(false);
                          setShowDeepBrandFix(false);
                        }}
                        className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                      >
                        {t.yesWorked}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeepBrandFix(true)}
                        className="flex-1 py-2 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                      >
                        {t.noShowFix}
                      </button>
                    </div>
                  </div>
                )}

                {showDeepBrandFix && (
                  <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-950/60 p-3 rounded-xl">
                    {lang === "bn" ? oemGuide.deepFixBn : oemGuide.deepFixEn}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {screen === "settings" && (
        <div className="max-w-2xl mx-auto space-y-5">
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t.tabs.settings}</h1>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="p-4 flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {lang === "bn" ? "ভাষা / Language" : "Language / ভাষা"}
                </p>
                <p className="text-xs text-slate-500">
                  {lang === "bn" ? "বাংলা সক্রিয়" : "English active"}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    language: lang === "en" ? "bn" : "en",
                    showBanglaDigits: lang === "en",
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-bold"
              >
                {lang === "en" ? "Switch to বাংলা" : "Switch to English"}
              </button>
            </div>

            <div className="p-4 flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "বাংলা সংখ্যা (১২৩)" : "Show Bangla digits (১২৩)"}
              </span>
              <input
                type="checkbox"
                checked={settings.showBanglaDigits}
                onChange={(e) => onUpdateSettings({ showBanglaDigits: e.target.checked })}
                className="w-5 h-5 accent-blue-600"
              />
            </div>

            <div className="p-4 flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "ডার্ক মোড" : "Theme"}
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ theme: settings.theme === "dark" ? "light" : "dark" })
                }
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {settings.theme === "dark" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                {settings.theme === "dark" ? "Dark" : "Light"}
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "টাইমজোন (Timezone)" : "Timezone"}
              </span>
              <select
                value={settings.timeZone ?? "auto"}
                onChange={(e) => onUpdateSettings({ timeZone: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
              >
                <option value="auto">
                  {lang === "bn" ? "অটো (ডিভাইস অনুযায়ী)" : "Auto (Device timezone)"}
                </option>
                <option value="Asia/Dhaka">Asia/Dhaka (BST)</option>
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                <option value="Europe/London">Europe/London</option>
                <option value="America/New_York">America/New_York</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
                <option value="UTC">UTC</option>
              </select>
            </div>

            <div className="p-4 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "কত মিনিট আগে অ্যালার্ট" : "Class lead time"}
              </span>
              <select
                value={settings.leadTimeMinutes}
                onChange={(e) => onUpdateSettings({ leadTimeMinutes: Number(e.target.value) })}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
              >
                <option value={5}>5 min</option>
                <option value={10}>10 min (Default)</option>
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
              </select>
            </div>

            <div className="p-4 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "রিমাইন্ডারের ধরন" : "Reminder mode"}
              </span>
              <select
                value={settings.reminderMode}
                onChange={(e) =>
                  onUpdateSettings({
                    reminderMode: e.target.value as "notification" | "notification_alarm",
                  })
                }
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
              >
                <option value="notification">Notification only</option>
                <option value="notification_alarm">Notification + Alarm</option>
              </select>
            </div>

            <div className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {lang === "bn"
                    ? "দিনের প্রথম ক্লাসে ফোনের Clock অ্যালার্ম"
                    : "Also set Clock-app alarm for first class of each day"}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {lang === "bn"
                    ? "Clock অ্যাপে তৈরি অ্যালার্ম স্বয়ংক্রিয়ভাবে মোছা যায় না; দ্বিগুণ রিং এড়াতে ঐ ক্লাসে শুধু পপ-আপ যাবে।"
                    : "Clock-app alarms cannot always be cleaned up automatically; ClassBell sends notification-only for that class to avoid double ringing."}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.clockAppFirstClassEnabled}
                onChange={(e) =>
                  onUpdateSettings({ clockAppFirstClassEnabled: e.target.checked })
                }
                className="w-5 h-5 accent-blue-600 shrink-0 mt-0.5"
              />
            </div>

            <div className="p-4 flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {lang === "bn" ? "পরীক্ষার আগের রাত ৯টায় অ্যালার্ট" : "Exam night-before reminder (9 PM)"}
                </p>
                <p className="text-xs text-slate-500">
                  {lang === "bn"
                    ? `পরীক্ষার দিনে ${formatDigits(settings.examLeadTimeMinutes, bnDigits)} মি. আগে`
                    : `Exam day lead time: ${settings.examLeadTimeMinutes} min`}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.examNightBeforeEnabled}
                onChange={(e) => onUpdateSettings({ examNightBeforeEnabled: e.target.checked })}
                className="w-5 h-5 accent-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={handleDownloadApk}
              disabled={checkingApk}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-blue-600" />
                {t.downloadApkBtn}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate("privacy")}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-blue-600" />
                {lang === "bn" ? "গোপনীয়তা নীতি (Privacy Policy)" : "Privacy Policy"}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
      )}

      {screen === "privacy" && (
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {lang === "bn" ? "গোপনীয়তা ও নিরাপত্তা" : "Privacy Policy"}
            </h1>
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-blue-600"
            >
              {lang === "bn" ? "ফিরে যান" : "Back to Settings"}
            </button>
          </div>
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <p>
              <strong>1. No accounts, no tracking, no ads:</strong> ClassBell never asks you to sign in, never collects analytics, and stores your routines solely on your device.
            </p>
            <p>
              <strong>2. Routine photo processing:</strong> Your routine photo is sent to Google&apos;s Gemini service only to read the table. Do not include personal information. Nothing is stored on any server by this app.
            </p>
            <p>
              <strong>3. Offline classmate sharing:</strong> Verified routines can be shared directly as compact .json files or links between classmates with zero AI quota.
            </p>
          </div>
        </div>
      )}

      {/* Privacy Consent Dialog */}
      {showPrivacyConsent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.privacyTitle}</h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{t.privacyBody}</p>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={keepPhotoLocally}
                onChange={(e) => setKeepPhotoLocally(e.target.checked)}
                className="mt-0.5 accent-blue-600"
              />
              <span>{t.keepPhotoLabel}</span>
            </label>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowPrivacyConsent(false);
                  setPendingUploadAction(null);
                }}
                className="flex-1 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ privacyConsentAccepted: true });
                  setShowPrivacyConsent(false);
                  const fn = pendingUploadAction;
                  setPendingUploadAction(null);
                  fn?.();
                }}
                className="flex-1 h-11 rounded-2xl bg-blue-600 text-white text-xs font-bold"
              >
                {t.continueBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Class Edit / Manual Add Sheet */}
      {editingEntry && (
        <ClassEditSheet
          entry={editingEntry}
          isNew={addingManual}
          routineType={
            routines.find((r) => r.id === editingEntry.routineId)?.type ?? "weekly"
          }
          language={lang}
          onSave={(updated, multiDays) => {
            if (addingManual) {
              onAddManualEntry(updated, multiDays);
            } else {
              onUpdateEntry(updated);
            }
            setEditingEntry(null);
            setAddingManual(false);
          }}
          onDelete={() => {
            onDeleteEntry(editingEntry.id);
            setEditingEntry(null);
          }}
          onClose={() => {
            setEditingEntry(null);
            setAddingManual(false);
          }}
        />
      )}
      {/* Android APK Download Modal */}
      {apkModal.open && (
        <ApkDownloadModal
          language={lang}
          apkAvailable={apkModal.available}
          apkSizeBytes={apkModal.sizeBytes}
          onClose={() => setApkModal((prev) => ({ ...prev, open: false }))}
        />
      )}
    </>
  );
};
