import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { requireActiveEmployee } from "@/lib/rbac";
import { excludeHolidayForEmployee } from "@/services/holiday.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireActiveEmployee();
    const { id } = await context.params;
    const numId = Number(id);
    if (!Number.isInteger(numId)) throw new AppError(400, "INVALID_ID", "Invalid holiday ID.");

    let targetEmpId = actor.employeeId;
    if (actor.isAdmin) {
      const body = await req.json().catch(() => ({}));
      if (typeof body.employeeId === "string" && body.employeeId.trim()) {
        targetEmpId = body.employeeId.trim();
      }
    }

    const result = await excludeHolidayForEmployee(numId, targetEmpId, actor.employeeId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
