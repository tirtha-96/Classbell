import { useEffect, useMemo, useState } from "react";
import { Home, Layers, Plus, Settings, ShieldCheck } from "lucide-react";
import { ClassBellWebViews } from "./components/ClassBellWebViews";
import { CrShareModal } from "./components/CrShareModal";
import { GoogleSignInButton } from "./components/GoogleSignInButton";
import {
  FullScreenClassAlert,
  HeadsUpNotificationCard,
} from "./components/NotificationAndAlertOverlay";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import {
  getGoogleAuthSession,
  getGoogleProjectId,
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
  UserSettings,
} from "./types/classbell";
import {
  applyVerificationCorrections,
  diffExtractionCalls,
  type RawExtractedRoutine,
  validateExtractedRoutine,
} from "../shared/routineValidator";
import { STRINGS } from "./utils/i18n";
import {
  decodeCrRoutineInput,
  matchesSectionAndGroup,
  parseFullBackupJson,
  preprocessImageFile,
} from "./utils/routineEngine";

const OFFLINE_QUEUE_KEY = "classbell_offline_queue_v1";

interface OfflineQueuedUpload {
  id: string;
  images: Array<{ mimeType: string; base64: string }>;
  photoUrls: string[];
  typeHint: "auto" | RoutineType;
  keepPhoto: boolean;
  createdAt: number;
}

