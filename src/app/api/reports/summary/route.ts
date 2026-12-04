import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { calculateReportDateRange, type DateRangePreset } from "@/lib/dates";
import { generateReportSummary } from "@/services/report.service";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") as DateRangePreset) || "this_week";
    const startParam = searchParams.get("startDate");
    const endParam = searchParams.get("endDate");

    const range =
      startParam && endParam
        ? { startDate: startParam, endDate: endParam }
        : calculateReportDateRange(preset, startParam, endParam);

    const summary = await generateReportSummary(range.startDate, range.endDate);
    return NextResponse.json(summary);
  } catch (err) {
    return handleApiError(err);
  }
}
