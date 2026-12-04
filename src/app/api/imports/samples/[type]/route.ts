import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { buildImportSampleXlsx } from "@/integrations/excelExport";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  try {
    await requireAdmin();
    const { type } = await context.params;
    if (
      type !== "employees" &&
      type !== "projects" &&
      type !== "assignments" &&
      type !== "holidays"
    ) {
      throw new AppError(400, "INVALID_SAMPLE_TYPE", "Sample type must be employees, projects, assignments, or holidays.");
    }
    const buffer = await buildImportSampleXlsx(type);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="sample_${type}.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
