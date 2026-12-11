import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BellOff,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  DoorOpen,
  Download,
  ExternalLink,
  ImagePlus,
  Lock,
  Plus,
  RefreshCw,
  Share2,
  Smartphone,
  Upload,
  Volume2,
} from "lucide-react";
import type { GoogleAuthSession } from "../services/googleAuth";
import { ASSETS } from "../data/samples";
import { FIRST_SCAN_NOTICE } from "../data/firstScanNotice";
import type {
  ClassEntry,
  DayCode,
  MobileScreen,
  PendingReviewState,
  Routine,
  RoutineType,
  ScanUserHints,
  UserSettings,
} from "../types/classbell";
import {
  GROUP_HINT_OPTIONS,
  INSTITUTION_HINT_OPTIONS,
  SHIFT_HINT_OPTIONS,
  type InstitutionHintType,
} from "../../shared/bd-knowledge";
import {
  DAY_LABELS,
  DAYS_ORDER,
  formatDigits,
  formatRange,
  getGreetingAndTimeForTimeZone,
  STRINGS,
  SUBJECT_ACCENTS,
} from "../utils/i18n";
import type { ScanErrorPresentation } from "../utils/aiPauseState";
import {
  alarmTonePlayer,
  computeRoutineAnalysis,
  getDatePartsInTimeZone,
  getNextClassOccurrence,
  getWeekParityForDate,
  matchesSectionAndGroup,
  normalizeWeekParity,
  resolveEffectiveEntryForDate,
  resolveEffectiveWeekStartDay,
} from "../utils/routineEngine";

const LazyReviewGridScreen = lazy(() =>
  import("./ReviewAndEditView").then((m) => ({ default: m.ReviewGridScreen }))
);
const LazyClassEditSheet = lazy(() =>
  import("./ReviewAndEditView").then((m) => ({ default: m.ClassEditSheet }))
);
const LazyRoutineManagerView = lazy(() => import("./RoutineManagerView"));
const LazyReliabilityView = lazy(() => import("./ReliabilityView"));
const LazySettingsView = lazy(() => import("./SettingsView"));
const LazyPrivacyPolicyView = lazy(() => import("./PrivacyPolicyView"));
const LazyApkDownloadModal = lazy(() =>
  import("./ApkDownloadModal").then((m) => ({ default: m.ApkDownloadModal }))
);

const LazyScreenFallback: React.FC<{ lang: "en" | "bn" }> = ({ lang }) => (
  <div className="max-w-2xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 flex items-center justify-center gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
    <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
    <span>{lang === "bn" ? "লোড হচ্ছে..." : "Loading..."}</span>
  </div>
);

