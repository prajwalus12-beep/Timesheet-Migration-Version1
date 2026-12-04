import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireActiveEmployee } from "@/lib/rbac";
import { updateTimesheetSchema } from "@/validations/schemas";
import {
  deleteOrOverrideTimesheetEntry,
  updateTimesheetEntry,
} from "@/services/timesheet.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireActiveEmployee();
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateTimesheetSchema.parse(body);
    const result = await updateTimesheetEntry(actor, decodeURIComponent(id), parsed);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireActiveEmployee();
    const { id } = await context.params;
    const result = await deleteOrOverrideTimesheetEntry(actor, decodeURIComponent(id));
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
