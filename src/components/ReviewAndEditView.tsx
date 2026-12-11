import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  HelpCircle,
  Image as ImageIcon,
  Plus,
  Share2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  AppLanguage,
  ClassEntry,
  DayCode,
  EntryKind,
  FieldDisagreement,
  PendingReviewState,
  Routine,
} from "../types/classbell";
import {
  DAY_LABELS,
  DAYS_ORDER,
  formatDigits,
  formatRange,
  normalizeBanglaDigits,
  STRINGS,
} from "../utils/i18n";
import {
  computeRoutineAnalysis,
  getDateIsoInTimeZone,
  getDatePartsInTimeZone,
  jsDayToDayCode,
  matchesSectionAndGroup,
} from "../utils/routineEngine";

interface ReviewViewProps {
  review: PendingReviewState;
  language: AppLanguage;
  banglaDigits: boolean;
  timeZone?: string;
  onUpdateReview: (next: PendingReviewState) => void;
  onConfirmSave: () => void;
  onCancel: () => void;
  onOpenCrShare: (routine: Routine, entries: ClassEntry[]) => void;
}

function parse12hToMinutes(timeStr: string): number | null {
  const normalized = normalizeBanglaDigits(timeStr).trim();
  const m = normalized.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  const mins = Number(m[2]);
  const p = m[3]?.toUpperCase();
  if (p === "PM" && h < 12) h += 12;
  if (p === "AM" && h === 12) h = 0;
  return h * 60 + mins;
}

