export type DayCode = "SAT" | "SUN" | "MON" | "TUE" | "WED" | "THU" | "FRI";
export type RoutineType = "weekly" | "exam";
export type EntryKind = "class" | "lab" | "exam";
export type ReminderMode = "notification" | "notification_alarm";
export type AppTheme = "light" | "dark";
export type AppLanguage = "en" | "bn";

export type OemBrand =
  | "xiaomi"
  | "samsung"
  | "oppo_realme"
  | "vivo_iqoo"
  | "infinix_tecno"
  | "walton_symphony";

export interface Routine {
  id: string;
  title: string;
  type: RoutineType;
  createdAt: number;
  selectedSections: string[];
  sectionsDetected: string[];
  availableGroups?: Record<string, string[]>;
  selectedGroups?: string[];
  isActive: boolean;
  keptPhotoDataUrl?: string | null;
}

export interface ClassEntry {
  id: string;
  routineId: string;
  kind: EntryKind;
  subjectName: string;
  subjectCode?: string | null;
  teacher?: string | null;
  room?: string | null;
  building?: string | null;
  section?: string | null;
  groupTag?: string | null;
  isAmbiguous?: boolean;
  creditHours?: number | null;
  isBiweekly?: boolean;
  hasAlternative?: boolean;
  alternativeLabel?: string | null;
  alternatives?: string[];
  dayOfWeek?: DayCode | null;
  date?: string | null; // YYYY-MM-DD
  startMinutes: number;
  endMinutes: number;
  colorSeed: number;
  enabled: boolean;
  leadMinutesOverride?: number | null;
  alarmOverride?: boolean | null;
  needsReview: boolean;
  reviewReason?: string | null;
  confidence: number;
  sourceText?: string | null;
}

export interface UserSettings {
  language: AppLanguage;
  showBanglaDigits: boolean;
  leadTimeMinutes: number;
  reminderMode: ReminderMode;
  clockAppFirstClassEnabled: boolean;
  snoozeMinutes: number;
  vacationModeEnabled: boolean;
  vacationUntilDate: string | null;
  theme: AppTheme;
  timeZone?: string;
  examLeadTimeMinutes: number;
  examNightBeforeEnabled: boolean;
  onboardingCompleted: boolean;
  privacyConsentAccepted: boolean;
  selectedOem: OemBrand;
  permissions: {
    notifications: boolean;
    exactAlarms: boolean;
    fullScreenIntent: boolean;
    batteryExcluded: boolean;
    oemAutostart: boolean;
  };
}

export interface PendingReviewState {
  title: string;
  type: RoutineType;
  sectionsDetected: string[];
  selectedSections: string[];
  availableGroups?: Record<string, string[]>;
  selectedGroups?: string[];
  warnings: string[];
  entries: ClassEntry[];
  photoUrls: string[];
  isPhotoUnclear: boolean;
  modelUsed?: string;
  usedFallbackNotice?: string;
}

export type MobileScreen =
  | "onboarding"
  | "reliability"
  | "home"
  | "add"
  | "analyzing"
  | "photo_unclear"
  | "review"
  | "routines"
  | "settings"
  | "privacy";
