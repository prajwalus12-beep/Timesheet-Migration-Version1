import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import { invalidateAnalyticsCache } from "@/services/analytics.service";
import { decryptFernet, encryptFernet } from "@/lib/crypto";
import {
  DEFAULT_TIMEZONE,
  LEAVE_TYPES,
  formatPhaseLabel,
  normalizePhaseToCode,
} from "@/config/constants";
import {
  enumerateDates,
  formatUtcDate,
  getCurrentCycleDates,
  getTodayInTimezone,
  getWeekBounds,
  parseUtcDate,
} from "@/lib/dates";
import type { AuthenticatedContext } from "@/lib/rbac";

const EMPLOYEE_EDIT_WINDOW_DAYS = 21;

/**
 * Returns the earliest date (YYYY-MM-DD) within the rolling 21-calendar-day (3-week) window
 * including todayStr (i.e. today minus 20 days = 21 total calendar days).
 */
export function getEmployeeMinAllowedDate(todayStr: string): string {
  const dt = parseUtcDate(todayStr);
  dt.setUTCDate(dt.getUTCDate() - (EMPLOYEE_EDIT_WINDOW_DAYS - 1));
  return formatUtcDate(dt);
}

export interface TimesheetRowDto {
  id: string; // numeric string or "HOLIDAY-<hid>-<empId>"
  isVirtualHoliday: boolean;
  holidayId?: number;
  empId: string;
  empName: string;
  projectCode: string;
  projectName: string;
  date: string;
  hours: number;
  phase: string;
  phaseLabel: string;
  projectStatus: string;
  comment: string;
  isLocked?: boolean;
}

async function checkDatesConflictsForWorkLog(
  employeeId: string,
  dateStrs: string[]
): Promise<void> {
  if (dateStrs.length === 0) return;
  const dateObjs = dateStrs.map((d) => parseUtcDate(d));

  const [leaveRows, activeHolidays, exclusions] = await Promise.all([
    prisma.timesheet.findMany({
      where: {
        empId: employeeId,
        date: { in: dateObjs },
        projectCode: { startsWith: "LEAVE-" },
      },
      select: { date: true, projectCode: true },
    }),
    prisma.holiday.findMany({
      where: {
        holidayDate: { in: dateObjs },
        isActive: true,
        deletedAt: null,
      },
      select: { id: true, holidayDate: true, holidayName: true },
    }),
    prisma.employeeHolidayExclusion.findMany({
      where: { employeeId },
      select: { holidayId: true },
    }),
  ]);

  if (leaveRows.length > 0) {
    throw new AppError(
      409,
      "LEAVE_CONFLICT",
      "A leave entry already exists for this date. You cannot add a timesheet entry."
    );
  }

  const excludedIds = new Set(exclusions.map((e) => e.holidayId));
  const blockingHoliday = activeHolidays.find((h) => !excludedIds.has(h.id));
  if (blockingHoliday) {
    throw new AppError(
      409,
      "HOLIDAY_CONFLICT",
      `This date (${formatUtcDate(blockingHoliday.holidayDate)}) is configured as a Holiday ('${
        blockingHoliday.holidayName
      }'). If you worked on this day, please remove the holiday entry from your timesheet first.`
    );
  }
}

async function checkDateConflictsForWorkLog(
  employeeId: string,
  dateStr: string
): Promise<void> {
  return checkDatesConflictsForWorkLog(employeeId, [dateStr]);
}

