import { prisma } from "@/lib/prisma";
import { DEFAULT_TIMEZONE } from "@/config/constants";
import {
  enumerateWeekdays,
  formatUtcDate,
  getTodayInTimezone,
  getWeekBounds,
  parseUtcDate,
} from "@/lib/dates";
import { escapeHtml, sendMail } from "@/integrations/nodemailer";

export async function processTimesheetReminders(options: {
  reminderType: "manual" | "cron";
  forceResend?: boolean;
  targetDate?: string;
}) {
  const today = options.targetDate ?? getTodayInTimezone(DEFAULT_TIMEZONE);
  const { monday, sunday } = getWeekBounds(today);
  const allWeekdays = enumerateWeekdays(monday, sunday);
  const workingDaysSoFar = allWeekdays.filter((d) => d <= today);

  if (workingDaysSoFar.length === 0) {
    return { sentCount: 0, skippedCount: 0, failedCount: 0, details: [] };
  }

  const mondayDt = parseUtcDate(monday);
  const sundayDt = parseUtcDate(sunday);

  const [employees, timesheets, activeHolidays, exclusions, existingSentLogs] = await Promise.all([
    prisma.employee.findMany({
      where: {
        status: 1,
        employeeId: { notIn: ["admin", "ADMIN"] },
        OR: [{ empType: null }, { empType: { not: "Intern" } }],
      },
    }),
    prisma.timesheet.findMany({
      where: { date: { gte: mondayDt, lte: sundayDt } },
      select: { empId: true, date: true },
    }),
    prisma.holiday.findMany({
      where: {
        holidayDate: { gte: mondayDt, lte: sundayDt },
        isActive: true,
        deletedAt: null,
      },
    }),
    prisma.employeeHolidayExclusion.findMany(),
    prisma.timesheetReminderLog.findMany({
      where: { weekStartDate: mondayDt, status: 1 },
      select: { employeeId: true },
    }),
  ]);

  const loggedByEmp = new Map<string, Set<string>>();
  for (const ts of timesheets) {
    if (!ts.empId) continue;
    const set = loggedByEmp.get(ts.empId) ?? new Set<string>();
    set.add(formatUtcDate(ts.date));
    loggedByEmp.set(ts.empId, set);
  }

  const exclusionSet = new Set(exclusions.map((e) => `${e.employeeId}::${e.holidayId}`));
  const alreadySentSet = new Set(existingSentLogs.map((l) => l.employeeId));

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const details: Array<{ employeeId: string; status: string; missingDays: string[] }> = [];

  for (const emp of employees) {
    if (!emp.email) {
      skippedCount += 1;
      continue;
    }

    if (!options.forceResend && alreadySentSet.has(emp.employeeId)) {
      skippedCount += 1;
      details.push({ employeeId: emp.employeeId, status: "already_reminded", missingDays: [] });
      continue;
    }

    const empLogged = loggedByEmp.get(emp.employeeId) ?? new Set<string>();
    const missingDays = workingDaysSoFar.filter((dayStr) => {
      if (empLogged.has(dayStr)) return false;
      const holiday = activeHolidays.find((h) => formatUtcDate(h.holidayDate) === dayStr);
      if (holiday && !exclusionSet.has(`${emp.employeeId}::${holiday.id}`)) {
        return false; // Covered by un-excluded active holiday
      }
      return true;
    });

    if (missingDays.length === 0) {
      skippedCount += 1;
      continue;
    }

    const subject = `Timesheet Reminder: Missing entries for week of ${monday}`;
    const listHtml = missingDays.map((d) => `<li>${escapeHtml(d)}</li>`).join("");
    const html = `
      <p>Hi ${escapeHtml(emp.employeeName)},</p>
      <p>Please update your timesheet for the following working day(s) in week starting <strong>${escapeHtml(
        monday
      )}</strong>:</p>
      <ul>${listHtml}</ul>
      <p>Thank you,<br/>FMP Timesheet Administration</p>
    `;

    const mailRes = await sendMail({
      to: emp.email,
      subject,
      html,
      text: `Hi ${emp.employeeName}, please complete your timesheet for: ${missingDays.join(", ")}`,
    });

    await prisma.timesheetReminderLog.create({
      data: {
        employeeId: emp.employeeId,
        employeeEmail: emp.email,
        weekStartDate: mondayDt,
        reminderType: options.reminderType,
        missingDays,
        status: mailRes.success ? 1 : -1,
        errorMessage: mailRes.error || null,
        sentAt: mailRes.success ? new Date() : null,
      },
    });

    if (mailRes.success) {
      sentCount += 1;
      details.push({ employeeId: emp.employeeId, status: "sent", missingDays });
    } else {
      failedCount += 1;
      details.push({ employeeId: emp.employeeId, status: "failed", missingDays });
    }
  }

  return { sentCount, skippedCount, failedCount, weekStart: monday, details };
}

export async function cleanupOldReminderLogs(retentionDays = 28) {
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
  const deleted = await prisma.timesheetReminderLog.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return { deletedCount: deleted.count };
}
