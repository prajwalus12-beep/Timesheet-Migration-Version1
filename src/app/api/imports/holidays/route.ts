import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { importHolidaysFromRows, parseSpreadsheetFile } from "@/services/import.service";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError(400, "MISSING_FILE", "Please upload an Excel or CSV file.");
    }
    const { rows } = await parseSpreadsheetFile(file);
    const result = await importHolidaysFromRows(rows, admin.employeeId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
