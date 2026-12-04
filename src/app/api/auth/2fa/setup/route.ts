import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/apiResponse";
import { readFullSessionFromCookies, readPending2faFromCookies } from "@/lib/session";
import { generate2faSetup } from "@/services/twoFactor.service";

export async function POST() {
  try {
    const full = await readFullSessionFromCookies();
    const pending = await readPending2faFromCookies();
    const actor = full ?? (pending?.twoFaMode === "setup" ? pending : null);

    if (!actor) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required to set up 2FA.");
    }

    const setup = await generate2faSetup(actor);
    return NextResponse.json(setup);
  } catch (err) {
    return handleApiError(err);
  }
}
