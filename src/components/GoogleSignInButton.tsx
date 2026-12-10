import React from "react";
import { CheckCircle2, LogOut } from "lucide-react";
import type { GoogleAuthSession } from "../services/googleAuth";
import type { AppLanguage } from "../types/classbell";

interface GoogleSignInButtonProps {
  session: GoogleAuthSession | null;
  loading?: boolean;
  language: AppLanguage;
  variant?: "compact" | "card";
  onSignIn: () => void;
  onSignOut: () => void;
}

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  session,
  loading = false,
  language,
  variant = "card",
  onSignIn,
  onSignOut,
}) => {
  const bn = language === "bn";

  if (variant === "compact") {
    if (session) {
      return (
        <div className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 max-w-[190px]">
          {session.user.picture ? (
            <img
              src={session.user.picture}
              alt={session.user.name}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-full object-cover shrink-0"
            />
          ) : (
            <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
              {(session.user.name || "G").slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="hidden sm:inline text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
            {session.user.name}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            title={bn ? "সাইন আউট" : "Sign out"}
            aria-label={bn ? "Google থেকে সাইন আউট" : "Sign out of Google"}
            className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={onSignIn}
        disabled={loading}
        className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 shadow-xs"
      >
        <GoogleGLogo className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">
          {loading
            ? bn
              ? "সংযুক্ত হচ্ছে..."
              : "Connecting..."
            : bn
            ? "Google সাইন ইন"
            : "Sign in with Google"}
        </span>
      </button>
    );
  }

  if (session) {
    return (
      <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {session.user.picture ? (
            <img
              src={session.user.picture}
              alt={session.user.name}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-600"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-blue-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
              {(session.user.name || "G").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {session.user.name}
              </p>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                {bn ? "সাইন ইন সম্পন্ন" : "Signed in"}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {session.user.email || (bn ? "রুটিন যোগ করার জন্য প্রস্তুত" : "Ready to add routines")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          {bn ? "সাইন আউট" : "Sign out"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          {bn
            ? "আপনার Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন"
            : "Sign in with your Google account"}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
          {bn
            ? "রুটিনের ছবি স্ক্যান, PDF আপলোড বা নতুন রুটিন যোগ করার আগে আপনার Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন।"
            : "Signs in using standard Google profile permissions so you can scan and manage routines securely."}
        </p>
      </div>
      <button
        type="button"
        onClick={onSignIn}
        disabled={loading}
        className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-2.5 transition-colors shadow-xs shrink-0 disabled:opacity-60"
      >
        <GoogleGLogo className="w-4 h-4 shrink-0" />
        <span>
          {loading
            ? bn
              ? "সংযুক্ত হচ্ছে..."
              : "Connecting..."
            : "Sign in with Google"}
        </span>
      </button>
    </div>
  );
};
