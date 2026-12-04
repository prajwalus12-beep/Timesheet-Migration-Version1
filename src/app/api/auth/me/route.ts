import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const ctx = await requireAuth();
    const twoFa = await prisma.user2fa.findUnique({
      where: { username: ctx.username.toLowerCase() },
      select: { twoFaEnabled: true, setupVerified: true },
    });
    return NextResponse.json({
      user: {
        ...ctx,
        twoFaEnabled: Boolean(twoFa?.twoFaEnabled),
        setupVerified: Boolean(twoFa?.setupVerified),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
