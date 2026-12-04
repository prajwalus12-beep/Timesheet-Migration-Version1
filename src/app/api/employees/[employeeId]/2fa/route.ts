import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { adminSet2faSchema } from "@/validations/schemas";
import { adminSetEmployee2fa } from "@/services/employee.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ employeeId: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { employeeId } = await context.params;
    const body = await req.json();
    const parsed = adminSet2faSchema.parse(body);
    const result = await adminSetEmployee2fa(
      admin.username,
      decodeURIComponent(employeeId),
      parsed.enabled
    );
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
