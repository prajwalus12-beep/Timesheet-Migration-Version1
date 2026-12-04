export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "FMP Timesheet Management";
export const DEFAULT_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kolkata";

export const HOURS_PER_DAY = 8.0;
export const MAX_COMMENT_LENGTH = 400;
export const MAX_HOURS_PER_ENTRY = 24;
export const MIN_HOURS_PER_ENTRY = 0.01;

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MINUTES = 15;
export const TWO_FA_MAX_ATTEMPTS = 5;
export const TWO_FA_LOCKOUT_MINUTES = 15;
export const PASSWORD_MIN_LENGTH = 12;

export const SESSION_COOKIE_NAME = "fmp_ts_session";
export const PENDING_2FA_COOKIE_NAME = "fmp_ts_2fa_pending";
export const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24h
export const PENDING_2FA_TTL_SECONDS = 60 * 10; // 10m

export const PHASE_CODE_TO_LABEL: Record<string, string> = {
  "1": "Analysis",
  "2": "Design",
  "3": "Development",
  "4": "Testing",
  "5": "Deployment",
  "6": "Maintenance",
};

export const PHASE_LABEL_TO_CODE: Record<string, string> = {
  analysis: "1",
  design: "2",
  development: "3",
  testing: "4",
  deployment: "5",
  deployement: "5", // Legacy typo parity
  maintenance: "6",
  "1": "1",
  "2": "2",
  "3": "3",
  "4": "4",
  "5": "5",
  "6": "6",
};

export const TIMESHEET_PHASES = [
  { code: "1", label: "Analysis" },
  { code: "2", label: "Design" },
  { code: "3", label: "Development" },
  { code: "4", label: "Testing" },
  { code: "5", label: "Deployment" },
  { code: "6", label: "Maintenance" },
] as const;

export const PROJECT_PHASES = [
  "Analysis",
  "Design",
  "Development",
  "Testing",
  "Deployment",
  "Maintenance",
] as const;

export const PROJECT_STATUSES = [
  "Not started",
  "In progress",
  "In testing",
  "Blocked",
  "On hold",
  "Pending review",
  "Complete",
  "Cancelled",
  "Archived",
] as const;

// 6 active statuses where past end_date is disallowed in Project Update V2 validation
export const ACTIVE_PROJECT_STATUSES = new Set<string>([
  "Not started",
  "In progress",
  "In testing",
  "Blocked",
  "On hold",
  "Pending review",
]);

export const LEAVE_TYPES = [
  { code: "LEAVE-CL", name: "Casual Leave (CL)", label: "Casual Leave" },
  { code: "LEAVE-SL", name: "Sick Leave (SL)", label: "Sick Leave" },
  { code: "LEAVE-PL", name: "Earned/Paid Leave (PL)", label: "Earned/Paid Leave" },
  { code: "LEAVE-UL", name: "Unpaid Leave (UL)", label: "Unpaid Leave" },
  { code: "HOLIDAY", name: "Holiday", label: "Holiday" },
] as const;

export const EMPLOYEE_TYPES = ["Full-Time Employee", "Intern"] as const;

export const WEEKDAY_KEYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export const DEFAULT_LOCKOUT_SCHEDULE: Record<WeekdayKey, boolean> = {
  SUN: false,
  MON: false,
  TUE: false,
  WED: false,
  THU: false,
  FRI: false,
  SAT: false,
};

export const APP_SETTING_KEYS = {
  WEEKLY_LOCKOUT_SCHEDULE: "weekly_lockout_schedule",
  TIMESHEET_REMINDER_ENABLED: "timesheet_reminder_enabled",
  TIMESHEET_REMINDER_DAYS: "timesheet_reminder_days",
  TIMESHEET_REMINDER_TIME: "timesheet_reminder_time",
  REPORT_EMAIL_ENABLED: "report_email_enabled",
  REPORT_EMAIL_RECIPIENTS: "report_email_recipients",
  REPORT_EMAIL_DAY: "report_email_day",
  REPORT_EMAIL_TIME: "report_email_time",
  REPORT_EMAIL_TIMEZONE: "report_email_timezone",
  REPORT_EMAIL_LAST_SENT: "report_email_last_sent",
  REPORT_EMAIL_DATE_RANGE_FILTER: "report_email_date_range_filter",
  REPORT_EMAIL_CUSTOM_START: "report_email_custom_start_date",
  REPORT_EMAIL_CUSTOM_END: "report_email_custom_end_date",
  ADD_PROJECT_PERMISSIONS: "add_project_permissions",
} as const;

export function normalizePhaseToCode(phase: string): string {
  const key = phase.trim().toLowerCase();
  return PHASE_LABEL_TO_CODE[key] ?? "3";
}

export function formatPhaseLabel(codeOrLabel: string | null | undefined): string {
  if (!codeOrLabel) return "";
  const trimmed = codeOrLabel.trim();
  if (PHASE_CODE_TO_LABEL[trimmed]) return PHASE_CODE_TO_LABEL[trimmed];
  if (trimmed.toLowerCase() === "deployement") return "Deployment";
  return trimmed;
}
