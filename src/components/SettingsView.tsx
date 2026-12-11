import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  Lock,
  Moon,
  Play,
  Square,
  Sun,
  Trash2,
} from "lucide-react";
import { GoogleSignInButton } from "./GoogleSignInButton";
import type { GoogleAuthSession } from "../services/googleAuth";
import type {
  AlarmScope,
  LockScreenPrivacy,
  Routine,
  UserSettings,
  WeekStartDay,
} from "../types/classbell";
import { maskApiKeyLast4 } from "../utils/byokKeyDb";
import { formatDigits, STRINGS } from "../utils/i18n";
import {
  alarmTonePlayer,
  BUILTIN_RINGTONES,
  resolveEffectiveWeekStartDay,
  type computeRoutineAnalysis,
} from "../utils/routineEngine";

export interface SettingsViewProps {
  inBrowser: boolean;
  routines: Routine[];
  settings: UserSettings;
  activeAnalysis: ReturnType<typeof computeRoutineAnalysis>;
  checkingApk: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onDownloadApk: () => void;
  onOpenPrivacy: () => void;
  userGeminiKey: string | null;
  onSaveUserGeminiKey: (apiKey: string) => Promise<void>;
  onTestUserGeminiKey: (
    apiKey: string
  ) => Promise<
    { ok: true; modelCount: number } | { ok: false; code: string; status: number; message: string }
  >;
  onDeleteUserGeminiKey: () => Promise<void>;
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

export const SettingsView: React.FC<SettingsViewProps> = ({
  inBrowser,
  routines,
  settings,
  activeAnalysis,
  checkingApk,
  onUpdateSettings,
  onDownloadApk,
  onOpenPrivacy,
  userGeminiKey,
  onSaveUserGeminiKey,
  onTestUserGeminiKey,
  onDeleteUserGeminiKey,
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

  const [showCoursePicker, setShowCoursePicker] = useState(false);
  const [previewToneId, setPreviewToneId] = useState<string | null>(null);
  const [localName, setLocalName] = useState("");
  const [localEmail, setLocalEmail] = useState("");
  const [byokInput, setByokInput] = useState("");
  const [byokTesting, setByokTesting] = useState(false);
  const [byokStatus, setByokStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const effectiveWeekStart: WeekStartDay = resolveEffectiveWeekStartDay(settings, routines);

  return (
    <>
      <div className="max-w-2xl mx-auto space-y-5">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t.tabs.settings}</h1>

        {localUserSession && !googleSession ? (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-blue-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                {localUserSession.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {localUserSession.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {localUserSession.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoogleSignOut}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {lang === "bn" ? "সাইন আউট" : "Sign out"}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {googleOAuthConfigured && (
              <>
                <GoogleSignInButton
                  session={googleSession}
                  loading={googleAuthLoading}
                  language={lang}
                  variant="card"
                  onSignIn={onGoogleSignIn}
                  onSignOut={onGoogleSignOut}
                />
                {googleAuthError && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
                            {lang === "bn" ? "ঐচ্ছিক Google সাইন ইন" : "Optional Google Sign-In"}
                          </p>
                          <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                            {googleAuthError}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onDismissGoogleAuthError}
                        className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline shrink-0"
                      >
                        {lang === "bn" ? "বন্ধ" : "Dismiss"}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {!googleSession && (
              <details
                open={!googleOAuthConfigured}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4"
              >
                <summary className="text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  {lang === "bn"
                    ? "ঐচ্ছিক: প্রোফাইল নাম ও ইমেইল সেট করুন (সাইন ইন বাধ্যতামূলক নয়)"
                    : "Optional: Set a local student profile name (sign-in is never required)"}
                </summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (localName.trim() && localEmail.trim()) {
                      onLocalSignIn(localName, localEmail);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3"
                >
                  <input
                    type="text"
                    required
                    value={localName}
                    onChange={(e) => setLocalName(e.target.value)}
                    placeholder={lang === "bn" ? "আপনার নাম" : "Full name"}
                    className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
                  />
                  <input
                    type="email"
                    required
                    value={localEmail}
                    onChange={(e) => setLocalEmail(e.target.value)}
                    placeholder={lang === "bn" ? "ইমেইল" : "Email address"}
                    className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
                  >
                    {lang === "bn" ? "সংরক্ষণ" : "Save profile"}
                  </button>
                </form>
              </details>
            )}
          </div>
        )}

        {/* Alarm & Ringtone Chooser Card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "অ্যালার্ম চালু (ক্লাস ও পরীক্ষা)" : "Alarm (Class & Exam)"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === "bn"
                  ? "নোটিফিকেশনের পাশাপাশি রিং ও লক-স্ক্রিন অ্যালার্ট"
                  : "Rings with chosen tone, fade-in & lock-screen alert"}
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.alarmEnabled}
              onChange={(e) =>
                onUpdateSettings({
                  alarmEnabled: e.target.checked,
                  reminderMode: e.target.checked ? "notification_alarm" : "notification",
                })
              }
              className="w-5 h-5 accent-blue-600"
            />
          </div>

          {inBrowser && (
            <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-2">
              {lang === "bn"
                ? "ব্রাউজারে অ্যালার্ম কেবল পেজ/PWA খোলা থাকলেই বাজবে। স্ক্রিন বন্ধ থাকলে নির্ভরযোগ্য অ্যালার্মের জন্য Android অ্যাপ ব্যবহার করুন।"
                : "Browser alarms only fire while this tab or PWA remains open. Use the Android app for screen-off and background alarms."}
            </p>
          )}

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {lang === "bn" ? "কোন ক্লাসে অ্যালার্ম বাজবে" : "Alarm scope"}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: "all_classes", label: lang === "bn" ? "সব ক্লাস" : "All classes" },
                  { id: "first_class_only", label: lang === "bn" ? "প্রথম ক্লাস" : "First class" },
                  { id: "selected_courses", label: lang === "bn" ? "নির্বাচিত কোর্স" : "Courses" },
                  { id: "exams_only", label: lang === "bn" ? "শুধু পরীক্ষা" : "Exams only" },
                ] as Array<{ id: AlarmScope; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ alarmScope: opt.id });
                    if (opt.id === "selected_courses") setShowCoursePicker(true);
                  }}
                  className={`min-h-[40px] px-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    settings.alarmScope === opt.id
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {settings.alarmScope === "selected_courses" && (
              <button
                type="button"
                onClick={() => setShowCoursePicker(true)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400"
              >
                {lang === "bn"
                  ? `কোর্স বাছাই (${formatDigits(settings.selectedAlarmCourseKeys.length, bnDigits)}টি)`
                  : `Select courses (${settings.selectedAlarmCourseKeys.length} chosen)`}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="text-[11px] font-semibold text-slate-500">
                {lang === "bn" ? "নোটিফিকেশন আগে" : "Notif lead time"}
              </label>
              <select
                value={settings.leadTimeMinutes}
                onChange={(e) => onUpdateSettings({ leadTimeMinutes: Number(e.target.value) })}
                className="mt-1 w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-semibold"
              >
                {[5, 10, 15, 30].map((m) => (
                  <option key={m} value={m}>
                    {formatDigits(m, bnDigits)} {lang === "bn" ? "মি." : "min"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">
                {lang === "bn" ? "অ্যালার্ম আগে" : "Alarm lead time"}
              </label>
              <select
                value={settings.alarmLeadTimeMinutes}
                onChange={(e) =>
                  onUpdateSettings({ alarmLeadTimeMinutes: Number(e.target.value) })
                }
                className="mt-1 w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-semibold"
              >
                {[5, 10, 15, 30].map((m) => (
                  <option key={m} value={m}>
                    {formatDigits(m, bnDigits)} {lang === "bn" ? "মি." : "min"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">
                {lang === "bn" ? "প্রস্তুতি/যাতায়াত" : "Prep / travel"}
              </label>
              <select
                value={settings.prepTravelMinutes}
                onChange={(e) => onUpdateSettings({ prepTravelMinutes: Number(e.target.value) })}
                className="mt-1 w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-semibold"
              >
                {[0, 15, 30, 45].map((m) => (
                  <option key={m} value={m}>
                    {m === 0
                      ? `${formatDigits(0, bnDigits)} ${lang === "bn" ? "মি." : "min"}`
                      : `+${formatDigits(m, bnDigits)} ${lang === "bn" ? "মি." : "min"}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {lang === "bn" ? "ধীরে শব্দ বাড়বে" : "Gradual fade-in"}
              </span>
              <input
                type="checkbox"
                checked={settings.alarmGradualVolume}
                onChange={(e) => onUpdateSettings({ alarmGradualVolume: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {lang === "bn" ? "অটো-স্টপ সময়" : "Auto-stop"}
              </span>
              <select
                value={settings.alarmAutoStopSeconds}
                onChange={(e) =>
                  onUpdateSettings({ alarmAutoStopSeconds: Number(e.target.value) })
                }
                className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-semibold"
              >
                {[30, 60, 120].map((s) => (
                  <option key={s} value={s}>
                    {s}s
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{lang === "bn" ? "অ্যালার্ম ভলিউম" : "Alarm volume"}</span>
              <span className="tabular-nums">{formatDigits(settings.alarmVolumePercent, bnDigits)}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={settings.alarmVolumePercent}
              onChange={(e) => onUpdateSettings({ alarmVolumePercent: Number(e.target.value) })}
              className="w-full accent-blue-600"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {lang === "bn" ? "ক্লাস ও পরীক্ষার রিংটোন" : "Ringtone chooser (Class & Exam)"}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-500">
                  {lang === "bn" ? "ক্লাসের সুর" : "Class tone"}
                </label>
                <div className="flex items-center gap-1.5 mt-1">
                  <select
                    value={settings.classRingtoneId}
                    onChange={(e) => onUpdateSettings({ classRingtoneId: e.target.value })}
                    className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-semibold"
                  >
                    {BUILTIN_RINGTONES.map((tone) => (
                      <option key={tone.id} value={tone.id}>
                        {lang === "bn" ? tone.labelBn : tone.labelEn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (previewToneId === settings.classRingtoneId) {
                        alarmTonePlayer.stop();
                        setPreviewToneId(null);
                      } else {
                        alarmTonePlayer.start({
                          toneId: settings.classRingtoneId,
                          volume: settings.alarmVolumePercent / 100,
                          gradual: false,
                          singlePreview: true,
                        });
                        setPreviewToneId(settings.classRingtoneId);
                      }
                    }}
                    aria-label="Preview class ringtone"
                    className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"
                  >
                    {previewToneId === settings.classRingtoneId ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-slate-500">
                  {lang === "bn" ? "পরীক্ষার সুর" : "Exam tone"}
                </label>
                <div className="flex items-center gap-1.5 mt-1">
                  <select
                    value={settings.examRingtoneId}
                    onChange={(e) => onUpdateSettings({ examRingtoneId: e.target.value })}
                    className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-semibold"
                  >
                    {BUILTIN_RINGTONES.map((tone) => (
                      <option key={tone.id} value={tone.id}>
                        {lang === "bn" ? tone.labelBn : tone.labelEn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (previewToneId === settings.examRingtoneId) {
                        alarmTonePlayer.stop();
                        setPreviewToneId(null);
                      } else {
                        alarmTonePlayer.start({
                          toneId: settings.examRingtoneId,
                          volume: settings.alarmVolumePercent / 100,
                          gradual: false,
                          singlePreview: true,
                        });
                        setPreviewToneId(settings.examRingtoneId);
                      }
                    }}
                    aria-label="Preview exam ringtone"
                    className="h-10 w-10 rounded-xl bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0"
                  >
                    {previewToneId === settings.examRingtoneId ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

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
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "সপ্তাহ শুরু / Week starts on" : "Week starts on"}
              </p>
              <p className="text-xs text-slate-500">
                {lang === "bn"
                  ? "পাক্ষিক ল্যাবের Week A/B গণনার জন্য"
                  : "Used for bi-weekly Week A/B lab parity"}
              </p>
            </div>
            <select
              value={effectiveWeekStart}
              onChange={(e) =>
                onUpdateSettings({
                  weekStartDay: e.target.value as WeekStartDay,
                  weekStartDayExplicit: true,
                })
              }
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
            >
              <option value="SAT">{lang === "bn" ? "শনিবার (Saturday)" : "Saturday"}</option>
              <option value="SUN">{lang === "bn" ? "রবিবার (Sunday)" : "Sunday"}</option>
            </select>
          </div>

          <div className="p-4 flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "লক-স্ক্রিন গোপনীয়তা" : "Lock-screen privacy"}
            </span>
            <select
              value={settings.lockScreenPrivacy}
              onChange={(e) =>
                onUpdateSettings({ lockScreenPrivacy: e.target.value as LockScreenPrivacy })
              }
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
            >
              <option value="show_all">
                {lang === "bn" ? "সব তথ্য দেখান" : "Show room & course"}
              </option>
              <option value="hide_details">
                {lang === "bn" ? "লক-স্ক্রিনে তথ্য লুকান" : "Hide details on lock screen"}
              </option>
              <option value="hide_on_lockscreen">
                {lang === "bn" ? "লক-স্ক্রিনে দেখাবেন না" : "Hide from lock screen"}
              </option>
            </select>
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
                {lang === "bn" ? "পরীক্ষার আগের রাত ৮টায় অ্যালার্ট" : "Exam night-before reminder (8 PM)"}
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
            onClick={onDownloadApk}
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
            onClick={onOpenPrivacy}
            className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-600" />
              {lang === "bn" ? "গোপনীয়তা নীতি ও ডেটা মুছুন" : "Privacy Policy & Data Controls"}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        {/* Optional BYOK Gemini API key card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white">{t.byok.title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {t.byok.warning}
              </p>
            </div>
            <a
              href="https://aistudio.google.com"
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-900/60"
            >
              {t.byok.openAiStudioBtn}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {userGeminiKey && (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {t.byok.savedLabel}
                </p>
                <p className="font-mono text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                  {maskApiKeyLast4(userGeminiKey)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={byokTesting}
                  onClick={async () => {
                    setByokTesting(true);
                    setByokStatus(null);
                    try {
                      const res = await onTestUserGeminiKey(userGeminiKey);
                      setByokStatus(
                        res.ok
                          ? {
                              ok: true,
                              text:
                                lang === "bn"
                                  ? `Key কাজ করছে (${formatDigits(res.modelCount, bnDigits)}টি মডেল যাচাই হয়েছে)।`
                                  : `Key works (${formatDigits(res.modelCount, bnDigits)} models verified).`,
                            }
                          : {
                              ok: false,
                              text:
                                res.code === "QUOTA_EXHAUSTED"
                                  ? t.scanErrors.QUOTA_EXHAUSTED
                                  : res.code === "AI_UNAVAILABLE"
                                  ? t.scanErrors.AI_UNAVAILABLE
                                  : t.scanErrors.INVALID_USER_KEY,
                            }
                      );
                    } catch {
                      setByokStatus({
                        ok: false,
                        text: t.scanErrors.AI_UNAVAILABLE,
                      });
                    } finally {
                      setByokTesting(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold"
                >
                  {t.byok.testBtn}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onDeleteUserGeminiKey();
                      setByokStatus(null);
                    } catch {
                      setByokStatus({
                        ok: false,
                        text:
                          lang === "bn"
                            ? "Key মুছতে সমস্যা হয়েছে। আবার চেষ্টা করুন।"
                            : "Could not delete key. Please try again.",
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.byok.deleteBtn}
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={byokInput}
              onChange={(e) => {
                setByokInput(e.target.value);
                setByokStatus(null);
              }}
              placeholder={t.byok.inputPlaceholder}
              className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
            />
            <div className="flex items-center gap-2">
              {!userGeminiKey && (
                <button
                  type="button"
                  disabled={byokTesting || !byokInput.trim()}
                  onClick={async () => {
                    setByokTesting(true);
                    setByokStatus(null);
                    try {
                      const res = await onTestUserGeminiKey(byokInput.trim());
                      setByokStatus(
                        res.ok
                          ? {
                              ok: true,
                              text:
                                lang === "bn"
                                  ? `Key কাজ করছে (${formatDigits(res.modelCount, bnDigits)}টি মডেল যাচাই হয়েছে)।`
                                  : `Key works (${formatDigits(res.modelCount, bnDigits)} models verified).`,
                            }
                          : {
                              ok: false,
                              text:
                                res.code === "QUOTA_EXHAUSTED"
                                  ? t.scanErrors.QUOTA_EXHAUSTED
                                  : res.code === "AI_UNAVAILABLE"
                                  ? t.scanErrors.AI_UNAVAILABLE
                                  : t.scanErrors.INVALID_USER_KEY,
                            }
                      );
                    } catch {
                      setByokStatus({
                        ok: false,
                        text: t.scanErrors.AI_UNAVAILABLE,
                      });
                    } finally {
                      setByokTesting(false);
                    }
                  }}
                  className="h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 disabled:opacity-50 text-xs font-bold"
                >
                  {t.byok.testBtn}
                </button>
              )}
              <button
                type="button"
                disabled={!byokInput.trim()}
                onClick={async () => {
                  const clean = byokInput.trim();
                  if (!clean) return;
                  try {
                    await onSaveUserGeminiKey(clean);
                    setByokInput("");
                    setByokStatus(null);
                  } catch {
                    setByokStatus({
                      ok: false,
                      text:
                        lang === "bn"
                          ? "ডিভাইস স্টোরেজে key সেভ করা যায়নি।"
                          : "Could not save key to device storage.",
                    });
                  }
                }}
                className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {t.byok.saveBtn}
              </button>
            </div>
          </div>

          {byokStatus && (
            <div
              className={`p-3 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
                byokStatus.ok
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800"
                  : "bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800"
              }`}
            >
              {byokStatus.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{byokStatus.text}</span>
            </div>
          )}

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {t.byok.guideTitle}
            </p>
            <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-400">
              {t.byok.guideSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Selected Courses Picker for Alarm */}
      {showCoursePicker && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[80vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "অ্যালার্মের কোর্স নির্বাচন" : "Select courses for alarm"}
            </h3>
            <div className="overflow-y-auto space-y-2 flex-1">
              {activeAnalysis.courses.map((c) => {
                const key = (c.courseCode || c.courseTitle).trim().toLowerCase();
                const selected = settings.selectedAlarmCourseKeys.includes(key);
                return (
                  <label
                    key={c.key}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...new Set([...settings.selectedAlarmCourseKeys, key])]
                          : settings.selectedAlarmCourseKeys.filter((k) => k !== key);
                        onUpdateSettings({ selectedAlarmCourseKeys: next });
                      }}
                      className="w-4 h-4 accent-blue-600"
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {c.courseCode ? `${c.courseCode} · ` : ""}
                      {c.courseTitle}
                    </span>
                  </label>
                );
              })}
              {activeAnalysis.courses.length === 0 && (
                <p className="text-xs text-slate-500">
                  {lang === "bn" ? "কোনো সক্রিয় কোর্স নেই" : "Add an active routine first"}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowCoursePicker(false)}
              className="h-11 rounded-2xl bg-blue-600 text-white text-xs font-bold"
            >
              {lang === "bn" ? "সম্পন্ন" : "Done"}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default SettingsView;
