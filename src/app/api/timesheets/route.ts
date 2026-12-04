import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireActiveEmployee, requireAuth } from "@/lib/rbac";
import { createTimesheetSchema } from "@/validations/schemas";
import { calculateReportDateRange, type DateRangePreset } from "@/lib/dates";
import { createTimesheetEntry, listTimesheets } from "@/services/timesheet.service";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") as DateRangePreset) || "this_week";
    const startParam = searchParams.get("startDate");
    const endParam = searchParams.get("endDate");
    const empId = searchParams.get("empId") || undefined;
    const projectCode = searchParams.get("projectCode") || undefined;
    const includeHolidays = searchParams.get("includeHolidays") !== "false";

    const range =
      startParam && endParam
        ? { startDate: startParam, endDate: endParam }
        : calculateReportDateRange(preset, startParam, endParam);

    const entries = await listTimesheets(actor, {
      startDate: range.startDate,
      endDate: range.endDate,
      empId,
      projectCode,
      includeHolidays,
    });

    return NextResponse.json({
      entries,
      range,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActiveEmployee();
    const body = await req.json();
    const parsed = createTimesheetSchema.parse(body);
    const result = await createTimesheetEntry(actor, parsed);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
