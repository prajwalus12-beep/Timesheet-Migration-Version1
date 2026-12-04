import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { disableOwn2fa } from "@/services/twoFactor.service";

export async function POST() {
  try {
    const ctx = await requireAuth();
    const result = await disableOwn2fa(ctx);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
