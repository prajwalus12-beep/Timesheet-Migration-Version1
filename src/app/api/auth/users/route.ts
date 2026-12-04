import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { listLoginUsers } from "@/services/auth.service";

export async function GET() {
  try {
    const users = await listLoginUsers();
    return NextResponse.json({ users });
  } catch (err) {
    return handleApiError(err);
  }
}
