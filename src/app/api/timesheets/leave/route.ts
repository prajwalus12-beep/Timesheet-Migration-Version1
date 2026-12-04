import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireActiveEmployee } from "@/lib/rbac";
import { createLeaveSchema } from "@/validations/schemas";
import { createLeaveRange } from "@/services/timesheet.service";

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActiveEmployee();
    const body = await req.json();
    const parsed = createLeaveSchema.parse(body);
    const result = await createLeaveRange(actor, parsed);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
