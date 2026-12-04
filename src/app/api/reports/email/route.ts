import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { calculateReportDateRange, type DateRangePreset } from "@/lib/dates";
import { getReportEmailSettings } from "@/services/settings.service";
import { sendReportEmail } from "@/services/report.service";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json().catch(() => ({}));
    const settings = await getReportEmailSettings();

    const preset = (body.preset as DateRangePreset) || settings.dateRangeFilter;
    const range =
      body.startDate && body.endDate
        ? { startDate: String(body.startDate), endDate: String(body.endDate) }
        : calculateReportDateRange(
            preset,
            settings.customStartDate,
            settings.customEndDate,
            settings.timezone
          );

    const recipients =
      Array.isArray(body.recipients) && body.recipients.length > 0
        ? body.recipients.map(String)
        : settings.recipients;

    const result = await sendReportEmail({
      startDate: range.startDate,
      endDate: range.endDate,
      recipients,
      triggerType: "manual",
      sentBy: admin.employeeName,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
