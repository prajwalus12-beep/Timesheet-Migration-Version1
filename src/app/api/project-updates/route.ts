import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth, requireProjectUpdateWritable } from "@/lib/rbac";
import { projectUpdateBatchSchema } from "@/validations/schemas";
import {
  batchSaveProjectUpdates,
  listProjectUpdates,
} from "@/services/projectUpdate.service";

export async function GET() {
  try {
    const actor = await requireAuth();
    const data = await listProjectUpdates(actor);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await requireProjectUpdateWritable();
    const body = await req.json();
    const parsed = projectUpdateBatchSchema.parse(body);
    const result = await batchSaveProjectUpdates(parsed.edits);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
