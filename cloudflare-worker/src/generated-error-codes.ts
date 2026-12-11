// AUTO-GENERATED from shared/errorCodes.ts by scripts/sync-shared-config.mjs. Do NOT edit manually.

export const ERROR_CODES = {
  "AI_UNAVAILABLE": "AI_UNAVAILABLE",
  "AI_DISABLED": "AI_DISABLED",
  "DAILY_CAP_REACHED": "DAILY_CAP_REACHED",
  "QUOTA_EXHAUSTED": "QUOTA_EXHAUSTED",
  "RATE_LIMITED": "RATE_LIMITED",
  "INVALID_USER_KEY": "INVALID_USER_KEY",
  "NETWORK_OFFLINE": "NETWORK_OFFLINE"
} as const;

export type ClassBellErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
