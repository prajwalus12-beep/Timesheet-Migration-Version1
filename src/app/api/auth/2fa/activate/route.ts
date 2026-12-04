import { NextRequest, NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { readFullSessionFromCookies, readPending2faFromCookies } from "@/lib/session";
import { twoFaVerifySchema } from "@/validations/schemas";
import { activate2faSetup } from "@/services/twoFactor.service";

export async function POST(req: NextRequest) {
  try {
    const full = await readFullSessionFromCookies();
    const pending = await readPending2faFromCookies();
    const actor = full ?? (pending?.twoFaMode === "setup" ? pending : null);

    if (!actor) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required to activate 2FA.");
    }

    const body = await req.json();
    const parsed = twoFaVerifySchema.parse(body);
    const result = await activate2faSetup(actor, parsed.code, !full && Boolean(pending));
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
