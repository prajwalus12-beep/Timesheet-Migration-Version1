import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { calculateReportDateRange, type DateRangePreset } from "@/lib/dates";
import { listTimesheets } from "@/services/timesheet.service";
import { buildCleanTimesheetXlsx } from "@/integrations/excelExport";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireAuth();
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") as DateRangePreset) || "this_week";
    const startParam = searchParams.get("startDate");
    const endParam = searchParams.get("endDate");
    const empId = searchParams.get("empId") || undefined;
    const projectCode = searchParams.get("projectCode") || undefined;
    const leaveType = searchParams.get("leaveType") || undefined;

    const range =
      startParam && endParam
        ? { startDate: startParam, endDate: endParam }
        : calculateReportDateRange(preset, startParam, endParam);

    const rows = await listTimesheets(actor, {
      startDate: range.startDate,
      endDate: range.endDate,
      empId,
      projectCode,
      includeHolidays: leaveType === "HOLIDAY",
    });

    const exportable = leaveType
      ? rows.filter((r) =>
          leaveType === "HOLIDAY"
            ? r.projectCode === "HOLIDAY" || r.projectCode.startsWith("HOLIDAY-")
            : r.projectCode === leaveType
        )
      : rows.filter(
          (r) =>
            !r.projectCode.startsWith("LEAVE-") &&
            r.projectCode !== "HOLIDAY" &&
            !r.projectCode.startsWith("HOLIDAY-")
        );

    const buffer = await buildCleanTimesheetXlsx(exportable);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="timesheets_${range.startDate}_${range.endDate}.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
