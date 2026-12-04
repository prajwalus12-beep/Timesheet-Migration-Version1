import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin, requireAuth } from "@/lib/rbac";
import { holidaySchema } from "@/validations/schemas";
import { createHolidayWithTimesheets, listHolidays } from "@/services/holiday.service";

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const yearParam = searchParams.get("year");
    const year = yearParam ? Number(yearParam) : undefined;
    const holidays = await listHolidays(year && !Number.isNaN(year) ? year : undefined);
    return NextResponse.json({ holidays });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = holidaySchema.parse(body);
    const result = await createHolidayWithTimesheets(parsed, admin.employeeId);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
