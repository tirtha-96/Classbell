import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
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
  PendingReviewState,
  Routine,
} from "../types/classbell";
import { DAY_LABELS, DAYS_ORDER, formatDigits, formatRange, STRINGS, SUBJECT_ACCENTS } from "../utils/i18n";

interface ReviewViewProps {
  review: PendingReviewState;
  language: AppLanguage;
  banglaDigits: boolean;
  onUpdateReview: (next: PendingReviewState) => void;
  onConfirmSave: () => void;
  onCancel: () => void;
  onOpenCrShare: (routine: Routine, entries: ClassEntry[]) => void;
}

export const ReviewGridScreen: React.FC<ReviewViewProps> = ({
  review,
  language,
  banglaDigits,
  onUpdateReview,
  onConfirmSave,
  onCancel,
  onOpenCrShare,
}) => {
  const t = STRINGS[language];
  const [showPhoto, setShowPhoto] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [editingEntry, setEditingEntry] = useState<ClassEntry | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [showAmberConfirm, setShowAmberConfirm] = useState(false);

  const visibleEntries = review.entries.filter((e) => {
    if (review.selectedSections.length === 0) return true;
    if (!e.section) return true;
    return review.selectedSections.includes(e.section);
  });

  const activeDaysCount =
    review.type === "exam"
      ? new Set(visibleEntries.map((e) => e.date).filter(Boolean)).size
      : new Set(visibleEntries.map((e) => e.dayOfWeek).filter(Boolean)).size;

  const amberCount = visibleEntries.filter((e) => e.needsReview).length;

  const toggleSection = (sec: string) => {
    const exists = review.selectedSections.includes(sec);
    const next = exists
      ? review.selectedSections.filter((s) => s !== sec)
      : [...review.selectedSections, sec];
    onUpdateReview({ ...review, selectedSections: next });
  };

  const handleSaveEntry = (updated: ClassEntry, multiDays?: DayCode[]) => {
    if (isAddingNew && multiDays && multiDays.length > 0 && review.type === "weekly") {
      const created = multiDays.map((day, idx) => ({
        ...updated,
        id: `${updated.id}-${day}-${idx}`,
        dayOfWeek: day,
        needsReview: false,
        reviewReason: null,
      }));
      onUpdateReview({
        ...review,
        entries: [...review.entries, ...created],
      });
    } else if (isAddingNew) {
      onUpdateReview({
        ...review,
        entries: [...review.entries, { ...updated, needsReview: false, reviewReason: null }],
      });
    } else {
      onUpdateReview({
        ...review,
        entries: review.entries.map((e) =>
          e.id === updated.id ? { ...updated, needsReview: false, reviewReason: null } : e
        ),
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
        isActive: true,
      },
      entries: visibleEntries.map((e) => ({ ...e, routineId: tempId })),
    };
  };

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
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {review.photoUrls.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPhoto((p) => !p)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={showPhoto && review.photoUrls[0] ? "lg:col-span-7 space-y-4" : "lg:col-span-12 space-y-4"}>
            {/* Section Selector */}
            {review.sectionsDetected.length > 1 && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t.whichSection}
                </p>
                <div className="flex flex-wrap gap-2">
                  {review.sectionsDetected.map((sec) => {
                    const selected = review.selectedSections.includes(sec);
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => toggleSection(sec)}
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

            {/* 1-Tap CR Routine Share Banner right on Review */}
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

            {/* Weekly Grid or Exam List */}
            {review.type === "exam" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {visibleEntries.map((entry) => (
                  <ReviewCard
                    key={entry.id}
                    entry={entry}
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
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {DAYS_ORDER.map((day) => {
                  const dayItems = visibleEntries
                    .filter((e) => e.dayOfWeek === day)
                    .sort((a, b) => a.startMinutes - b.startMinutes);
                  if (dayItems.length === 0) return null;
                  return (
                    <div key={day} className="space-y-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-200 dark:border-slate-800">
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

                {visibleEntries.some((e) => !e.dayOfWeek) && (
                  <div className="space-y-2 p-3.5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800">
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-400 px-1">
                      {language === "bn" ? "দিন নির্ধারিত হয়নি" : "Unassigned day"}
                    </span>
                    {visibleEntries
                      .filter((e) => !e.dayOfWeek)
                      .map((entry) => (
                        <ReviewCard
                          key={entry.id}
                          entry={entry}
                          language={language}
                          banglaDigits={banglaDigits}
                          onClick={() => {
                            setIsAddingNew(false);
                            setEditingEntry(entry);
                          }}
                        />
                      ))}
                  </div>
                )}
              </div>
            )}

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
                  date: review.type === "exam" ? new Date().toISOString().slice(0, 10) : null,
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
          </div>

          {/* Original Photo Zoom Panel */}
          {showPhoto && review.photoUrls[0] && (
            <div className="lg:col-span-5 rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden sticky top-20">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-800 text-white text-xs">
                <span>{language === "bn" ? "মূল রুটিন ছবি" : "Original routine photo"}</span>
                <div className="flex items-center gap-1.5">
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
                  src={review.photoUrls[0]}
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
          {amberCount > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {language === "bn"
                  ? `${formatDigits(amberCount, banglaDigits)}টি ক্লাস যাচাই প্রয়োজন (কার্ডে ট্যাপ করে ঠিক করুন)`
                  : `${amberCount} item(s) highlighted in amber — tap any card to edit or save anyway`}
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
              onClick={onConfirmSave}
              className="px-5 py-2.5 rounded-2xl bg-blue-600 text-white text-xs font-bold"
            >
              {language === "bn" ? "তবুও সেভ করুন" : "Save anyway"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={visibleEntries.length === 0}
            onClick={() => {
              if (amberCount > 0) {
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

const ReviewCard: React.FC<{
  entry: ClassEntry;
  language: AppLanguage;
  banglaDigits: boolean;
  onClick: () => void;
}> = ({ entry, language, banglaDigits, onClick }) => {
  const accent = SUBJECT_ACCENTS[entry.colorSeed % SUBJECT_ACCENTS.length];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left p-3 rounded-2xl border transition-colors ${
        entry.needsReview
          ? "bg-amber-50/90 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700"
          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-400"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${accent.bg}`} />
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {entry.subjectName || (language === "bn" ? "নামহীন ক্লাস" : "Untitled class")}
            </p>
            {entry.needsReview && (
              <HelpCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            {formatRange(entry.startMinutes, entry.endMinutes, language, banglaDigits)}
            {entry.date ? ` · ${entry.date}` : ""}
          </p>
          {entry.needsReview && entry.reviewReason && (
            <p className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
              {entry.reviewReason}
            </p>
          )}
        </div>
        {entry.room && (
          <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold shrink-0 tabular-nums">
            {formatDigits(entry.room, banglaDigits)}
          </span>
        )}
      </div>
    </button>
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

          <div className="grid grid-cols-2 gap-2">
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
                {language === "bn" ? "ধরন" : "Type"}
              </label>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as EntryKind })}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="class">Class</option>
                <option value="lab">Lab</option>
                <option value="exam">Exam</option>
              </select>
            </div>
          </div>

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
              <span className="text-[10px] font-semibold text-slate-500">Original cell text:</span>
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
