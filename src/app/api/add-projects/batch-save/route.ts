import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAddProjectWriteAccess } from "@/lib/rbac";
import { addProjectBatchSaveSchema } from "@/validations/schemas";
import { batchSaveAddProjects } from "@/services/addProject.service";

export async function POST(req: NextRequest) {
  try {
    const actor = await requireAddProjectWriteAccess();
    const body = await req.json();
    const parsed = addProjectBatchSaveSchema.parse(body);
    const result = await batchSaveAddProjects(parsed.rows, actor);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
