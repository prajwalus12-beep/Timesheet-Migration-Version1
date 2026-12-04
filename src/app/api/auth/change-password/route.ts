import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { changePasswordSchema } from "@/validations/schemas";
import { changeUserPassword } from "@/services/auth.service";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await req.json();
    const parsed = changePasswordSchema.parse(body);
    const result = await changeUserPassword(ctx.username, parsed.currentPassword, parsed.newPassword);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
