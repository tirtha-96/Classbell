import type { ValidationFlag } from "../../shared/routineValidator";
import type { ScanUserHints } from "../../shared/bd-knowledge";

export type { ValidationFlag, ScanUserHints };

export type DayCode = "SAT" | "SUN" | "MON" | "TUE" | "WED" | "THU" | "FRI";
export type WeekStartDay = "SAT" | "SUN";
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

export interface FieldDisagreement {
  field:
    | "dayOfWeek"
    | "date"
    | "startTime"
    | "endTime"
    | "room"
    | "subjectCode"
    | "section"
    | "groupTag"
    | "rollRange";
  read1: string | null;
  read2: string | null;
}

export type LockScreenPrivacy = "show_all" | "hide_details" | "hide_on_lockscreen";
export type AlarmScope = "all_classes" | "first_class_only" | "selected_courses" | "exams_only";

export interface Routine {
  id: string;
  title: string;
  type: RoutineType;
  createdAt: number;
  selectedSections: string[];
  sectionsDetected: string[];
  availableGroups?: Record<string, string[]>;
  selectedGroups?: string[];
  workingDaysDetected?: DayCode[];
  selectedBatches?: string[];
  selectedShifts?: string[];
  selectedStreams?: string[];
  rollNumber?: string | null;
  institutionType?: string | null;
  colorTagHex?: string;
  isActive: boolean;
  keptPhotoDataUrl?: string | null;
}

export interface ClassEntry {
  id: string;
  routineId: string;
  kind: EntryKind;
  rawKind?: string | null;
  examType?: string | null;
  subjectName: string;
  subjectCode?: string | null;
  teacher?: string | null;
  room?: string | null;
  building?: string | null;
  section?: string | null;
  batch?: string | null;
  shift?: string | null;
  stream?: string | null;
  groupTag?: string | null;
  groupLabel?: string | null;
  rollRange?: string | null;
  seatInfo?: string | null;
  isAmbiguous?: boolean;
  creditHours?: number | null;
  isBiweekly?: boolean;
  weekParity?: "odd" | "even" | "A" | "B" | null;
  hasAlternative?: boolean;
  alternativeGroup?: string | null;
  alternativeLabel?: string | null;
  alternatives?: string[];
  verdict?: "match" | "corrected" | "uncertain" | "not_in_image" | null;
  dayOfWeek?: DayCode | null;
  date?: string | null; // YYYY-MM-DD
  startMinutes: number;
  endMinutes: number;
  todayOverrideDate?: string | null;
  todayOverrideRoom?: string | null;
  todayOverrideStartMinutes?: number | null;
  todayOverrideEndMinutes?: number | null;
  timeMissing?: boolean;
  isBlocking?: boolean;
  blockingReasons?: string[];
  pageIndex?: number | null;
  box2d?: number[] | null;
  needsConfirmation?: boolean;
  fieldDisagreements?: FieldDisagreement[];
  colorSeed: number;
  enabled: boolean;
  leadMinutesOverride?: number | null;
  alarmOverride?: boolean | null;
  needsReview: boolean;
  reviewReason?: string | null;
  flags?: ValidationFlag[];
  rawDateText?: string | null;
  notes?: string | null;
  isDittoNormalized?: boolean;
  confidence: number;
  sourceText?: string | null;
}

export interface UserSettings {
  language: AppLanguage;
  showBanglaDigits: boolean;
  leadTimeMinutes: number;
  reminderMode: ReminderMode;
  lockScreenPrivacy: LockScreenPrivacy;
  alarmEnabled: boolean;
  alarmScope: AlarmScope;
  alarmLeadTimeMinutes: number;
  prepTravelMinutes: number;
  alarmAutoStopSeconds: number;
  alarmGradualVolume: boolean;
  alarmVibrate: boolean;
  alarmVolumePercent: number;
  classRingtoneId: string;
  examRingtoneId: string;
  selectedAlarmCourseKeys: string[];
  biweeklyWeekAStartDate: string | null;
  weekStartDay?: WeekStartDay;
  weekStartDayExplicit?: boolean;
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
  documentType?: string;
  institutionType?: string | null;
  layout?: string | null;
  perspective?: string | null;
  sectionsDetected: string[];
  selectedSections: string[];
  availableGroups?: Record<string, string[]>;
  selectedGroups?: string[];
  workingDaysDetected?: DayCode[];
  batchesDetected?: string[];
  shiftsDetected?: string[];
  streamsDetected?: string[];
  selectedBatches?: string[];
  selectedShifts?: string[];
  selectedStreams?: string[];
  rollNumber?: string;
  warnings: string[];
  entries: ClassEntry[];
  photoUrls: string[];
  isPhotoUnclear: boolean;
  ramadanDateRange?: string | null;
  scanHints?: ScanUserHints | null;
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