export async function listTimesheets(
  actor: AuthenticatedContext,
  options: {
    startDate: string;
    endDate: string;
    empId?: string;
    projectCode?: string;
    includeHolidays?: boolean;
  }
): Promise<TimesheetRowDto[]> {
  const targetEmpId = actor.isAdmin ? options.empId : actor.employeeId;
  const startDt = parseUtcDate(options.startDate);
  const endDt = parseUtcDate(options.endDate);

  const needHolidays = options.includeHolidays !== false && !options.projectCode;

  const [rows, activeHolidays, exclusions] = await Promise.all([
    prisma.timesheet.findMany({
      where: {
        date: { gte: startDt, lte: endDt },
        ...(targetEmpId ? { empId: targetEmpId } : {}),
        ...(options.projectCode ? { projectCode: options.projectCode } : {}),
      },
      select: {
        id: true,
        empId: true,
        empName: true,
        projectCode: true,
        projectName: true,
        date: true,
        hours: true,
        phase: true,
        projectStatus: true,
        comment: true,
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
    needHolidays
      ? prisma.holiday.findMany({
          where: {
            holidayDate: { gte: startDt, lte: endDt },
            isActive: true,
            deletedAt: null,
          },
          select: {
            id: true,
            holidayDate: true,
            holidayName: true,
          },
        })
      : Promise.resolve([]),
    needHolidays
      ? prisma.employeeHolidayExclusion.findMany({
          where: targetEmpId ? { employeeId: targetEmpId } : undefined,
          select: { employeeId: true, holidayId: true },
        })
      : Promise.resolve([]),
  ]);

  // Only query active employees if there are actually active holidays to synthesize and caller is Admin
  const targetEmployees =
    needHolidays && activeHolidays.length > 0
      ? !actor.isAdmin
        ? [{ employeeId: actor.employeeId, employeeName: actor.employeeName }]
        : await prisma.employee.findMany({
            where: {
              status: 1,
              employeeId: targetEmpId ? targetEmpId : { notIn: ["admin", "ADMIN"] },
            },
            select: { employeeId: true, employeeName: true },
          })
      : [];

  const dtos: TimesheetRowDto[] = rows.map((r) => {
    const pCode = r.projectCode || "";
    const isHolidayRow = pCode === "HOLIDAY" || pCode.startsWith("HOLIDAY-");
    const parsedHolidayId = pCode.startsWith("HOLIDAY-")
      ? Number(pCode.replace("HOLIDAY-", ""))
      : undefined;

    return {
      id: String(r.id),
      isVirtualHoliday: false,
      holidayId: parsedHolidayId && !Number.isNaN(parsedHolidayId) ? parsedHolidayId : undefined,
      empId: r.empId || "",
      empName: r.empName || "",
      projectCode: pCode,
      projectName: decryptFernet(r.projectName),
      date: formatUtcDate(r.date),
      hours: r.hours,
      phase: r.phase || "",
      phaseLabel: isHolidayRow ? "Holiday" : formatPhaseLabel(r.phase),
      projectStatus: r.projectStatus || "",
      comment: r.comment || "",
    };
  });

  // Dynamically synthesize missing un-excluded holidays
  if (options.includeHolidays !== false && activeHolidays.length > 0 && !options.projectCode) {
    const exclusionSet = new Set(exclusions.map((e) => `${e.employeeId}::${e.holidayId}`));
    const existingHolidayKey = new Set(
      dtos
        .filter((d) => d.projectCode === "HOLIDAY" || d.projectCode.startsWith("HOLIDAY-"))
        .map((d) => `${d.empId}::${d.date}`)
    );

    for (const h of activeHolidays) {
      const hDateStr = formatUtcDate(h.holidayDate);
      for (const emp of targetEmployees) {
        if (exclusionSet.has(`${emp.employeeId}::${h.id}`)) continue;
        if (existingHolidayKey.has(`${emp.employeeId}::${hDateStr}`)) continue;
        dtos.push({
          id: `HOLIDAY-${h.id}-${emp.employeeId}`,
          isVirtualHoliday: true,
          holidayId: h.id,
          empId: emp.employeeId,
          empName: emp.employeeName,
          projectCode: `HOLIDAY-${h.id}`,
          projectName: h.holidayName,
          date: hDateStr,
          hours: 8.0,
          phase: "Holiday",
          phaseLabel: "Holiday",
          projectStatus: "Holiday",
          comment: `Company Holiday: ${h.holidayName}`,
        });
      }
    }
  }

  const currentCycle = getCurrentCycleDates(getTodayInTimezone(DEFAULT_TIMEZONE));

  dtos.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const numA = Number(a.id);
    const numB = Number(b.id);
    if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numB - numA;
    return a.id < b.id ? 1 : -1;
  });

  const todayForLock = getTodayInTimezone(DEFAULT_TIMEZONE);
  const minAllowedDate = getEmployeeMinAllowedDate(todayForLock);

  return dtos.map((d) => ({
    ...d,
    isLocked:
      !actor.isAdmin && (d.date < currentCycle.startDate || d.date < minAllowedDate),
  }));
}

export async function createTimesheetEntry(
  actor: AuthenticatedContext,
  input: {
    projectCode: string;
    date?: string;
    dates?: string[];
    hours: number;
    phase: string;
    comment: string;
  }
) {
  const targetDates = Array.from(
    new Set(input.dates && input.dates.length > 0 ? input.dates : input.date ? [input.date] : [])
  ).sort();

  if (targetDates.length === 0) {
    throw new AppError(400, "MISSING_DATE", "At least one date is required.");
  }

  const today = getTodayInTimezone(DEFAULT_TIMEZONE);
  const { sunday } = getWeekBounds(today);
  const minAllowedDate = getEmployeeMinAllowedDate(today);

  for (const d of targetDates) {
    if (d > sunday) {
      throw new AppError(
        400,
        "FUTURE_WEEK_DISALLOWED",
        `Cannot log hours beyond the current week (ending ${sunday}).`
      );
    }
    if (!actor.isAdmin && d < minAllowedDate) {
      throw new AppError(
        403,
        "DATE_OUT_OF_RANGE",
        "Employees can only add or edit timesheet entries within the last 3 weeks (21 days)."
      );
    }
  }

  const [, project] = await Promise.all([
    checkDatesConflictsForWorkLog(actor.employeeId, targetDates),
    prisma.project.findUnique({
      where: { projectCode: input.projectCode },
    }),
  ]);

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", `Project '${input.projectCode}' not found.`);
  }

  const encryptedName = encryptFernet(decryptFernet(project.projectName));
  const phaseCode = normalizePhaseToCode(input.phase);
  const status = project.status || "In progress";
  const comment = input.comment.trim();

  await prisma.timesheet.createMany({
    data: targetDates.map((d) => ({
      empId: actor.employeeId,
      empName: actor.employeeName,
      projectCode: project.projectCode,
      projectName: encryptedName,
      date: parseUtcDate(d),
      hours: input.hours,
      phase: phaseCode,
      projectStatus: status,
      comment,
    })),
  });

  invalidateAnalyticsCache();

  return {
    count: targetDates.length,
    message:
      targetDates.length === 1
        ? "Entry added successfully."
        : `${targetDates.length} entries added successfully.`,
  };
}

