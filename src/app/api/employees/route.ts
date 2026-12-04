import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin, requireAuth } from "@/lib/rbac";
import { createEmployeeSchema } from "@/validations/schemas";
import { createEmployee, listEmployees } from "@/services/employee.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const excludeAdmin = searchParams.get("excludeAdmin") === "true";
    const activeOnly = searchParams.get("activeOnly") === "true";

    const employees = await listEmployees({
      isAdmin: ctx.isAdmin,
      search,
      excludeAdmin,
      activeOnly,
    });
    return NextResponse.json({ employees });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = createEmployeeSchema.parse(body);
    const result = await createEmployee(parsed);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
