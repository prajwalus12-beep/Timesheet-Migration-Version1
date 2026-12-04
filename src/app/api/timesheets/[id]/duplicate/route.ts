import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireActiveEmployee } from "@/lib/rbac";
import { duplicateTimesheetEntry } from "@/services/timesheet.service";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireActiveEmployee();
    const { id } = await context.params;
    const result = await duplicateTimesheetEntry(actor, decodeURIComponent(id));
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
