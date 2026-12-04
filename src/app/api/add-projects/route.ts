import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAddProjectReadAccess } from "@/lib/rbac";
import { listAddProjects } from "@/services/addProject.service";

export async function GET(req: NextRequest) {
  try {
    await requireAddProjectReadAccess();
    const { searchParams } = new URL(req.url);
    const rawFilter = searchParams.get("exportFilter");
    const exportFilter =
      rawFilter === "exported" || rawFilter === "non-exported" ? rawFilter : "all";
    const rows = await listAddProjects(exportFilter);
    return NextResponse.json({ rows });
  } catch (err) {
    return handleApiError(err);
  }
}
