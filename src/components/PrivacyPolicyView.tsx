import React from "react";
import { ExternalLink } from "lucide-react";
import { PRIVACY_POLICY_CONTENT } from "../data/privacyPolicy";
import type { AppLanguage, MobileScreen } from "../types/classbell";

export interface PrivacyPolicyViewProps {
  language: AppLanguage;
  returnScreen: "settings" | "add";
  onNavigate: (s: MobileScreen) => void;
  onRequestDeleteAll: () => void;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({
  language: lang,
  returnScreen,
  onNavigate,
  onRequestDeleteAll,
}) => {
  const policy = PRIVACY_POLICY_CONTENT[lang];

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {policy.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {policy.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/privacy${lang === "bn" ? "?lang=bn" : ""}`}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            {policy.staticUrlLabel}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => onNavigate(returnScreen)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-blue-600 dark:text-blue-400"
          >
            {returnScreen === "add"
              ? lang === "bn"
                ? "স্ক্যানে ফিরে যান"
                : "Back to Scan"
              : policy.backToSettingsLabel}
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {policy.sections.map((section) => (
          <section
            key={section.id}
            className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
          >
            <h2 className="font-bold text-slate-900 dark:text-white text-base">
              {section.heading}
            </h2>
            {section.isDeveloperPlaceholder ? (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-dashed border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-semibold leading-relaxed">
                {section.paragraphs[0]}
              </div>
            ) : (
              section.paragraphs.map((para, idx) => (
                <p key={idx} className="text-xs sm:text-sm leading-relaxed">
                  {para}
                </p>
              ))
            )}
            {section.bullets && section.bullets.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {section.bullets.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="rounded-3xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-rose-900 dark:text-rose-200">
            {lang === "bn" ? "আমার সব ডেটা মুছে ফেলুন" : "Delete all my data"}
          </p>
          <p className="text-xs text-rose-700 dark:text-rose-300">
            {lang === "bn"
              ? "ডিভাইস থেকে সব রুটিন, রিমাইন্ডার, ক্যাশ, কিউ, সেটিংস এবং সেভ করা API key স্থায়ীভাবে মুছে যাবে"
              : "Erases every routine, alarm, cache, queue, skipped date, setting, and saved API key on this device"}
          </p>
        </div>
        <button
          type="button"
          onClick={onRequestDeleteAll}
          className="min-h-[44px] px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
        >
          {lang === "bn" ? "সব ডেটা মুছুন" : "Delete all data"}
        </button>
      </div>
    </div>
  );
};

export default PrivacyPolicyView;
