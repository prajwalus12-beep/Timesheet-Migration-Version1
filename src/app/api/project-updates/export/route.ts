import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { exportProjectUpdatesWorkbook } from "@/services/projectUpdate.service";

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope") === "updated" ? "updated" : "all";
    const buffer = await exportProjectUpdatesWorkbook(scope);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="project_updates_${scope}.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
