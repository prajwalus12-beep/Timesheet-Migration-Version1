import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAddProjectWriteAccess } from "@/lib/rbac";
import { addProjectIdsSchema } from "@/validations/schemas";
import { bulkDeleteAddProjects } from "@/services/addProject.service";

export async function POST(req: NextRequest) {
  try {
    await requireAddProjectWriteAccess();
    const body = await req.json();
    const parsed = addProjectIdsSchema.parse(body);
    const result = await bulkDeleteAddProjects(parsed.ids);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
