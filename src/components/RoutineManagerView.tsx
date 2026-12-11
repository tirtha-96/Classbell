import React, { useState } from "react";
import { Plus, Share2, Trash2, Upload } from "lucide-react";
import type { ClassEntry, MobileScreen, Routine, UserSettings, WeekStartDay } from "../types/classbell";
import { formatDigits, STRINGS } from "../utils/i18n";
import {
  computeRoutineAnalysis,
  resolveEffectiveWeekStartDay,
} from "../utils/routineEngine";

const ROUTINE_COLOR_TAGS = ["#1D4ED8", "#059669", "#D97706", "#7C3AED", "#DC2626"];

export interface RoutineManagerViewProps {
  routines: Routine[];
  entries: ClassEntry[];
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onNavigate: (s: MobileScreen) => void;
  onToggleRoutineActive: (id: string) => void;
  onRenameRoutine: (id: string, title: string) => void;
  onChangeRoutineColor: (id: string, colorHex: string) => void;
  onDeleteRoutine: (id: string) => void;
  onOpenCrShare: (routine: Routine, entries: ClassEntry[]) => void;
  onOpenCrImport: () => void;
}

export const RoutineManagerView: React.FC<RoutineManagerViewProps> = ({
  routines,
  entries,
  settings,
  onUpdateSettings,
  onNavigate,
  onToggleRoutineActive,
  onRenameRoutine,
  onChangeRoutineColor,
  onDeleteRoutine,
  onOpenCrShare,
  onOpenCrImport,
}) => {
  const lang = settings.language;
  const bnDigits = settings.showBanglaDigits;
  const t = STRINGS[lang];

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const effectiveWeekStart: WeekStartDay = resolveEffectiveWeekStartDay(settings, routines);

  return (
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
                            {lang === "bn" ? "সংরক্ষণ" : "Save"}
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

                  <div className="flex items-center justify-between gap-2 pt-2">
                    <div className="flex items-center gap-1.5">
                      {ROUTINE_COLOR_TAGS.map((hex) => {
                        const selected = (r.colorTagHex || "#1D4ED8") === hex;
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => onChangeRoutineColor(r.id, hex)}
                            aria-label={`Color tag ${hex}`}
                            className={`w-6 h-6 rounded-full border-2 transition-transform ${
                              selected
                                ? "scale-110 border-slate-900 dark:border-white"
                                : "border-transparent opacity-70 hover:opacity-100"
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {r.selectedSections.length > 0
                        ? `${lang === "bn" ? "সেকশন:" : "Filter:"} ${r.selectedSections.join(", ")}`
                        : lang === "bn"
                        ? "সব সেকশন"
                        : "All sections"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenCrShare(r, rEntries)}
                      className="flex-1 min-h-[44px] py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                      {t.shareWithClassmates}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRoutine(r.id)}
                      className="min-h-[44px] min-w-[44px] p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 flex items-center justify-center"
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

        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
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

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {lang === "bn" ? "সপ্তাহ শুরু / Week starts on" : "Week starts on"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === "bn"
                  ? "পাক্ষিক (Week A/B) ল্যাবের হিসাবের জন্য — স্কুল/কলেজে শনিবার, বিশ্ববিদ্যালয়ে সাধারণত রবিবার"
                  : "Used for bi-weekly Week A/B lab parity (Saturday for school/college, Sunday for university)"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "SAT", label: lang === "bn" ? "শনিবার (Sat)" : "Saturday" },
                  { id: "SUN", label: lang === "bn" ? "রবিবার (Sun)" : "Sunday" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      weekStartDay: opt.id,
                      weekStartDayExplicit: true,
                    })
                  }
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold transition-colors ${
                    effectiveWeekStart === opt.id
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {lang === "bn" ? "পাক্ষিক ল্যাব (Week A শুরু)" : "Biweekly Week-A anchor"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === "bn"
                ? "সপ্তাহ-A যে সপ্তাহে শুরু হবে তার তারিখ দিন"
                : "Pick any date inside Week A for 0.75-credit / odd-even lab weeks"}
            </p>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={settings.biweeklyWeekAStartDate ?? ""}
                onChange={(e) =>
                  onUpdateSettings({ biweeklyWeekAStartDate: e.target.value || null })
                }
                className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              {settings.biweeklyWeekAStartDate && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ biweeklyWeekAStartDate: null })}
                  className="px-3 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  {lang === "bn" ? "মুছুন" : "Clear"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RoutineManagerView;
