import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { listTwoFactorAuditLogs } from "@/services/employee.service";

export async function GET() {
  try {
    await requireAdmin();
    const logs = await listTwoFactorAuditLogs(100);
    return NextResponse.json({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}
