import React from "react";
import { Download, FileArchive, Smartphone, X } from "lucide-react";
import type { AppLanguage } from "../types/classbell";

interface ApkDownloadModalProps {
  language: AppLanguage;
  apkAvailable: boolean;
  apkSizeBytes?: number;
  onClose: () => void;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({
  language,
  apkAvailable,
  apkSizeBytes,
  onClose,
}) => {
  const isBn = language === "bn";
  const formattedSize =
    apkSizeBytes && apkSizeBytes > 0
      ? `${(apkSizeBytes / (1024 * 1024)).toFixed(1)} MB`
      : null;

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
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 space-y-1.5">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  {isBn
                    ? "ওয়েব প্রিভিউ সার্ভারে Android SDK না থাকায় সরাসরি .apk বিল্ড তৈরি নেই"
                    : "Android SDK / Gradle is not installed in this web preview container"}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  {isBn
                    ? "নিচের বাটন থেকে সম্পূর্ণ Android Studio প্রজেক্ট (.zip) ডাউনলোড করুন। GitHub-এ আপলোড করলে সাথে থাকা GitHub Actions ফাইল স্বয়ংক্রিয়ভাবে ClassBell.apk তৈরি করে দেবে, অথবা Android Studio থেকে Build > Build APK(s) চাপুন।"
                    : "Download the complete Android project bundle below. Push it to GitHub to auto-build ClassBell.apk via the included GitHub Actions workflow, or open it in Android Studio and click Build > Build APK(s)."}
                </p>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  {isBn ? "প্যাকেজে যা যা রয়েছে:" : "Included in the Android package:"}
                </p>
                <ul className="space-y-1 pl-4 list-disc">
                  <li>
                    {isBn
                      ? "সম্পূর্ণ Kotlin + Jetpack Compose সোর্স ও Room ডাটাবেস"
                      : "Full Kotlin + Jetpack Compose app, Room offline database & WorkManager alarms"}
                  </li>
                  <li>
                    {isBn
                      ? "প্রি-কনফিগার করা প্রক্সি URL ও বাংলা ফন্ট সাপোর্ট"
                      : "Pre-configured proxy endpoint & automatic GitHub Actions APK workflow"}
                  </li>
                  <li>
                    {isBn
                      ? "নিজে হোস্ট করলে public/ClassBell.apk ফাইলে রাখলেই এই বাটন সরাসরি .apk দেবে"
                      : "Once built, placing ClassBell.apk in public/ClassBell.apk serves it directly from this button"}
                  </li>
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href="/download.html"
                  className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {isBn ? "APK ডাউনলোড পেজ" : "APK Download Page"}
                </a>
                <a
                  href="/api/android-zip"
                  download="ClassBell-Android-Project.zip"
                  className="w-full h-12 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-900 dark:text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <FileArchive className="w-4 h-4" />
                  {isBn ? "সোর্স (.zip)" : "Source (.zip)"}
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
