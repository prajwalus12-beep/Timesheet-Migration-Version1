import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/apiResponse";
import { requireAdmin, requireAuth } from "@/lib/rbac";
import {
  assignEmployeeToProject,
  listProjectAssignments,
  revokeEmployeeFromProject,
} from "@/services/project.service";

const assignmentSchema = z.object({
  employeeId: z.string().trim().min(1),
  projectCode: z.string().trim().min(1),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { searchParams } = new URL(req.url);
    const requestedEmpId = searchParams.get("employeeId") || undefined;
    const empId = ctx.isAdmin ? requestedEmpId : ctx.employeeId;
    const assignments = await listProjectAssignments(empId);
    return NextResponse.json({ assignments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = assignmentSchema.parse(body);
    const result = await assignEmployeeToProject(parsed.employeeId, parsed.projectCode);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await requireAdmin();
    const body = await req.json();
    const parsed = assignmentSchema.parse(body);
    const result = await revokeEmployeeFromProject(parsed.employeeId, parsed.projectCode);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
