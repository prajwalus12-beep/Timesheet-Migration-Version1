import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { sendProjectValidationReminders } from "@/services/projectUpdate.service";

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json().catch(() => ({}));
    const leadNames = Array.isArray(body.leadNames) ? body.leadNames.map(String) : undefined;
    const result = await sendProjectValidationReminders(leadNames);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