export async function updateTimesheetEntry(
  actor: AuthenticatedContext,
  idParam: string,
  input: {
    projectCode?: string;
    date?: string;
    dates?: string[];
    hours?: number;
    phase?: string;
    comment?: string;
  }
) {
  if (idParam.startsWith("HOLIDAY-")) {
    throw new AppError(400, "CANNOT_EDIT_HOLIDAY", "Holiday rows cannot be edited. Delete to override.");
  }

  const id = Number(idParam);
  if (!Number.isInteger(id)) {
    throw new AppError(400, "INVALID_ID", "Invalid timesheet entry ID.");
  }

  const existing = await prisma.timesheet.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, "ENTRY_NOT_FOUND", "Timesheet entry not found.");
  }

  if (!actor.isAdmin && existing.empId !== actor.employeeId) {
    throw new AppError(403, "FORBIDDEN", "You can only edit your own timesheet entries.");
  }

  const existingDateStr = formatUtcDate(existing.date);
  const targetDates = Array.from(
    new Set(
      input.dates && input.dates.length > 0
        ? input.dates
        : [input.date ?? existingDateStr]
    )
  ).sort();
  const nextDateStr = targetDates[0];

  if (!actor.isAdmin) {
    const today = getTodayInTimezone(DEFAULT_TIMEZONE);
    const currentCycle = getCurrentCycleDates(today);
    const minAllowedDate = getEmployeeMinAllowedDate(today);
    if (existingDateStr < currentCycle.startDate) {
      throw new AppError(
        403,
        "CYCLE_LOCKED",
        `Entries from previous 4-week cycles (before ${currentCycle.startDate}) are locked and read-only.`
      );
    }
    if (existingDateStr < minAllowedDate) {
      throw new AppError(
        403,
        "DATE_OUT_OF_RANGE",
        "Employees can only add or edit timesheet entries within the last 3 weeks (21 days)."
      );
    }
    const { sunday } = getWeekBounds(today);
    for (const d of targetDates) {
      if (d > sunday) {
        throw new AppError(
          400,
          "FUTURE_WEEK_DISALLOWED",
          `Cannot log hours beyond the current week (ending ${sunday}).`
        );
      }
      if (d < minAllowedDate) {
        throw new AppError(
          403,
          "DATE_OUT_OF_RANGE",
          "Employees can only add or edit timesheet entries within the last 3 weeks (21 days)."
        );
      }
    }
  }

  const isLeave = (existing.projectCode || "").startsWith("LEAVE-");
  const changedOrExtraDates = targetDates.filter((d) => d !== existingDateStr);
  if (!isLeave && changedOrExtraDates.length > 0 && existing.empId) {
    await checkDatesConflictsForWorkLog(existing.empId, changedOrExtraDates);
  }

  let nextProjectName = existing.projectName;
  let nextProjectStatus = existing.projectStatus;
  let nextProjectCode = existing.projectCode;

  if (input.projectCode && input.projectCode !== existing.projectCode) {
    const proj = await prisma.project.findUnique({ where: { projectCode: input.projectCode } });
    if (!proj) throw new AppError(404, "PROJECT_NOT_FOUND", "Selected project not found.");
    nextProjectCode = proj.projectCode;
    nextProjectName = encryptFernet(decryptFernet(proj.projectName));
    nextProjectStatus = proj.status || "In progress";
  }

  const finalHours = input.hours ?? existing.hours;
  const finalPhase = input.phase !== undefined ? normalizePhaseToCode(input.phase) : existing.phase;
  const finalComment = input.comment !== undefined ? input.comment.trim() : existing.comment;
  const extraDates = targetDates.slice(1);

  await prisma.$transaction(async (tx) => {
    await tx.timesheet.update({
      where: { id },
      data: {
        projectCode: nextProjectCode,
        projectName: nextProjectName,
        projectStatus: nextProjectStatus,
        date: parseUtcDate(nextDateStr),
        hours: finalHours,
        phase: finalPhase,
        comment: finalComment,
      },
    });

    if (extraDates.length > 0) {
      await tx.timesheet.createMany({
        data: extraDates.map((d) => ({
          empId: existing.empId,
          empName: existing.empName,
          projectCode: nextProjectCode,
          projectName: nextProjectName,
          date: parseUtcDate(d),
          hours: finalHours,
          phase: finalPhase,
          projectStatus: nextProjectStatus,
          comment: finalComment,
        })),
      });
    }
  });

  invalidateAnalyticsCache();

  return {
    message:
      extraDates.length > 0
        ? `Updated entry and created ${extraDates.length} additional date record(s).`
        : "Timesheet entry updated successfully.",
  };
}