const STORAGE_KEYS = {
  routines: "classbell_routines_v1",
  entries: "classbell_entries_v1",
  skipped: "classbell_skipped_v1",
  settings: "classbell_settings_v1",
};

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
  const [routines, setRoutines] = useState<Routine[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.routines);
      return raw ? (JSON.parse(raw) as Routine[]) : [];
    } catch {
      return [];
    }
  });

  const [entries, setEntries] = useState<ClassEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.entries);
      return raw ? (JSON.parse(raw) as ClassEntry[]) : [];
    } catch {
      return [];
    }
  });

  const [skippedList, setSkippedList] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.skipped);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.settings);
      return raw
        ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) }
        : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [screen, setScreen] = useState<MobileScreen>("home");
  const [analyzingStep, setAnalyzingStep] = useState(0);
  const [pendingReview, setPendingReview] = useState<PendingReviewState | null>(null);
  const [lastAnalysisImages, setLastAnalysisImages] = useState<{
    images: Array<{ mimeType: string; base64: string }>;
    photoUrls: string[];
    typeHint: "auto" | RoutineType;
    keepPhoto: boolean;
  } | null>(null);

  const [popupEntry, setPopupEntry] = useState<ClassEntry | null>(null);
  const [alarmEntry, setAlarmEntry] = useState<ClassEntry | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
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
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedUpload[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as OfflineQueuedUpload[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    return subscribeGoogleAuth(setGoogleSession);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
  }, [settings.theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(routines));
    } catch {
      try {
        const stripped = routines.map((r) => ({ ...r, keptPhotoDataUrl: null }));
        localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(stripped));
      } catch {
        // Ignore if storage is disabled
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
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // Ignore storage quota errors
    }
  }, [offlineQueue]);

  useEffect(() => {
    const onBackOnline = () => {
      if (offlineQueue.length > 0) {
        const next = offlineQueue[0];
        setOfflineQueue((prev) => prev.slice(1));
        void runGeminiExtraction(next.images, next.photoUrls, next.typeHint, next.keepPhoto);
      }
    };
    window.addEventListener("online", onBackOnline);
    return () => window.removeEventListener("online", onBackOnline);
  }, [offlineQueue]);

  useEffect(() => {
    if (window.location.hash.includes("routine=")) {
      try {
        const decoded = decodeCrRoutineInput(window.location.href);
        setRoutines((prev) => [decoded.routine, ...prev]);
        setEntries((prev) => [...decoded.entries, ...prev]);
        setScreen("home");
        showToast(`Imported "${decoded.routine.title}" offline!`);
        window.history.replaceState(null, "", window.location.pathname);
      } catch {
        // Ignore invalid hash
      }
    }
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 3200);
  };

  const skippedKeys = useMemo(() => new Set(skippedList), [skippedList]);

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
            ? "AI Studio-র ডিফল্ট প্রজেক্ট (cultivated-river-08spf) Google-এর Testing মোডে থাকায় এবং আপনার অ্যাকাউন্টে সেটির IAM অনুমতি না থাকায় Google পপ-আপ ব্লক করতে পারে। নিজের Google Cloud প্রজেক্ট তৈরি করে Project ID দিলে অথবা নিচের Student Profile দিয়ে এখনই সাইন ইন করতে পারবেন।"
            : "AI Studio's managed Cloud project (cultivated-river-08spf) restricts OAuth consent edits (missing oauthconfig.testusers.get). Use your own Google Cloud Project ID for public Google Sign-In, or sign in with your Student Profile below right now."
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

  const analyzeViaWorker = async (
    workerBase: string,
    deviceId: string,
    today: string,
    preparedImages: Array<{ mimeType: string; base64: string }>,
    typeHint: "auto" | RoutineType,
    signal: AbortSignal
  ): Promise<
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; status: number; message: string }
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
        routineTypeHint: typeHint,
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

    if (!res.ok || workerJson1.fallbackRecommended || !workerJson1.result) {
      return {
        ok: false,
        status: res.status,
        message: typeof workerJson1.message === "string" ? workerJson1.message : "",
      };
    }

    let rawExtracted = workerJson1.result as RawExtractedRoutine;
    let validationReport = validateExtractedRoutine(rawExtracted, 50);
    let modelUsed = typeof workerJson1.modelUsed === "string" ? workerJson1.modelUsed : undefined;

    const shouldVerify =
      validationReport.flaggedCount > 0 ||
      ["exam_routine", "exam_schedule", "seat_plan"].includes(rawExtracted.documentType) ||
      validationReport.entries.length >= 15 ||
      validationReport.entries.some((e) => (e.confidence ?? 1) < 0.85) ||
      preparedImages.length > 1;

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
            const verifiedReport = validateExtractedRoutine(call2Raw, 50);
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
    signal: AbortSignal
  ): Promise<
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; status: number; message: string }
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
        routineTypeHint: typeHint,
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

    if (!res.ok || parsed.fallbackRecommended || !parsed.extracted || !parsed.validationReport) {
      return {
        ok: false,
        status: res.status,
        message: typeof parsed.message === "string" ? parsed.message : "",
      };
    }

    return { ok: true, data: parsed };
  };

  const runGeminiExtraction = async (
    preparedImages: Array<{ mimeType: string; base64: string }>,
    photoUrls: string[],
    typeHint: "auto" | RoutineType,
    keepPhoto: boolean
  ) => {
    setLastAnalysisImages({ images: preparedImages, photoUrls, typeHint, keepPhoto });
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
      const today = new Date().toISOString().slice(0, 10);
      const workerBase = (import.meta.env.VITE_WORKER_BASE_URL || "").trim().replace(/\/$/, "");
      const deviceId = getOrCreateDeviceId();

      let data: Record<string, unknown> | null = null;

      if (!data) {
        if (workerBase) {
          const workerOutcome = await analyzeViaWorker(
            workerBase,
            deviceId,
            today,
            preparedImages,
            typeHint,
            controller.signal
          );
          if (!workerOutcome.ok) {
            clearTimers();
            setAnalysisError(
              workerOutcome.message ||
                (workerOutcome.status === 413
                  ? settings.language === "bn"
                    ? "ছবির সাইজ অনেক বড়। অনুগ্রহ করে ছোট ছবি বা স্ক্রিনশট দিন।"
                    : "Image file is too large. Please try a screenshot or smaller photo."
                  : settings.language === "bn"
                  ? "সার্ভার এই মুহূর্তে ব্যস্ত আছে। আবার চেষ্টা করুন অথবা ম্যানুয়ালি ক্লাস যোগ করুন।"
                  : "Routine reader is temporarily busy. Please try again or enter classes manually.")
            );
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
            controller.signal
          );
          if (!serverOutcome.ok) {
            clearTimers();
            setAnalysisError(
              serverOutcome.message ||
                (serverOutcome.status === 413
                  ? settings.language === "bn"
                    ? "ছবির সাইজ অনেক বড়। অনুগ্রহ করে ছোট ছবি বা স্ক্রিনশট দিন।"
                    : "Image file is too large. Please try a screenshot or smaller photo."
                  : settings.language === "bn"
                  ? "সার্ভার এই মুহূর্তে ব্যস্ত আছে। আবার চেষ্টা করুন অথবা ম্যানুয়ালি ক্লাস যোগ করুন।"
                  : "Routine reader is temporarily busy. Please try again or enter classes manually.")
            );
            setScreen("add");
            return;
          }
          data = serverOutcome.data;
        }
      }

      clearTimers();

      const extracted = data.extracted as {
        documentType: string;
        institutionType?: string | null;
        layout?: string | null;
        perspective?: string | null;
        title?: string | null;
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
          startMinutes: number;
          endMinutes: number;
          timeMissing?: boolean;
          isBlocking?: boolean;
          blockingReasons?: string[];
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
        startMinutes: e.startMinutes,
        endMinutes: e.endMinutes,
        timeMissing: Boolean(e.timeMissing),
        isBlocking: Boolean(e.isBlocking),
        blockingReasons: Array.isArray(e.blockingReasons) ? e.blockingReasons : undefined,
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

      const isExamDoc =
        extracted.documentType === "exam_routine" ||
        extracted.documentType === "exam_schedule" ||
        extracted.documentType === "seat_plan";

      setPendingReview({
        title:
          extracted.title ||
          (isExamDoc
            ? extracted.documentType === "seat_plan"
              ? "Scanned Seat Plan"
              : "Scanned Exam Schedule"
            : "Scanned Class Routine"),
        type: isExamDoc ? "exam" : "weekly",
        documentType: extracted.documentType,
        institutionType: extracted.institutionType ?? null,
        layout: extracted.layout ?? null,
        perspective: extracted.perspective ?? null,
        sectionsDetected: sections,
        selectedSections: sections.length === 1 ? [sections[0]] : [],
        availableGroups: report.availableGroups,
        selectedGroups: [],
        workingDaysDetected: report.workingDaysDetected,
        batchesDetected,
        shiftsDetected,
        streamsDetected,
        selectedBatches: [],
        selectedShifts: [],
        selectedStreams: [],
        rollNumber: "",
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
        setOfflineQueue((prev) => [
          ...prev.slice(-3),
          {
            id: `q-${Date.now()}`,
            images: preparedImages,
            photoUrls,
            typeHint,
            keepPhoto,
            createdAt: Date.now(),
          },
        ]);
        setAnalysisError(
          settings.language === "bn"
            ? "আপনি অফলাইনে আছেন। রুটিনটি কিউয়ে রাখা হয়েছে — ইন্টারনেট এলে স্বয়ংক্রিয়ভাবে বিশ্লেষণ হবে।"
            : "You are offline. Your scan has been queued and will analyze automatically when internet returns."
        );
      } else {
        setAnalysisError(
          settings.language === "bn"
            ? "রুটিন পড়তে সময় বেশি লাগছে বা সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।"
            : "Routine analysis timed out or lost connection. Tap Try again or enter classes manually."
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
    if (!isUserSignedIn()) {
      showToast(
        settings.language === "bn"
          ? "রুটিন যোগ করার আগে সাইন ইন করুন"
          : "Please sign in first before adding a routine"
      );
      setScreen("add");
      return;
    }

    try {
      setAnalysisError(null);
      const processed = await Promise.all(files.slice(0, 4).map((f) => preprocessImageFile(f)));
      await runGeminiExtraction(
        processed.map((p) => ({ mimeType: p.mimeType, base64: p.base64 })),
        processed.map((p) => p.dataUrl),
        typeHint,
        keepPhoto
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.startsWith("IMAGE_TOO_SMALL:")) {
        const dims = msg.split(":")[1] ?? "";
        setAnalysisError(
          settings.language === "bn"
            ? `ছবিটি অনেক ছোট (${dims}px)। অনুগ্রহ করে অন্তত ৮০০px চওড়া পরিষ্কার ছবি বা স্ক্রিনশট দিন।`
            : `This image is too small (${dims}px). Please upload a clearer photo or full-resolution screenshot (at least 800px).`
        );
      } else {
        setAnalysisError(
          settings.language === "bn"
            ? "ছবিটি প্রসেস করা যায়নি। অনুগ্রহ করে JPG, PNG বা PDF ফাইল দিন।"
            : "Could not read that file. Please try another JPG, PNG, or PDF."
        );
      }
      setScreen("add");
    }
  };

  const handleStartManualRoutine = (typeHint: "auto" | RoutineType) => {
    if (!isUserSignedIn()) {
      showToast(
        settings.language === "bn"
          ? "রুটিন যোগ করার আগে সাইন ইন করুন"
          : "Please sign in first before adding a routine"
      );
      setScreen("add");
      return;
    }
    setAnalysisError(null);
    setPendingReview({
      title: typeHint === "exam" ? "My Exam Schedule" : "My Class Routine",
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
            ) : (
              <GoogleSignInButton
                variant="compact"
                session={googleSession}
                loading={googleAuthLoading}
                language={settings.language}
                onSignIn={handleGoogleSignIn}
                onSignOut={handleGoogleSignOut}
              />
            )}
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
            onSnooze={() => {
              setPopupEntry(null);
              showToast(`Snoozed ${settings.snoozeMinutes} min`);
            }}
            onSkipToday={() => {
              const dateIso = new Date().toISOString().slice(0, 10);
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
          onDismiss={() => setAlarmEntry(null)}
          onSnooze={() => {
            setAlarmEntry(null);
            showToast(`Snoozed ${settings.snoozeMinutes} min`);
          }}
          onSkipToday={() => {
            const dateIso = new Date().toISOString().slice(0, 10);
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
          onAnalyzeFiles={handleAnalyzeFiles}
          onStartManualRoutine={handleStartManualRoutine}
          analysisError={analysisError}
          onClearAnalysisError={() => setAnalysisError(null)}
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
                lastAnalysisImages.keepPhoto
              );
            } else {
              setScreen("add");
            }
          }}
          googleSession={googleSession}
          localUserSession={localUserSession}
          googleAuthLoading={googleAuthLoading}
          googleAuthError={googleAuthError}
          googleProjectId={getGoogleProjectId()}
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
          onOpenCrImport={() => {
            if (!isUserSignedIn()) {
              showToast(
                settings.language === "bn"
                  ? "রুটিন যোগ করার আগে সাইন ইন করুন"
                  : "Please sign in first before adding a routine"
              );
              setScreen("add");
              return;
            }
            setCrModal({ mode: "import" });
          }}
          onTriggerPopup={(entry) => setPopupEntry(entry)}
          onTriggerAlarm={(entry) => setAlarmEntry(entry)}
          offlineQueueCount={offlineQueue.length}
          onRetryOfflineQueue={() => {
            if (offlineQueue.length > 0) {
              const next = offlineQueue[0];
              setOfflineQueue((prev) => prev.slice(1));
              void runGeminiExtraction(next.images, next.photoUrls, next.typeHint, next.keepPhoto);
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
            setSettings(DEFAULT_SETTINGS);
            try {
              localStorage.removeItem(STORAGE_KEYS.routines);
              localStorage.removeItem(STORAGE_KEYS.entries);
              localStorage.removeItem(STORAGE_KEYS.skipped);
              localStorage.removeItem(STORAGE_KEYS.settings);
              localStorage.removeItem(OFFLINE_QUEUE_KEY);
            } catch {
              // Ignore storage cleanup failures
            }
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
        <CrShareModal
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
      )}
    </div>
  );
}
