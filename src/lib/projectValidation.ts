import { ACTIVE_PROJECT_STATUSES } from "@/config/constants";
import { diffDaysUtc, getTodayInTimezone } from "@/lib/dates";

/**
 * Tri-state checkbox DB encoding preserved from Streamlit:
 * NULL (or 0) = Checked (true), 1 = Unchecked (false)
 */
export function dbCheckboxToBoolean(val: number | null | undefined): boolean {
  return val === null || val === undefined || val === 0;
}

export function booleanToDbCheckbox(checked: boolean): number | null {
  return checked ? null : 1;
}

/**
 * Round half-up for actual_days display/exports (Streamlit: frac >= 0.5 ? ceil : floor).
 */
export function roundActualDaysHalfUp(val: number | null | undefined): number {
  if (val === null || val === undefined || Number.isNaN(val)) return 0;
  const floor = Math.floor(val);
  return val - floor >= 0.5 ? Math.ceil(val) : floor;
}

/**
 * Preserve whole numbers without .0, keep decimals like "1.1" intact.
 */
export function normalizePriority(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  if (!str) return "";
  if (/^\d+\.0+$/.test(str)) {
    return str.split(".")[0];
  }
  return str;
}

/**
 * EST = max(0, round((UTC(end) - UTC(start)) / 86400000))
 */
export function calculateEstimatedDays(startDate: string | null | undefined, endDate: string | null | undefined): number | null {
  if (!startDate || !endDate) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return null;
  return Math.max(0, diffDaysUtc(startDate, endDate));
}

export function isValidHttpUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export interface ProjectReportValidationInput {
  projectCode: string;
  projectName: string;
  leadEngineer: string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  trelloLink?: string | null;
  prototypeLink?: string | null;
  slackLink?: string | null;
  estimatedDays?: number | null;
  actualDays?: number | null;
  checkboxBc: boolean;
  checkboxTrello: boolean;
  checkboxWa: boolean;
  checkboxWs: boolean;
}

export interface ProjectValidationIssue {
  field: string;
  message: string;
}

/**
 * Shared Project Update V2 domain validation rules (run in both UI and PATCH API).
 */
export function validateProjectReportRow(row: ProjectReportValidationInput): ProjectValidationIssue[] {
  const issues: ProjectValidationIssue[] = [];
  const today = getTodayInTimezone();

  if (!row.projectCode?.trim()) {
    issues.push({ field: "projectCode", message: "Project code is required." });
  }
  if (!row.projectName?.trim()) {
    issues.push({ field: "projectName", message: "Project name is required." });
  }
  if (!row.leadEngineer?.trim()) {
    issues.push({ field: "leadEngineer", message: "Lead engineer is required." });
  }

  if (row.startDate && row.endDate && row.startDate > row.endDate) {
    issues.push({ field: "endDate", message: "End date cannot be earlier than start date." });
  }

  if (row.endDate && ACTIVE_PROJECT_STATUSES.has(row.status) && row.endDate < today) {
    issues.push({
      field: "endDate",
      message: `End date cannot be in the past when status is '${row.status}'.`,
    });
  }

  if (row.trelloLink && !isValidHttpUrl(row.trelloLink)) {
    issues.push({ field: "trelloLink", message: "Trello link must be a valid http(s) URL." });
  }
  if (row.prototypeLink && !isValidHttpUrl(row.prototypeLink)) {
    issues.push({ field: "prototypeLink", message: "Prototype link must be a valid http(s) URL." });
  }
  if (row.slackLink && !isValidHttpUrl(row.slackLink)) {
    issues.push({ field: "slackLink", message: "Slack link must be a valid http(s) URL." });
  }

  if (row.estimatedDays !== null && row.estimatedDays !== undefined && row.estimatedDays < 0) {
    issues.push({ field: "estimatedDays", message: "Estimated days must be >= 0." });
  }

  if (row.status === "Not started" && (row.actualDays ?? 0) > 1) {
    issues.push({
      field: "status",
      message: "Status cannot be 'Not started' when actual days exceed 1.",
    });
  }

  return issues;
}

/**
 * Audit completeness warnings for Project Validation Reminder emails.
 */
export function getProjectComplianceWarnings(row: ProjectReportValidationInput): string[] {
  const warnings: string[] = [];
  if (!row.startDate) warnings.push("Missing Start Date");
  if (!row.endDate) warnings.push("Missing End Date");
  if (!row.trelloLink?.trim()) warnings.push("Missing Trello Link");
  if (!row.estimatedDays && row.estimatedDays !== 0) warnings.push("Missing Estimated Days");
  if (!row.checkboxBc) warnings.push("BC checkbox unchecked");
  if (!row.checkboxTrello) warnings.push("Trello checkbox unchecked");
  if (!row.checkboxWa) warnings.push("WA checkbox unchecked");
  if (!row.checkboxWs) warnings.push("WS checkbox unchecked");
  if (row.status === "Not started" && (row.actualDays ?? 0) > 1) {
    warnings.push("Actual days > 1 while Not started");
  }
  const today = getTodayInTimezone();
  if (row.endDate && ACTIVE_PROJECT_STATUSES.has(row.status) && row.endDate < today) {
    warnings.push("End date is in the past for active status");
  }
  return warnings;
}
