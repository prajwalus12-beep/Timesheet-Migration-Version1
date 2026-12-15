import { prisma } from "@/lib/prisma";
import { decryptFernet } from "@/lib/crypto";
import { APP_SETTING_KEYS, formatPhaseLabel } from "@/config/constants";
import { enumerateDates, enumerateWeekdays, formatUtcDate, parseUtcDate } from "@/lib/dates";
import {
  buildPieDistribution,
  convertHoursToDays,
  segmentBarDays,
} from "@/lib/reportMetrics";
import { buildBarReportPdf } from "@/integrations/pdfReport";
import { escapeHtml, sendMail } from "@/integrations/nodemailer";
import { AppError } from "@/lib/apiResponse";

export async function generateReportSummary(startDate: string, endDate: string) {
  const startDt = parseUtcDate(startDate);
  const endDt = parseUtcDate(endDate);
  const weekdays = enumerateDates(startDate, endDate);
  const monFriWeekdays = enumerateWeekdays(startDate, endDate);
  const weekdaySet = new Set(monFriWeekdays);

  const [employees, timesheets, projects, activeHolidays, exclusions] = await Promise.all([
    prisma.employee.findMany({
      where: {
        status: 1,
        employeeId: { notIn: ["admin", "ADMIN"] },
        OR: [{ empType: null }, { empType: { not: "Intern" } }],
      },
      select: {
        employeeId: true,
        employeeName: true,
        slackId: true,
        email: true,
      },
      orderBy: { employeeName: "asc" },
    }),
    prisma.timesheet.findMany({
      where: { date: { gte: startDt, lte: endDt } },
      select: {
        empId: true,
        projectCode: true,
        projectName: true,
        date: true,
        hours: true,
        phase: true,
        projectStatus: true,
      },
    }),
    prisma.project.findMany({
      select: {
        projectCode: true,
        projectName: true,
        status: true,
      },
    }),
    prisma.holiday.findMany({
      where: { holidayDate: { gte: startDt, lte: endDt }, isActive: true, deletedAt: null },
      select: {
        id: true,
        holidayDate: true,
      },
    }),
    prisma.employeeHolidayExclusion.findMany({
      select: {
        employeeId: true,
        holidayId: true,
      },
    }),
  ]);

  const projectMeta = new Map<string, { name: string; status: string }>();
  for (const p of projects) {
    projectMeta.set(p.projectCode, {
      name: decryptFernet(p.projectName),
      status: p.status || "In progress",
    });
  }

  const exclusionSet = new Set(exclusions.map((e) => `${e.employeeId}::${e.holidayId}`));
  const holidayByDate = new Map(activeHolidays.map((h) => [formatUtcDate(h.holidayDate), h]));

  const empMap = new Map<
    string,
    {
      employeeId: string;
      employeeName: string;
      slackId: string | null;
      email: string | null;
      dailyHours: Record<string, number>;
      dailyLeaveLabel: Record<string, string>;
      coveredDates: Set<string>;
      totalHours: number;
      monFriHours: number;
    }
  >();

  for (const e of employees) {
    empMap.set(e.employeeId, {
      employeeId: e.employeeId,
      employeeName: e.employeeName,
      slackId: e.slackId,
      email: e.email,
      dailyHours: {},
      dailyLeaveLabel: {},
      coveredDates: new Set<string>(),
      totalHours: 0,
      monFriHours: 0,
    });
  }

  const projectHoursMap = new Map<
    string,
    {
      projectCode: string;
      projectName: string;
      status: string;
      totalHours: number;
      phases: Record<string, number>;
    }
  >();

  let totalHoursMonFri = 0;

  for (const ts of timesheets) {
    const dStr = formatUtcDate(ts.date);
    const pCode = ts.projectCode || "";
    const isLeaveOrHoliday =
      pCode.startsWith("LEAVE-") || pCode === "HOLIDAY" || pCode.startsWith("HOLIDAY-");

    if (ts.empId && empMap.has(ts.empId)) {
      const empRec = empMap.get(ts.empId)!;
      empRec.dailyHours[dStr] = (empRec.dailyHours[dStr] || 0) + ts.hours;
      if (pCode.startsWith("LEAVE-")) {
        empRec.dailyLeaveLabel[dStr] = pCode.replace("LEAVE-", "");
      } else if (pCode === "HOLIDAY" || pCode.startsWith("HOLIDAY-")) {
        empRec.dailyLeaveLabel[dStr] = "Holiday";
      }
      empRec.coveredDates.add(dStr);
      empRec.totalHours += ts.hours;
      if (weekdaySet.has(dStr)) {
        empRec.monFriHours += ts.hours;
        totalHoursMonFri += ts.hours;
      }
    }

    if (!isLeaveOrHoliday && pCode) {
      const meta = projectMeta.get(pCode);
      const pName = meta?.name || decryptFernet(ts.projectName) || pCode;
      const pStatus = meta?.status || ts.projectStatus || "In progress";
      const phaseName = formatPhaseLabel(ts.phase) || "Development";

      const pRec = projectHoursMap.get(pCode) ?? {
        projectCode: pCode,
        projectName: pName,
        status: pStatus,
        totalHours: 0,
        phases: {},
      };
      pRec.totalHours += ts.hours;
      pRec.phases[phaseName] = (pRec.phases[phaseName] || 0) + ts.hours;
      projectHoursMap.set(pCode, pRec);
    }
  }

  // Synthesize active un-excluded holidays into attendance coverage
  for (const [dStr, holiday] of holidayByDate.entries()) {
    for (const empRec of empMap.values()) {
      if (exclusionSet.has(`${empRec.employeeId}::${holiday.id}`)) continue;
      if (!empRec.coveredDates.has(dStr)) {
        empRec.coveredDates.add(dStr);
        empRec.dailyHours[dStr] = (empRec.dailyHours[dStr] || 0) + 8.0;
        if (weekdaySet.has(dStr)) {
          empRec.monFriHours += 8.0;
          totalHoursMonFri += 8.0;
        }
      }
    }
  }

  let completedCount = 0;
  let uncompletedCount = 0;

  const employeeRows = Array.from(empMap.values()).map((emp) => {
    const missingWeekdays = monFriWeekdays.filter((d) => !emp.coveredDates.has(d));
    const underEightWeekdays = monFriWeekdays.filter((d) => (emp.dailyHours[d] || 0) < 8.0);
    const completed = missingWeekdays.length === 0 && monFriWeekdays.length > 0;

    if (completed) completedCount += 1;
    else uncompletedCount += 1;

    return {
      employeeId: emp.employeeId,
      employeeName: emp.employeeName,
      slackId: emp.slackId,
      email: emp.email,
      completed,
      statusLabel: completed ? "✅ Completed" : "❌ Incomplete",
      totalHours: Number(emp.totalHours.toFixed(2)),
      totalDays: convertHoursToDays(emp.totalHours),
      monFriHours: Number(emp.monFriHours.toFixed(2)),
      dailyHours: emp.dailyHours,
      dailyLeaveLabel: emp.dailyLeaveLabel,
      missingWeekdays,
      underEightWeekdays,
    };
  });

  const projectSummary = Array.from(projectHoursMap.values())
    .map((p) => ({
      projectCode: p.projectCode,
      projectName: p.projectName,
      status: p.status,
      totalHours: Number(p.totalHours.toFixed(2)),
      totalDays: convertHoursToDays(p.totalHours),
      phases: p.phases,
    }))
    .sort((a, b) => b.totalDays - a.totalDays);

  const pieSlices = buildPieDistribution(projectSummary);
  const barSegments = segmentBarDays(projectSummary.slice(0, 30));

  const incompleteLogs = employeeRows
    .filter((e) => e.underEightWeekdays.length > 0)
    .map((e) => ({
      employeeId: e.employeeId,
      employeeName: e.employeeName,
      slackId: e.slackId,
      email: e.email,
      incompleteDates: e.underEightWeekdays.map((d) => ({
        date: d,
        loggedHours: e.dailyHours[d] || 0,
      })),
    }));

  return {
    period: { startDate, endDate, weekdays },
    kpis: {
      totalEmployees: employeeRows.length,
      completedEmployees: completedCount,
      uncompletedEmployees: uncompletedCount,
      totalHoursMonFri: Number(totalHoursMonFri.toFixed(2)),
      totalDaysMonFri: convertHoursToDays(totalHoursMonFri),
    },
    employeeRows,
    projectSummary,
    pieSlices,
    barSegments,
    incompleteLogs,
  };
}

