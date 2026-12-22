import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { calculateReportDateRange, type DateRangePreset } from "@/lib/dates";
import { getProjectAnalytics } from "@/services/analytics.service";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") as DateRangePreset) || "this_week";
    const startParam = searchParams.get("startDate");
    const endParam = searchParams.get("endDate");
    const projectCode = searchParams.get("projectCode") || undefined;
    const empId = searchParams.get("empId") || undefined;

    const range =
      startParam && endParam
        ? { startDate: startParam, endDate: endParam }
        : calculateReportDateRange(preset, startParam, endParam);

    const data = await getProjectAnalytics({
      startDate: range.startDate,
      endDate: range.endDate,
      projectCode,
      empId,
    });

    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
