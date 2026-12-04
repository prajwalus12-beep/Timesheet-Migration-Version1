import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { reportSettingsSchema } from "@/validations/schemas";
import { getReportEmailSettings, saveReportEmailSettings } from "@/services/settings.service";

export async function GET() {
  try {
    await requireAdmin();
    const settings = await getReportEmailSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = reportSettingsSchema.parse(body);
    const result = await saveReportEmailSettings(parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
