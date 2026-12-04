import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import { encryptFernet } from "@/lib/crypto";
import { formatUtcDate, parseUtcDate } from "@/lib/dates";

export async function listHolidays(year?: number) {
  const where: { deletedAt: null; holidayDate?: { gte: Date; lte: Date } } = {
    deletedAt: null,
  };
  if (year) {
    where.holidayDate = {
      gte: new Date(Date.UTC(year, 0, 1)),
      lte: new Date(Date.UTC(year, 11, 31)),
    };
  }

  const rows = await prisma.holiday.findMany({
    where,
    orderBy: { holidayDate: "asc" },
  });

  return rows.map((h) => ({
    id: h.id,
    holidayDate: formatUtcDate(h.holidayDate),
    holidayName: h.holidayName,
    isActive: h.isActive,
    createdBy: h.createdBy,
    createdAt: h.createdAt.toISOString(),
  }));
}

export async function createHolidayWithTimesheets(
  input: { holidayDate: string; holidayName: string; isActive?: boolean },
  actorEmployeeId: string
) {
  const dt = parseUtcDate(input.holidayDate);

  const dup = await prisma.holiday.findFirst({
    where: { holidayDate: dt, deletedAt: null },
  });
  if (dup) {
    throw new AppError(
      409,
      "DUPLICATE_HOLIDAY",
      `A holiday already exists on ${input.holidayDate} ('${dup.holidayName}').`
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const holiday = await tx.holiday.create({
      data: {
        holidayDate: dt,
        holidayName: input.holidayName,
        isActive: input.isActive ?? true,
        createdBy: actorEmployeeId,
        updatedBy: actorEmployeeId,
      },
    });

    if (holiday.isActive) {
      const sentinelCode = `HOLIDAY-${holiday.id}`;
      await tx.project.upsert({
        where: { projectCode: sentinelCode },
        update: { projectName: encryptFernet(holiday.holidayName), status: "Holiday" },
        create: {
          projectCode: sentinelCode,
          projectName: encryptFernet(holiday.holidayName),
          status: "Holiday",
        },
      });

      const activeEmps = await tx.employee.findMany({
        where: { status: 1, employeeId: { notIn: ["admin", "ADMIN"] } },
        select: { employeeId: true, employeeName: true },
      });

      if (activeEmps.length > 0) {
        await tx.timesheet.createMany({
          data: activeEmps.map((emp) => ({
            empId: emp.employeeId,
            empName: emp.employeeName,
            projectCode: sentinelCode,
            projectName: encryptFernet(holiday.holidayName),
            date: dt,
            hours: 8.0,
            phase: "Holiday",
            projectStatus: "Holiday",
            comment: `Company Holiday: ${holiday.holidayName}`,
          })),
        });
      }
    }

    return holiday;
  });

  return {
    message: "Holiday created successfully.",
    holiday: {
      id: result.id,
      holidayDate: formatUtcDate(result.holidayDate),
      holidayName: result.holidayName,
      isActive: result.isActive,
    },
  };
}

export async function updateHoliday(
  id: number,
  input: { holidayDate?: string; holidayName?: string; isActive?: boolean },
  actorEmployeeId: string
) {
  const existing = await prisma.holiday.findFirst({
    where: { id, deletedAt: null },
  });
  if (!existing) {
    throw new AppError(404, "HOLIDAY_NOT_FOUND", "Holiday not found.");
  }

  const newDate = input.holidayDate ? parseUtcDate(input.holidayDate) : existing.holidayDate;
  const newName = input.holidayName ?? existing.holidayName;
  const newActive = input.isActive ?? existing.isActive;

  if (input.holidayDate && input.holidayDate !== formatUtcDate(existing.holidayDate)) {
    const conflict = await prisma.holiday.findFirst({
      where: { holidayDate: newDate, deletedAt: null, id: { not: id } },
    });
    if (conflict) {
      throw new AppError(409, "DUPLICATE_HOLIDAY", `Another holiday exists on ${input.holidayDate}.`);
    }
  }

  const sentinelCode = `HOLIDAY-${id}`;

  const updated = await prisma.$transaction(async (tx) => {
    const h = await tx.holiday.update({
      where: { id },
      data: {
        holidayDate: newDate,
        holidayName: newName,
        isActive: newActive,
        updatedBy: actorEmployeeId,
      },
    });

    if (!newActive) {
      await tx.timesheet.deleteMany({ where: { projectCode: sentinelCode } });
    } else {
      await tx.timesheet.updateMany({
        where: { projectCode: sentinelCode },
        data: {
          date: newDate,
          projectName: encryptFernet(newName),
          comment: `Company Holiday: ${newName}`,
        },
      });
    }

    return h;
  });

  return {
    message: "Holiday updated successfully.",
    holiday: {
      id: updated.id,
      holidayDate: formatUtcDate(updated.holidayDate),
      holidayName: updated.holidayName,
      isActive: updated.isActive,
    },
  };
}

export async function deleteHoliday(id: number, actorEmployeeId: string) {
  const existing = await prisma.holiday.findFirst({ where: { id, deletedAt: null } });
  if (!existing) {
    throw new AppError(404, "HOLIDAY_NOT_FOUND", "Holiday not found.");
  }

  const sentinelCode = `HOLIDAY-${id}`;
  await prisma.$transaction([
    prisma.holiday.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: actorEmployeeId },
    }),
    prisma.timesheet.deleteMany({
      where: { projectCode: sentinelCode },
    }),
  ]);

  return { message: "Holiday deleted and associated holiday timesheet rows removed." };
}

export async function excludeHolidayForEmployee(
  holidayId: number,
  employeeId: string,
  actorEmployeeId: string
) {
  const holiday = await prisma.holiday.findFirst({
    where: { id: holidayId, deletedAt: null },
  });
  if (!holiday) {
    throw new AppError(404, "HOLIDAY_NOT_FOUND", "Holiday not found.");
  }

  const sentinelCode = `HOLIDAY-${holidayId}`;

  await prisma.$transaction([
    prisma.employeeHolidayExclusion.upsert({
      where: { employeeId_holidayId: { employeeId, holidayId } },
      update: {},
      create: {
        employeeId,
        holidayId,
        createdBy: actorEmployeeId,
      },
    }),
    prisma.timesheet.deleteMany({
      where: {
        empId: employeeId,
        OR: [{ projectCode: sentinelCode }, { projectCode: "HOLIDAY", date: holiday.holidayDate }],
      },
    }),
  ]);

  return { message: `Holiday '${holiday.holidayName}' excluded for employee.` };
}
