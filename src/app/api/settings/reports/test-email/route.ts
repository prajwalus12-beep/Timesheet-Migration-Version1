import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { sendTestReportEmail } from "@/services/settings.service";

export async function POST() {
  try {
    const admin = await requireAdmin();
    const result = await sendTestReportEmail(admin.employeeName);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
