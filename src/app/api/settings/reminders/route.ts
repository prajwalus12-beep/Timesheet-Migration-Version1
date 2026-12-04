import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { reminderSettingsSchema } from "@/validations/schemas";
import { getReminderSettings, saveReminderSettings } from "@/services/settings.service";

export async function GET() {
  try {
    await requireAdmin();
    const settings = await getReminderSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = reminderSettingsSchema.parse(body);
    const result = await saveReminderSettings(parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
