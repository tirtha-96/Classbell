import { useEffect, useMemo, useState } from "react";
import { Home, Layers, Plus, Settings, ShieldCheck } from "lucide-react";
import { ClassBellWebViews } from "./components/ClassBellWebViews";
import { CrShareModal } from "./components/CrShareModal";
import {
  FullScreenClassAlert,
  HeadsUpNotificationCard,
} from "./components/NotificationAndAlertOverlay";
import {
  ASSETS,
  createBanglaSchoolSample,
  createExamSample,
  createUniversitySample,
} from "./data/samples";
import type {
  ClassEntry,
  DayCode,
  MobileScreen,
  PendingReviewState,
  Routine,
  RoutineType,
  UserSettings,
} from "./types/classbell";
import { STRINGS } from "./utils/i18n";
import {
  decodeCrRoutineInput,
  preprocessImageFile,
  urlToPreprocessedImage,
} from "./utils/routineEngine";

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
  reminderMode: "notification_alarm",
  clockAppFirstClassEnabled: false,
  snoozeMinutes: 5,
  vacationModeEnabled: false,
  vacationUntilDate: null,
  theme: "light",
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
  const [crModal, setCrModal] = useState<{
    mode: "share" | "import";
    routine?: Routine;
    entries?: ClassEntry[];
  } | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
  }, [settings.theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.routines, JSON.stringify(routines));
  }, [routines]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.entries, JSON.stringify(entries));
  }, [entries]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.skipped, JSON.stringify(skippedList));
  }, [skippedList]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  }, [settings]);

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

  const loadSampleRoutine = (idx: 0 | 1 | 2) => {
    const sample =
      idx === 0
        ? createUniversitySample()
        : idx === 1
        ? createBanglaSchoolSample()
        : createExamSample();
    setRoutines((prev) => [sample.routine, ...prev]);
    setEntries((prev) => [...sample.entries, ...prev]);
    setScreen("home");
    showToast(
      settings.language === "bn"
        ? `লোড হয়েছে: ${sample.routine.title}`
        : `Loaded: ${sample.routine.title}`
    );
  };

  const runGeminiExtraction = async (
    preparedImages: Array<{ mimeType: string; base64: string }>,
    photoUrls: string[],
    typeHint: "auto" | RoutineType,
    keepPhoto: boolean
  ) => {
    setLastAnalysisImages({ images: preparedImages, photoUrls, typeHint, keepPhoto });
    setScreen("analyzing");
    setAnalyzingStep(0);

    const stepTimer1 = window.setTimeout(() => setAnalyzingStep(1), 700);
    const stepTimer2 = window.setTimeout(() => setAnalyzingStep(2), 1600);

    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch("/api/analyze-routine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: preparedImages,
          routineTypeHint: typeHint,
          today,
          defaultDurationMinutes: 50,
        }),
      });

      window.clearTimeout(stepTimer1);
      window.clearTimeout(stepTimer2);

      const data = await res.json();
      if (!res.ok || data.fallbackRecommended) {
        setPendingReview({
          title: "Manual / Offline Routine",
          type: typeHint === "exam" ? "exam" : "weekly",
          sectionsDetected: [],
          selectedSections: [],
          warnings: [data.message || "AI service unavailable right now."],
          entries: [],
          photoUrls: keepPhoto ? photoUrls : [],
          isPhotoUnclear: true,
          usedFallbackNotice:
            data.message ||
            "Online AI extraction is currently unavailable. You can retry, enter classes manually, or load a sample routine.",
        });
        setScreen("photo_unclear");
        return;
      }

      const extracted = data.extracted as {
        documentType: string;
        title?: string | null;
        sectionsDetected?: string[];
        warnings?: string[];
      };
      const report = data.validationReport as {
        entries: Array<{
          kind: "class" | "lab" | "exam";
          dayOfWeek?: DayCode | null;
          date?: string | null;
          startMinutes: number;
          endMinutes: number;
          subjectName?: string | null;
          subjectCode?: string | null;
          teacher?: string | null;
          room?: string | null;
          building?: string | null;
          section?: string | null;
          confidence: number;
          needsReview: boolean;
          reviewReason?: string | null;
          sourceText?: string | null;
        }>;
        isPhotoUnclear: boolean;
      };

      const sections = extracted.sectionsDetected ?? [];
      const mappedEntries: ClassEntry[] = report.entries.map((e, idx) => ({
        id: `ai-${Date.now()}-${idx}`,
        routineId: "pending",
        kind: e.kind || "class",
        subjectName: e.subjectName || "Unnamed Class",
        subjectCode: e.subjectCode ?? null,
        teacher: e.teacher ?? null,
        room: e.room ?? null,
        building: e.building ?? null,
        section: e.section ?? null,
        dayOfWeek: e.dayOfWeek ?? null,
        date: e.date ?? null,
        startMinutes: e.startMinutes,
        endMinutes: e.endMinutes,
        colorSeed: idx % 6,
        enabled: true,
        needsReview: e.needsReview,
        reviewReason: e.reviewReason ?? null,
        confidence: e.confidence ?? 0.85,
        sourceText: e.sourceText ?? null,
      }));

      setPendingReview({
        title:
          extracted.title ||
          (extracted.documentType === "exam_schedule"
            ? "Scanned Exam Schedule"
            : "Scanned Class Routine"),
        type: extracted.documentType === "exam_schedule" ? "exam" : "weekly",
        sectionsDetected: sections,
        selectedSections: sections.length === 1 ? [sections[0]] : [],
        warnings: extracted.warnings ?? [],
        entries: mappedEntries,
        photoUrls: keepPhoto ? photoUrls : [],
        isPhotoUnclear: report.isPhotoUnclear,
        modelUsed: data.modelUsed,
      });

      setScreen(report.isPhotoUnclear ? "photo_unclear" : "review");
    } catch {
      window.clearTimeout(stepTimer1);
      window.clearTimeout(stepTimer2);
      setPendingReview({
        title: "Routine Review",
        type: typeHint === "exam" ? "exam" : "weekly",
        sectionsDetected: [],
        selectedSections: [],
        warnings: [],
        entries: [],
        photoUrls: keepPhoto ? photoUrls : [],
        isPhotoUnclear: true,
        usedFallbackNotice:
          "Could not reach the network. Add classes manually or import a classmate's CR routine offline.",
      });
      setScreen("photo_unclear");
    }
  };

  const handleAnalyzeFiles = async (
    files: File[],
    typeHint: "auto" | RoutineType,
    keepPhoto: boolean
  ) => {
    const processed = await Promise.all(files.slice(0, 4).map((f) => preprocessImageFile(f)));
    await runGeminiExtraction(
      processed.map((p) => ({ mimeType: p.mimeType, base64: p.base64 })),
      processed.map((p) => p.dataUrl),
      typeHint,
      keepPhoto
    );
  };

  const handleAnalyzeSamplePhoto = async (
    typeHint: "auto" | RoutineType,
    keepPhoto: boolean
  ) => {
    const processed = await urlToPreprocessedImage(ASSETS.samplePhoto);
    await runGeminiExtraction(
      [{ mimeType: processed.mimeType, base64: processed.base64 }],
      [processed.dataUrl],
      typeHint,
      keepPhoto
    );
  };

  const handleConfirmReview = () => {
    if (!pendingReview) return;
    const routineId = `routine-${Date.now().toString(36)}`;
    const filteredEntries = pendingReview.entries
      .filter((e) => {
        if (pendingReview.selectedSections.length === 0 || !e.section) return true;
        return pendingReview.selectedSections.includes(e.section);
      })
      .map((e) => ({ ...e, routineId }));

    const newRoutine: Routine = {
      id: routineId,
      title: pendingReview.title,
      type: pendingReview.type,
      createdAt: Date.now(),
      selectedSections: pendingReview.selectedSections,
      sectionsDetected: pendingReview.sectionsDetected,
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

          <div className="shrink-0">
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

      {/* Floating Heads-up Pop-Up Notification */}
      {popupEntry && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-40">
          <HeadsUpNotificationCard
            entry={popupEntry}
            leadMinutes={settings.leadTimeMinutes}
            language={settings.language}
            banglaDigits={settings.showBanglaDigits}
            snoozeMinutes={settings.snoozeMinutes}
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
          onLoadSample={loadSampleRoutine}
          onAnalyzeFiles={handleAnalyzeFiles}
          onAnalyzeSamplePhoto={handleAnalyzeSamplePhoto}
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
          onToggleRoutineActive={(id) =>
            setRoutines((prev) =>
              prev.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r))
            )
          }
          onRenameRoutine={(id, title) =>
            setRoutines((prev) => prev.map((r) => (r.id === id ? { ...r, title } : r)))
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
          onTriggerPopup={(entry) => setPopupEntry(entry)}
          onTriggerAlarm={(entry) => setAlarmEntry(entry)}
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
