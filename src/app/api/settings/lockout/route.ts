import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin, requireAuth } from "@/lib/rbac";
import { lockoutScheduleSchema } from "@/validations/schemas";
import { getLockoutSchedule, saveLockoutSchedule } from "@/services/settings.service";

export async function GET() {
  try {
    await requireAuth();
    const schedule = await getLockoutSchedule();
    return NextResponse.json({ schedule });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = lockoutScheduleSchema.parse(body);
    const result = await saveLockoutSchedule(parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
