import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { loginSchema } from "@/validations/schemas";
import { authenticateUser } from "@/services/auth.service";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.parse(body);
    const result = await authenticateUser(parsed.username, parsed.password);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
