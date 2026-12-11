import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Home, Layers, Plus, Settings, ShieldCheck } from "lucide-react";
import { ClassBellWebViews } from "./components/ClassBellWebViews";
import {
  FullScreenClassAlert,
  HeadsUpNotificationCard,
} from "./components/NotificationAndAlertOverlay";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import {
  getGoogleAuthSession,
  isGoogleOAuthConfigured,
  signInWithGoogle,
  signOutGoogle,
  subscribeGoogleAuth,
  type GoogleAuthSession,
} from "./services/googleAuth";
import type {
  ClassEntry,
  DayCode,
  MobileScreen,
  PendingReviewState,
  Routine,
  RoutineType,
  ScanUserHints,
  UserSettings,
  ValidationFlag,
} from "./types/classbell";
import type { RawExtractedRoutine } from "../shared/routineValidator";
import { normalizeScanHints } from "../shared/bd-knowledge";
import { formatDigits, STRINGS } from "./utils/i18n";
import { readSafeLocalStorageArray, readSafeLocalStorageObject } from "./utils/safeLocalStorage";
import { ERROR_CODES } from "../shared/errorCodes";
import {
  buildRoutineCacheKey,
  computeFilesSha256BeforeEncode,
  computeHintsHash,
  computeSpecCacheVersion,
  hashOrderedFileHashes,
  sha256HexFromString,
} from "../shared/cacheKey";
import {
  clearRoutineResultCache,
  getCachedRoutineResult,
  putCachedRoutineResult,
} from "./utils/routineCacheDb";
import {
  clearOfflineQueue,
  enqueueOfflineUpload,
  isQuotaExceededError,
  migrateAndLoadOfflineQueue,
  OfflineQueueQuotaError,
  removeOfflineUpload,
  type OfflineQueuedUpload,
} from "./utils/offlineQueueDb";
import {
  buildScanErrorPresentation,
  clearAiPaused,
  isAiPaused,
  markAiPausedForError,
  shouldAutoRetryOfflineQueue,
  type ScanErrorPresentation,
} from "./utils/aiPauseState";
import {
  decodeCrRoutineInput,
  defaultWeekStartForInstitution,
  getDateIsoInTimeZone,
  matchesSectionAndGroup,
  parseFullBackupJson,
  preprocessImageFile,
} from "./utils/routineEngine";
import {
  deleteUserGeminiKey,
  getUserGeminiKey,
  saveUserGeminiKey,
} from "./utils/byokKeyDb";
import {
  createWebAlarmScheduler,
  type WebAlarmSchedulerHandle,
} from "./utils/webAlarmScheduler";

const LazyCrShareModal = lazy(() =>
  import("./components/CrShareModal").then((m) => ({ default: m.CrShareModal }))
);
const LazyGoogleSignInButton = lazy(() =>
  import("./components/GoogleSignInButton").then((m) => ({ default: m.GoogleSignInButton }))
);

const STORAGE_KEYS = {
  routines: "classbell_routines_v1",
  entries: "classbell_entries_v1",
  skipped: "classbell_skipped_v1",
  settings: "classbell_settings_v1",
  scanHints: "classbell_scan_hints_v1",
};

const HINT_SYNONYM_GROUPS: string[][] = [
  ["বিজ্ঞান", "science", "sci"],
  ["মানবিক", "humanities", "arts", "hum"],
  ["ব্যবসায় শিক্ষা", "business studies", "business", "commerce", "bus"],
  ["প্রভাতি", "morning", "1st shift", "first shift", "1st"],
  ["দিবা", "day", "2nd shift", "second shift", "2nd"],
  ["সন্ধ্যাকালীন", "evening", "night"],
];

function matchHintFilterValues(detected: string[], hintValues: Array<string | undefined>): string[] {
  if (detected.length <= 1) return [];
  const cleanHints = hintValues
    .map((h) => (h ?? "").trim().toLowerCase())
    .filter(Boolean);
  if (cleanHints.length === 0) return [];

  const expanded = new Set<string>();
  for (const h of cleanHints) {
    expanded.add(h);
    for (const grp of HINT_SYNONYM_GROUPS) {
      if (grp.some((term) => h.includes(term) || term.includes(h))) {
        for (const term of grp) expanded.add(term);
      }
    }
  }

  const matched = detected.filter((item) => {
    const low = item.trim().toLowerCase();
    if (!low) return false;
    for (const tok of expanded) {
      if (low === tok) return true;
      if (tok.length >= 2 && (low.includes(tok) || tok.includes(low))) return true;
    }
    return false;
  });

  // Only pre-select if it genuinely narrows the list
  return matched.length > 0 && matched.length < detected.length ? matched : [];
}

const DEFAULT_SETTINGS: UserSettings = {
  language: "en",
  showBanglaDigits: false,
  leadTimeMinutes: 10,
  reminderMode: "notification",
  lockScreenPrivacy: "show_all",
  alarmEnabled: false,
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
  weekStartDayExplicit: false,
  clockAppFirstClassEnabled: false,
  snoozeMinutes: 5,
  vacationModeEnabled: false,
  vacationUntilDate: null,
  theme: "light",
  timeZone: "auto",
  examLeadTimeMinutes: 60,
  examNightBeforeEnabled: false,
  onboardingCompleted: true,
  privacyConsentAccepted: false,
  selectedOem: "xiaomi",
  permissions: {
    notifications: true,
    exactAlarms: true,
    fullScreenIntent: true,
    batteryExcluded: true,
    oemAutostart: false,
  },
};

