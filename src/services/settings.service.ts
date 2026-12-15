import { prisma } from "@/lib/prisma";
import {
  APP_SETTING_KEYS,
  DEFAULT_LOCKOUT_SCHEDULE,
  DEFAULT_TIMEZONE,
  type WeekdayKey,
} from "@/config/constants";
import { getWeeklyLockoutSchedule, invalidateAuthCache, invalidateLockoutCache } from "@/lib/rbac";
import { AppError } from "@/lib/apiResponse";
import { escapeHtml, sendMail } from "@/integrations/nodemailer";

async function getSetting(key: string, fallback: string): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? fallback;
}

async function setSettings(entries: Array<[string, string]>) {
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.appSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      })
    )
  );
}

export async function getLockoutSchedule(): Promise<Record<WeekdayKey, boolean>> {
  return getWeeklyLockoutSchedule();
}

export async function saveLockoutSchedule(schedule: Record<WeekdayKey, boolean>) {
  await setSettings([[APP_SETTING_KEYS.WEEKLY_LOCKOUT_SCHEDULE, JSON.stringify(schedule)]]);
  invalidateLockoutCache();
  return { message: "Weekly lockout schedule updated.", schedule };
}

export async function updateEmployeePermissions(input: {
  employeeId: string;
  projectUpdateAccess?: boolean;
  allowAddProject?: boolean;
}) {
  const emp = await prisma.employee.findUnique({ where: { employeeId: input.employeeId } });
  if (!emp) {
    throw new AppError(404, "EMPLOYEE_NOT_FOUND", `Employee '${input.employeeId}' not found.`);
  }

  const updated = await prisma.employee.update({
    where: { employeeId: input.employeeId },
    data: {
      ...(input.projectUpdateAccess !== undefined
        ? { projectUpdateAccess: input.projectUpdateAccess }
        : {}),
      ...(input.allowAddProject !== undefined
        ? { allowAddProject: input.allowAddProject }
        : {}),
    },
  });

  // Sync mirror setting for add_project_permissions
  const allAllowed = await prisma.employee.findMany({
    where: { allowAddProject: true },
    select: { employeeId: true },
  });
  const map: Record<string, boolean> = {};
  for (const e of allAllowed) map[e.employeeId] = true;
  await setSettings([[APP_SETTING_KEYS.ADD_PROJECT_PERMISSIONS, JSON.stringify(map)]]);
  invalidateAuthCache(input.employeeId);

  return {
    message: "Permissions updated.",
    employee: {
      employeeId: updated.employeeId,
      projectUpdateAccess: updated.projectUpdateAccess,
      allowAddProject: Boolean(updated.allowAddProject),
    },
  };
}

export async function getReminderSettings() {
  const [enabled, days, time] = await Promise.all([
    getSetting(APP_SETTING_KEYS.TIMESHEET_REMINDER_ENABLED, "false"),
    getSetting(APP_SETTING_KEYS.TIMESHEET_REMINDER_DAYS, "thu"),
    getSetting(APP_SETTING_KEYS.TIMESHEET_REMINDER_TIME, "10:00"),
  ]);
  return {
    enabled: enabled.toLowerCase() === "true",
    days,
    time,
  };
}

export async function saveReminderSettings(input: {
  enabled: boolean;
  days: string;
  time: string;
}) {
  await setSettings([
    [APP_SETTING_KEYS.TIMESHEET_REMINDER_ENABLED, String(input.enabled)],
    [APP_SETTING_KEYS.TIMESHEET_REMINDER_DAYS, input.days],
    [APP_SETTING_KEYS.TIMESHEET_REMINDER_TIME, input.time],
  ]);
  return { message: "Timesheet reminder settings saved.", settings: input };
}

export async function getReportEmailSettings() {
  const [enabled, recipientsRaw, day, time, timezone, lastSent, filter, customStart, customEnd] =
    await Promise.all([
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_ENABLED, "false"),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_RECIPIENTS, "[]"),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_DAY, "fri"),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_TIME, "17:00"),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_TIMEZONE, DEFAULT_TIMEZONE),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_LAST_SENT, ""),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_DATE_RANGE_FILTER, "last_week"),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_CUSTOM_START, ""),
      getSetting(APP_SETTING_KEYS.REPORT_EMAIL_CUSTOM_END, ""),
    ]);

  let recipients: string[] = [];
  try {
    const parsed = JSON.parse(recipientsRaw);
    if (Array.isArray(parsed)) recipients = parsed.map(String);
  } catch {
    recipients = [];
  }

  return {
    enabled: enabled.toLowerCase() === "true",
    recipients,
    day,
    time,
    timezone,
    lastSent: lastSent || null,
    dateRangeFilter: filter as
      | "this_week"
      | "last_week"
      | "current_cycle"
      | "previous_cycle"
      | "custom",
    customStartDate: customStart || null,
    customEndDate: customEnd || null,
  };
}

export async function saveReportEmailSettings(input: {
  enabled: boolean;
  recipients: string[];
  day: string;
  time: string;
  timezone: string;
  dateRangeFilter: string;
  customStartDate?: string | null;
  customEndDate?: string | null;
}) {
  await setSettings([
    [APP_SETTING_KEYS.REPORT_EMAIL_ENABLED, String(input.enabled)],
    [APP_SETTING_KEYS.REPORT_EMAIL_RECIPIENTS, JSON.stringify(input.recipients)],
    [APP_SETTING_KEYS.REPORT_EMAIL_DAY, input.day],
    [APP_SETTING_KEYS.REPORT_EMAIL_TIME, input.time],
    [APP_SETTING_KEYS.REPORT_EMAIL_TIMEZONE, input.timezone],
    [APP_SETTING_KEYS.REPORT_EMAIL_DATE_RANGE_FILTER, input.dateRangeFilter],
    [APP_SETTING_KEYS.REPORT_EMAIL_CUSTOM_START, input.customStartDate ?? ""],
    [APP_SETTING_KEYS.REPORT_EMAIL_CUSTOM_END, input.customEndDate ?? ""],
  ]);
  return { message: "Report email settings saved." };
}

export async function sendTestReportEmail(actorName: string) {
  const settings = await getReportEmailSettings();
  if (settings.recipients.length === 0) {
    throw new AppError(400, "NO_RECIPIENTS", "Configure at least one recipient email before testing.");
  }
  const target = settings.recipients[0];
  const res = await sendMail({
    to: target,
    subject: "FMP Timesheet — Test Report Email Configuration",
    html: `<p>Hello,</p><p>This is a test email triggered by <strong>${escapeHtml(
      actorName
    )}</strong> to confirm SMTP configuration for automated timesheet reports.</p>`,
    text: `Test email triggered by ${actorName}. SMTP configuration is working.`,
  });

  if (!res.success) {
    throw new AppError(500, "SMTP_SEND_FAILED", res.error || "Failed to send test email.");
  }
  return { message: `Test email sent successfully to ${target}.` };
}

export { DEFAULT_LOCKOUT_SCHEDULE };
