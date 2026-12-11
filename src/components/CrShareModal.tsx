import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, QrCode, Share2, Upload, X } from "lucide-react";
import type { AppLanguage, ClassEntry, Routine } from "../types/classbell";
import { STRINGS } from "../utils/i18n";
import {
  decodeCrRoutineInput,
  encodeCrRoutineJson,
  encodeCrShareUrl,
  MAX_CR_INPUT_CHARS,
} from "../utils/routineEngine";

interface CrShareModalProps {
  mode: "share" | "import";
  routine?: Routine;
  entries?: ClassEntry[];
  language: AppLanguage;
  onImportSuccess: (routine: Routine, entries: ClassEntry[]) => void;
  onClose: () => void;
}

export const CrShareModal: React.FC<CrShareModalProps> = ({
  mode,
  routine,
  entries = [],
  language,
  onImportSuccess,
  onClose,
}) => {
  const t = STRINGS[language];
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const shareUrl = routine ? encodeCrShareUrl(routine, entries) : "";
  const compactJson = routine ? encodeCrRoutineJson(routine, entries) : "";

  useEffect(() => {
    if (mode !== "share" || !shareUrl) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [mode, shareUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(
        `ClassBell Routine (${routine?.title}):\n${shareUrl}`
      );
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadJson = () => {
    if (!routine) return;
    const blob = new Blob([compactJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${routine.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32) || "routine"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportText = () => {
    try {
      setImportError(null);
      const decoded = decodeCrRoutineInput(importText);
      onImportSuccess(decoded.routine, decoded.entries);
      onClose();
    } catch {
      setImportError(
        language === "bn"
          ? "সঠিক রুটিন ফাইল বা লিংক পাওয়া যায়নি। আবার যাচাই করুন।"
          : "Could not read this routine link or JSON. Check that you copied the full text."
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_CR_INPUT_CHARS) {
      setImportError(
        language === "bn"
          ? "ফাইলটি অনেক বড় (সর্বোচ্চ ১২৮ KB অনুমোদিত)।"
          : "That file is too large (maximum 128 KB allowed)."
      );
      return;
    }
    try {
      const content = await file.text();
      const decoded = decodeCrRoutineInput(content);
      onImportSuccess(decoded.routine, decoded.entries);
      onClose();
    } catch {
      setImportError(
        language === "bn"
          ? "ফাইলটি সঠিক ClassBell রুটিন JSON নয়।"
          : "That file is not a valid ClassBell routine JSON."
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              {mode === "share" ? <Share2 className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {mode === "share" ? t.shareWithClassmates : t.importRoutineBtn}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === "share"
                  ? routine?.title
                  : language === "bn"
                  ? "সহপাঠীর .json ফাইল বা লিংক দিন"
                  : "Zero AI quota · Works completely offline"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === "share" && routine ? (
          <>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t.crShareSub}
            </p>

            {qrDataUrl && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex flex-col items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <QrCode className="w-4 h-4 text-blue-600" />
                  <span>
                    {language === "bn"
                      ? "অফলাইন QR কোড (ইন্টারনেট ছাড়াই স্ক্যান)"
                      : "Offline QR code (no internet needed)"}
                  </span>
                </div>
                <div className="p-2 bg-white rounded-xl border border-slate-200">
                  <img
                    src={qrDataUrl}
                    alt={`Offline QR code for ${routine.title}`}
                    className="w-44 h-44"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full h-12 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied
                  ? language === "bn"
                    ? "লিংক কপি হয়েছে!"
                    : "Link copied for Messenger / WhatsApp!"
                  : t.copyShareLink}
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                className="w-full h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                {t.downloadJsonFile}
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                {language === "bn" ? "কম্প্যাক্ট শেয়ার লিংক প্রিভিউ" : "Compact offline link preview"}
              </p>
              <p className="text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all line-clamp-3">
                {shareUrl}
              </p>
            </div>
          </>
        ) : (
          <>
            <label className="block w-full p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 cursor-pointer text-center transition-colors">
              <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
              <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                {language === "bn" ? "ফোন থেকে .json ফাইল বাছাই করুন" : "Choose a .json routine file"}
              </span>
            </label>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {language === "bn" ? "অথবা CR লিংক / JSON পেস্ট করুন" : "Or paste Messenger/WhatsApp link or JSON"}
              </label>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="https://.../#routine=... or { ... }"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {importError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{importError}</p>
            )}

            <button
              type="button"
              onClick={handleImportText}
              disabled={!importText.trim()}
              className="w-full h-12 rounded-2xl bg-blue-600 disabled:opacity-40 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              {language === "bn" ? "১ ট্যাপে অফলাইনে ইম্পোর্ট করুন" : "Import Offline in 1 Tap"}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
