import React, { useEffect, useState } from "react";
import { AlertCircle, Check, Download, Smartphone, Upload } from "lucide-react";
import { OEM_GUIDES } from "../data/samples";
import type { ClassEntry, OemBrand, Routine, UserSettings } from "../types/classbell";
import { formatDigits, STRINGS } from "../utils/i18n";
import {
  exportFullBackupJson,
  type getNextClassOccurrence,
} from "../utils/routineEngine";

export interface ReliabilityViewProps {
  inBrowser: boolean;
  routines: Routine[];
  entries: ClassEntry[];
  skippedKeys: Set<string>;
  settings: UserSettings;
  todayIso: string;
  nextClass: ReturnType<typeof getNextClassOccurrence>;
  checkingApk: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onDownloadApk: () => void;
  onTriggerPopup: (entry: ClassEntry) => void;
  onTriggerAlarm: (entry: ClassEntry) => void;
  onRestoreFullBackup: (rawJson: string) => boolean;
}

export const ReliabilityView: React.FC<ReliabilityViewProps> = ({
  inBrowser,
  routines,
  entries,
  skippedKeys,
  settings,
  todayIso,
  nextClass,
  checkingApk,
  onUpdateSettings,
  onDownloadApk,
  onTriggerPopup,
  onTriggerAlarm,
  onRestoreFullBackup,
}) => {
  const lang = settings.language;
  const bnDigits = settings.showBanglaDigits;
  const t = STRINGS[lang];

  const [testCountdown, setTestCountdown] = useState<number | null>(null);
  const [testResultPrompt, setTestResultPrompt] = useState(false);
  const [showDeepBrandFix, setShowDeepBrandFix] = useState(false);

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
      if (settings.alarmEnabled || settings.reminderMode === "notification_alarm") {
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
  }, [testCountdown, entries, settings.alarmEnabled, settings.reminderMode, onTriggerAlarm, onTriggerPopup]);

  const oemGuide = OEM_GUIDES[settings.selectedOem];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          {lang === "bn" ? "রিমাইন্ডার নির্ভরযোগ্য করুন" : "Make reminders reliable"}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {inBrowser
            ? lang === "bn"
              ? "ব্রাউজারে রিমাইন্ডার সীমাবদ্ধতা, টেস্ট অ্যালার্ট এবং ব্যাকআপ পরিচালনা করুন"
              : "Manage browser reminder limits, test alerts, and full schedule backups"
            : lang === "bn"
            ? "বাংলাদেশি ফোনে ব্যাকগ্রাউন্ড অ্যালার্ম চালু রাখতে নিচের ধাপগুলো যাচাই করুন"
            : "Ensure alarms fire on time across Xiaomi, Samsung, Oppo, Realme, Vivo, Infinix, Tecno, Walton & Symphony"}
        </p>
      </div>

      {inBrowser && (
        <div className="rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                {lang === "bn"
                  ? "ব্রাউজারে অ্যালার্ম কেবল পেজ/PWA খোলা থাকলেই কাজ করে"
                  : "Alarms in the browser only work while the page/PWA is open"}
              </p>
              <p className="text-xs text-amber-900/90 dark:text-amber-200 leading-relaxed">
                {lang === "bn"
                  ? "ওয়েব ব্রাউজার স্ক্রিন বন্ধ থাকলে বা ট্যাব বন্ধ করলে ব্যাকগ্রাউন্ড অ্যালার্ম বাজাতে পারে না। নির্ভরযোগ্য অ্যালার্মের জন্য Android অ্যাপ ব্যবহার করুন।"
                  : "Web browsers cannot ring alarms reliably when the tab is closed or the phone screen is locked. For reliable alarms, use the Android app."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDownloadApk}
            disabled={checkingApk}
            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-4 h-4" />
            {t.downloadApkBtn}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {[
            {
              key: "notifications" as const,
              androidOnly: false,
              title: inBrowser
                ? lang === "bn"
                  ? "ব্রাউজার নোটিফিকেশন অনুমতি"
                  : "Browser notification permission"
                : lang === "bn"
                ? "নোটিফিকেশন অনুমতি (Android 13+)"
                : "Notification permission (Android 13+)",
              desc: lang === "bn"
                ? "ক্লাসের পপ-আপ কার্ড দেখানোর জন্য"
                : "Required to show Room & Class pop-up alerts",
            },
            {
              key: "exactAlarms" as const,
              androidOnly: true,
              title: lang === "bn" ? "সঠিক সময়ে অ্যালার্ম অনুমতি" : "Exact alarm access",
              desc: lang === "bn" ? "Doze মোডেও ঠিক ১০ মিনিট আগে বাজার জন্য" : "Fires on time during Doze & standby",
            },
            {
              key: "fullScreenIntent" as const,
              androidOnly: true,
              title: lang === "bn" ? "লক-স্ক্রিন অ্যালার্ট অনুমতি (Android 14+)" : "Full-screen alert (Android 14+)",
              desc: lang === "bn" ? "ফোন লক থাকলেও স্ক্রিনে অ্যালার্ম দেখায়" : "Shows Class Alert over your lock screen",
            },
            {
              key: "batteryExcluded" as const,
              androidOnly: true,
              title: lang === "bn" ? "ব্যাটারি সেভার থেকে বাদ দিন" : "Exclude from battery optimization",
              desc: lang === "bn" ? "সিস্টেম যেন অ্যাপ বন্ধ না করে" : "Stops phone from killing background timers",
            },
            {
              key: "oemAutostart" as const,
              androidOnly: true,
              title: lang === "bn" ? "অটোস্টার্ট চালু রাখুন" : "Allow background autostart",
              desc: lang === "bn" ? "ফোন রিস্টার্টের পর অ্যালার্ম পুনরায় চালু হয়" : "Restores alarms automatically after device reboot",
            },
          ]
            .filter((item) => (!inBrowser ? true : !item.androidOnly))
            .map((item) => {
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
          {!inBrowser && (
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
          )}

          <div className="rounded-3xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 p-5 space-y-3">
            {nextClass && (
              <div className="p-3 rounded-2xl bg-white/80 dark:bg-slate-900/70 border border-blue-200/70 dark:border-blue-800 text-xs">
                <p className="text-slate-500 dark:text-slate-400">
                  {lang === "bn" ? "পরবর্তী নির্ধারিত রিমাইন্ডার" : "Next scheduled reminder"}
                </p>
                <p className="font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {nextClass.entry.subjectName} · {formatDigits(nextClass.leadMinutes, bnDigits)}{" "}
                  {lang === "bn" ? "মি. আগে" : "min before"}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setTestResultPrompt(false);
                setTestCountdown(10);
              }}
              className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
            >
              {testCountdown !== null
                ? lang === "bn"
                  ? `টেস্ট অ্যালার্ট আসছে (${formatDigits(testCountdown, bnDigits)} সে.)...`
                  : `Firing 10s test reminder in ${testCountdown}s...`
                : lang === "bn"
                ? "১০ সেকেন্ডে টেস্ট রিমাইন্ডার পাঠান"
                : "Send a 10-second test reminder"}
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
                {inBrowser
                  ? lang === "bn"
                    ? "ব্রাউজারের অডিও/নোটিফিকেশন অনুমতি চালু আছে কি না দেখুন এবং পেজটি খোলা রাখুন। ব্যাকগ্রাউন্ড অ্যালার্মের জন্য Android অ্যাপ ব্যবহার করুন।"
                    : "Check that browser sound/notification permissions are enabled and keep this tab open. Use the Android app for background alarms."
                  : lang === "bn"
                  ? oemGuide.deepFixBn
                  : oemGuide.deepFixEn}
              </p>
            )}
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "সম্পূর্ণ ব্যাকআপ ও পুনরুদ্ধার" : "Full backup & restore"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === "bn"
                ? "সব রুটিন, সেটিংস ও বাদ দেওয়া ক্লাস JSON ফাইলে সংরক্ষণ করুন"
                : "Export or restore all routines, settings, and skipped dates offline"}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const json = exportFullBackupJson(
                    routines,
                    entries,
                    Array.from(skippedKeys),
                    settings
                  );
                  const blob = new Blob([json], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `classbell-backup-${todayIso}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="min-h-[44px] px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                {lang === "bn" ? "ব্যাকআপ এক্সপোর্ট" : "Export backup"}
              </button>
              <label className="min-h-[44px] px-3 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    const text = await f.text();
                    onRestoreFullBackup(text);
                  }}
                />
                <Upload className="w-4 h-4" />
                {lang === "bn" ? "পুনরুদ্ধার" : "Restore file"}
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReliabilityView;
