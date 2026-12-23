import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { formatUtcDate, parseUtcDate } from "@/lib/dates";

export type CalendarEventKind = "HOLIDAY" | "CL" | "PL" | "SL" | "EL" | "UL" | "OTHER";

export interface CalendarHolidayDto {
  id: string;
  kind: "HOLIDAY";
  title: string;
  date: string;
  startDate: string;
  endDate: string;
  daysCount: number;
}

export interface CalendarLeaveDto {
  id: string;
  kind: Exclude<CalendarEventKind, "HOLIDAY">;
  leaveCode: string;
  leaveLabel: string;
  empId: string;
  empName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  dates: string[];
  hours: number;
  comment: string;
  status: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function mapLeaveCodeToKind(code: string): {
  kind: Exclude<CalendarEventKind, "HOLIDAY">;
  label: string;
} {
  const c = (code || "").trim().toUpperCase();
  if (c === "LEAVE-CL" || c === "CL") return { kind: "CL", label: "Casual Leave (CL)" };
  if (c === "LEAVE-PL" || c === "PL") return { kind: "PL", label: "Privilege Leave (PL)" };
  if (c === "LEAVE-SL" || c === "SL") return { kind: "SL", label: "Sick Leave (SL)" };
  if (c === "LEAVE-EL" || c === "EL") return { kind: "EL", label: "Earned Leave (EL)" };
  if (c === "LEAVE-UL" || c === "UL") return { kind: "UL", label: "Unpaid Leave (UL)" };
  return { kind: "OTHER", label: code.replace(/^LEAVE-/i, "") || "Leave" };
}

function isNextDay(prevDate: string, currDate: string): boolean {
  const p = parseUtcDate(prevDate).getTime();
  const c = parseUtcDate(currDate).getTime();
  return c - p === 86_400_000;
}

export async function GET(req: NextRequest) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(req.url);

    const startParam = searchParams.get("startDate") || "";
    const endParam = searchParams.get("endDate") || "";
    const requestedEmpId = searchParams.get("empId")?.trim() || "";

    if (!DATE_RE.test(startParam) || !DATE_RE.test(endParam)) {
      throw new AppError(400, "INVALID_DATE_RANGE", "Valid startDate and endDate (YYYY-MM-DD) are required.");
    }
    if (startParam > endParam) {
      throw new AppError(400, "INVALID_DATE_RANGE", "startDate must be on or before endDate.");
    }

    // Strict RBAC: Employees can only view their own leaves even if they tamper with empId query param
    const effectiveEmpId = actor.isAdmin
      ? requestedEmpId && requestedEmpId.toLowerCase() !== "all"
        ? requestedEmpId
        : undefined
      : actor.employeeId;

    const startDt = parseUtcDate(startParam);
    const endDt = parseUtcDate(endParam);

    const [holidayRows, leaveRows] = await Promise.all([
      prisma.holiday.findMany({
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
        orderBy: { holidayDate: "asc" },
      }),
      prisma.timesheet.findMany({
        where: {
          date: { gte: startDt, lte: endDt },
          projectCode: { startsWith: "LEAVE-" },
          ...(effectiveEmpId ? { empId: effectiveEmpId } : {}),
        },
        select: {
          id: true,
          empId: true,
          empName: true,
          projectCode: true,
          date: true,
          hours: true,
          comment: true,
        },
        orderBy: [{ empId: "asc" }, { projectCode: "asc" }, { date: "asc" }],
      }),
    ]);

    const holidays: CalendarHolidayDto[] = holidayRows.map((h) => {
      const dateStr = formatUtcDate(h.holidayDate);
      return {
        id: `HOLIDAY-${h.id}`,
        kind: "HOLIDAY",
        title: h.holidayName,
        date: dateStr,
        startDate: dateStr,
        endDate: dateStr,
        daysCount: 1,
      };
    });

    // Group consecutive identical leave records for the same employee + leave type into multi-day spans
    const groupedLeaves: CalendarLeaveDto[] = [];
    for (const r of leaveRows) {
      const empId = (r.empId || "").trim();
      const empName = (r.empName || empId || "Unknown").trim();
      const leaveCode = (r.projectCode || "LEAVE-OTHER").trim().toUpperCase();
      const dateStr = formatUtcDate(r.date);
      const { kind, label } = mapLeaveCodeToKind(leaveCode);
      const prev = groupedLeaves[groupedLeaves.length - 1];

      if (
        prev &&
        prev.empId === empId &&
        prev.leaveCode === leaveCode &&
        prev.endDate === dateStr
      ) {
        // Duplicate same-day entry — accumulate hours without inflating day count
        prev.hours = Number((prev.hours + (r.hours || 0)).toFixed(2));
        if (!prev.comment && r.comment) prev.comment = r.comment;
        continue;
      }

      if (
        prev &&
        prev.empId === empId &&
        prev.leaveCode === leaveCode &&
        isNextDay(prev.endDate, dateStr)
      ) {
        prev.endDate = dateStr;
        prev.dates.push(dateStr);
        prev.daysCount = prev.dates.length;
        prev.hours = Number((prev.hours + (r.hours || 0)).toFixed(2));
        if (!prev.comment && r.comment) prev.comment = r.comment;
      } else {
        groupedLeaves.push({
          id: `LEAVE-${r.id}`,
          kind,
          leaveCode,
          leaveLabel: label,
          empId,
          empName,
          startDate: dateStr,
          endDate: dateStr,
          daysCount: 1,
          dates: [dateStr],
          hours: Number((r.hours || 0).toFixed(2)),
          comment: r.comment || "",
          status: "Recorded",
        });
      }
    }

    return NextResponse.json(
      {
        range: { startDate: startParam, endDate: endParam },
        isAdmin: actor.isAdmin,
        holidays,
        leaves: groupedLeaves,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
