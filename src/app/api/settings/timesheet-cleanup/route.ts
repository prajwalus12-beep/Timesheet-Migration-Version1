import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import {
  getLatestTimesheetCleanupLog,
  getTimesheetCleanupSettings,
  updateTimesheetCleanupSettings,
} from "@/services/timesheetCleanup.service";

const updateSchema = z.object({
  enabled: z.boolean(),
  scheduleTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Schedule time must be in HH:MM format.")
    .optional(),
});

export async function GET() {
  try {
    await requireAdmin();
    const [settings, latestLog] = await Promise.all([
      getTimesheetCleanupSettings(),
      getLatestTimesheetCleanupLog(),
    ]);
    return NextResponse.json({ settings, latestLog });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = updateSchema.parse(body);
    const settings = await updateTimesheetCleanupSettings(parsed);
    const latestLog = await getLatestTimesheetCleanupLog();
    return NextResponse.json({
      message: "Timesheet deletion cron settings saved.",
      settings,
      latestLog,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
