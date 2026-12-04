import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { calculateReportDateRange, type DateRangePreset } from "@/lib/dates";
import { generateReportSummary } from "@/services/report.service";
import { buildPhaseReportXlsx, buildStyledSummaryXlsx } from "@/integrations/excelExport";
import { buildBarReportPdf, buildPieReportPdf } from "@/integrations/pdfReport";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "summary-xlsx";
    const preset = (searchParams.get("preset") as DateRangePreset) || "this_week";
    const startParam = searchParams.get("startDate");
    const endParam = searchParams.get("endDate");

    const range =
      startParam && endParam
        ? { startDate: startParam, endDate: endParam }
        : calculateReportDateRange(preset, startParam, endParam);

    const summary = await generateReportSummary(range.startDate, range.endDate);

    if (type === "summary-xlsx") {
      const buf = await buildStyledSummaryXlsx(summary.period.weekdays, summary.employeeRows);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="summary_${range.startDate}_${range.endDate}.xlsx"`,
        },
      });
    }
    if (type === "phase-xlsx") {
      const buf = await buildPhaseReportXlsx(summary.projectSummary);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="phase_report_${range.startDate}_${range.endDate}.xlsx"`,
        },
      });
    }
    if (type === "incomplete-json") {
      return new NextResponse(JSON.stringify(summary.incompleteLogs, null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="incomplete_logs_${range.startDate}_${range.endDate}.json"`,
        },
      });
    }
    if (type === "pie-pdf") {
      const buf = await buildPieReportPdf(summary.pieSlices, range);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="pie_report_${range.startDate}_${range.endDate}.pdf"`,
        },
      });
    }
    if (type === "bar-pdf") {
      const buf = await buildBarReportPdf(summary.barSegments, range);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="bar_report_${range.startDate}_${range.endDate}.pdf"`,
        },
      });
    }

    throw new AppError(400, "INVALID_EXPORT_TYPE", `Unsupported export type '${type}'.`);
  } catch (err) {
    return handleApiError(err);
  }
}
