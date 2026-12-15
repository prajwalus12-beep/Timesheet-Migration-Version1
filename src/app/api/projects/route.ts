import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { listMasterProjects } from "@/services/project.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get("statusFilter") || undefined;
    const search = searchParams.get("search") || undefined;
    const assignedOnly = searchParams.get("assignedOnly") === "true";

    const projects = await listMasterProjects({
      statusFilter,
      search,
      assignedToEmployeeId: assignedOnly && !ctx.isAdmin ? ctx.employeeId : undefined,
    });
    return NextResponse.json(
      { projects },
      { headers: { "Cache-Control": "private, max-age=30" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
