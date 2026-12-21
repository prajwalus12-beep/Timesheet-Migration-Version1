import { prisma } from "@/lib/prisma";
import { DEFAULT_TIMEZONE } from "@/config/constants";
import { getTodayInTimezone, parseUtcDate } from "@/lib/dates";

export const TIMESHEET_CLEANUP_JOB_NAME = "timesheet_entries_deletion";
const ENABLED_SETTING_KEY = "cron_timesheet_cleanup_enabled";
const SCHEDULE_TIME_SETTING_KEY = "cron_timesheet_cleanup_time";

let isCleanupRunning = false;

/**
 * Computes the dynamic 3-month retention cutoff date (YYYY-MM-DD) in the app timezone.
 * Entries strictly older than this date (`date < cutoffDate`) are eligible for deletion.
 */
export function calculateTwoMonthCutoffDate(todayStr?: string): string {
  const base = todayStr ?? getTodayInTimezone(DEFAULT_TIMEZONE);
  const [y, m, d] = base.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 - 3, d));
  // Handle month-end overflow
  const targetYear = dt.getUTCFullYear();
  const targetMonth = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const targetDay = String(dt.getUTCDate()).padStart(2, "0");
  return `${targetYear}-${targetMonth}-${targetDay}`;
}

export async function getTimesheetCleanupSettings() {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: [ENABLED_SETTING_KEY, SCHEDULE_TIME_SETTING_KEY] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    enabled: map.get(ENABLED_SETTING_KEY) === "true",
    scheduleTime: map.get(SCHEDULE_TIME_SETTING_KEY) || "02:00",
    timezone: DEFAULT_TIMEZONE,
    retentionMonths: 3,
    nextCutoffDate: calculateTwoMonthCutoffDate(),
  };
}

export async function updateTimesheetCleanupSettings(input: {
  enabled: boolean;
  scheduleTime?: string;
}) {
  await prisma.$transaction([
    prisma.appSetting.upsert({
      where: { key: ENABLED_SETTING_KEY },
      update: { value: input.enabled ? "true" : "false" },
      create: { key: ENABLED_SETTING_KEY, value: input.enabled ? "true" : "false" },
    }),
    ...(input.scheduleTime
      ? [
          prisma.appSetting.upsert({
            where: { key: SCHEDULE_TIME_SETTING_KEY },
            update: { value: input.scheduleTime },
            create: { key: SCHEDULE_TIME_SETTING_KEY, value: input.scheduleTime },
          }),
        ]
      : []),
  ]);
  return getTimesheetCleanupSettings();
}

export interface CronJobLogDto {
  id: string;
  jobName: string;
  status: number; // 1 = SUCCESS, 0 = FAILED
  statusLabel: "SUCCESS" | "FAILED";
  deletedCount: number;
  cutoffDate: string;
  startedAt: string;
  completedAt: string;
  errorMessage: string | null;
  createdAt: string;
}

export async function getLatestTimesheetCleanupLog(): Promise<CronJobLogDto | null> {
  const row = await prisma.cronJobLog.findFirst({
    where: { jobName: TIMESHEET_CLEANUP_JOB_NAME },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
  });

  if (!row) return null;

  return {
    id: row.id.toString(),
    jobName: row.jobName,
    status: row.status,
    statusLabel: row.status === 1 ? "SUCCESS" : "FAILED",
    deletedCount: row.deletedCount,
    cutoffDate: row.cutoffDate.toISOString().slice(0, 10),
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt.toISOString(),
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function runTimesheetCleanupJob(options?: { force?: boolean }) {
  if (isCleanupRunning) {
    return {
      skipped: true,
      reason: "Another execution of timesheet cleanup is already running.",
    };
  }

  const settings = await getTimesheetCleanupSettings();
  if (!options?.force && !settings.enabled) {
    return {
      skipped: true,
      reason: "Timesheet deletion cron job is disabled in Settings.",
    };
  }

  isCleanupRunning = true;
  const startedAt = new Date();
  const cutoffStr = calculateTwoMonthCutoffDate();
  const cutoffDate = parseUtcDate(cutoffStr);

  try {
    const deletedCount = await prisma.$transaction(async (tx) => {
      const res = await tx.timesheet.deleteMany({
        where: {
          date: { lt: cutoffDate },
          NOT: [
            { projectCode: { startsWith: "LEAVE-" } },
            { projectCode: { startsWith: "HOLIDAY" } },
          ],
        },
      });
      return res.count;
    });

    const completedAt = new Date();
    const log = await prisma.cronJobLog.create({
      data: {
        jobName: TIMESHEET_CLEANUP_JOB_NAME,
        status: 1,
        deletedCount,
        cutoffDate,
        startedAt,
        completedAt,
        errorMessage: null,
      },
    });

    return {
      skipped: false,
      status: 1,
      statusLabel: "SUCCESS" as const,
      deletedCount,
      cutoffDate: cutoffStr,
      logId: log.id.toString(),
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
    };
  } catch (err) {
    const completedAt = new Date();
    const errorMessage = err instanceof Error ? err.message : String(err);

    // Persist failure log independently of the rolled-back deletion transaction
    await prisma.cronJobLog.create({
      data: {
        jobName: TIMESHEET_CLEANUP_JOB_NAME,
        status: 0,
        deletedCount: 0,
        cutoffDate,
        startedAt,
        completedAt,
        errorMessage,
      },
    });

    return {
      skipped: false,
      status: 0,
      statusLabel: "FAILED" as const,
      deletedCount: 0,
      cutoffDate: cutoffStr,
      errorMessage,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
    };
  } finally {
    isCleanupRunning = false;
  }
}