export async function deleteOrOverrideTimesheetEntry(
  actor: AuthenticatedContext,
  idParam: string
) {
  // Handle virtual holiday ID: "HOLIDAY-<holidayId>-<employeeId>"
  if (idParam.startsWith("HOLIDAY-")) {
    const parts = idParam.split("-");
    const holidayId = Number(parts[1]);
    const targetEmpId = parts.slice(2).join("-") || actor.employeeId;
    if (!Number.isInteger(holidayId)) {
      throw new AppError(400, "INVALID_ID", "Invalid holiday identifier.");
    }
    if (!actor.isAdmin && targetEmpId !== actor.employeeId) {
      throw new AppError(403, "FORBIDDEN", "Cannot override another employee's holiday.");
    }

    await prisma.$transaction([
      prisma.employeeHolidayExclusion.upsert({
        where: { employeeId_holidayId: { employeeId: targetEmpId, holidayId } },
        update: {},
        create: { employeeId: targetEmpId, holidayId, createdBy: actor.employeeId },
      }),
      prisma.timesheet.deleteMany({
        where: { empId: targetEmpId, projectCode: `HOLIDAY-${holidayId}` },
      }),
    ]);

    return { message: "Holiday entry removed from your timesheet." };
  }

  const id = Number(idParam);
  if (!Number.isInteger(id)) {
    throw new AppError(400, "INVALID_ID", "Invalid timesheet entry ID.");
  }

  const existing = await prisma.timesheet.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, "ENTRY_NOT_FOUND", "Timesheet entry not found.");
  }

  if (!actor.isAdmin && existing.empId !== actor.employeeId) {
    throw new AppError(403, "FORBIDDEN", "You can only delete your own timesheet entries.");
  }

  const pCode = existing.projectCode || "";
  if (pCode.startsWith("HOLIDAY-") && existing.empId) {
    const holidayId = Number(pCode.replace("HOLIDAY-", ""));
    if (Number.isInteger(holidayId)) {
      await prisma.$transaction([
        prisma.employeeHolidayExclusion.upsert({
          where: { employeeId_holidayId: { employeeId: existing.empId, holidayId } },
          update: {},
          create: {
            employeeId: existing.empId,
            holidayId,
            createdBy: actor.employeeId,
          },
        }),
        prisma.timesheet.delete({ where: { id } }),
      ]);
      return { message: "Holiday entry removed and excluded for this employee." };
    }
  }

  if (!actor.isAdmin) {
    const today = getTodayInTimezone(DEFAULT_TIMEZONE);
    const currentCycle = getCurrentCycleDates(today);
    const entryDate = formatUtcDate(existing.date);
    if (entryDate < currentCycle.startDate) {
      throw new AppError(
        403,
        "CYCLE_LOCKED",
        `Entries from previous 4-week cycles (before ${currentCycle.startDate}) are locked and read-only.`
      );
    }
    const { monday, sunday } = getWeekBounds(today);
    if (entryDate < monday || entryDate > sunday) {
      throw new AppError(
        403,
        "WEEK_LOCKED",
        `Employees can only delete entries within the current week (${monday} to ${sunday}).`
      );
    }
  }

  await prisma.timesheet.delete({ where: { id } });
  invalidateAnalyticsCache();
  return { message: "Timesheet entry deleted successfully." };
}