function minutesToHhmmInput(min: number): string {
  const h = Math.floor(Math.max(0, min) / 60) % 24;
  const m = Math.max(0, min) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function hhmmInputToMinutes(val: string, fallback: number): number {
  const [hStr, mStr] = val.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function isRunningInAndroidApp(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as {
    ClassBellAndroid?: unknown;
    AndroidBridge?: unknown;
  };
  return Boolean(win.ClassBellAndroid || win.AndroidBridge);
}

interface ClassBellWebViewsProps {
  screen: MobileScreen;
  onNavigate: (s: MobileScreen) => void;
  routines: Routine[];
  entries: ClassEntry[];
  skippedKeys: Set<string>;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  scanHints: ScanUserHints;
  onChangeScanHints: (next: ScanUserHints) => void;
  onAnalyzeFiles: (files: File[], typeHint: "auto" | RoutineType, keepPhoto: boolean) => void;
  onStartManualRoutine: (typeHint: "auto" | RoutineType) => void;
  analysisError: ScanErrorPresentation | null;
  onClearAnalysisError: () => void;
  onOpenOwnKeySettings: () => void;
  onRetryWithSharedFreeScan: () => void;
  userGeminiKey: string | null;
  onSaveUserGeminiKey: (apiKey: string) => Promise<void>;
  onTestUserGeminiKey: (
    apiKey: string
  ) => Promise<
    { ok: true; modelCount: number } | { ok: false; code: string; status: number; message: string }
  >;
  onDeleteUserGeminiKey: () => Promise<void>;
  smallImageWarning: { dims: string } | null;
  onContinueSmallImage: () => void;
  onDismissSmallImage: () => void;
  analyzingStep: number;
  pendingReview: PendingReviewState | null;
  onUpdatePendingReview: (next: PendingReviewState) => void;
  onConfirmReview: () => void;
  onCancelReview: () => void;
  onRetryAnalysis: () => void;
  onToggleRoutineActive: (id: string) => void;
  onRenameRoutine: (id: string, title: string) => void;
  onChangeRoutineColor: (id: string, colorHex: string) => void;
  onDeleteRoutine: (id: string) => void;
  onSkipToday: (entryId: string, dateIso: string) => void;
  onUpdateEntry: (entry: ClassEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onAddManualEntry: (entry: ClassEntry, multiDays?: DayCode[]) => void;
  onOpenCrShare: (routine: Routine, entries: ClassEntry[]) => void;
  onOpenCrImport: () => void;
  onTriggerPopup: (entry: ClassEntry) => void;
  onTriggerAlarm: (entry: ClassEntry) => void;
  offlineQueueCount: number;
  onRetryOfflineQueue: () => void;
  onRestoreFullBackup: (rawJson: string) => boolean;
  onDeleteAllData: () => void;
  googleOAuthConfigured: boolean;
  googleSession: GoogleAuthSession | null;
  localUserSession: { name: string; email: string } | null;
  googleAuthLoading: boolean;
  googleAuthError: string | null;
  onDismissGoogleAuthError: () => void;
  onGoogleSignIn: () => void;
  onLocalSignIn: (name: string, email: string) => void;
  onGoogleSignOut: () => void;
}

export const ClassBellWebViews: React.FC<ClassBellWebViewsProps> = ({
  screen,
  onNavigate,
  routines,
  entries,
  skippedKeys,
  settings,
  onUpdateSettings,
  scanHints,
  onChangeScanHints,
  onAnalyzeFiles,
  onStartManualRoutine,
  analysisError,
  onClearAnalysisError,
  onOpenOwnKeySettings,
  onRetryWithSharedFreeScan,
  userGeminiKey,
  onSaveUserGeminiKey,
  onTestUserGeminiKey,
  onDeleteUserGeminiKey,
  smallImageWarning,
  onContinueSmallImage,
  onDismissSmallImage,
  analyzingStep,
  pendingReview,
  onUpdatePendingReview,
  onConfirmReview,
  onCancelReview,
  onRetryAnalysis,
  onToggleRoutineActive,
  onRenameRoutine,
  onChangeRoutineColor,
  onDeleteRoutine,
  onSkipToday,
  onUpdateEntry,
  onDeleteEntry,
  onAddManualEntry,
  onOpenCrShare,
  onOpenCrImport,
  onTriggerPopup,
  onTriggerAlarm,
  offlineQueueCount,
  onRetryOfflineQueue,
  onRestoreFullBackup,
  onDeleteAllData,
  googleOAuthConfigured,
  googleSession,
  localUserSession,
  googleAuthLoading,
  googleAuthError,
  onDismissGoogleAuthError,
  onGoogleSignIn,
  onLocalSignIn,
  onGoogleSignOut,
}) => {
  const lang = settings.language;
  const bnDigits = settings.showBanglaDigits;
  const t = STRINGS[lang];

  const [now, setNow] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState<DayCode>(
    () => getDatePartsInTimeZone(new Date(), settings.timeZone).dayCode
  );
  const [homeViewTab, setHomeViewTab] = useState<"today" | "week">("today");
  const [editingEntry, setEditingEntry] = useState<ClassEntry | null>(null);
  const [addingManual, setAddingManual] = useState(false);

  // Today quick override modal
  const [todayOverrideTarget, setTodayOverrideTarget] = useState<ClassEntry | null>(null);
  const [todayOverrideRoom, setTodayOverrideRoom] = useState("");
  const [todayOverrideStart, setTodayOverrideStart] = useState("09:00");
  const [todayOverrideEnd, setTodayOverrideEnd] = useState("10:00");

  // Delete-all confirmation modal
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  // Add routine state
  const [routineTypeHint, setRoutineTypeHint] = useState<"auto" | RoutineType>("auto");
  const [keepPhotoLocally, setKeepPhotoLocally] = useState(true);
  const [showHintsPanel, setShowHintsPanel] = useState(true);
  const [showPrivacyConsent, setShowPrivacyConsent] = useState(false);
  const [pendingUploadAction, setPendingUploadAction] = useState<(() => void) | null>(null);
  const [privacyReturnScreen, setPrivacyReturnScreen] = useState<"settings" | "add">("settings");
  const [austImgError, setAustImgError] = useState(false);

  const envApkDownloadUrl = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_APK_DOWNLOAD_URL ?? ""
  ).trim();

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
    return () => {
      window.clearInterval(id);
      alarmTonePlayer.stop();
    };
  }, []);

  const activeRoutineIds = useMemo(
    () => new Set(routines.filter((r) => r.isActive).map((r) => r.id)),
    [routines]
  );

  const visibleActiveEntries = useMemo(() => {
    const routineById = new Map(routines.map((r) => [r.id, r]));
    return entries.filter((e) => {
      if (!e.enabled || !activeRoutineIds.has(e.routineId)) return false;
      const r = routineById.get(e.routineId);
      if (
        r &&
        !matchesSectionAndGroup(e, r.selectedSections, r.selectedGroups, {
          selectedBatches: r.selectedBatches,
          selectedShifts: r.selectedShifts,
          selectedStreams: r.selectedStreams,
          rollNumber: r.rollNumber,
        })
      ) {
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

  const nowZonedParts = useMemo(
    () => getDatePartsInTimeZone(now, settings.timeZone),
    [now, settings.timeZone]
  );
  const todayIso = nowZonedParts.dateIso;
  const todayDayCode = nowZonedParts.dayCode;
  const effectiveWeekStartDay = useMemo(
    () => resolveEffectiveWeekStartDay(settings, routines),
    [settings, routines]
  );
  const todayParity = useMemo(
    () => getWeekParityForDate(todayIso, settings.biweeklyWeekAStartDate, effectiveWeekStartDay),
    [todayIso, settings.biweeklyWeekAStartDate, effectiveWeekStartDay]
  );
  const todayTimeline = useMemo(
    () =>
      visibleActiveEntries
        .filter((e) => {
          const matchesDay = e.kind === "exam" && e.date ? e.date === todayIso : e.dayOfWeek === todayDayCode;
          if (!matchesDay) return false;
          if (e.isBiweekly && todayParity) {
            return (normalizeWeekParity(e.weekParity) ?? "A") === todayParity;
          }
          return true;
        })
        .map((e) => resolveEffectiveEntryForDate(e, todayIso))
        .sort((a, b) => a.startMinutes - b.startMinutes),
    [visibleActiveEntries, todayIso, todayDayCode, todayParity]
  );

  const inBrowser = !isRunningInAndroidApp();

  const criticalPermissionsMissing = inBrowser
    ? !settings.permissions.notifications
    : !settings.permissions.notifications || !settings.permissions.exactAlarms;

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
      lang === "bn"
        ? hrs > 0
          ? `${hrs} ঘণ্টা ${String(mins).padStart(2, "0")} মি. ${String(secs).padStart(2, "0")} সে.`
          : `${mins} মি. ${String(secs).padStart(2, "0")} সে.`
        : hrs > 0
        ? `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`
        : `${mins}m ${String(secs).padStart(2, "0")}s`;
    return formatDigits(raw, bnDigits);
  };

  const timeStatus = useMemo(
    () => getGreetingAndTimeForTimeZone(now, settings.timeZone, lang, bnDigits),
    [now, settings.timeZone, lang, bnDigits]
  );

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

          {/* Honest Web-Browser Limitation Banner */}
          <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {lang === "bn"
                    ? "ওয়েব প্রিভিউয়ে রিমাইন্ডার কেবল ট্যাব খোলা থাকলেই কাজ করে"
                    : "Web reminders only work while this browser tab stays open"}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lang === "bn"
                    ? "স্ক্রিন বন্ধ থাকা অবস্থায়, Doze মোডে এবং রিস্টার্টের পর নির্ভরযোগ্য অ্যালার্ম পেতে অ্যান্ড্রয়েড অ্যাপ ব্যবহার করুন।"
                    : "For screen-off, Doze, and reboot-safe class alarms on your phone, install the free ClassBell Android app."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadApk}
              disabled={checkingApk}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {lang === "bn" ? "অ্যান্ড্রয়েড APK" : "Get Android APK"}
            </button>
          </div>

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
                          onSkipToday(nextClass.entry.id, nextClass.occurrenceDateIso)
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

                          <div className="flex items-center gap-2 shrink-0">
                            {entry.room && (
                              <span className="px-3 py-1 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold tabular-nums">
                                {formatDigits(entry.room, bnDigits)}
                              </span>
                            )}
                            {homeViewTab === "today" && (
                              <button
                                type="button"
                                onClick={() => {
                                  const raw = entries.find((orig) => orig.id === entry.id) ?? entry;
                                  setTodayOverrideTarget(raw);
                                  setTodayOverrideRoom(entry.room ?? "");
                                  setTodayOverrideStart(minutesToHhmmInput(entry.startMinutes));
                                  setTodayOverrideEnd(minutesToHhmmInput(entry.endMinutes));
                                }}
                                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:border-blue-400 whitespace-nowrap"
                              >
                                {lang === "bn" ? "আজ পরিবর্তন" : "Today edit"}
                              </button>
                            )}
                            {homeViewTab === "today" && !isSkipped && (
                              <button
                                type="button"
                                onClick={() => onSkipToday(entry.id, todayIso)}
                                className="px-2 py-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 whitespace-nowrap"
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

          {offlineQueueCount > 0 && (
                <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                    <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      {lang === "bn"
                        ? `${formatDigits(offlineQueueCount, bnDigits)}টি অফলাইন স্ক্যান কিউয়ে অপেক্ষমাণ`
                        : `${offlineQueueCount} offline scan(s) queued for automatic retry`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryOfflineQueue}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                  >
                    {lang === "bn" ? "এখনই চেষ্টা করুন" : "Retry now"}
                  </button>
                </div>
              )}

              {smallImageWarning && (
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
                        {lang === "bn"
                          ? "ছবিটা ছোট, ফলাফল ভুল হতে পারে। তবুও চেষ্টা করবেন?"
                          : "Image is small, results may be inaccurate. Continue anyway?"}
                      </p>
                      {smallImageWarning.dims && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                          {lang === "bn"
                            ? `বর্তমান রেজোলিউশন: ${smallImageWarning.dims}px (ভালো ফলাফলের জন্য ≥৮০০px সুপারিশকৃত)`
                            : `Detected resolution: ${smallImageWarning.dims}px (at least 800px recommended)`}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onContinueSmallImage}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                    >
                      {t.continueBtn}
                    </button>
                    <button
                      type="button"
                      onClick={onDismissSmallImage}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      {t.cancelBtn}
                    </button>
                  </div>
                </div>
              )}

              {analysisError && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm font-semibold text-rose-900 dark:text-rose-200 leading-relaxed">
                      {analysisError.message}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {analysisError.showRetry && (
                      <button
                        type="button"
                        onClick={onRetryAnalysis}
                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                      >
                        {t.tryAgainBtn}
                      </button>
                    )}
                    {analysisError.showManualAdd && (
                      <button
                        type="button"
                        onClick={() => onStartManualRoutine(routineTypeHint)}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {t.scanErrorActions.manualAdd}
                      </button>
                    )}
                    {analysisError.showCrImport && (
                      <button
                        type="button"
                        onClick={onOpenCrImport}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {t.scanErrorActions.crImport}
                      </button>
                    )}
                    {analysisError.showUseOwnKey && (
                      <button
                        type="button"
                        onClick={onOpenOwnKeySettings}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                      >
                        {t.scanErrorActions.useOwnKey}
                      </button>
                    )}
                    {analysisError.showSharedFallback && (
                      <button
                        type="button"
                        onClick={onRetryWithSharedFreeScan}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {t.scanErrorActions.useSharedFallback}
                      </button>
                    )}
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
                      className={`min-h-[44px] py-2.5 rounded-xl text-xs font-semibold transition-colors ${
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

              {/* Skippable Institution Hints (remembered locally, sent to AI & used to pre-filter master routines) */}
              {(() => {
                const hasAnyHint = Boolean(
                  scanHints.institutionType ||
                    scanHints.classOrSemester?.trim() ||
                    scanHints.section?.trim() ||
                    scanHints.group?.trim() ||
                    scanHints.shift?.trim()
                );
                const selectedInstObj = INSTITUTION_HINT_OPTIONS.find(
                  (o) => o.id === scanHints.institutionType
                );
                const summaryParts = [
                  selectedInstObj ? (lang === "bn" ? selectedInstObj.labelBn : selectedInstObj.labelEn) : null,
                  scanHints.classOrSemester?.trim() || null,
                  scanHints.section?.trim() ? `Sec ${scanHints.section.trim()}` : null,
                  scanHints.group?.trim() || null,
                  scanHints.shift?.trim() || null,
                ].filter(Boolean);

                return (
                  <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {lang === "bn"
                            ? "প্রতিষ্ঠানের ধরন ও তথ্য (ঐচ্ছিক — স্কিপ করা যাবে)"
                            : "Institution & class hints (optional — skippable)"}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {!showHintsPanel && summaryParts.length > 0
                            ? summaryParts.join(" · ")
                            : lang === "bn"
                            ? "সঠিক ধরন দিলে AI নির্ভুলভাবে পড়ে এবং বড় মাস্টার রুটিন থেকে আপনার অংশ আলাদা করে।"
                            : "Improves scan accuracy and pre-filters large master routines. Saved on this device."}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {hasAnyHint && (
                          <button
                            type="button"
                            onClick={() => onChangeScanHints({})}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600"
                          >
                            {lang === "bn" ? "মুছুন" : "Clear"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowHintsPanel((v) => !v)}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-blue-600 dark:text-blue-400"
                        >
                          {showHintsPanel
                            ? lang === "bn"
                              ? "স্কিপ"
                              : "Skip"
                            : lang === "bn"
                            ? "পরিবর্তন"
                            : "Edit"}
                        </button>
                      </div>
                    </div>

                    {showHintsPanel && (
                      <div className="space-y-4 pt-1">
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            {lang === "bn" ? "প্রতিষ্ঠানের ধরন" : "Institution type"}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {INSTITUTION_HINT_OPTIONS.map((opt) => {
                              const active = scanHints.institutionType === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    onChangeScanHints({
                                      ...scanHints,
                                      institutionType: active
                                        ? undefined
                                        : (opt.id as InstitutionHintType),
                                    })
                                  }
                                  className={`min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold transition-colors border ${
                                    active
                                      ? "bg-blue-600 text-white border-blue-600"
                                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-400"
                                  }`}
                                >
                                  {lang === "bn" ? opt.labelBn : opt.labelEn}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {lang === "bn"
                                ? "শ্রেণি / বর্ষ / সেমিস্টার (ঐচ্ছিক)"
                                : "Class / Year / Semester (optional)"}
                            </label>
                            <input
                              type="text"
                              value={scanHints.classOrSemester ?? ""}
                              onChange={(e) =>
                                onChangeScanHints({
                                  ...scanHints,
                                  classOrSemester: e.target.value || undefined,
                                })
                              }
                              placeholder={
                                lang === "bn"
                                  ? "যেমন: ১০ম, একাদশ, ৩য় সেমিস্টার, দাখিল"
                                  : "e.g. Class 10, XI, 3rd Semester, Alim"
                              }
                              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {lang === "bn" ? "সেকশন / শাখা (ঐচ্ছিক)" : "Section (optional)"}
                            </label>
                            <input
                              type="text"
                              value={scanHints.section ?? ""}
                              onChange={(e) =>
                                onChangeScanHints({
                                  ...scanHints,
                                  section: e.target.value || undefined,
                                })
                              }
                              placeholder={lang === "bn" ? "যেমন: A, ক, B1" : "e.g. A, B, ক"}
                              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {lang === "bn" ? "বিভাগ / গ্রুপ (ঐচ্ছিক)" : "Group / Stream (optional)"}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {GROUP_HINT_OPTIONS.map((g) => {
                                const active =
                                  scanHints.group === g.value ||
                                  scanHints.group === g.labelBn ||
                                  scanHints.group === g.labelEn;
                                return (
                                  <button
                                    key={g.value}
                                    type="button"
                                    onClick={() =>
                                      onChangeScanHints({
                                        ...scanHints,
                                        group: active ? undefined : g.value,
                                      })
                                    }
                                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                                      active
                                        ? "bg-blue-600 text-white border-blue-600"
                                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                                    }`}
                                  >
                                    {lang === "bn" ? g.labelBn : g.labelEn}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                              {lang === "bn" ? "শিফট (ঐচ্ছিক)" : "Shift (optional)"}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {SHIFT_HINT_OPTIONS.map((sh) => {
                                const active =
                                  scanHints.shift === sh.value ||
                                  scanHints.shift === sh.labelBn ||
                                  scanHints.shift === sh.labelEn;
                                return (
                                  <button
                                    key={sh.value}
                                    type="button"
                                    onClick={() =>
                                      onChangeScanHints({
                                        ...scanHints,
                                        shift: active ? undefined : sh.value,
                                      })
                                    }
                                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                                      active
                                        ? "bg-blue-600 text-white border-blue-600"
                                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                                    }`}
                                  >
                                    {lang === "bn" ? sh.labelBn : sh.labelEn}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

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

              <div className="rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300 inline-flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  {lang === "bn"
                    ? "রুটিন আপনার ডিভাইসেই থাকে; স্ক্যান করলে ছবি Google AI-তে পাঠানো হয়।"
                    : "Routines stay on your device; scanning sends the photo to Google AI."}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPrivacyReturnScreen("add");
                      onNavigate("privacy");
                    }}
                    className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {lang === "bn" ? "Privacy Policy পড়ুন" : "Read Privacy Policy"}
                  </button>
                  <a
                    href={`/privacy${lang === "bn" ? "?lang=bn" : ""}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                  >
                    /privacy
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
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
        <Suspense fallback={<LazyScreenFallback lang={lang} />}>
          <LazyReviewGridScreen
            review={pendingReview}
            language={lang}
            banglaDigits={bnDigits}
            timeZone={settings.timeZone}
            onUpdateReview={onUpdatePendingReview}
            onConfirmSave={onConfirmReview}
            onCancel={onCancelReview}
            onOpenCrShare={onOpenCrShare}
          />
        </Suspense>
      )}

      {screen === "routines" && (
        <Suspense fallback={<LazyScreenFallback lang={lang} />}>
          <LazyRoutineManagerView
            routines={routines}
            entries={entries}
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            onNavigate={onNavigate}
            onToggleRoutineActive={onToggleRoutineActive}
            onRenameRoutine={onRenameRoutine}
            onChangeRoutineColor={onChangeRoutineColor}
            onDeleteRoutine={onDeleteRoutine}
            onOpenCrShare={onOpenCrShare}
            onOpenCrImport={onOpenCrImport}
          />
        </Suspense>
      )}

      {screen === "reliability" && (
        <Suspense fallback={<LazyScreenFallback lang={lang} />}>
          <LazyReliabilityView
            inBrowser={inBrowser}
            routines={routines}
            entries={entries}
            skippedKeys={skippedKeys}
            settings={settings}
            todayIso={todayIso}
            nextClass={nextClass}
            checkingApk={checkingApk}
            onUpdateSettings={onUpdateSettings}
            onDownloadApk={handleDownloadApk}
            onTriggerPopup={onTriggerPopup}
            onTriggerAlarm={onTriggerAlarm}
            onRestoreFullBackup={onRestoreFullBackup}
          />
        </Suspense>
      )}

      {screen === "settings" && (
        <Suspense fallback={<LazyScreenFallback lang={lang} />}>
          <LazySettingsView
            inBrowser={inBrowser}
            routines={routines}
            settings={settings}
            activeAnalysis={activeAnalysis}
            checkingApk={checkingApk}
            onUpdateSettings={onUpdateSettings}
            onDownloadApk={handleDownloadApk}
            onOpenPrivacy={() => {
              setPrivacyReturnScreen("settings");
              onNavigate("privacy");
            }}
            userGeminiKey={userGeminiKey}
            onSaveUserGeminiKey={onSaveUserGeminiKey}
            onTestUserGeminiKey={onTestUserGeminiKey}
            onDeleteUserGeminiKey={onDeleteUserGeminiKey}
            googleOAuthConfigured={googleOAuthConfigured}
            googleSession={googleSession}
            localUserSession={localUserSession}
            googleAuthLoading={googleAuthLoading}
            googleAuthError={googleAuthError}
            onDismissGoogleAuthError={onDismissGoogleAuthError}
            onGoogleSignIn={onGoogleSignIn}
            onLocalSignIn={onLocalSignIn}
            onGoogleSignOut={onGoogleSignOut}
          />
        </Suspense>
      )}

      {screen === "privacy" && (
        <Suspense fallback={<LazyScreenFallback lang={lang} />}>
          <LazyPrivacyPolicyView
            language={lang}
            returnScreen={privacyReturnScreen}
            onNavigate={onNavigate}
            onRequestDeleteAll={() => setConfirmDeleteAll(true)}
          />
        </Suspense>
      )}

      {/* Today Quick Override Modal */}
      {todayOverrideTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "শুধুমাত্র আজকের রুম / সময় বদল" : "Moved / room changed today"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {todayOverrideTarget.subjectName} · {todayIso}
            </p>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {lang === "bn" ? "আজকের রুম নম্বর" : "Room today"}
                </label>
                <input
                  type="text"
                  value={todayOverrideRoom}
                  onChange={(e) => setTodayOverrideRoom(e.target.value)}
                  className="mt-1 w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {lang === "bn" ? "শুরু" : "Start today"}
                  </label>
                  <input
                    type="time"
                    value={todayOverrideStart}
                    onChange={(e) => setTodayOverrideStart(e.target.value)}
                    className="mt-1 w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {lang === "bn" ? "শেষ" : "End today"}
                  </label>
                  <input
                    type="time"
                    value={todayOverrideEnd}
                    onChange={(e) => setTodayOverrideEnd(e.target.value)}
                    className="mt-1 w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setTodayOverrideTarget(null)}
                className="flex-1 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateEntry({
                    ...todayOverrideTarget,
                    todayOverrideDate: todayIso,
                    todayOverrideRoom: todayOverrideRoom.trim() || null,
                    todayOverrideStartMinutes: hhmmInputToMinutes(
                      todayOverrideStart,
                      todayOverrideTarget.startMinutes
                    ),
                    todayOverrideEndMinutes: hhmmInputToMinutes(
                      todayOverrideEnd,
                      todayOverrideTarget.endMinutes
                    ),
                  });
                  setTodayOverrideTarget(null);
                }}
                className="flex-1 h-11 rounded-2xl bg-blue-600 text-white text-xs font-bold"
              >
                {lang === "bn" ? "আজকের জন্য সেভ" : "Apply for today"}
              </button>
            </div>
          </div>
        </div>
      )}



      {/* Confirm Delete All Data Modal */}
      {confirmDeleteAll && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "সব ডেটা মুছে ফেলবেন?" : "Erase everything permanently?"}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {lang === "bn"
                ? "এই কাজটি ফিরিয়ে আনা যাবে না। চাইলে আগে ব্যাকআপ নিয়ে রাখুন।"
                : "This cannot be undone. Export a backup first if you might need your schedules."}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                className="flex-1 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteAll(false);
                  onDeleteAllData();
                }}
                className="flex-1 h-11 rounded-2xl bg-rose-600 text-white text-xs font-bold"
              >
                {lang === "bn" ? "হ্যাঁ, মুছুন" : "Yes, delete all"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* First-Scan One-Time Privacy Notice Dialog */}
      {showPrivacyConsent && (() => {
        const notice = FIRST_SCAN_NOTICE[lang];
        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {notice.title}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowPrivacyConsent(false);
                    setPendingUploadAction(null);
                  }}
                  aria-label={t.cancelBtn}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {t.cancelBtn}
                </button>
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {notice.body}
              </p>
              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepPhotoLocally}
                  onChange={(e) => setKeepPhotoLocally(e.target.checked)}
                  className="mt-0.5 accent-blue-600"
                />
                <span>{t.keepPhotoLabel}</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowPrivacyConsent(false);
                    setPendingUploadAction(null);
                    setPrivacyReturnScreen("add");
                    onNavigate("privacy");
                  }}
                  className="flex-1 h-11 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
                >
                  {notice.readPrivacyBtn}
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
                  className="flex-1 h-11 px-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  {notice.confirmBtn}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Class Edit / Manual Add Sheet */}
      {editingEntry && (
        <Suspense fallback={null}>
          <LazyClassEditSheet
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
        </Suspense>
      )}
      {/* Android APK Download Modal */}
      {apkModal.open && (
        <Suspense fallback={null}>
          <LazyApkDownloadModal
            language={lang}
            apkAvailable={apkModal.available}
            apkSizeBytes={apkModal.sizeBytes}
            externalApkUrl={envApkDownloadUrl}
            onClose={() => setApkModal((prev) => ({ ...prev, open: false }))}
          />
        </Suspense>
      )}
    </>
  );
};
