import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAddProjectReadAccess } from "@/lib/rbac";
import { exportAddProjectsWorkbook } from "@/services/addProject.service";

export async function GET(req: NextRequest) {
  try {
    await requireAddProjectReadAccess();
    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") === "ts" ? "ts" : "fmp";
    const rawFilter = searchParams.get("exportFilter");
    const exportFilter =
      rawFilter === "exported" || rawFilter === "non-exported" ? rawFilter : "all";
    const idsParam = searchParams.get("ids");
    const ids = idsParam ? idsParam.split(",").filter(Boolean) : undefined;

    const buffer = await exportAddProjectsWorkbook(format, exportFilter, ids);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="add_projects_${format}.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
