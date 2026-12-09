import React, { useEffect, useState } from "react";
import { Download, Share, WifiOff, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import type { AppLanguage } from "../types/classbell";

export const PWAInstallButton: React.FC<{ language?: AppLanguage }> = ({ language = "en" }) => {
  const { canInstall, isIOS, isInstalled, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstall) {
            void promptInstall();
          } else {
            setShowIosGuide(true);
          }
        }}
        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        {canInstall ? <Download className="w-3.5 h-3.5 text-blue-600" /> : <Share className="w-3.5 h-3.5 text-blue-600" />}
        <span>{language === "bn" ? "ওয়েব অ্যাপ ইনস্টল" : "Install Web App"}</span>
      </button>

      {showIosGuide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === "bn" ? "iPhone / iPad-এ ইনস্টল করুন" : "Install on iPhone / iPad"}
              </h4>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {language === "bn"
                ? "Safari-তে Share বাটন চাপুন এবং 'Add to Home Screen' নির্বাচন করুন।"
                : "Tap the Share button in Safari and choose 'Add to Home Screen' for quick offline access."}
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ language?: AppLanguage }> = ({ language = "en" }) => {
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="w-full bg-amber-500/15 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-2 text-xs font-medium flex items-center justify-center gap-2">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {language === "bn"
          ? "অফলাইন মোড — সংরক্ষিত রুটিন ও অফলাইন শেয়ারিং কাজ করছে।"
          : "Offline mode — saved schedules and offline classmate sharing remain available."}
      </span>
    </div>
  );
};
