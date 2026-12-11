import React from "react";
import { Clock, Download, ExternalLink, Smartphone, X } from "lucide-react";
import type { AppLanguage } from "../types/classbell";

interface ApkDownloadModalProps {
  language: AppLanguage;
  apkAvailable: boolean;
  apkSizeBytes?: number;
  externalApkUrl?: string;
  onClose: () => void;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({
  language,
  apkAvailable,
  apkSizeBytes,
  externalApkUrl,
  onClose,
}) => {
  const isBn = language === "bn";
  const formattedSize =
    apkSizeBytes && apkSizeBytes > 0
      ? `${(apkSizeBytes / (1024 * 1024)).toFixed(1)} MB`
      : null;

  const trimmedExternalUrl = externalApkUrl?.trim() || "";
  const hasDownload = apkAvailable || Boolean(trimmedExternalUrl);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isBn ? "ক্লাসবেল অ্যান্ড্রয়েড অ্যাপ (APK)" : "ClassBell Android App (APK)"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {apkAvailable ? (
            <>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isBn
                  ? "কম্পাইল করা ClassBell.apk ফাইল ডাউনলোডের জন্য প্রস্তুত। ইনস্টল করার আগে ফোনে 'Unknown apps' অনুমতি দিন।"
                  : "Compiled ClassBell.apk is ready for download. Allow installing from this browser if Android prompts you."}
              </p>
              <a
                href="/api/download-apk"
                download="ClassBell.apk"
                className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                {isBn ? "ClassBell.apk ডাউনলোড করুন" : "Download ClassBell.apk"}
                {formattedSize ? ` (${formattedSize})` : ""}
              </a>
            </>
          ) : hasDownload ? (
            <>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isBn
                  ? "অ্যান্ড্রয়েড ফোনে নির্ভরযোগ্য ব্যাকগ্রাউন্ড অ্যালার্ম, স্ক্রিন-অফ সতর্কতা এবং হোম উইজেটের জন্য সর্বশেষ ClassBell.apk ডাউনলোড করুন।"
                  : "Download the latest ClassBell.apk release for reliable background alarms, screen-off alerts, and the home screen widget."}
              </p>
              <a
                href={trimmedExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                {isBn ? "ClassBell.apk ডাউনলোড করুন" : "Download ClassBell.apk"}
                <ExternalLink className="w-4 h-4 opacity-80" />
              </a>
            </>
          ) : (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
                <Clock className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="space-y-1.5">
                <p className="text-base font-bold text-slate-900 dark:text-white">
                  {isBn ? "Android অ্যাপ শীঘ্রই আসছে" : "Android app coming soon"}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-sm mx-auto">
                  {isBn
                    ? "রিলিজ APK প্রস্তুত হলে এখান থেকেই সরাসরি ডাউনলোড করা যাবে। আপাতত ব্রাউজার ট্যাব ও PWA মোডে সব সুবিধা ব্যবহার করতে পারবেন।"
                    : "The signed release APK will appear here as soon as it is published. Until then, you can continue using ClassBell right here in your browser or install it as a PWA."}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-sm font-bold transition-colors"
              >
                {isBn ? "ঠিক আছে" : "Got it"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
