import { prisma } from "@/lib/prisma";
import { decryptFernet } from "@/lib/crypto";
import { AppError } from "@/lib/apiResponse";
import { getCached, invalidateCache, setCached } from "@/lib/cache";

const MASTER_PROJECTS_CACHE_KEY = "projects:master:all";
const MASTER_PROJECTS_TTL_MS = 60_000;

export function invalidateProjectsCache() {
  invalidateCache(MASTER_PROJECTS_CACHE_KEY);
}

interface MasterProjectDto {
  projectCode: string;
  projectName: string;
  status: string;
  priority: string;
  leadEngineer: string;
  trelloLink: string;
}

export async function listMasterProjects(options?: {
  statusFilter?: string;
  search?: string;
  assignedToEmployeeId?: string;
}): Promise<MasterProjectDto[]> {
  let mapped: MasterProjectDto[];

  if (!options?.assignedToEmployeeId) {
    const cached = getCached<MasterProjectDto[]>(MASTER_PROJECTS_CACHE_KEY);
    if (cached) {
      mapped = cached;
    } else {
      const rows = await prisma.project.findMany({
        where: {
          NOT: [
            { projectCode: { startsWith: "LEAVE-" } },
            { projectCode: "HOLIDAY" },
            { projectCode: { startsWith: "HOLIDAY-" } },
          ],
        },
        select: {
          projectCode: true,
          projectName: true,
          status: true,
          priority: true,
          leadEngineer: true,
          trelloLink: true,
        },
        orderBy: { projectCode: "desc" },
      });
      mapped = rows.map((p) => ({
        projectCode: p.projectCode,
        projectName: decryptFernet(p.projectName),
        status: p.status || "In progress",
        priority: p.priority || "",
        leadEngineer: p.leadEngineer || "",
        trelloLink: p.trelloLink || "",
      }));
      setCached(MASTER_PROJECTS_CACHE_KEY, mapped, MASTER_PROJECTS_TTL_MS);
    }
  } else {
    const rows = await prisma.project.findMany({
      where: {
        NOT: [
          { projectCode: { startsWith: "LEAVE-" } },
          { projectCode: "HOLIDAY" },
          { projectCode: { startsWith: "HOLIDAY-" } },
        ],
        projectEmployees: {
          some: { employeeId: options.assignedToEmployeeId },
        },
      },
      select: {
        projectCode: true,
        projectName: true,
        status: true,
        priority: true,
        leadEngineer: true,
        trelloLink: true,
      },
      orderBy: { projectCode: "desc" },
    });
    mapped = rows.map((p) => ({
      projectCode: p.projectCode,
      projectName: decryptFernet(p.projectName),
      status: p.status || "In progress",
      priority: p.priority || "",
      leadEngineer: p.leadEngineer || "",
      trelloLink: p.trelloLink || "",
    }));
  }

  let result = mapped;
  if (options?.statusFilter && options.statusFilter !== "ALL") {
    const sf = options.statusFilter.toLowerCase();
    if (sf === "in_progress") {
      result = result.filter((p) => p.status.toLowerCase() !== "complete");
    } else if (sf === "complete") {
      result = result.filter((p) => p.status.toLowerCase() === "complete");
    } else {
      result = result.filter((p) => p.status.toLowerCase() === sf);
    }
  }

  if (options?.search) {
    const q = options.search.trim().toLowerCase();
    result = result.filter(
      (p) =>
        p.projectCode.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.leadEngineer.toLowerCase().includes(q)
    );
  }

  return result;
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
