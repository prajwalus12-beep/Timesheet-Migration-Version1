import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { timingSafeBearerCheck } from "@/lib/crypto";
import { requireAdmin } from "@/lib/rbac";
import { runScheduledJobs } from "@/services/cron.service";

export const maxDuration = 60;

async function handleCron(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const isBearerValid = timingSafeBearerCheck(authHeader, process.env.CRON_SECRET);

  let actorName = "cron-scheduler";
  let isManualFallback = false;

  if (!isBearerValid) {
    // Allow authenticated Admins to invoke manually as a fallback from Settings UI
    try {
      const admin = await requireAdmin();
      actorName = admin.employeeName;
      isManualFallback = true;
    } catch {
      throw new AppError(401, "UNAUTHORIZED_CRON", "Valid Bearer CRON_SECRET or Admin session required.");
    }
  }

  const { searchParams } = new URL(req.url);
  const rawJob = searchParams.get("job") || "all";
  const job =
    rawJob === "weekly-report" ||
    rawJob === "reminders" ||
    rawJob === "cleanup" ||
    rawJob === "timesheet-cleanup"
      ? rawJob
      : "all";
  const force = searchParams.get("force") === "true" || isManualFallback;

  const result = await runScheduledJobs({ job, force, actorName });
  return NextResponse.json(result);
}

export async function GET(req: NextRequest) {
  try {
    return await handleCron(req);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    return await handleCron(req);
  } catch (err) {
    return handleApiError(err);
  }
}
