import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { updateEmployeeSchema } from "@/validations/schemas";
import { getEmployeeById, updateEmployee } from "@/services/employee.service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAdmin();
    const { employeeId } = await context.params;
    const employee = await getEmployeeById(decodeURIComponent(employeeId));
    return NextResponse.json({ employee });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    await requireAdmin();
    const { employeeId } = await context.params;
    const body = await req.json();
    const parsed = updateEmployeeSchema.parse(body);
    const result = await updateEmployee(decodeURIComponent(employeeId), parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
