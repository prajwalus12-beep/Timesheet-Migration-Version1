import { prisma } from "@/lib/prisma";
import { DEFAULT_TIMEZONE } from "@/config/constants";
import { calculateReportDateRange, getTodayInTimezone } from "@/lib/dates";
import { getReminderSettings, getReportEmailSettings } from "@/services/settings.service";
import { cleanupOldReminderLogs, processTimesheetReminders } from "@/services/reminder.service";
import { sendReportEmail } from "@/services/report.service";
import { runTimesheetCleanupJob } from "@/services/timesheetCleanup.service";

export async function runScheduledJobs(options: {
  job: "all" | "weekly-report" | "reminders" | "cleanup" | "timesheet-cleanup";
  force?: boolean;
  actorName?: string;
}) {
  const results: Record<string, unknown> = {};
  const today = getTodayInTimezone(DEFAULT_TIMEZONE);

  if (options.job === "all" || options.job === "weekly-report") {
    const reportCfg = await getReportEmailSettings();
    if (!options.force && !reportCfg.enabled) {
      results.weeklyReport = { skipped: true, reason: "Disabled in app_settings" };
    } else if (reportCfg.recipients.length === 0) {
      results.weeklyReport = { skipped: true, reason: "No recipients configured" };
    } else {
      // Duplicate guard: check if report was already sent today
      const alreadySentToday = reportCfg.lastSent?.slice(0, 10) === today;
      if (!options.force && alreadySentToday) {
        results.weeklyReport = { skipped: true, reason: "Already sent today" };
      } else {
        const range = calculateReportDateRange(
          reportCfg.dateRangeFilter,
          reportCfg.customStartDate,
          reportCfg.customEndDate,
          reportCfg.timezone
        );
        try {
          results.weeklyReport = await sendReportEmail({
            startDate: range.startDate,
            endDate: range.endDate,
            recipients: reportCfg.recipients,
            triggerType: options.force ? "manual" : "cron",
            sentBy: options.actorName || "system-cron",
          });
        } catch (err) {
          results.weeklyReport = {
            error: err instanceof Error ? err.message : "Weekly report failed",
          };
        }
      }
    }
  }

  if (options.job === "all" || options.job === "reminders") {
    const reminderCfg = await getReminderSettings();
    if (!options.force && !reminderCfg.enabled) {
      results.reminders = { skipped: true, reason: "Disabled in app_settings" };
    } else {
      results.reminders = await processTimesheetReminders({
        reminderType: options.force ? "manual" : "cron",
        forceResend: false,
      });
    }
  }

  if (options.job === "all" || options.job === "cleanup") {
    results.cleanup = await cleanupOldReminderLogs(28);
  }

  if (options.job === "all" || options.job === "timesheet-cleanup") {
    results.timesheetCleanup = await runTimesheetCleanupJob({ force: options.force });
  }

  return {
    executedAt: new Date().toISOString(),
    job: options.job,
    results,
  };
}

export async function getCronExecutionHistory() {
  const [reportHistory, reminderLogs] = await Promise.all([
    prisma.reportEmailHistory.findMany({
      orderBy: { sentAt: "desc" },
      take: 15,
    }),
    prisma.timesheetReminderLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return {
    reportHistory: reportHistory.map((h) => ({
      id: h.id,
      sentAt: h.sentAt.toISOString(),
      recipients: h.recipientEmails,
      period: `${h.reportPeriodStart.toISOString().slice(0, 10)} to ${h.reportPeriodEnd
        .toISOString()
        .slice(0, 10)}`,
      status: h.status,
      triggerType: h.triggerType,
      sentBy: h.sentBy,
      errorMessage: h.errorMessage,
    })),
    reminderLogs: reminderLogs.map((l) => ({
      id: l.id.toString(),
      employeeId: l.employeeId,
      email: l.employeeEmail,
      weekStart: l.weekStartDate.toISOString().slice(0, 10),
      type: l.reminderType,
      status: l.status,
      errorMessage: l.errorMessage,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}
