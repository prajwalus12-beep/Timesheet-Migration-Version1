import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { holidaySchema } from "@/validations/schemas";
import { deleteHoliday, updateHoliday } from "@/services/holiday.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const numId = Number(id);
    if (!Number.isInteger(numId)) throw new AppError(400, "INVALID_ID", "Invalid holiday ID.");
    const body = await req.json();
    const parsed = holidaySchema.partial().parse(body);
    const result = await updateHoliday(numId, parsed, admin.employeeId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const numId = Number(id);
    if (!Number.isInteger(numId)) throw new AppError(400, "INVALID_ID", "Invalid holiday ID.");
    const result = await deleteHoliday(numId, admin.employeeId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
