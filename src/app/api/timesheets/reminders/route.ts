import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { processTimesheetReminders } from "@/services/reminder.service";

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json().catch(() => ({}));
    const forceResend = Boolean(body.forceResend);
    const result = await processTimesheetReminders({
      reminderType: "manual",
      forceResend,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
