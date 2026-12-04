import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { employeePermissionSchema } from "@/validations/schemas";
import { updateEmployeePermissions } from "@/services/settings.service";

export async function PATCH(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = employeePermissionSchema.parse(body);
    const result = await updateEmployeePermissions(parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
