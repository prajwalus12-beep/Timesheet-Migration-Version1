import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { addProjectExportStatusSchema } from "@/validations/schemas";
import { markAddProjectsExportStatus } from "@/services/addProject.service";

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const parsed = addProjectExportStatusSchema.parse(body);
    const result = await markAddProjectsExportStatus(parsed.ids, parsed.exported, admin);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
