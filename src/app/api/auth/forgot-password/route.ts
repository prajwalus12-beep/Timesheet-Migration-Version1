import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/apiResponse";
import { resetPasswordWithTemp, sendForgotPasswordEmail } from "@/services/auth.service";

const forgotSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

const resetWithTempSchema = z
  .object({
    email: z.string().trim().email("Please enter a valid email address."),
    tempPassword: z.string().min(1, "Temporary password is required."),
    newPassword: z.string().min(12, "New password must be at least 12 characters."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "New password and confirmation do not match.",
    path: ["confirmPassword"],
  });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = forgotSchema.parse(body);
    const result = await sendForgotPasswordEmail(parsed.email);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = resetWithTempSchema.parse(body);
    const result = await resetPasswordWithTemp(
      parsed.email,
      parsed.tempPassword,
      parsed.newPassword
    );
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