function minutesToHhmm24(mins: number): string {
  const h = Math.floor(Math.max(0, mins) / 60) % 24;
  const m = Math.max(0, mins) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function buildSanitizedEvalExpectedJson(review: PendingReviewState, entries: ClassEntry[]): string {
  const payload = {
    schemaVersion: 1,
    institutionType: review.institutionType ?? review.scanHints?.institutionType ?? "other",
    documentType: review.documentType ?? (review.type === "exam" ? "exam_routine" : "weekly_class_routine"),
    routineTypeHint: review.type,
    ...(review.scanHints ? { scanHints: review.scanHints } : {}),
    ...(review.ramadanDateRange ? { ramadanDateRange: review.ramadanDateRange } : {}),
    entries: entries.map((e) => ({
      kind: e.kind,
      dayOfWeek: e.dayOfWeek ?? null,
      date: e.date ?? null,
      startTime: e.timeMissing ? null : minutesToHhmm24(e.startMinutes),
      endTime: e.timeMissing ? null : minutesToHhmm24(e.endMinutes),
      subjectName: e.subjectName || null,
      subjectCode: e.subjectCode || null,
      room: e.room || null,
      section: e.section || null,
      groupTag: e.groupTag || null,
      shift: e.shift || null,
      stream: e.stream || null,
      // Explicitly omit student names, roll numbers, and seatInfo for privacy
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export const ReviewGridScreen: React.FC<ReviewViewProps> = ({
  review,
  language,
  banglaDigits,
  timeZone,
  onUpdateReview,
  onConfirmSave,
  onCancel,
  onOpenCrShare,
}) => {
  const t = STRINGS[language];
  const [showPhoto, setShowPhoto] = useState(false);
  const [activePhotoPage, setActivePhotoPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [editingEntry, setEditingEntry] = useState<ClassEntry | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [showAmberConfirm, setShowAmberConfirm] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showCertainGroup, setShowCertainGroup] = useState(false);
  const [certainConfirmed, setCertainConfirmed] = useState(false);
  const [showPreview7Days, setShowPreview7Days] = useState(false);

  const visibleEntries = review.entries.filter((e) =>
    matchesSectionAndGroup(e, review.selectedSections, review.selectedGroups, {
      selectedBatches: review.selectedBatches,
      selectedShifts: review.selectedShifts,
      selectedStreams: review.selectedStreams,
      rollNumber: review.rollNumber,
    })
  );

  const blockingEntries = visibleEntries.filter((e) => e.isBlocking || e.timeMissing);
  const needsCheckEntries = visibleEntries.filter(
    (e) => !e.isBlocking && !e.timeMissing && (e.needsReview || e.needsConfirmation || (e.fieldDisagreements?.length ?? 0) > 0)
  );
  const certainEntries = visibleEntries.filter(
    (e) => !e.isBlocking && !e.timeMissing && !e.needsReview && !e.needsConfirmation && !(e.fieldDisagreements?.length)
  );

  const analysis = computeRoutineAnalysis(visibleEntries);

  const availableGroupsForSelected = (() => {
    const map = review.availableGroups ?? {};
    const targetSections =
      review.selectedSections.length > 0
        ? review.selectedSections
        : Object.keys(map);
    const out = new Set<string>();
    for (const sec of targetSections) {
      for (const g of map[sec] ?? []) {
        if (!/[/,&+]/.test(g)) out.add(g);
      }
    }
    return Array.from(out).sort();
  })();

  const perDayCounts = useMemo(() => {
    const map = new Map<DayCode, number>();
    for (const d of DAYS_ORDER) map.set(d, 0);
    for (const e of visibleEntries) {
      if (e.dayOfWeek) map.set(e.dayOfWeek, (map.get(e.dayOfWeek) ?? 0) + 1);
    }
    return DAYS_ORDER.filter((d) => (map.get(d) ?? 0) > 0).map((d) => ({
      day: d,
      count: map.get(d) ?? 0,
    }));
  }, [visibleEntries]);

  const preview7Days = useMemo(() => {
    const items: Array<{ dateIso: string; dayCode: DayCode; entry: ClassEntry }> = [];
    const nowParts = getDatePartsInTimeZone(new Date(), timeZone);
    for (let offset = 0; offset < 7; offset++) {
      const cal = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + offset));
      const cy = cal.getUTCFullYear();
      const cm = cal.getUTCMonth() + 1;
      const cd = cal.getUTCDate();
      const dateIso = `${String(cy).padStart(4, "0")}-${String(cm).padStart(2, "0")}-${String(cd).padStart(2, "0")}`;
      const dayCode = jsDayToDayCode(cal.getUTCDay());
      const matches = visibleEntries
        .filter((e) =>
          e.enabled &&
          !e.isBlocking &&
          !e.timeMissing &&
          (e.kind === "exam" && e.date ? e.date === dateIso : e.dayOfWeek === dayCode)
        )
        .sort((a, b) => a.startMinutes - b.startMinutes);
      for (const entry of matches) {
        items.push({ dateIso, dayCode, entry });
      }
    }
    return items.slice(0, 20);
  }, [visibleEntries, timeZone]);

  const activeDaysCount =
    review.type === "exam"
      ? new Set(visibleEntries.map((e) => e.date).filter(Boolean)).size
      : new Set(visibleEntries.map((e) => e.dayOfWeek).filter(Boolean)).size;

  const toggleChip = (
    key: "selectedSections" | "selectedBatches" | "selectedShifts" | "selectedStreams" | "selectedGroups",
    val: string
  ) => {
    const current = (review[key] as string[] | undefined) ?? [];
    const next = current.includes(val) ? current.filter((v) => v !== val) : [...current, val];
    onUpdateReview({
      ...review,
      [key]: next,
      ...(key === "selectedSections" ? { selectedGroups: [] } : {}),
    });
  };

  const handleResolveAmbiguousKeep = (entryId: string) => {
    const chosenGroup = review.selectedGroups?.[0];
    onUpdateReview({
      ...review,
      entries: review.entries.map((e) =>
        e.id === entryId
          ? {
              ...e,
              isAmbiguous: false,
              hasAlternative: false,
              needsReview: false,
              needsConfirmation: false,
              reviewReason: null,
              flags: (e.flags ?? []).filter((f) => f.severity === "info"),
              groupTag: chosenGroup ?? e.groupTag,
            }
          : e
      ),
    });
  };

  const handleApplySuggestedEndMinutes = (entryId: string, suggestedEndMinutes: number) => {
    onUpdateReview({
      ...review,
      entries: review.entries.map((e) => {
        if (e.id !== entryId) return e;
        const remainingFlags = (e.flags ?? []).filter(
          (f) => f.code !== "END_BEFORE_START_PM_FIX" && f.code !== "END_BEFORE_START"
        );
        const stillHasRed = remainingFlags.some((f) => f.severity === "red");
        const stillHasAmber = remainingFlags.some((f) => f.severity === "amber");
        return {
          ...e,
          endMinutes: suggestedEndMinutes,
          flags: remainingFlags,
          isBlocking: stillHasRed,
          blockingReasons: stillHasRed ? e.blockingReasons : [],
          needsReview: stillHasRed || stillHasAmber || Boolean(e.needsConfirmation),
          reviewReason: remainingFlags
            .filter((f) => f.severity !== "info")
            .map((f) => f.reasonEn)
            .join("; ") || null,
        };
      }),
    });
  };

  const handleExportEvalJson = () => {
    const json = buildSanitizedEvalExpectedJson(review, visibleEntries);
    const slug = (review.title || "routine")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "routine";
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}.expected.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePickDisagreementValue = (
    entryId: string,
    disagreement: FieldDisagreement,
    choice: "read1" | "read2"
  ) => {
    const chosen = choice === "read1" ? disagreement.read1 : disagreement.read2;
    onUpdateReview({
      ...review,
      entries: review.entries.map((e) => {
        if (e.id !== entryId) return e;
        const next: ClassEntry = { ...e };
        if (disagreement.field === "dayOfWeek" && chosen) next.dayOfWeek = chosen as DayCode;
        if (disagreement.field === "date") next.date = chosen;
        if (disagreement.field === "room") next.room = chosen;
        if (disagreement.field === "subjectCode") next.subjectCode = chosen;
        if (disagreement.field === "section") next.section = chosen;
        if (disagreement.field === "groupTag") next.groupTag = chosen;
        if (disagreement.field === "startTime" && chosen) {
          const mins = parse12hToMinutes(chosen);
          if (mins !== null) next.startMinutes = mins;
        }
        if (disagreement.field === "endTime" && chosen) {
          const mins = parse12hToMinutes(chosen);
          if (mins !== null) next.endMinutes = mins;
        }
        const remaining = (e.fieldDisagreements ?? []).filter((d) => d.field !== disagreement.field);
        next.fieldDisagreements = remaining;
        if (remaining.length === 0) {
          next.needsConfirmation = false;
          next.needsReview = false;
          next.reviewReason = null;
        }
        return next;
      }),
    });
  };

  const handleSaveEntry = (updated: ClassEntry, multiDays?: DayCode[]) => {
    const cleaned: ClassEntry = {
      ...updated,
      timeMissing: false,
      isBlocking: false,
      blockingReasons: [],
      needsConfirmation: false,
      fieldDisagreements: [],
      needsReview: false,
      reviewReason: null,
    };

    if (isAddingNew && multiDays && multiDays.length > 0 && review.type === "weekly") {
      const created = multiDays.map((day, idx) => ({
        ...cleaned,
        id: `${cleaned.id}-${day}-${idx}`,
        dayOfWeek: day,
      }));
      onUpdateReview({
        ...review,
        entries: [...review.entries, ...created],
      });
    } else if (isAddingNew) {
      onUpdateReview({
        ...review,
        entries: [...review.entries, cleaned],
      });
    } else {
      onUpdateReview({
        ...review,
        entries: review.entries.map((e) => (e.id === cleaned.id ? cleaned : e)),
      });
    }
    setEditingEntry(null);
    setIsAddingNew(false);
  };

  const handleDeleteEntry = (id: string) => {
    onUpdateReview({
      ...review,
      entries: review.entries.filter((e) => e.id !== id),
    });
    setEditingEntry(null);
    setIsAddingNew(false);
  };

  const buildTempRoutineForShare = (): { routine: Routine; entries: ClassEntry[] } => {
    const tempId = `preview-${Date.now()}`;
    return {
      routine: {
        id: tempId,
        title: review.title,
        type: review.type,
        createdAt: Date.now(),
        selectedSections: review.selectedSections,
        sectionsDetected: review.sectionsDetected,
        availableGroups: review.availableGroups,
        selectedGroups: review.selectedGroups ?? [],
        workingDaysDetected: review.workingDaysDetected,
        selectedBatches: review.selectedBatches,
        selectedShifts: review.selectedShifts,
        selectedStreams: review.selectedStreams,
        rollNumber: review.rollNumber || null,
        isActive: true,
      },
      entries: visibleEntries.map((e) => ({ ...e, routineId: tempId })),
    };
  };

  const hasFilterPrompt =
    review.sectionsDetected.length > 1 ||
    availableGroupsForSelected.length > 0 ||
    (review.batchesDetected?.length ?? 0) > 1 ||
    (review.shiftsDetected?.length ?? 0) > 1 ||
    (review.streamsDetected?.length ?? 0) > 1 ||
    review.documentType === "seat_plan" ||
    visibleEntries.some((e) => Boolean(e.rollRange));

  return (
    <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
            {language === "bn"
              ? `${formatDigits(activeDaysCount, banglaDigits)} দিনে ${formatDigits(visibleEntries.length, banglaDigits)}টি ক্লাস পাওয়া গেছে`
              : `Found ${visibleEntries.length} ${review.type === "exam" ? "exams" : "classes"} on ${activeDaysCount} ${review.type === "exam" ? "dates" : "days"}`}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {review.title}
            {review.workingDaysDetected?.length
              ? ` · ${review.workingDaysDetected.map((d) => DAY_LABELS[d].shortEn).join(" / ")}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {review.photoUrls.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPhoto((p) => !p)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                showPhoto
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              {language === "bn" ? "মূল ছবি দেখুন" : showPhoto ? "Hide photo" : "Compare photo"}
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.cancelBtn}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5">
        {review.usedFallbackNotice && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
            {review.usedFallbackNotice}
          </div>
        )}

        {review.ramadanDateRange && (
          <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200">
            <span className="font-bold">
              {language === "bn" ? "রমজানের বিশেষ সময়সূচি: " : "Ramadan schedule period: "}
            </span>
            <span>{review.ramadanDateRange}</span>
          </div>
        )}

        {review.warnings.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
            {review.warnings.map((w, i) => (
              <p key={i}>• {w}</p>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={showPhoto && review.photoUrls.length > 0 ? "lg:col-span-7 space-y-4" : "lg:col-span-12 space-y-4"}>
            {/* Step 1: Which part is yours? */}
            {hasFilterPrompt && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {language === "bn"
                    ? "ধাপ ১: আপনার অংশ বেছে নিন (বাকিগুলো স্বয়ংক্রিয়ভাবে বাদ যাবে)"
                    : "Step 1: Which part is yours?"}
                </p>

                {review.sectionsDetected.length > 1 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {language === "bn" ? "সেকশন / শ্রেণি" : "Section / Class"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {review.sectionsDetected.map((sec) => {
                        const selected = review.selectedSections.includes(sec);
                        return (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => toggleChip("selectedSections", sec)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              selected
                                ? "bg-blue-600 text-white"
                                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {selected ? "✓ " : ""}
                            {sec}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {availableGroupsForSelected.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {language === "bn" ? "ল্যাব সাব-গ্রুপ" : "Lab sub-group"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {availableGroupsForSelected.map((grp) => {
                        const selected = (review.selectedGroups ?? []).includes(grp);
                        return (
                          <button
                            key={grp}
                            type="button"
                            onClick={() => toggleChip("selectedGroups", grp)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              selected
                                ? "bg-emerald-600 text-white"
                                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {selected ? "✓ " : ""}
                            {grp}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(review.shiftsDetected?.length ?? 0) > 1 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {language === "bn" ? "শিফট" : "Shift"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {review.shiftsDetected!.map((sh) => {
                        const selected = (review.selectedShifts ?? []).includes(sh);
                        return (
                          <button
                            key={sh}
                            type="button"
                            onClick={() => toggleChip("selectedShifts", sh)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              selected
                                ? "bg-blue-600 text-white"
                                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {selected ? "✓ " : ""}
                            {sh}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(review.batchesDetected?.length ?? 0) > 1 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {language === "bn" ? "ব্যাচ" : "Batch"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {review.batchesDetected!.map((b) => {
                        const selected = (review.selectedBatches ?? []).includes(b);
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => toggleChip("selectedBatches", b)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              selected
                                ? "bg-blue-600 text-white"
                                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {selected ? "✓ " : ""}
                            {b}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(review.streamsDetected?.length ?? 0) > 1 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {language === "bn" ? "বিভাগ / স্ট্রিম" : "Stream"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {review.streamsDetected!.map((st) => {
                        const selected = (review.selectedStreams ?? []).includes(st);
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => toggleChip("selectedStreams", st)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              selected
                                ? "bg-blue-600 text-white"
                                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {selected ? "✓ " : ""}
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(review.documentType === "seat_plan" || visibleEntries.some((e) => Boolean(e.rollRange))) && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {language === "bn" ? "আপনার রোল নম্বর (সিট প্ল্যানের জন্য)" : "Your roll number (for seat plan filtering)"}
                    </label>
                    <input
                      type="text"
                      value={review.rollNumber ?? ""}
                      onChange={(e) => onUpdateReview({ ...review, rollNumber: e.target.value })}
                      placeholder="e.g. 200145"
                      className="mt-1 w-full sm:w-64 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white tabular-nums"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Sanity check summary: Per-day counts + Weekly total hours + Credit hours */}
            {visibleEntries.length > 0 && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      {language === "bn"
                        ? "সাপ্তাহিক সারসংক্ষেপ ও ক্রেডিট বিশ্লেষণ"
                        : "Weekly sanity check & credit summary"}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBreakdown((v) => !v)}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1"
                  >
                    <span>
                      {showBreakdown
                        ? language === "bn"
                          ? "সংক্ষেপে"
                          : "Hide details"
                        : language === "bn"
                        ? "কোর্স তালিকা"
                        : "Course breakdown"}
                    </span>
                    {showBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "bn" ? "মোট ক্রেডিট" : "Credit hours"}
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {analysis.hasCreditData && analysis.totalCreditHours !== null
                        ? `${formatDigits(analysis.totalCreditHours, banglaDigits)} Cr`
                        : language === "bn"
                        ? "উল্লেখ নেই"
                        : "Not listed"}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "bn" ? "সাপ্তাহিক সময়" : "Weekly hours"}
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {formatDigits(analysis.totalWeeklyHours, banglaDigits)}{" "}
                      {language === "bn" ? "ঘণ্টা" : "hrs/wk"}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "bn" ? "সেশন" : "Sessions"}
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {formatDigits(analysis.theoryCount, banglaDigits)} Theory ·{" "}
                      {formatDigits(analysis.labCount, banglaDigits)} Lab
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "bn" ? "বিকল্প / পাক্ষিক" : "Bi-weekly / Alt"}
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {formatDigits(analysis.biweeklyCount + analysis.alternatives.length, banglaDigits)}
                    </p>
                  </div>
                </div>

                {perDayCounts.length > 0 && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {language === "bn" ? "প্রতিদিনের ক্লাস: " : "Per-day counts: "}
                    </span>
                    {perDayCounts
                      .map(
                        ({ day, count }) =>
                          `${language === "bn" ? DAY_LABELS[day].shortBn : DAY_LABELS[day].shortEn} ${formatDigits(count, banglaDigits)}`
                      )
                      .join(" · ")}
                  </p>
                )}

                {showBreakdown && analysis.courses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {analysis.courses.map((course) => (
                      <div
                        key={course.key}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {course.courseCode ? `${course.courseCode} · ${course.courseTitle}` : course.courseTitle}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {course.kind === "lab" ? "Lab" : course.kind === "exam" ? "Exam" : "Theory"} ·{" "}
                            {formatDigits(course.sessionsPerWeek, banglaDigits)}x/wk ·{" "}
                            {formatDigits(course.weeklyHours, banglaDigits)} hrs
                            {course.isBiweekly ? " · Bi-weekly" : ""}
                          </p>
                        </div>
                        <span className="font-extrabold text-blue-600 dark:text-blue-400 shrink-0 tabular-nums">
                          {course.creditHours !== null
                            ? `${formatDigits(course.creditHours, banglaDigits)} Cr`
                            : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tier 1: Missing Info (Red - Blocking) */}
            {blockingEntries.length > 0 && (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <h3 className="text-xs font-bold">
                      {language === "bn"
                        ? `তথ্য অসম্পূর্ণ (${formatDigits(blockingEntries.length, banglaDigits)}) — ঠিক না করলে সেভ হবে না`
                        : `Missing info (${blockingEntries.length}) — fix or delete before activating`}
                    </h3>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {blockingEntries.map((entry) => (
                    <ReviewCard
                      key={entry.id}
                      entry={entry}
                      tier="blocking"
                      photoUrl={review.photoUrls[entry.pageIndex ?? 0] ?? review.photoUrls[0]}
                      language={language}
                      banglaDigits={banglaDigits}
                      onOpenFullPhoto={() => {
                        setActivePhotoPage(entry.pageIndex ?? 0);
                        setShowPhoto(true);
                      }}
                      onPickDisagreement={handlePickDisagreementValue}
                      onApplySuggestedEnd={handleApplySuggestedEndMinutes}
                      onKeepAmbiguous={() => handleResolveAmbiguousKeep(entry.id)}
                      onDropAmbiguous={() => handleDeleteEntry(entry.id)}
                      onClick={() => {
                        setIsAddingNew(false);
                        setEditingEntry(entry);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Tier 2: Needs Check (Amber - Open) */}
            {needsCheckEntries.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <h3 className="text-xs font-bold">
                      {language === "bn"
                        ? `যাচাই প্রয়োজন (${formatDigits(needsCheckEntries.length, banglaDigits)})`
                        : `Needs check (${needsCheckEntries.length})`}
                    </h3>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {needsCheckEntries.map((entry) => (
                    <ReviewCard
                      key={entry.id}
                      entry={entry}
                      tier="amber"
                      photoUrl={review.photoUrls[entry.pageIndex ?? 0] ?? review.photoUrls[0]}
                      language={language}
                      banglaDigits={banglaDigits}
                      onOpenFullPhoto={() => {
                        setActivePhotoPage(entry.pageIndex ?? 0);
                        setShowPhoto(true);
                      }}
                      onPickDisagreement={handlePickDisagreementValue}
                      onApplySuggestedEnd={handleApplySuggestedEndMinutes}
                      onKeepAmbiguous={() => handleResolveAmbiguousKeep(entry.id)}
                      onDropAmbiguous={() => handleDeleteEntry(entry.id)}
                      onClick={() => {
                        setIsAddingNew(false);
                        setEditingEntry(entry);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Tier 3: Certain (Collapsed by default with 1-tap Confirm all certain) */}
            {certainEntries.length > 0 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCertainGroup((v) => !v)}
                    className="flex items-center gap-2 text-left text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {language === "bn"
                        ? `নিশ্চিত ক্লাস (${formatDigits(certainEntries.length, banglaDigits)})`
                        : `Certain entries (${certainEntries.length})`}
                    </span>
                    {showCertainGroup ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCertainConfirmed(true);
                      setShowCertainGroup(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                      certainConfirmed
                        ? "bg-emerald-600 text-white"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50"
                    }`}
                  >
                    {certainConfirmed
                      ? language === "bn"
                        ? "✓ সব নিশ্চিত করা হয়েছে"
                        : "✓ All certain confirmed"
                      : language === "bn"
                      ? "সব নিশ্চিত করুন"
                      : "Confirm all certain"}
                  </button>
                </div>

                {showCertainGroup && (
                  <div className="p-4 pt-1 border-t border-slate-200 dark:border-slate-800">
                    {review.type === "exam" ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {certainEntries.map((entry) => (
                          <ReviewCard
                            key={entry.id}
                            entry={entry}
                            tier="certain"
                            language={language}
                            banglaDigits={banglaDigits}
                            onClick={() => {
                              setIsAddingNew(false);
                              setEditingEntry(entry);
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {DAYS_ORDER.map((day) => {
                          const dayItems = certainEntries
                            .filter((e) => e.dayOfWeek === day)
                            .sort((a, b) => a.startMinutes - b.startMinutes);
                          if (dayItems.length === 0) return null;
                          return (
                            <div
                              key={day}
                              className="space-y-2 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                            >
                              <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100 dark:border-slate-800">
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                  {language === "bn" ? DAY_LABELS[day].bn : DAY_LABELS[day].en}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatDigits(dayItems.length, banglaDigits)}
                                </span>
                              </div>
                              <div className="space-y-2">
                                {dayItems.map((entry) => (
                                  <ReviewCard
                                    key={entry.id}
                                    entry={entry}
                                    tier="certain"
                                    language={language}
                                    banglaDigits={banglaDigits}
                                    onClick={() => {
                                      setIsAddingNew(false);
                                      setEditingEntry(entry);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Next 7 Days Reminder Preview before activation */}
            {visibleEntries.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPreview7Days((v) => !v)}
                  className="w-full px-4 py-3 bg-white dark:bg-slate-900 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <span className="inline-flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    {language === "bn"
                      ? `আগামী ৭ দিনের রিমাইন্ডার প্রিভিউ (${formatDigits(preview7Days.length, banglaDigits)})`
                      : `Preview next 7 days of reminders (${preview7Days.length})`}
                  </span>
                  {showPreview7Days ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showPreview7Days && (
                  <div className="p-4 pt-2 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 space-y-1.5 max-h-60 overflow-y-auto">
                    {preview7Days.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        {language === "bn" ? "কোনো সক্রিয় রিমাইন্ডার পাওয়া যায়নি" : "No valid reminders in the next 7 days yet."}
                      </p>
                    ) : (
                      preview7Days.map(({ dateIso, dayCode, entry }, i) => (
                        <div
                          key={`${entry.id}-${dateIso}-${i}`}
                          className="flex items-center justify-between gap-3 text-[11px] py-1.5 border-b border-slate-200/60 dark:border-slate-800/60 last:border-0"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {entry.subjectName}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {" · "}
                              {language === "bn" ? DAY_LABELS[dayCode].shortBn : DAY_LABELS[dayCode].shortEn} ({dateIso})
                            </span>
                          </div>
                          <span className="shrink-0 font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                            {formatRange(entry.startMinutes, entry.endMinutes, language, banglaDigits)}
                            {entry.room ? ` · ${entry.room}` : ""}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 1-Tap CR Routine Share Banner */}
            <button
              type="button"
              onClick={() => {
                const { routine, entries } = buildTempRoutineForShare();
                onOpenCrShare(routine, entries);
              }}
              className="w-full p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex items-center justify-between gap-3 text-left hover:bg-blue-100/70 dark:hover:bg-blue-950/60 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-blue-800 dark:text-blue-200">
                  {t.shareWithClassmates}
                </p>
                <p className="text-xs text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                  {language === "bn"
                    ? "CR শেয়ার: সহপাঠীরা কোনো কোটা ছাড়াই ১ ট্যাপে নিতে পারবে"
                    : "CR Share: Export .json or Messenger/WhatsApp link so classmates import in 1 tap with zero AI quota"}
                </p>
              </div>
              <Share2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsAddingNew(true);
                  setEditingEntry({
                    id: `manual-${Date.now()}`,
                    routineId: "pending",
                    kind: review.type === "exam" ? "exam" : "class",
                    subjectName: "",
                    subjectCode: "",
                    teacher: "",
                    room: "",
                    building: "",
                    section: review.selectedSections[0] ?? "",
                    dayOfWeek: review.type === "weekly" ? "SUN" : null,
                    date: review.type === "exam" ? getDateIsoInTimeZone(new Date(), timeZone) : null,
                    startMinutes: 9 * 60,
                    endMinutes: 10 * 60,
                    colorSeed: visibleEntries.length % 6,
                    enabled: true,
                    needsReview: false,
                    confidence: 1,
                  });
                }}
                className="w-full py-3 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:border-blue-500 hover:text-blue-600 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {t.addMissingClass}
              </button>

              <button
                type="button"
                disabled={visibleEntries.length === 0}
                onClick={handleExportEvalJson}
                className="w-full py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:border-blue-500 hover:text-blue-600 transition-colors"
              >
                <Download className="w-4 h-4" />
                {language === "bn" ? "ইভ্যাল JSON এক্সপোর্ট (নাম ছাড়া)" : "Export Eval JSON (no PII)"}
              </button>
            </div>
          </div>

          {/* Original Photo Zoom Panel */}
          {showPhoto && review.photoUrls.length > 0 && (
            <div className="lg:col-span-5 rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden sticky top-20">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-800 text-white text-xs">
                <span>
                  {language === "bn" ? "মূল রুটিন ছবি" : "Original routine photo"}
                  {review.photoUrls.length > 1 ? ` (${activePhotoPage + 1}/${review.photoUrls.length})` : ""}
                </span>
                <div className="flex items-center gap-1.5">
                  {review.photoUrls.length > 1 &&
                    review.photoUrls.map((_, pIdx) => (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => setActivePhotoPage(pIdx)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          activePhotoPage === pIdx ? "bg-blue-600" : "bg-slate-700"
                        }`}
                      >
                        P{pIdx + 1}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
                    className="p-1.5 rounded-lg bg-slate-700 hover:bg-slate-600"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 tabular-nums">{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.35).toFixed(2))))}
                    className="p-1.5 rounded-lg bg-slate-700 hover:bg-slate-600"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="max-h-[480px] overflow-auto p-3 flex justify-center">
                <img
                  src={review.photoUrls[activePhotoPage] ?? review.photoUrls[0]}
                  alt="Uploaded routine"
                  referrerPolicy="no-referrer"
                  style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
                  className="rounded-xl transition-transform duration-150 max-w-full"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer CTA */}
      <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[220px]">
          {blockingEntries.length > 0 ? (
            <p className="text-xs text-rose-700 dark:text-rose-400 font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {language === "bn"
                  ? `${formatDigits(blockingEntries.length, banglaDigits)}টি লাল অসম্পূর্ণ ক্লাস ঠিক করুন বা মুছুন`
                  : `${blockingEntries.length} blocking red item(s) missing day/date or start time`}
              </span>
            </p>
          ) : needsCheckEntries.length > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {language === "bn"
                  ? `${formatDigits(needsCheckEntries.length, banglaDigits)}টি ক্লাস যাচাই প্রয়োজন (কার্ডে ট্যাপ করে ঠিক করুন)`
                  : `${needsCheckEntries.length} amber item(s) to double-check — tap any card to edit`}
              </span>
            </p>
          ) : (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              {language === "bn" ? "সব ক্লাস যাচাই করা হয়েছে" : "All entries look valid and ready for reminders"}
            </p>
          )}
        </div>

        {showAmberConfirm ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-amber-800 dark:text-amber-300 hidden sm:inline">
              {t.amberWarning}
            </span>
            <button
              type="button"
              onClick={() => setShowAmberConfirm(false)}
              className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              {language === "bn" ? "ফিরে যান" : "Check items"}
            </button>
            <button
              type="button"
              disabled={blockingEntries.length > 0}
              onClick={onConfirmSave}
              className="px-5 py-2.5 rounded-2xl bg-blue-600 disabled:opacity-40 text-white text-xs font-bold"
            >
              {language === "bn" ? "তবুও সেভ করুন" : "Save anyway"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={visibleEntries.length === 0 || blockingEntries.length > 0}
            onClick={() => {
              if (needsCheckEntries.length > 0) {
                setShowAmberConfirm(true);
              } else {
                onConfirmSave();
              }
            }}
            className="px-6 h-12 rounded-2xl bg-blue-600 disabled:opacity-40 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition-colors whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>
              {t.looksRightBtn} ({formatDigits(visibleEntries.length, banglaDigits)})
            </span>
          </button>
        )}
      </div>

      {editingEntry && (
        <ClassEditSheet
          entry={editingEntry}
          isNew={isAddingNew}
          routineType={review.type}
          language={language}
          onSave={handleSaveEntry}
          onDelete={() => handleDeleteEntry(editingEntry.id)}
          onClose={() => {
            setEditingEntry(null);
            setIsAddingNew(false);
          }}
        />
      )}
    </div>
  );
};

const Box2dCropPreview: React.FC<{
  photoUrl: string;
  box2d: number[];
  onFallbackFullPhoto?: () => void;
}> = ({ photoUrl, box2d, onFallbackFullPhoto }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!photoUrl || box2d.length !== 4) return;
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active || !canvasRef.current) return;
      const [ymin, xmin, ymax, xmax] = box2d;
      const pad = 25;
      const sy = Math.max(0, ((ymin - pad) / 1000) * img.height);
      const sx = Math.max(0, ((xmin - pad) / 1000) * img.width);
      const sw = Math.min(img.width - sx, Math.max(40, ((xmax - xmin + pad * 2) / 1000) * img.width));
      const sh = Math.min(img.height - sy, Math.max(30, ((ymax - ymin + pad * 2) / 1000) * img.height));

      const canvas = canvasRef.current;
      canvas.width = Math.min(600, Math.round(sw));
      canvas.height = Math.max(60, Math.round((canvas.width * sh) / sw));
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    };
    img.onerror = () => {
      if (active) setFailed(true);
    };
    img.src = photoUrl;
    return () => {
      active = false;
    };
  }, [photoUrl, box2d]);

  if (failed) {
    return onFallbackFullPhoto ? (
      <button
        type="button"
        onClick={onFallbackFullPhoto}
        className="text-[11px] font-semibold text-blue-600 underline"
      >
        Open original photo
      </button>
    ) : null;
  }

  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white">
      <canvas ref={canvasRef} className="w-full h-auto block" />
    </div>
  );
};

const ReviewCard: React.FC<{
  entry: ClassEntry;
  tier: "blocking" | "amber" | "certain";
  photoUrl?: string;
  language: AppLanguage;
  banglaDigits: boolean;
  onOpenFullPhoto?: () => void;
  onPickDisagreement?: (entryId: string, d: FieldDisagreement, choice: "read1" | "read2") => void;
  onApplySuggestedEnd?: (entryId: string, suggestedEndMinutes: number) => void;
  onKeepAmbiguous?: () => void;
  onDropAmbiguous?: () => void;
  onClick: () => void;
}> = ({
  entry,
  tier,
  photoUrl,
  language,
  banglaDigits,
  onOpenFullPhoto,
  onPickDisagreement,
  onApplySuggestedEnd,
  onKeepAmbiguous,
  onDropAmbiguous,
  onClick,
}) => {
  const cardColors =
    tier === "blocking"
      ? "bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-700"
      : tier === "amber"
      ? "bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700"
      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-blue-400";

  const actionableFlags = (entry.flags ?? []).filter((f) => f.severity === "red" || f.severity === "amber");
  const infoFlags = (entry.flags ?? []).filter((f) => f.severity === "info");
  const suggestedPmFlag = actionableFlags.find((f) => typeof f.suggestedEndMinutes === "number");

  return (
    <div className={`w-full text-left p-3 rounded-2xl border transition-colors ${cardColors}`}>
      <button type="button" onClick={onClick} className="w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {entry.subjectName || (language === "bn" ? "নামহীন ক্লাস" : "Untitled class")}
              </p>
              {tier !== "certain" && (
                <HelpCircle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    tier === "blocking" ? "text-rose-600" : "text-amber-600 dark:text-amber-400"
                  }`}
                />
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {entry.timeMissing
                ? language === "bn"
                  ? "সময় নেই"
                  : "Time missing"
                : formatRange(entry.startMinutes, entry.endMinutes, language, banglaDigits)}
              {entry.section ? ` · Sec ${entry.section}` : ""}
              {entry.groupTag ? ` · ${entry.groupTag}` : ""}
              {entry.shift ? ` · ${entry.shift}` : ""}
              {entry.rollRange ? ` · Roll ${entry.rollRange}` : ""}
              {typeof entry.creditHours === "number" && entry.creditHours > 0
                ? ` · ${formatDigits(entry.creditHours, banglaDigits)} Cr`
                : ""}
              {entry.isBiweekly ? ` · ${language === "bn" ? "পাক্ষিক" : "Bi-weekly"}` : ""}
              {entry.date ? ` · ${entry.date}` : ""}
            </p>
            {(entry.hasAlternative || (entry.alternatives && entry.alternatives.length > 0)) && (
              <p className="mt-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                {entry.alternativeLabel || "Alternative"}
                {entry.alternatives?.length ? `: ${entry.alternatives.join(", ")}` : ""}
              </p>
            )}
            {tier !== "certain" && actionableFlags.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {actionableFlags.map((f, idx) => (
                  <li
                    key={`${f.code}-${idx}`}
                    className={`text-[11px] font-medium leading-snug ${
                      f.severity === "red"
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    • {language === "bn" ? f.reasonBn : f.reasonEn}
                  </li>
                ))}
              </ul>
            ) : tier !== "certain" && entry.reviewReason ? (
              <p
                className={`mt-1 text-[11px] font-medium ${
                  tier === "blocking"
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-amber-800 dark:text-amber-300"
                }`}
              >
                {entry.reviewReason}
              </p>
            ) : null}
            {infoFlags.length > 0 && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {infoFlags.map((f) => (language === "bn" ? f.reasonBn : f.reasonEn)).join(" · ")}
              </p>
            )}
          </div>
          {entry.room && (
            <span className="text-xs font-extrabold text-slate-900 dark:text-white shrink-0 tabular-nums">
              {formatDigits(entry.room, banglaDigits)}
            </span>
          )}
        </div>
      </button>

      {/* 1-tap PM end-time fix when Rule 3 detects +12h PM correction */}
      {suggestedPmFlag &&
        typeof suggestedPmFlag.suggestedEndMinutes === "number" &&
        onApplySuggestedEnd && (
          <div className="mt-2 pt-2 border-t border-amber-200/80 dark:border-amber-800/60">
            <button
              type="button"
              onClick={() => onApplySuggestedEnd(entry.id, suggestedPmFlag.suggestedEndMinutes!)}
              className="w-full min-h-[38px] py-1.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors"
            >
              {language === "bn"
                ? `সংশোধন প্রয়োগ করুন (${formatRange(entry.startMinutes, suggestedPmFlag.suggestedEndMinutes, language, banglaDigits)})`
                : `Apply PM fix (${formatRange(entry.startMinutes, suggestedPmFlag.suggestedEndMinutes, language, banglaDigits)})`}
            </button>
          </div>
        )}

      {/* Source crop preview for flagged entries when box_2d is present */}
      {tier !== "certain" && photoUrl && entry.box2d && entry.box2d.length === 4 && (
        <Box2dCropPreview
          photoUrl={photoUrl}
          box2d={entry.box2d}
          onFallbackFullPhoto={onOpenFullPhoto}
        />
      )}
      {tier !== "certain" && photoUrl && (!entry.box2d || entry.box2d.length !== 4) && onOpenFullPhoto && (
        <button
          type="button"
          onClick={onOpenFullPhoto}
          className="mt-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
        >
          {language === "bn" ? "মূল ছবিতে দেখুন" : "View in original photo"}
        </button>
      )}

      {/* Call 1 vs Call 2 Disagreement Picker */}
      {entry.fieldDisagreements && entry.fieldDisagreements.length > 0 && onPickDisagreement && (
        <div className="mt-2 pt-2 border-t border-amber-200/80 dark:border-amber-800/60 space-y-2">
          {entry.fieldDisagreements.map((d) => (
            <div key={d.field} className="space-y-1">
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                {d.field}: Read 1 "{d.read1 ?? "—"}" vs Read 2 "{d.read2 ?? "—"}" — which is right?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPickDisagreement(entry.id, d, "read1")}
                  className="flex-1 py-1 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-[11px] font-semibold"
                >
                  Use "{d.read1 ?? "—"}"
                </button>
                <button
                  type="button"
                  onClick={() => onPickDisagreement(entry.id, d, "read2")}
                  className="flex-1 py-1 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-[11px] font-semibold"
                >
                  Use "{d.read2 ?? "—"}"
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(entry.isAmbiguous || entry.hasAlternative) && onKeepAmbiguous && onDropAmbiguous && (
        <div className="mt-2 pt-2 border-t border-amber-200/80 dark:border-amber-800/60 flex items-center gap-2">
          <button
            type="button"
            onClick={onKeepAmbiguous}
            className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
          >
            {language === "bn" ? "এটি আমার কোর্স" : "Keep mine"}
          </button>
          <button
            type="button"
            onClick={onDropAmbiguous}
            className="py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
          >
            {language === "bn" ? "বাদ দিন" : "Not mine"}
          </button>
        </div>
      )}
    </div>
  );
};

interface ClassEditSheetProps {
  entry: ClassEntry;
  isNew: boolean;
  routineType: "weekly" | "exam";
  language: AppLanguage;
  onSave: (entry: ClassEntry, multiDays?: DayCode[]) => void;
  onDelete: () => void;
  onClose: () => void;
}

export const ClassEditSheet: React.FC<ClassEditSheetProps> = ({
  entry,
  isNew,
  routineType,
  language,
  onSave,
  onDelete,
  onClose,
}) => {
  const [form, setForm] = useState<ClassEntry>(entry);
  const [selectedDays, setSelectedDays] = useState<DayCode[]>(
    entry.dayOfWeek ? [entry.dayOfWeek] : ["SUN"]
  );

  const minToTimeInput = (mins: number) => {
    const h = String(Math.floor(mins / 60)).padStart(2, "0");
    const m = String(mins % 60).padStart(2, "0");
    return `${h}:${m}`;
  };

  const timeInputToMin = (val: string) => {
    const [h, m] = val.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const toggleDay = (d: DayCode) => {
    setSelectedDays((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((x) => x !== d) : prev) : [...prev, d]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {isNew
              ? language === "bn"
                ? "নতুন ক্লাস যোগ করুন"
                : "Add class"
              : language === "bn"
              ? "ক্লাস সম্পাদনা"
              : "Edit class"}
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === "bn" ? "বিষয়ের নাম" : "Subject name"}
            </label>
            <input
              type="text"
              value={form.subjectName}
              onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
              placeholder="e.g. Data Structures"
              className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "কক্ষ নম্বর" : "Room number"}
              </label>
              <input
                type="text"
                value={form.room ?? ""}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                placeholder="Room 304"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "কোর্স কোড" : "Course code"}
              </label>
              <input
                type="text"
                value={form.subjectCode ?? ""}
                onChange={(e) => setForm({ ...form, subjectCode: e.target.value })}
                placeholder="CSE 203"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "শিক্ষক" : "Teacher"}
              </label>
              <input
                type="text"
                value={form.teacher ?? ""}
                onChange={(e) => setForm({ ...form, teacher: e.target.value })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "গ্রুপ" : "Lab group"}
              </label>
              <input
                type="text"
                value={form.groupTag ?? ""}
                onChange={(e) =>
                  setForm({ ...form, groupTag: e.target.value, isAmbiguous: false })
                }
                placeholder="B1 / B2"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "ধরন" : "Type"}
              </label>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as EntryKind })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="class">{language === "bn" ? "ক্লাস" : "Class"}</option>
                <option value="lab">{language === "bn" ? "ল্যাব" : "Lab"}</option>
                <option value="exam">{language === "bn" ? "পরীক্ষা" : "Exam"}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "ক্রেডিট আওয়ার" : "Credit hours"}
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max="12"
                value={form.creditHours ?? ""}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null;
                  setForm({
                    ...form,
                    creditHours: val,
                    isBiweekly: val !== null && Math.abs(val - 0.75) < 0.01 ? true : form.isBiweekly,
                  });
                }}
                placeholder="3.0"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "বিকল্প নোট" : "Alternative note"}
              </label>
              <input
                type="text"
                value={form.alternativeLabel ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    alternativeLabel: e.target.value || null,
                    hasAlternative: Boolean(e.target.value.trim()),
                  })
                }
                placeholder="Elective / Odd week"
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {language === "bn" ? "পাক্ষিক / বিকল্প সপ্তাহ (Bi-weekly)" : "Alternating / Bi-weekly lab (0.75 Cr)"}
            </span>
            <input
              type="checkbox"
              checked={Boolean(form.isBiweekly)}
              onChange={(e) => setForm({ ...form, isBiweekly: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
          </label>

          {routineType === "exam" || form.kind === "exam" ? (
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "পরীক্ষার তারিখ" : "Exam date"}
              </label>
              <input
                type="date"
                value={form.date ?? ""}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          ) : isNew ? (
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "দিন বাছাই (একাধিক)" : "Days (multi-select)"}
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {DAYS_ORDER.map((d) => {
                  const active = selectedDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(d)}
                      className={`px-2.5 py-1.5 rounded-xl font-semibold ${
                        active
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {language === "bn" ? DAY_LABELS[d].shortBn : DAY_LABELS[d].shortEn}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "দিন" : "Day of week"}
              </label>
              <select
                value={form.dayOfWeek ?? "SUN"}
                onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value as DayCode })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {DAYS_ORDER.map((d) => (
                  <option key={d} value={d}>
                    {language === "bn" ? DAY_LABELS[d].bn : DAY_LABELS[d].en}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "শুরু" : "Start time"}
              </label>
              <input
                type="time"
                value={minToTimeInput(form.startMinutes)}
                onChange={(e) => setForm({ ...form, startMinutes: timeInputToMin(e.target.value) })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "শেষ" : "End time"}
              </label>
              <input
                type="time"
                value={minToTimeInput(form.endMinutes)}
                onChange={(e) => setForm({ ...form, endMinutes: timeInputToMin(e.target.value) })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {form.sourceText && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] font-semibold text-slate-500">
                {language === "bn" ? "মূল ঘরের লেখা:" : "Original cell text:"}
              </span>
              <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 mt-0.5">{form.sourceText}</p>
            </div>
          )}
        </div>

        <div className="pt-2 flex items-center gap-2">
          {!isNew && (
            <button
              type="button"
              onClick={onDelete}
              className="h-11 px-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-semibold text-xs flex items-center gap-1"
            >
              <Trash2 className="w-4 h-4" />
              {language === "bn" ? "মুছুন" : "Delete"}
            </button>
          )}
          <button
            type="button"
            disabled={!form.subjectName.trim()}
            onClick={() => onSave(form, isNew ? selectedDays : undefined)}
            className="flex-1 h-11 rounded-2xl bg-blue-600 disabled:opacity-40 hover:bg-blue-700 text-white font-semibold text-sm"
          >
            {language === "bn" ? "সংরক্ষণ করুন" : "Save class"}
          </button>
        </div>
      </div>
    </div>
  );
};