export default function App() {
  const [routines, setRoutines] = useState<Routine[]>(() =>
    readSafeLocalStorageArray<Routine>(STORAGE_KEYS.routines, [])
  );

  const [entries, setEntries] = useState<ClassEntry[]>(() =>
    readSafeLocalStorageArray<ClassEntry>(STORAGE_KEYS.entries, [])
  );

  const [skippedList, setSkippedList] = useState<string[]>(() =>
    readSafeLocalStorageArray<string>(STORAGE_KEYS.skipped, [])
  );

  const [settings, setSettings] = useState<UserSettings>(() =>
    readSafeLocalStorageObject<UserSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );
  const [scanHints, setScanHints] = useState<ScanUserHints>(() =>
    readSafeLocalStorageObject<ScanUserHints>(STORAGE_KEYS.scanHints, {})
  );

  const [screen, setScreen] = useState<MobileScreen>("home");
  const [analyzingStep, setAnalyzingStep] = useState(0);
  const [pendingReview, setPendingReview] = useState<PendingReviewState | null>(null);
  const [lastAnalysisImages, setLastAnalysisImages] = useState<{
    images: Array<{ mimeType: string; base64: string }>;
    photoUrls: string[];
    typeHint: "auto" | RoutineType;
    keepPhoto: boolean;
    imageHash?: string;
    hints?: ScanUserHints;
  } | null>(null);

  const [popupEntry, setPopupEntry] = useState<ClassEntry | null>(null);
  const [alarmEntry, setAlarmEntry] = useState<ClassEntry | null>(null);
  const [analysisError, setAnalysisError] = useState<ScanErrorPresentation | null>(null);
  const [smallImageWarning, setSmallImageWarning] = useState<{
    images: Array<{ mimeType: string; base64: string }>;
    photoUrls: string[];
    typeHint: "auto" | RoutineType;
    keepPhoto: boolean;
    dims: string;
    imageHash?: string;
    hints?: ScanUserHints;
  } | null>(null);
  const [googleSession, setGoogleSession] = useState<GoogleAuthSession | null>(() =>
    getGoogleAuthSession()
  );
  const [localUserSession, setLocalUserSession] = useState<{
    name: string;
    email: string;
  } | null>(null);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [crModal, setCrModal] = useState<{
    mode: "share" | "import";
    routine?: Routine;
    entries?: ClassEntry[];
  } | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedUpload[]>([]);
  const [userGeminiKey, setUserGeminiKey] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return subscribeGoogleAuth(setGoogleSession);
  }, []);

  useEffect(() => {
    let active = true;
    void getUserGeminiKey()
      .then((k) => {
        if (active) setUserGeminiKey(k);
      })
      .catch(() => {
        // IndexedDB may be unavailable in private browsing
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void migrateAndLoadOfflineQueue()
      .then(({ items, quotaExceeded }) => {
        if (!active) return;
        setOfflineQueue(items);
        if (quotaExceeded) {
          showToast(
            settings.language === "bn"
              ? "ডিভাইসের স্টোরেজ প্রায় পূর্ণ — পুরোনো কিছু অফলাইন স্ক্যান বাদ দেওয়া হয়েছে।"
              : "Device storage is nearly full; older queued scans could not be migrated."
          );
        }
      })
      .catch(() => {
        // Ignore IndexedDB unavailability on startup
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
  }, [settings.theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(routines));
    } catch (err) {
      try {
        const stripped = routines.map((r) => ({ ...r, keptPhotoDataUrl: null }));
        localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(stripped));
      } catch (err2) {
        if (isQuotaExceededError(err) || isQuotaExceededError(err2)) {
          showToast(
            settings.language === "bn"
              ? "ডিভাইসের স্টোরেজ পূর্ণ। ব্যাকআপ ডাউনলোড করে অপ্রয়োজনীয় রুটিন মুছুন।"
              : "Device storage quota is full. Export a backup or delete unused routines."
          );
        }
      }
    }
  }, [routines]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.entries, JSON.stringify(entries));
    } catch {
      // Ignore storage quota errors
    }
  }, [entries]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.skipped, JSON.stringify(skippedList));
    } catch {
      // Ignore storage quota errors
    }
  }, [skippedList]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);
  useEffect(() => {
    try {
      const normalized = normalizeScanHints(scanHints);
      if (normalized) {
        localStorage.setItem(STORAGE_KEYS.scanHints, JSON.stringify(normalized));
      } else {
        localStorage.removeItem(STORAGE_KEYS.scanHints);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [scanHints]);

  useEffect(() => {
    const onBackOnline = () => {
      if (
        shouldAutoRetryOfflineQueue({
          queueLength: offlineQueue.length,
          hasOwnKey: Boolean(userGeminiKey),
        })
      ) {
        const next = offlineQueue[0];
        void removeOfflineUpload(next.id)
          .then(setOfflineQueue)
          .catch(() => setOfflineQueue((prev) => prev.filter((q) => q.id !== next.id)));
        void runGeminiExtraction(
          next.images,
          next.photoUrls,
          next.typeHint,
          next.keepPhoto,
          next.imageHash,
          { hintsOverride: next.scanHints ?? undefined }
        );
      }
    };
    window.addEventListener("online", onBackOnline);
    return () => window.removeEventListener("online", onBackOnline);
  }, [offlineQueue, userGeminiKey]);

  useEffect(() => {
    if (window.location.hash.includes("routine=")) {
      try {
        const decoded = decodeCrRoutineInput(window.location.href);
        setRoutines((prev) => [decoded.routine, ...prev]);
        setEntries((prev) => [...decoded.entries, ...prev]);
        setScreen("home");
        showToast(
          settings.language === "bn"
            ? `অফলাইনে ইম্পোর্ট হয়েছে: "${decoded.routine.title}"`
            : `Imported "${decoded.routine.title}" offline!`
        );
      } catch {
        showToast(
          settings.language === "bn"
            ? "রুটিন লিংকটি অবৈধ বা খুব বড় — ইম্পোর্ট করা যায়নি।"
            : "Invalid or oversized routine link — could not import."
        );
      } finally {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const handleDismissAlarm = useCallback(() => setAlarmEntry(null), []);
  const handleTriggerPopup = useCallback((entry: ClassEntry) => setPopupEntry(entry), []);
  const handleTriggerAlarm = useCallback((entry: ClassEntry) => setAlarmEntry(entry), []);

  const skippedKeys = useMemo(() => new Set(skippedList), [skippedList]);
  const googleOAuthConfigured = isGoogleOAuthConfigured();

  // Live in-tab Web alarm & heads-up reminder scheduler (active while tab/PWA stays open)
  const schedulerStateRef = useRef({ routines, entries, skippedKeys, settings });
  const schedulerRef = useRef<WebAlarmSchedulerHandle | null>(null);

  useEffect(() => {
    const scheduler = createWebAlarmScheduler({
      getState: () => schedulerStateRef.current,
      onTriggerPopup: (entry) => setPopupEntry(entry),
      onTriggerAlarm: (entry) => setAlarmEntry(entry),
    });
    schedulerRef.current = scheduler;
    return () => {
      scheduler.dispose();
      schedulerRef.current = null;
    };
  }, []);

  useEffect(() => {
    schedulerStateRef.current = { routines, entries, skippedKeys, settings };
    schedulerRef.current?.recalculate();
  }, [routines, entries, skippedKeys, settings]);

  const updateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const getOrCreateDeviceId = () => {
    try {
      const existing = localStorage.getItem("classbell_device_id");
      if (existing) return existing;
      const created = `web-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
      localStorage.setItem("classbell_device_id", created);
      return created;
    } catch {
      return "web-session";
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleAuthLoading(true);
    setGoogleAuthError(null);
    try {
      const session = await signInWithGoogle();
      setAnalysisError(null);
      showToast(
        settings.language === "bn"
          ? `Google সংযুক্ত হয়েছে: ${session.user.name}`
          : `Signed in as ${session.user.name}`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "GOOGLE_GSI_UNAVAILABLE") {
        setGoogleAuthError(
          settings.language === "bn"
            ? "Google Sign-In স্ক্রিপ্ট এখনো লোড হয়নি অথবা অফলাইনে ব্লক হয়েছে।"
            : "Google Sign-In script is still loading or unavailable offline."
        );
      } else {
        setGoogleAuthError(
          settings.language === "bn"
            ? "Google সাইন ইন সম্পন্ন করা যায়নি। আপনি সাইন ইন ছাড়াই অথবা নিচের লোকাল প্রোফাইল ব্যবহার করে অ্যাপটি সম্পূর্ণ চালাতে পারবেন।"
            : "Google Sign-In could not be completed. You can keep using ClassBell without signing in, or set a local student profile below."
        );
      }
      showToast(
        settings.language === "bn"
          ? "Google সাইন ইন সম্পন্ন হয়নি"
          : "Google sign-in did not complete"
      );
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleLocalSignIn = (name: string, email: string) => {
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName || !cleanEmail) return;
    setLocalUserSession({ name: cleanName, email: cleanEmail });
    setGoogleAuthError(null);
    setAnalysisError(null);
    showToast(
      settings.language === "bn"
        ? `সাইন ইন সম্পন্ন: ${cleanName}`
        : `Signed in as ${cleanName}`
    );
  };

  const handleGoogleSignOut = () => {
    signOutGoogle();
    setLocalUserSession(null);
    setGoogleAuthError(null);
    showToast(settings.language === "bn" ? "সাইন আউট হয়েছে" : "Signed out");
  };

  const isUserSignedIn = () => Boolean(getGoogleAuthSession() || localUserSession);

  const presentApiError = (
    code: string | undefined,
    status: number,
    serverMessage: string,
    usedUserKey = false,
    options?: { resetAt?: string; skipPauseUpdate?: boolean }
  ) => {
    if (
      !usedUserKey &&
      !options?.skipPauseUpdate &&
      (code === ERROR_CODES.DAILY_CAP_REACHED || code === ERROR_CODES.QUOTA_EXHAUSTED)
    ) {
      markAiPausedForError(code, { resetAt: options?.resetAt });
    }
    setAnalysisError(
      buildScanErrorPresentation(code, status, serverMessage, settings.language, { usedUserKey })
    );
  };

  const analyzeViaWorker = async (
    workerBase: string,
    deviceId: string,
    today: string,
    preparedImages: Array<{ mimeType: string; base64: string }>,
    typeHint: "auto" | RoutineType,
    signal: AbortSignal,
    imageHash?: string,
    activeHints?: ScanUserHints | null
  ): Promise<
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; status: number; code?: string; retryable?: boolean; resetAt?: string; message: string }
  > => {
    const res = await fetch(`${workerBase}/v1/analyze-routine`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Install-Id": deviceId,
      },
      signal,
      body: JSON.stringify({
        images: preparedImages,
        ...(imageHash ? { imageHash } : {}),
        routineTypeHint: typeHint,
        ...(activeHints ? { scanHints: activeHints } : {}),
        today,
      }),
    });

    const rawText1 = await res.text();
    let workerJson1: Record<string, unknown> = {};
    try {
      workerJson1 = rawText1 ? (JSON.parse(rawText1) as Record<string, unknown>) : {};
    } catch {
      workerJson1 = {};
    }

    if (!res.ok || workerJson1.ok === false || workerJson1.fallbackRecommended || !workerJson1.result) {
      return {
        ok: false,
        status: res.status,
        code: typeof workerJson1.code === "string" ? workerJson1.code : typeof workerJson1.error === "string" ? workerJson1.error : undefined,
        retryable: typeof workerJson1.retryable === "boolean" ? workerJson1.retryable : undefined,
        resetAt: typeof workerJson1.resetAt === "string" ? workerJson1.resetAt : undefined,
        message: typeof workerJson1.message === "string" ? workerJson1.message : "",
      };
    }

    const {
      applyVerificationCorrections,
      diffExtractionCalls,
      validateExtractedRoutine,
    } = await import("../shared/routineValidator");

    let rawExtracted = workerJson1.result as RawExtractedRoutine;
    let validationReport = validateExtractedRoutine(rawExtracted, 50, { todayIso: today });
    let modelUsed = typeof workerJson1.modelUsed === "string" ? workerJson1.modelUsed : undefined;

    const shouldVerify =
      workerJson1.verifyAllowed !== false &&
      (validationReport.flaggedCount > 0 ||
        ["exam_routine", "exam_schedule", "seat_plan"].includes(rawExtracted.documentType) ||
        validationReport.entries.some((e) => (e.confidence ?? 1) < 0.85) ||
        preparedImages.length > 1);

    if (shouldVerify) {
      try {
        const verifyRes = await fetch(`${workerBase}/v1/verify-routine`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Install-Id": deviceId,
          },
          signal,
          body: JSON.stringify({
            images: preparedImages,
            routineTypeHint: typeHint,
            ...(activeHints ? { scanHints: activeHints } : {}),
            today,
            previousJson: rawExtracted,
          }),
        });
        if (verifyRes.ok) {
          const verifyJson = (await verifyRes.json()) as {
            result?: RawExtractedRoutine;
            modelUsed?: string;
          };
          if (verifyJson.result) {
            const call2Raw = applyVerificationCorrections(verifyJson.result);
            const verifiedReport = validateExtractedRoutine(call2Raw, 50, { todayIso: today });
            const diffedEntries = diffExtractionCalls(
              validationReport.entries,
              verifiedReport.entries,
              call2Raw.missedEntries ?? []
            );
            validationReport = {
              ...verifiedReport,
              entries: diffedEntries,
              flaggedCount: diffedEntries.filter((e) => e.needsReview).length,
              blockingCount: diffedEntries.filter((e) => e.isBlocking).length,
              isPhotoUnclear: diffedEntries.length === 0,
            };
            rawExtracted = { ...rawExtracted, ...call2Raw };
            modelUsed = verifyJson.modelUsed || modelUsed;
          }
        }
      } catch {
        // Keep Call 1 validation report if verification request fails
      }
    }

    return { ok: true, data: { extracted: rawExtracted, validationReport, modelUsed } };
  };

  const analyzeViaExpressServer = async (
    deviceId: string,
    today: string,
    preparedImages: Array<{ mimeType: string; base64: string }>,
    typeHint: "auto" | RoutineType,
    signal: AbortSignal,
    imageHash?: string,
    activeHints?: ScanUserHints | null
  ): Promise<
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; status: number; code?: string; retryable?: boolean; resetAt?: string; message: string }
  > => {
    const res = await fetch("/api/analyze-routine", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Id": deviceId,
      },
      signal,
      body: JSON.stringify({
        images: preparedImages,
        ...(imageHash ? { imageHash } : {}),
        routineTypeHint: typeHint,
        ...(activeHints ? { scanHints: activeHints } : {}),
        today,
        defaultDurationMinutes: 50,
      }),
    });

    const rawBody = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }

    if (!res.ok || parsed.ok === false || parsed.fallbackRecommended || !parsed.extracted || !parsed.validationReport) {
      return {
        ok: false,
        status: res.status,
        code: typeof parsed.code === "string" ? parsed.code : typeof parsed.error === "string" ? parsed.error : undefined,
        retryable: typeof parsed.retryable === "boolean" ? parsed.retryable : undefined,
        resetAt: typeof parsed.resetAt === "string" ? parsed.resetAt : undefined,
        message: typeof parsed.message === "string" ? parsed.message : "",
      };
    }

    return { ok: true, data: parsed };
  };

  const runGeminiExtraction = async (
    preparedImages: Array<{ mimeType: string; base64: string }>,
    photoUrls: string[],
    typeHint: "auto" | RoutineType,
    keepPhoto: boolean,
    precomputedImageHash?: string,
    options?: { bypassUserKey?: boolean; hintsOverride?: ScanUserHints }
  ) => {
    const activeHints = normalizeScanHints(options?.hintsOverride ?? scanHints);
    setLastAnalysisImages({
      images: preparedImages,
      photoUrls,
      typeHint,
      keepPhoto,
      imageHash: precomputedImageHash,
      hints: activeHints ?? undefined,
    });
    setAnalysisError(null);
    setScreen("analyzing");
    setAnalyzingStep(0);

    const stepTimer1 = window.setTimeout(() => setAnalyzingStep(1), 900);
    const stepTimer2 = window.setTimeout(() => setAnalyzingStep(2), 2800);
    const stepTimer3 = window.setTimeout(() => setAnalyzingStep(3), 8500);

    const timeoutMs = preparedImages.length > 1 ? 150_000 : 120_000;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    const clearTimers = () => {
      window.clearTimeout(timeoutId);
      window.clearTimeout(stepTimer1);
      window.clearTimeout(stepTimer2);
      window.clearTimeout(stepTimer3);
    };

    try {
      const today = getDateIsoInTimeZone(new Date(), settings.timeZone);
      const workerBase = (import.meta.env.VITE_WORKER_BASE_URL || "").trim().replace(/\/$/, "");
      const deviceId = getOrCreateDeviceId();

      const resolvedImageHash =
        precomputedImageHash ||
        (await hashOrderedFileHashes(
          await Promise.all(
            preparedImages.map((img) => sha256HexFromString(`${img.mimeType}:${img.base64}`))
          )
        ));
      const {
        EXTRACTION_PROMPT,
        MODEL_CONFIG,
        ROUTINE_RESPONSE_SCHEMA_DEF,
        VERIFICATION_PROMPT,
      } = await import("../shared/routine-config");
      const { BD_CORE_KNOWLEDGE, BD_TYPE_MODULES } = await import("../shared/bd-knowledge");

      const cacheVersion = await computeSpecCacheVersion({
        extractionPrompt: EXTRACTION_PROMPT,
        verificationPrompt: VERIFICATION_PROMPT,
        schema: ROUTINE_RESPONSE_SCHEMA_DEF,
        models: [MODEL_CONFIG.roles.call1, MODEL_CONFIG.roles.call2],
        knowledgeModules: { core: BD_CORE_KNOWLEDGE, modules: BD_TYPE_MODULES },
      });
      const hintsHash = await computeHintsHash(
        activeHints as Record<string, string | undefined> | null,
        typeHint
      );
      const cacheKey = buildRoutineCacheKey(cacheVersion, resolvedImageHash, hintsHash);

      let data: Record<string, unknown> | null = null;
      const localCacheHit = await getCachedRoutineResult(cacheKey);
      if (localCacheHit) {
        data = {
          extracted: localCacheHit.extracted,
          validationReport: localCacheHit.validationReport,
          modelUsed: localCacheHit.modelUsed,
          cached: true,
        };
      }

      if (!data) {
        const activeUserKey = options?.bypassUserKey
          ? null
          : userGeminiKey ?? (await getUserGeminiKey());

        if (activeUserKey) {
          const { analyzeRoutineDirectWithUserKey } = await import("./services/directGemini");
          const directOutcome = await analyzeRoutineDirectWithUserKey({
            apiKey: activeUserKey,
            images: preparedImages,
            today,
            typeHint,
            scanHints: activeHints,
            signal: controller.signal,
          });
          if (!directOutcome.ok) {
            clearTimers();
            presentApiError(directOutcome.code, directOutcome.status, directOutcome.message, true);
            setScreen("add");
            return;
          }
          data = directOutcome.data as unknown as Record<string, unknown>;
        } else {
          if (isAiPaused()) {
            clearTimers();
            presentApiError(ERROR_CODES.DAILY_CAP_REACHED, 429, "", false, {
              skipPauseUpdate: true,
            });
            setScreen("add");
            return;
          }
          if (workerBase) {
            const workerOutcome = await analyzeViaWorker(
              workerBase,
              deviceId,
              today,
              preparedImages,
              typeHint,
              controller.signal,
              resolvedImageHash,
              activeHints
            );
            if (!workerOutcome.ok) {
              clearTimers();
              presentApiError(workerOutcome.code, workerOutcome.status, workerOutcome.message, false, {
                resetAt: workerOutcome.resetAt,
              });
              setScreen("add");
              return;
            }
            data = workerOutcome.data;
          } else {
            const serverOutcome = await analyzeViaExpressServer(
              deviceId,
              today,
              preparedImages,
              typeHint,
              controller.signal,
              resolvedImageHash,
              activeHints
            );
            if (!serverOutcome.ok) {
              clearTimers();
              presentApiError(serverOutcome.code, serverOutcome.status, serverOutcome.message, false, {
                resetAt: serverOutcome.resetAt,
              });
              setScreen("add");
              return;
            }
            data = serverOutcome.data;
          }
        }

        const candidateReport = data.validationReport as
          | { entries?: unknown[]; isPhotoUnclear?: boolean; blockingCount?: number }
          | undefined;
        if (
          data.extracted &&
          candidateReport &&
          Array.isArray(candidateReport.entries) &&
          candidateReport.entries.length > 0 &&
          !candidateReport.isPhotoUnclear &&
          (candidateReport.blockingCount ?? 0) === 0
        ) {
          void putCachedRoutineResult({
            key: cacheKey,
            extracted: data.extracted as Record<string, unknown>,
            validationReport: data.validationReport as Record<string, unknown>,
            modelUsed: typeof data.modelUsed === "string" ? data.modelUsed : undefined,
          }).catch(() => {
            // Cache writes are best-effort
          });
        }
      }

      clearTimers();

      const extracted = data.extracted as {
        documentType: string;
        institutionType?: string | null;
        layout?: string | null;
        perspective?: string | null;
        title?: string | null;
        ramadanDateRange?: string | null;
        sectionsDetected?: string[];
        batchesDetected?: string[];
        shiftsDetected?: string[];
        streamsDetected?: string[];
        warnings?: string[];
        documentIssues?: string[];
      };
      const report = data.validationReport as {
        entries: Array<{
          kind: "class" | "lab" | "exam";
          rawKind?: string | null;
          examType?: string | null;
          dayOfWeek?: DayCode | null;
          date?: string | null;
          rawDateText?: string | null;
          notes?: string | null;
          isDittoNormalized?: boolean;
          startMinutes: number;
          endMinutes: number;
          timeMissing?: boolean;
          isBlocking?: boolean;
          blockingReasons?: string[];
          flags?: ValidationFlag[];
          subjectName?: string | null;
          subjectCode?: string | null;
          teacher?: string | null;
          room?: string | null;
          building?: string | null;
          section?: string | null;
          batch?: string | null;
          shift?: string | null;
          stream?: string | null;
          groupTag?: string | null;
          groupLabel?: string | null;
          rollRange?: string | null;
          seatInfo?: string | null;
          isAmbiguous?: boolean;
          creditHours?: number | null;
          isBiweekly?: boolean;
          weekParity?: "odd" | "even" | null;
          hasAlternative?: boolean;
          alternativeGroup?: string | null;
          alternativeLabel?: string | null;
          alternatives?: string[];
          pageIndex?: number | null;
          box_2d?: number[] | null;
          needsConfirmation?: boolean;
          verdict?: "match" | "corrected" | "uncertain" | "not_in_image" | null;
          fieldDisagreements?: Array<{
            field:
              | "dayOfWeek"
              | "date"
              | "startTime"
              | "endTime"
              | "room"
              | "subjectCode"
              | "section"
              | "groupTag"
              | "rollRange";
            read1: string | null;
            read2: string | null;
          }>;
          confidence: number;
          needsReview: boolean;
          reviewReason?: string | null;
          sourceText?: string | null;
        }>;
        availableSections?: string[];
        availableGroups?: Record<string, string[]>;
        workingDaysDetected?: DayCode[];
        warnings?: string[];
        isPhotoUnclear: boolean;
      };

      const sections = report.availableSections?.length
        ? report.availableSections
        : extracted.sectionsDetected ?? [];
      const mappedEntries: ClassEntry[] = report.entries.map((e, idx) => ({
        id: `ai-${Date.now()}-${idx}`,
        routineId: "pending",
        kind: e.kind || "class",
        rawKind: e.rawKind ?? null,
        examType: e.examType ?? null,
        subjectName: e.subjectName || "Unnamed Class",
        subjectCode: e.subjectCode ?? null,
        teacher: e.teacher ?? null,
        room: e.room ?? null,
        building: e.building ?? null,
        section: e.section ?? null,
        batch: e.batch ?? null,
        shift: e.shift ?? null,
        stream: e.stream ?? null,
        groupTag: e.groupTag ?? null,
        groupLabel: e.groupLabel ?? null,
        rollRange: e.rollRange ?? null,
        seatInfo: e.seatInfo ?? null,
        isAmbiguous: Boolean(e.isAmbiguous),
        creditHours: typeof e.creditHours === "number" ? e.creditHours : null,
        isBiweekly: Boolean(e.isBiweekly),
        weekParity: e.weekParity ?? null,
        hasAlternative: Boolean(e.hasAlternative),
        alternativeGroup: e.alternativeGroup ?? null,
        alternativeLabel: e.alternativeLabel ?? null,
        alternatives: Array.isArray(e.alternatives) ? e.alternatives : undefined,
        verdict: e.verdict ?? null,
        dayOfWeek: e.dayOfWeek ?? null,
        date: e.date ?? null,
        rawDateText: e.rawDateText ?? null,
        notes: e.notes ?? null,
        isDittoNormalized: Boolean(e.isDittoNormalized),
        startMinutes: e.startMinutes,
        endMinutes: e.endMinutes,
        timeMissing: Boolean(e.timeMissing),
        isBlocking: Boolean(e.isBlocking),
        blockingReasons: Array.isArray(e.blockingReasons) ? e.blockingReasons : undefined,
        flags: Array.isArray(e.flags) ? e.flags : undefined,
        pageIndex: typeof e.pageIndex === "number" ? e.pageIndex : 0,
        box2d: Array.isArray(e.box_2d) ? e.box_2d : null,
        needsConfirmation: Boolean(e.needsConfirmation),
        fieldDisagreements: Array.isArray(e.fieldDisagreements) ? e.fieldDisagreements : undefined,
        colorSeed: idx % 6,
        enabled: true,
        needsReview: e.needsReview,
        reviewReason: e.reviewReason ?? null,
        confidence: e.confidence ?? 0.85,
        sourceText: e.sourceText ?? null,
      }));

      const batchesDetected = Array.from(
        new Set([
          ...(extracted.batchesDetected ?? []),
          ...mappedEntries.map((m) => m.batch).filter((v): v is string => Boolean(v)),
        ])
      );
      const shiftsDetected = Array.from(
        new Set([
          ...(extracted.shiftsDetected ?? []),
          ...mappedEntries.map((m) => m.shift).filter((v): v is string => Boolean(v)),
        ])
      );
      const streamsDetected = Array.from(
        new Set([
          ...(extracted.streamsDetected ?? []),
          ...mappedEntries.map((m) => m.stream).filter((v): v is string => Boolean(v)),
        ])
      );

      // Use user hints to pre-select matching filter chips on master routines containing many classes
      const preselectedSections =
        sections.length === 1
          ? [sections[0]]
          : matchHintFilterValues(sections, [activeHints?.section, activeHints?.classOrSemester]);
      const preselectedBatches = matchHintFilterValues(batchesDetected, [
        activeHints?.classOrSemester,
        activeHints?.section,
      ]);
      const preselectedShifts = matchHintFilterValues(shiftsDetected, [activeHints?.shift]);
      const preselectedStreams = matchHintFilterValues(streamsDetected, [activeHints?.group]);

      const isExamDoc =
        extracted.documentType === "exam_routine" ||
        extracted.documentType === "exam_schedule" ||
        extracted.documentType === "seat_plan";

      setPendingReview({
        title:
          extracted.title ||
          (isExamDoc
            ? extracted.documentType === "seat_plan"
              ? settings.language === "bn"
                ? "স্ক্যান করা সিট প্ল্যান"
                : "Scanned Seat Plan"
              : settings.language === "bn"
              ? "স্ক্যান করা পরীক্ষার রুটিন"
              : "Scanned Exam Schedule"
            : settings.language === "bn"
            ? "স্ক্যান করা ক্লাস রুটিন"
            : "Scanned Class Routine"),
        type: isExamDoc ? "exam" : "weekly",
        documentType: extracted.documentType,
        institutionType: extracted.institutionType ?? activeHints?.institutionType ?? null,
        layout: extracted.layout ?? null,
        perspective: extracted.perspective ?? null,
        sectionsDetected: sections,
        selectedSections: preselectedSections,
        availableGroups: report.availableGroups,
        selectedGroups: [],
        workingDaysDetected: report.workingDaysDetected,
        batchesDetected,
        shiftsDetected,
        streamsDetected,
        selectedBatches: preselectedBatches,
        selectedShifts: preselectedShifts,
        selectedStreams: preselectedStreams,
        rollNumber: "",
        ramadanDateRange: extracted.ramadanDateRange ?? null,
        scanHints: activeHints,
        warnings: Array.from(
          new Set([...(report.warnings ?? []), ...(extracted.warnings ?? []), ...(extracted.documentIssues ?? [])])
        ),
        entries: mappedEntries,
        photoUrls: keepPhoto
          ? photoUrls.filter((u) => !u.startsWith("data:application/pdf"))
          : [],
        isPhotoUnclear: report.isPhotoUnclear,
        modelUsed: typeof data.modelUsed === "string" ? data.modelUsed : undefined,
      });

      setScreen(report.isPhotoUnclear ? "photo_unclear" : "review");
    } catch {
      window.clearTimeout(timeoutId);
      window.clearTimeout(stepTimer1);
      window.clearTimeout(stepTimer2);
      window.clearTimeout(stepTimer3);
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const queuedItem: OfflineQueuedUpload = {
          id: `q-${Date.now()}`,
          images: preparedImages,
          photoUrls,
          typeHint,
          keepPhoto,
          createdAt: Date.now(),
          ...(precomputedImageHash ? { imageHash: precomputedImageHash } : {}),
          ...(activeHints ? { scanHints: activeHints } : {}),
        };
        try {
          const updated = await enqueueOfflineUpload(queuedItem);
          setOfflineQueue(updated);
          presentApiError(ERROR_CODES.NETWORK_OFFLINE, 0, "");
        } catch (queueErr) {
          if (queueErr instanceof OfflineQueueQuotaError || isQuotaExceededError(queueErr)) {
            setAnalysisError(
              buildScanErrorPresentation(
                undefined,
                0,
                settings.language === "bn"
                  ? "ডিভাইসের স্টোরেজ পূর্ণ থাকায় ছবিটি অফলাইনে সংরক্ষণ করা যায়নি। ইন্টারনেট চালু করে স্ক্যান করুন বা ম্যানুয়ালি যোগ করুন।"
                  : "Your device storage is full, so this scan could not be saved offline. Free up space, reconnect, or add classes manually.",
                settings.language
              )
            );
          } else {
            presentApiError(ERROR_CODES.NETWORK_OFFLINE, 0, "");
          }
        }
      } else {
        setAnalysisError(
          buildScanErrorPresentation(
            undefined,
            0,
            settings.language === "bn"
              ? "রুটিন পড়তে সময় বেশি লাগছে বা সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।"
              : "Routine analysis timed out or lost connection. Tap Try again or enter classes manually.",
            settings.language
          )
        );
      }
      setScreen("add");
    }
  };

  const handleAnalyzeFiles = async (
    files: File[],
    typeHint: "auto" | RoutineType,
    keepPhoto: boolean
  ) => {
    try {
      setAnalysisError(null);
      setSmallImageWarning(null);
      const selectedFiles = files.slice(0, 4);
      const imageHash = await computeFilesSha256BeforeEncode(selectedFiles);
      const processed = await Promise.all(selectedFiles.map((f) => preprocessImageFile(f)));
      const smallOnes = processed.filter((p) => p.isSmallImage);
      const preparedImages = processed.map((p) => ({ mimeType: p.mimeType, base64: p.base64 }));
      const photoUrls = processed.map((p) => p.dataUrl);

      if (smallOnes.length > 0) {
        const firstSmall = smallOnes[0];
        const dims =
          firstSmall.width && firstSmall.height
            ? `${firstSmall.width}×${firstSmall.height}`
            : "";
        setSmallImageWarning({
          images: preparedImages,
          photoUrls,
          typeHint,
          keepPhoto,
          dims,
          imageHash,
          hints: normalizeScanHints(scanHints) ?? undefined,
        });
        setScreen("add");
        return;
      }

      await runGeminiExtraction(preparedImages, photoUrls, typeHint, keepPhoto, imageHash);
    } catch {
      setAnalysisError(
        buildScanErrorPresentation(
          undefined,
          0,
          settings.language === "bn"
            ? "ছবিটি প্রসেস করা যায়নি। অনুগ্রহ করে JPG, PNG বা PDF ফাইল দিন।"
            : "Could not read that file. Please try another JPG, PNG, or PDF.",
          settings.language
        )
      );
      setScreen("add");
    }
  };

  const handleStartManualRoutine = (typeHint: "auto" | RoutineType) => {
    setAnalysisError(null);
    setPendingReview({
      title:
        typeHint === "exam"
          ? settings.language === "bn"
            ? "আমার পরীক্ষার রুটিন"
            : "My Exam Schedule"
          : settings.language === "bn"
          ? "আমার ক্লাস রুটিন"
          : "My Class Routine",
      type: typeHint === "exam" ? "exam" : "weekly",
      sectionsDetected: [],
      selectedSections: [],
      warnings: [],
      entries: [],
      photoUrls: [],
      isPhotoUnclear: false,
    });
    setScreen("review");
  };

  const handleConfirmReview = () => {
    if (!pendingReview) return;
    const routineId = `routine-${Date.now().toString(36)}`;
    const filteredEntries = pendingReview.entries
      .filter((e) =>
        matchesSectionAndGroup(e, pendingReview.selectedSections, pendingReview.selectedGroups, {
          selectedBatches: pendingReview.selectedBatches,
          selectedShifts: pendingReview.selectedShifts,
          selectedStreams: pendingReview.selectedStreams,
          rollNumber: pendingReview.rollNumber,
        })
      )
      .map((e) => ({ ...e, routineId }));

    if (filteredEntries.some((e) => e.isBlocking)) {
      showToast(
        settings.language === "bn"
          ? "লাল চিহ্নিত ক্লাসের দিন বা সময় ঠিক না করে সেভ করা যাবে না"
          : "Fix or remove red missing-info items before activating reminders"
      );
      return;
    }

    const newRoutine: Routine = {
      id: routineId,
      title: pendingReview.title,
      type: pendingReview.type,
      institutionType: pendingReview.institutionType ?? null,
      createdAt: Date.now(),
      selectedSections: pendingReview.selectedSections,
      sectionsDetected: pendingReview.sectionsDetected,
      availableGroups: pendingReview.availableGroups,
      selectedGroups: pendingReview.selectedGroups ?? [],
      workingDaysDetected: pendingReview.workingDaysDetected,
      selectedBatches: pendingReview.selectedBatches,
      selectedShifts: pendingReview.selectedShifts,
      selectedStreams: pendingReview.selectedStreams,
      rollNumber: pendingReview.rollNumber || null,
      isActive: true,
      keptPhotoDataUrl: pendingReview.photoUrls[0] ?? null,
    };

    setRoutines((prev) => [newRoutine, ...prev]);
    setEntries((prev) => [...filteredEntries, ...prev]);
    if (!settings.weekStartDayExplicit && pendingReview.institutionType) {
      updateSettings({
        weekStartDay: defaultWeekStartForInstitution(pendingReview.institutionType),
      });
    }
    setPendingReview(null);
    setScreen("home");
    showToast(
      settings.language === "bn"
        ? `${filteredEntries.length}টি ক্লাসের রিমাইন্ডার সেট হয়েছে`
        : `Scheduled reminders for ${filteredEntries.length} classes`
    );
  };

  const t = STRINGS[settings.language];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col pb-20 md:pb-0">
      {/* Top Bar Contract: [Wordmark] — [4 single-line links] — [1 primary CTA] */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              setScreen("home");
            }}
            className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setScreen("home")}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                screen === "home" ? "text-blue-600 dark:text-blue-400 font-semibold" : ""
              }`}
            >
              {t.tabs.home}
            </button>
            <button
              type="button"
              onClick={() => setScreen("routines")}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                screen === "routines" ? "text-blue-600 dark:text-blue-400 font-semibold" : ""
              }`}
            >
              {t.tabs.routines}
            </button>
            <button
              type="button"
              onClick={() => setScreen("reliability")}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                screen === "reliability" ? "text-blue-600 dark:text-blue-400 font-semibold" : ""
              }`}
            >
              {t.tabs.reliable}
            </button>
            <button
              type="button"
              onClick={() => setScreen("settings")}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                screen === "settings" || screen === "privacy"
                  ? "text-blue-600 dark:text-blue-400 font-semibold"
                  : ""
              }`}
            >
              {t.tabs.settings}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {localUserSession && !googleSession ? (
              <button
                type="button"
                onClick={handleGoogleSignOut}
                title={settings.language === "bn" ? "সাইন আউট" : "Sign out"}
                className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 max-w-[190px]"
              >
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  {localUserSession.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {localUserSession.name}
                </span>
              </button>
            ) : googleOAuthConfigured ? (
              <Suspense fallback={null}>
                <LazyGoogleSignInButton
                  variant="compact"
                  session={googleSession}
                  loading={googleAuthLoading}
                  language={settings.language}
                  onSignIn={handleGoogleSignIn}
                  onSignOut={handleGoogleSignOut}
                />
              </Suspense>
            ) : null}
            <PWAInstallButton language={settings.language} />
            <button
              type="button"
              onClick={() => setScreen("add")}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.addRoutine}
            </button>
          </div>
        </div>
      </header>
      <OfflineIndicator language={settings.language} />

      {/* Floating Heads-up Pop-Up Notification */}
      {popupEntry && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-40">
          <HeadsUpNotificationCard
            entry={popupEntry}
            leadMinutes={settings.leadTimeMinutes}
            language={settings.language}
            banglaDigits={settings.showBanglaDigits}
            snoozeMinutes={settings.snoozeMinutes}
            lockScreenPrivacy={settings.lockScreenPrivacy}
            timeZone={settings.timeZone}
            onSnooze={() => {
              setPopupEntry(null);
              showToast(
                settings.language === "bn"
                  ? `${formatDigits(settings.snoozeMinutes, settings.showBanglaDigits)} মি. স্নুজ হয়েছে`
                  : `Snoozed ${settings.snoozeMinutes} min`
              );
            }}
            onSkipToday={() => {
              const dateIso = getDateIsoInTimeZone(new Date(), settings.timeZone);
              setSkippedList((prev) => [...new Set([...prev, `${popupEntry.id}|${dateIso}`])]);
              setPopupEntry(null);
            }}
            onOpenApp={() => {
              setPopupEntry(null);
              setScreen("home");
            }}
            onDismiss={() => setPopupEntry(null)}
          />
        </div>
      )}

      {/* Full-Screen Class Alert Overlay */}
      {alarmEntry && (
        <FullScreenClassAlert
          entry={alarmEntry}
          language={settings.language}
          banglaDigits={settings.showBanglaDigits}
          snoozeMinutes={settings.snoozeMinutes}
          autoStopSeconds={settings.alarmAutoStopSeconds}
          ringtoneId={alarmEntry.kind === "exam" ? settings.examRingtoneId : settings.classRingtoneId}
          volumePercent={settings.alarmVolumePercent}
          gradualVolume={settings.alarmGradualVolume}
          onDismiss={handleDismissAlarm}
          onSnooze={() => {
            setAlarmEntry(null);
            showToast(
              settings.language === "bn"
                ? `${formatDigits(settings.snoozeMinutes, settings.showBanglaDigits)} মি. স্নুজ হয়েছে`
                : `Snoozed ${settings.snoozeMinutes} min`
            );
          }}
          onSkipToday={() => {
            const dateIso = getDateIsoInTimeZone(new Date(), settings.timeZone);
            setSkippedList((prev) => [...new Set([...prev, `${alarmEntry.id}|${dateIso}`])]);
            setAlarmEntry(null);
          }}
        />
      )}

      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-6 right-5 z-50 px-4 py-3 rounded-2xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold shadow-xl">
          {toastMessage}
        </div>
      )}

      {/* Main Web App Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <ClassBellWebViews
          screen={screen}
          onNavigate={setScreen}
          routines={routines}
          entries={entries}
          skippedKeys={skippedKeys}
          settings={settings}
          onUpdateSettings={updateSettings}
          scanHints={scanHints}
          onChangeScanHints={setScanHints}
          onAnalyzeFiles={handleAnalyzeFiles}
          onStartManualRoutine={handleStartManualRoutine}
          analysisError={analysisError}
          onClearAnalysisError={() => setAnalysisError(null)}
          onOpenOwnKeySettings={() => {
            setAnalysisError(null);
            setScreen("settings");
          }}
          onRetryWithSharedFreeScan={() => {
            if (lastAnalysisImages) {
              void runGeminiExtraction(
                lastAnalysisImages.images,
                lastAnalysisImages.photoUrls,
                lastAnalysisImages.typeHint,
                lastAnalysisImages.keepPhoto,
                lastAnalysisImages.imageHash,
                { bypassUserKey: true, hintsOverride: lastAnalysisImages.hints }
              );
            } else {
              setAnalysisError(null);
              setScreen("add");
            }
          }}
          userGeminiKey={userGeminiKey}
          onSaveUserGeminiKey={async (rawKey) => {
            const saved = await saveUserGeminiKey(rawKey);
            setUserGeminiKey(saved);
            setAnalysisError(null);
            showToast(
              settings.language === "bn"
                ? "আপনার Gemini API key এই ডিভাইসে সেভ হয়েছে"
                : "Your Gemini API key has been saved on this device"
            );
          }}
          onTestUserGeminiKey={async (rawKey) => {
            const { testUserGeminiKey } = await import("./services/directGemini");
            return testUserGeminiKey(rawKey);
          }}
          onDeleteUserGeminiKey={async () => {
            await deleteUserGeminiKey();
            setUserGeminiKey(null);
            setAnalysisError(null);
            showToast(
              settings.language === "bn"
                ? "আপনার Gemini API key মুছে ফেলা হয়েছে"
                : "Your Gemini API key has been deleted"
            );
          }}
          smallImageWarning={smallImageWarning ? { dims: smallImageWarning.dims } : null}
          onContinueSmallImage={() => {
            if (!smallImageWarning) return;
            const pending = smallImageWarning;
            setSmallImageWarning(null);
            void runGeminiExtraction(
              pending.images,
              pending.photoUrls,
              pending.typeHint,
              pending.keepPhoto,
              pending.imageHash,
              { hintsOverride: pending.hints }
            );
          }}
          onDismissSmallImage={() => setSmallImageWarning(null)}
          analyzingStep={analyzingStep}
          pendingReview={pendingReview}
          onUpdatePendingReview={setPendingReview}
          onConfirmReview={handleConfirmReview}
          onCancelReview={() => {
            setPendingReview(null);
            setScreen("home");
          }}
          onRetryAnalysis={() => {
            if (lastAnalysisImages) {
              runGeminiExtraction(
                lastAnalysisImages.images,
                lastAnalysisImages.photoUrls,
                lastAnalysisImages.typeHint,
                lastAnalysisImages.keepPhoto,
                lastAnalysisImages.imageHash,
                { hintsOverride: lastAnalysisImages.hints }
              );
            } else {
              setScreen("add");
            }
          }}
          googleOAuthConfigured={googleOAuthConfigured}
          googleSession={googleSession}
          localUserSession={localUserSession}
          googleAuthLoading={googleAuthLoading}
          googleAuthError={googleAuthError}
          onDismissGoogleAuthError={() => setGoogleAuthError(null)}
          onGoogleSignIn={handleGoogleSignIn}
          onLocalSignIn={handleLocalSignIn}
          onGoogleSignOut={handleGoogleSignOut}
          onToggleRoutineActive={(id) =>
            setRoutines((prev) =>
              prev.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r))
            )
          }
          onRenameRoutine={(id, title) =>
            setRoutines((prev) => prev.map((r) => (r.id === id ? { ...r, title } : r)))
          }
          onChangeRoutineColor={(id, colorTagHex) =>
            setRoutines((prev) => prev.map((r) => (r.id === id ? { ...r, colorTagHex } : r)))
          }
          onDeleteRoutine={(id) => {
            setRoutines((prev) => prev.filter((r) => r.id !== id));
            setEntries((prev) => prev.filter((e) => e.routineId !== id));
          }}
          onSkipToday={(entryId, dateIso) => {
            setSkippedList((prev) => [...new Set([...prev, `${entryId}|${dateIso}`])]);
            showToast(
              settings.language === "bn" ? "আজকের ক্লাস বাদ দেওয়া হয়েছে" : "Skipped for today"
            );
          }}
          onUpdateEntry={(updated) =>
            setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          }
          onDeleteEntry={(entryId) =>
            setEntries((prev) => prev.filter((e) => e.id !== entryId))
          }
          onAddManualEntry={(entry, multiDays) => {
            if (multiDays && multiDays.length > 0) {
              const created = multiDays.map((day, idx) => ({
                ...entry,
                id: `${entry.id}-${day}-${idx}`,
                dayOfWeek: day,
              }));
              setEntries((prev) => [...created, ...prev]);
            } else {
              setEntries((prev) => [entry, ...prev]);
            }
          }}
          onOpenCrShare={(routine, list) =>
            setCrModal({ mode: "share", routine, entries: list })
          }
          onOpenCrImport={() => setCrModal({ mode: "import" })}
          onTriggerPopup={handleTriggerPopup}
          onTriggerAlarm={handleTriggerAlarm}
          offlineQueueCount={offlineQueue.length}
          onRetryOfflineQueue={() => {
            if (offlineQueue.length > 0) {
              const next = offlineQueue[0];
              void removeOfflineUpload(next.id)
                .then(setOfflineQueue)
                .catch(() => setOfflineQueue((prev) => prev.filter((q) => q.id !== next.id)));
              void runGeminiExtraction(
                next.images,
                next.photoUrls,
                next.typeHint,
                next.keepPhoto,
                next.imageHash,
                { hintsOverride: next.scanHints ?? undefined }
              );
            }
          }}
          onRestoreFullBackup={(rawJson) => {
            try {
              const pkg = parseFullBackupJson(rawJson);
              setRoutines(pkg.routines);
              setEntries(pkg.entries);
              setSkippedList(pkg.skippedKeys);
              setSettings((prev) => ({ ...prev, ...pkg.settings }));
              showToast(
                settings.language === "bn"
                  ? "সম্পূর্ণ ব্যাকআপ পুনরুদ্ধার হয়েছে"
                  : `Restored ${pkg.routines.length} routines from backup`
              );
              return true;
            } catch {
              showToast(
                settings.language === "bn" ? "ব্যাকআপ ফাইলটি সঠিক নয়" : "Invalid backup JSON file"
              );
              return false;
            }
          }}
          onDeleteAllData={() => {
            setRoutines([]);
            setEntries([]);
            setSkippedList([]);
            setOfflineQueue([]);
            setUserGeminiKey(null);
            setScanHints({});
            setSettings(DEFAULT_SETTINGS);
            try {
              localStorage.removeItem(STORAGE_KEYS.routines);
              localStorage.removeItem(STORAGE_KEYS.entries);
              localStorage.removeItem(STORAGE_KEYS.skipped);
              localStorage.removeItem(STORAGE_KEYS.settings);
              localStorage.removeItem(STORAGE_KEYS.scanHints);
            } catch {
              // Ignore storage cleanup failures
            }
            void clearOfflineQueue().catch(() => {});
            void clearRoutineResultCache().catch(() => {});
            void deleteUserGeminiKey().catch(() => {});
            clearAiPaused();
            setScreen("home");
            showToast(
              settings.language === "bn"
                ? "আপনার সব ডেটা মুছে ফেলা হয়েছে"
                : "All routines, alerts, and settings deleted"
            );
          }}
        />
      </main>

      {/* Mobile Bottom Tab Bar (< md only) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center">
        {(
          [
            { id: "home", icon: Home, label: t.tabs.home },
            { id: "routines", icon: Layers, label: t.tabs.routines },
            { id: "reliability", icon: ShieldCheck, label: t.tabs.reliable },
            { id: "settings", icon: Settings, label: t.tabs.settings },
          ] as const
        ).map((item) => {
          const active = screen === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? "text-blue-600 dark:text-blue-400 font-bold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {crModal && (
        <Suspense fallback={null}>
          <LazyCrShareModal
            mode={crModal.mode}
            routine={crModal.routine}
            entries={crModal.entries}
            language={settings.language}
            onImportSuccess={(importedRoutine, importedEntries) => {
              setRoutines((prev) => [importedRoutine, ...prev]);
              setEntries((prev) => [...importedEntries, ...prev]);
              setScreen("home");
              showToast(
                settings.language === "bn"
                  ? `অফলাইনে ইম্পোর্ট হয়েছে: ${importedRoutine.title}`
                  : `Imported offline: ${importedRoutine.title}`
              );
            }}
            onClose={() => setCrModal(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
