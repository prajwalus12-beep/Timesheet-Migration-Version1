import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin } from "@/lib/rbac";
import { getCronExecutionHistory } from "@/services/cron.service";

export async function GET() {
  try {
    await requireAdmin();
    const history = await getCronExecutionHistory();
    return NextResponse.json(history);
  } catch (err) {
    return handleApiError(err);
  }
}
