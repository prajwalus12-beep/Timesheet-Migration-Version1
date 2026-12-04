import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { readPending2faFromCookies } from "@/lib/session";
import { twoFaVerifySchema } from "@/validations/schemas";
import { verify2faChallenge } from "@/services/twoFactor.service";

export async function POST(req: NextRequest) {
  try {
    const pending = await readPending2faFromCookies();
    if (!pending) {
      throw new AppError(401, "NO_PENDING_2FA", "No active two-factor authentication challenge found.");
    }

    const body = await req.json();
    const parsed = twoFaVerifySchema.parse(body);
    const result = await verify2faChallenge(pending, parsed.code);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