export async function sendReportEmail(options: {
  startDate: string;
  endDate: string;
  recipients: string[];
  triggerType: "manual" | "cron";
  sentBy: string;
}) {
  if (options.recipients.length === 0) {
    throw new AppError(400, "NO_RECIPIENTS", "At least one recipient email is required.");
  }

  const summary = await generateReportSummary(options.startDate, options.endDate);
  const barPdf = await buildBarReportPdf(summary.barSegments, {
    startDate: options.startDate,
    endDate: options.endDate,
  });

  const subject = `FMP Weekly Timesheet Report (${options.startDate} to ${options.endDate})`;
  const html = `
    <h2>FMP Timesheet Summary Report</h2>
    <p><strong>Period:</strong> ${escapeHtml(options.startDate)} to ${escapeHtml(options.endDate)}</p>
    <ul>
      <li>Total Active Employees: ${summary.kpis.totalEmployees}</li>
      <li>Completed: ${summary.kpis.completedEmployees}</li>
      <li>Incomplete: ${summary.kpis.uncompletedEmployees}</li>
      <li>Total Mon–Fri Hours: ${summary.kpis.totalHoursMonFri}h (${summary.kpis.totalDaysMonFri.toFixed(
        2
      )} days)</li>
    </ul>
    <p>The Project Effort Bar Chart PDF report is attached.</p>
  `;

  const mailRes = await sendMail({
    to: options.recipients,
    subject,
    html,
    attachments: [
      {
        filename: `project_effort_${options.startDate}_${options.endDate}.pdf`,
        content: barPdf,
      },
    ],
  });

  await prisma.reportEmailHistory.create({
    data: {
      recipientEmails: options.recipients.join(", "),
      reportPeriodStart: parseUtcDate(options.startDate),
      reportPeriodEnd: parseUtcDate(options.endDate),
      status: mailRes.success ? 1 : -1,
      errorMessage: mailRes.error || null,
      triggerType: options.triggerType,
      sentBy: options.sentBy,
      emailSubject: subject,
      totalEmployees: summary.kpis.totalEmployees,
      totalEntries: summary.employeeRows.length,
      totalProjects: summary.projectSummary.length,
      totalDays: summary.kpis.totalDaysMonFri,
    },
  });

  if (mailRes.success) {
    await prisma.appSetting.upsert({
      where: { key: APP_SETTING_KEYS.REPORT_EMAIL_LAST_SENT },
      update: { value: new Date().toISOString() },
      create: { key: APP_SETTING_KEYS.REPORT_EMAIL_LAST_SENT, value: new Date().toISOString() },
    });
  } else {
    throw new AppError(500, "REPORT_EMAIL_FAILED", mailRes.error || "Failed to send report email.");
  }

  return {
    message: `Report email sent to ${options.recipients.length} recipient(s).`,
    kpis: summary.kpis,
  };
}
