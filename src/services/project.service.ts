import { prisma } from "@/lib/prisma";
import { decryptFernet } from "@/lib/crypto";
import { AppError } from "@/lib/apiResponse";

export async function listMasterProjects(options?: {
  statusFilter?: string;
  search?: string;
  assignedToEmployeeId?: string;
}) {
  const rows = await prisma.project.findMany({
    where: {
      NOT: [
        { projectCode: { startsWith: "LEAVE-" } },
        { projectCode: "HOLIDAY" },
        { projectCode: { startsWith: "HOLIDAY-" } },
        ...(options?.statusFilter === "IN_PROGRESS"
          ? [{ status: { equals: "Complete", mode: "insensitive" as const } }]
          : []),
      ],
      ...(options?.statusFilter &&
      options.statusFilter !== "ALL" &&
      options.statusFilter !== "IN_PROGRESS"
        ? options.statusFilter === "COMPLETE"
          ? { status: { equals: "Complete", mode: "insensitive" } }
          : { status: { equals: options.statusFilter, mode: "insensitive" } }
        : {}),
      ...(options?.assignedToEmployeeId
        ? {
            projectEmployees: {
              some: { employeeId: options.assignedToEmployeeId },
            },
          }
        : {}),
    },
    orderBy: { projectCode: "desc" },
  });

  const mapped = rows.map((p) => ({
    projectCode: p.projectCode,
    projectName: decryptFernet(p.projectName),
    status: p.status || "In progress",
    priority: p.priority || "",
    leadEngineer: p.leadEngineer || "",
    trelloLink: p.trelloLink || "",
  }));

  if (options?.search) {
    const q = options.search.trim().toLowerCase();
    return mapped.filter(
      (p) =>
        p.projectCode.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.leadEngineer.toLowerCase().includes(q)
    );
  }

  return mapped;
}

export async function listProjectAssignments(employeeId?: string) {
  const rows = await prisma.projectEmployee.findMany({
    where: employeeId ? { employeeId } : undefined,
    include: {
      employee: { select: { employeeId: true, employeeName: true } },
      project: { select: { projectCode: true, projectName: true, status: true } },
    },
    orderBy: [{ employeeId: "asc" }, { projectCode: "asc" }],
  });

  return rows.map((r) => ({
    employeeId: r.employeeId,
    employeeName: r.employee.employeeName,
    projectCode: r.projectCode,
    projectName: decryptFernet(r.project.projectName),
    status: r.project.status || "In progress",
  }));
}

export async function assignEmployeeToProject(employeeId: string, projectCode: string) {
  const emp = await prisma.employee.findUnique({ where: { employeeId } });
  if (!emp) throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Employee not found.");

  const proj = await prisma.project.findUnique({ where: { projectCode } });
  if (!proj) throw new AppError(404, "PROJECT_NOT_FOUND", "Project not found.");

  await prisma.projectEmployee.upsert({
    where: { employeeId_projectCode: { employeeId, projectCode } },
    update: {},
    create: { employeeId, projectCode },
  });

  return { message: "Project assignment saved." };
}

export async function revokeEmployeeFromProject(employeeId: string, projectCode: string) {
  await prisma.projectEmployee.deleteMany({
    where: { employeeId, projectCode },
  });
  return { message: "Project assignment removed." };
}