export async function duplicateTimesheetEntry(actor: AuthenticatedContext, idParam: string) {
  if (idParam.startsWith("HOLIDAY-")) {
    throw new AppError(400, "CANNOT_DUPLICATE_HOLIDAY", "Holiday entries cannot be duplicated.");
  }
  const id = Number(idParam);
  if (!Number.isInteger(id)) throw new AppError(400, "INVALID_ID", "Invalid entry ID.");

  const existing = await prisma.timesheet.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "ENTRY_NOT_FOUND", "Timesheet entry not found.");

  if (!actor.isAdmin && existing.empId !== actor.employeeId) {
    throw new AppError(403, "FORBIDDEN", "You can only duplicate your own entries.");
  }

  const entryDate = formatUtcDate(existing.date);
  const pCode = existing.projectCode || "";
  if (!pCode.startsWith("LEAVE-") && pCode !== "HOLIDAY" && existing.empId) {
    await checkDateConflictsForWorkLog(existing.empId, entryDate);
  }

  const copy = await prisma.timesheet.create({
    data: {
      empId: existing.empId,
      empName: existing.empName,
      projectCode: existing.projectCode,
      projectName: existing.projectName,
      date: existing.date,
      hours: existing.hours,
      phase: existing.phase,
      projectStatus: existing.projectStatus,
      comment: existing.comment,
    },
  });

  return { id: copy.id, message: "Entry duplicated successfully." };
}

export async function createLeaveRange(
  actor: AuthenticatedContext,
  input: {
    leaveTypeCode: "LEAVE-CL" | "LEAVE-SL" | "LEAVE-PL" | "LEAVE-UL" | "HOLIDAY";
    startDate: string;
    endDate: string;
    comment?: string;
  }
) {
  const leaveMeta = LEAVE_TYPES.find((l) => l.code === input.leaveTypeCode);
  if (!leaveMeta) {
    throw new AppError(400, "INVALID_LEAVE_TYPE", "Invalid leave type selected.");
  }

  const dates = enumerateDates(input.startDate, input.endDate);
  if (dates.length === 0 || dates.length > 60) {
    throw new AppError(400, "INVALID_DATE_RANGE", "Leave range must be between 1 and 60 days.");
  }

  const dateObjs = dates.map((d) => parseUtcDate(d));
  const existingWorkLogs = await prisma.timesheet.findMany({
    where: {
      empId: actor.employeeId,
      date: { in: dateObjs },
      NOT: [
        { projectCode: { startsWith: "LEAVE-" } },
        { projectCode: "HOLIDAY" },
        { projectCode: { startsWith: "HOLIDAY-" } },
      ],
    },
    select: { date: true },
  });
  if (existingWorkLogs.length > 0) {
    throw new AppError(
      409,
      "TIMESHEET_CONFLICT",
      "A timesheet entry already exists for this date. You cannot add a leave entry."
    );
  }

  const isHoliday = input.leaveTypeCode === "HOLIDAY";
  const statusLabel = isHoliday ? "Holiday" : "Approved Leave";
  const encryptedName = encryptFernet(leaveMeta.name);
  const commentText = input.comment?.trim() || leaveMeta.name;

  await prisma.$transaction(async (tx) => {
    await tx.project.upsert({
      where: { projectCode: leaveMeta.code },
      update: {},
      create: {
        projectCode: leaveMeta.code,
        projectName: encryptedName,
        status: isHoliday ? "Holiday" : "Leave",
      },
    });

    await tx.timesheet.createMany({
      data: dates.map((d) => ({
        empId: actor.employeeId,
        empName: actor.employeeName,
        projectCode: leaveMeta.code,
        projectName: encryptedName,
        date: parseUtcDate(d),
        hours: 8.0,
        phase: isHoliday ? "Holiday" : "1",
        projectStatus: statusLabel,
        comment: commentText,
      })),
    });
  });

  return {
    message: `Logged ${dates.length} day(s) of ${leaveMeta.name}.`,
    daysCount: dates.length,
  };
}
