import React, { useEffect, useRef, useState } from "react";
import { BellRing, ChevronDown, ChevronUp, Clock, DoorOpen, Lock, Volume2, X } from "lucide-react";
import type { AppLanguage, ClassEntry, LockScreenPrivacy } from "../types/classbell";
import { formatDigits, formatRange, SUBJECT_ACCENTS } from "../utils/i18n";
import { alarmTonePlayer, getDateIsoInTimeZone } from "../utils/routineEngine";

interface PopupNotificationProps {
  entry: ClassEntry;
  leadMinutes: number;
  language: AppLanguage;
  banglaDigits: boolean;
  snoozeMinutes: number;
  lockScreenPrivacy?: LockScreenPrivacy;
  timeZone?: string;
  onSnooze: () => void;
  onSkipToday: () => void;
  onOpenApp: () => void;
  onDismiss: () => void;
}

export const HeadsUpNotificationCard: React.FC<PopupNotificationProps> = ({
  entry,
  leadMinutes,
  language,
  banglaDigits,
  snoozeMinutes,
  lockScreenPrivacy = "show_all",
  timeZone,
  onSnooze,
  onSkipToday,
  onOpenApp,
  onDismiss,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [remainingSec, setRemainingSec] = useState(Math.max(1, leadMinutes * 60));

  useEffect(() => {
    setRemainingSec(Math.max(1, leadMinutes * 60));
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [entry.id, leadMinutes]);

  const accent = SUBJECT_ACCENTS[entry.colorSeed % SUBJECT_ACCENTS.length];
  const isExam = entry.kind === "exam";
  const todayIso = getDateIsoInTimeZone(new Date(), timeZone);
  const effectiveRoom =
    entry.todayOverrideDate === todayIso && entry.todayOverrideRoom
      ? entry.todayOverrideRoom
      : entry.room;
  const effectiveStart =
    entry.todayOverrideDate === todayIso && typeof entry.todayOverrideStartMinutes === "number"
      ? entry.todayOverrideStartMinutes
      : entry.startMinutes;
  const effectiveEnd =
    entry.todayOverrideDate === todayIso && typeof entry.todayOverrideEndMinutes === "number"
      ? entry.todayOverrideEndMinutes
      : entry.endMinutes;

  const roomText = effectiveRoom ? formatDigits(effectiveRoom, banglaDigits) : null;
  const timeText = formatRange(effectiveStart, effectiveEnd, language, banglaDigits);
  const minsLeft = Math.floor(remainingSec / 60);
  const secsLeft = remainingSec % 60;
  const liveCountdownText = formatDigits(
    `${String(minsLeft).padStart(2, "0")}:${String(secsLeft).padStart(2, "0")}`,
    banglaDigits
  );
  const startsInText =
    language === "bn"
      ? `${liveCountdownText} বাকি`
      : `Starts in ${liveCountdownText}`;

  const secondaryParts = [entry.teacher, entry.building, entry.section].filter(
    (v): v is string => Boolean(v && v.trim())
  );

  const isRedacted = lockScreenPrivacy !== "show_all";

  return (
    <div
      className={`w-full rounded-3xl border shadow-2xl overflow-hidden transition-all duration-200 ${
        isExam
          ? "bg-rose-50 dark:bg-rose-950/90 border-rose-300 dark:border-rose-700"
          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
      }`}
    >
      <div className={`h-1.5 w-full ${isExam ? "bg-rose-600" : accent.bg}`} />
      <div className="p-3.5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {language === "bn" ? "ক্লাসবেল" : "ClassBell"} · {language === "bn" ? "এখন" : "now"}
            </span>
            {isExam && (
              <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold tracking-wide">
                {language === "bn" ? "পরীক্ষা" : "EXAM"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="p-1 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle notification size"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isRedacted ? (
          <div className="flex items-center gap-2.5 py-2 text-xs text-slate-700 dark:text-slate-200">
            <Lock className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              {lockScreenPrivacy === "hide_on_lockscreen"
                ? language === "bn"
                  ? "লক স্ক্রিনে লুকানো (আনলক করলে বিস্তারিত দেখাবে)"
                  : "Hidden on lock screen (unlock to view room & subject)"
                : language === "bn"
                ? "আসন্ন ক্লাস রিমাইন্ডার · আনলক করুন"
                : "Upcoming class reminder · Unlock to reveal room"}
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              {roomText && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-2xl text-white text-sm font-bold shadow-sm ${
                    isExam ? "bg-rose-600" : "bg-slate-900 dark:bg-blue-600"
                  }`}
                >
                  <DoorOpen className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">{roomText}</span>
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold text-slate-900 dark:text-white leading-snug truncate">
                  {entry.subjectName}
                  {entry.subjectCode ? (
                    <span className="ml-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {entry.subjectCode}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                <Clock className={`w-3.5 h-3.5 ${isExam ? "text-rose-600" : "text-blue-600 dark:text-blue-400"}`} />
                {timeText}
              </span>
              <span
                className={`px-2 py-0.5 rounded-lg font-semibold tabular-nums ${
                  isExam
                    ? "bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200"
                    : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                }`}
              >
                {startsInText}
              </span>
            </div>
          </>
        )}

        {expanded && (
          <>
            {!isRedacted && secondaryParts.length > 0 && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                {secondaryParts.join(" · ")}
              </p>
            )}
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={onSnooze}
                className="flex-1 py-1.5 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                {language === "bn"
                  ? `স্নুজ ${formatDigits(snoozeMinutes, banglaDigits)} মি.`
                  : `Snooze ${formatDigits(snoozeMinutes, banglaDigits)}m`}
              </button>
              <button
                type="button"
                onClick={onSkipToday}
                className="flex-1 py-1.5 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                {language === "bn" ? "আজ বাদ" : "Skip today"}
              </button>
              <button
                type="button"
                onClick={onOpenApp}
                className={`py-1.5 px-3 rounded-xl text-white text-xs font-semibold transition-colors whitespace-nowrap ${
                  isExam ? "bg-rose-600 hover:bg-rose-700" : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {language === "bn" ? "খুলুন" : "Open"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface FullScreenAlertProps {
  entry: ClassEntry;
  language: AppLanguage;
  banglaDigits: boolean;
  snoozeMinutes: number;
  autoStopSeconds?: number;
  ringtoneId?: string;
  volumePercent?: number;
  gradualVolume?: boolean;
  onDismiss: () => void;
  onSnooze: () => void;
  onSkipToday: () => void;
}

export const FullScreenClassAlert: React.FC<FullScreenAlertProps> = ({
  entry,
  language,
  banglaDigits,
  snoozeMinutes,
  autoStopSeconds = 60,
  ringtoneId = "builtin:morning_bell",
  volumePercent = 85,
  gradualVolume = true,
  onDismiss,
  onSnooze,
  onSkipToday,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(autoStopSeconds);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const isExam = entry.kind === "exam";

  useEffect(() => {
    setSecondsLeft(autoStopSeconds);
    alarmTonePlayer.start({
      toneId: ringtoneId,
      volume: Math.max(0.1, Math.min(1, volumePercent / 100)),
      gradual: gradualVolume,
    });
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => {
      window.clearInterval(interval);
      alarmTonePlayer.stop();
    };
  }, [entry.id, autoStopSeconds, ringtoneId, volumePercent, gradualVolume]);

  useEffect(() => {
    if (secondsLeft === 0) {
      alarmTonePlayer.stop();
      onDismissRef.current();
    }
  }, [secondsLeft]);

  const roomText = entry.room ? formatDigits(entry.room, banglaDigits) : null;
  const timeText = formatRange(entry.startMinutes, entry.endMinutes, language, banglaDigits);

  return (
    <div
      className={`fixed inset-0 z-50 backdrop-blur-md text-white flex flex-col justify-between p-6 ${
        isExam ? "bg-rose-950/95" : "bg-slate-950/95"
      }`}
    >
      <div className="max-w-md w-full mx-auto flex items-center justify-between text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Volume2 className={`w-4 h-4 ${isExam ? "text-rose-400" : "text-blue-400"}`} />
          {language === "bn" ? "অ্যালার্ম স্ট্রিম সক্রিয়" : "Alarm sound active"}
        </span>
        <span className="tabular-nums">
          {language === "bn"
            ? `${formatDigits(secondsLeft, banglaDigits)} সে. পর বন্ধ হবে`
            : `Auto-stop in ${formatDigits(secondsLeft, banglaDigits)}s`}
        </span>
      </div>

      <div className="max-w-md w-full mx-auto flex flex-col items-center text-center space-y-5 my-auto">
        <div
          className={`w-16 h-16 rounded-3xl border flex items-center justify-center ${
            isExam
              ? "bg-rose-600/20 border-rose-500/40"
              : "bg-blue-600/20 border-blue-500/40"
          }`}
        >
          <BellRing className={`w-8 h-8 ${isExam ? "text-rose-400" : "text-blue-400"}`} />
        </div>

        {roomText && (
          <div
            className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-3xl text-white shadow-lg ${
              isExam ? "bg-rose-600 shadow-rose-600/30" : "bg-blue-600 shadow-blue-600/30"
            }`}
          >
            <DoorOpen className="w-6 h-6" />
            <span className="text-2xl font-extrabold tracking-tight tabular-nums">{roomText}</span>
          </div>
        )}

        <div className="space-y-1.5">
          {isExam && (
            <span className="inline-block px-3 py-1 rounded-lg bg-rose-600 text-xs font-bold mb-1">
              {language === "bn" ? "পরীক্ষার অ্যালার্ট" : "EXAM ALERT"}
            </span>
          )}
          <h2 className="text-2xl font-bold leading-tight text-balance">{entry.subjectName}</h2>
          {entry.subjectCode && <p className="text-sm text-slate-400">{entry.subjectCode}</p>}
        </div>

        <div
          className={`px-4 py-2 rounded-2xl bg-slate-900 border border-slate-800 font-semibold text-base tabular-nums ${
            isExam ? "text-rose-200" : "text-blue-300"
          }`}
        >
          {timeText}
        </div>

        {(entry.teacher || entry.building) && (
          <p className="text-xs text-slate-400">
            {[entry.teacher, entry.building, entry.section].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      <div className="max-w-md w-full mx-auto space-y-3">
        <button
          type="button"
          onClick={() => {
            alarmTonePlayer.stop();
            onDismiss();
          }}
          className={`w-full h-14 rounded-3xl text-white font-bold text-base transition-colors ${
            isExam ? "bg-rose-600 hover:bg-rose-500" : "bg-blue-600 hover:bg-blue-500"
          }`}
        >
          {language === "bn" ? "অ্যালার্ম বন্ধ করুন" : "Dismiss"}
        </button>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              alarmTonePlayer.stop();
              onSnooze();
            }}
            className="h-12 rounded-3xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-100 font-semibold text-sm transition-colors"
          >
            {language === "bn"
              ? `স্নুজ (${formatDigits(snoozeMinutes, banglaDigits)} মি.)`
              : `Snooze (${formatDigits(snoozeMinutes, banglaDigits)} min)`}
          </button>
          <button
            type="button"
            onClick={() => {
              alarmTonePlayer.stop();
              onSkipToday();
            }}
            className="h-12 rounded-3xl bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-100 font-semibold text-sm transition-colors"
          >
            {language === "bn" ? "আজ বাদ দিন" : "Skip today"}
          </button>
        </div>
      </div>
    </div>
  );
};
