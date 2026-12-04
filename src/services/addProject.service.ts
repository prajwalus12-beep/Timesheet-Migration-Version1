import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import { formatUtcDate, parseUtcDate } from "@/lib/dates";
import {
  booleanToDbCheckbox,
  calculateEstimatedDays,
  dbCheckboxToBoolean,
  normalizePriority,
} from "@/lib/projectValidation";
import type { AuthenticatedContext } from "@/lib/rbac";
import { buildAddProjectXlsx } from "@/integrations/excelExport";

export async function listAddProjects(exportFilter: "all" | "exported" | "non-exported" = "all") {
  const rows = await prisma.addProject.findMany({
    where:
      exportFilter === "exported"
        ? { isExported: true }
        : exportFilter === "non-exported"
          ? { OR: [{ isExported: false }, { isExported: null }] }
          : undefined,
    orderBy: { createdAt: "desc" },
  });

  return rows.map((r) => ({
    id: r.id.toString(),
    projectCode: r.projectCode || "",
    projectName: r.projectName,
    priority: normalizePriority(r.priority),
    status: r.status || "Not started",
    leadEngineer: r.leadEngineer || "",
    phase: r.phase || "Analysis",
    trelloLink: r.trelloLink || "",
    prototypeLink: r.prototypeLink || "",
    slackLink: r.slackLink || "",
    estimatedDays: r.estimatedDays,
    actualDays: r.actualDays,
    startDate: r.startDate ? formatUtcDate(r.startDate) : null,
    endDate: r.endDate ? formatUtcDate(r.endDate) : null,
    checkboxBc: dbCheckboxToBoolean(r.checkboxBc),
    checkboxTrello: dbCheckboxToBoolean(r.checkboxTrello),
    checkboxWa: dbCheckboxToBoolean(r.checkboxWa),
    checkboxWs: dbCheckboxToBoolean(r.checkboxWs),
    notes: r.notes || "",
    isExported: Boolean(r.isExported),
    fmpAdded: r.fmpAdded,
    createdByName: r.createdByName || "",
    createdAt: r.createdAt.toISOString(),
  }));
}

export interface AddProjectBatchRowInput {
  id?: string | number;
  _isNew?: boolean;
  projectCode?: string | null;
  projectName: string;
  priority?: string | null;
  status?: string;
  leadEngineer?: string | null;
  phase?: string | null;
  trelloLink?: string | null;
  prototypeLink?: string | null;
  slackLink?: string | null;
  estimatedDays?: number | null;
  actualDays?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  checkboxBc: boolean;
  checkboxTrello: boolean;
  checkboxWa: boolean;
  checkboxWs: boolean;
  notes?: string | null;
}

export async function batchSaveAddProjects(
  rows: AddProjectBatchRowInput[],
  actor: AuthenticatedContext
) {
  // Check duplicate project codes within payload & against existing add_project rows
  const seenCodes = new Set<string>();
  for (const r of rows) {
    const code = r.projectCode?.trim();
    if (!code) continue;
    const upper = code.toUpperCase();
    if (seenCodes.has(upper)) {
      throw new AppError(409, "DUPLICATE_PROJECT_CODE", `Duplicate project code '${code}' in batch.`);
    }
    seenCodes.add(upper);
  }

  const existingAll = await prisma.addProject.findMany({
    select: { id: true, projectCode: true },
  });
  const codeToId = new Map<string, string>();
  for (const ex of existingAll) {
    if (ex.projectCode) codeToId.set(ex.projectCode.trim().toUpperCase(), ex.id.toString());
  }

  for (const r of rows) {
    const code = r.projectCode?.trim();
    if (!code) continue;
    const ownerId = codeToId.get(code.toUpperCase());
    const rowId = r._isNew || !r.id ? null : String(r.id);
    if (ownerId && ownerId !== rowId) {
      throw new AppError(409, "DUPLICATE_PROJECT_CODE", `Project code '${code}' already exists in staging.`);
    }
  }

  let createdCount = 0;
  let updatedCount = 0;

  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const est =
        r.estimatedDays !== undefined && r.estimatedDays !== null
          ? r.estimatedDays
          : calculateEstimatedDays(r.startDate, r.endDate);

      const commonData = {
        projectCode: r.projectCode?.trim() || null,
        projectName: r.projectName.trim(),
        priority: r.priority ? normalizePriority(r.priority) : null,
        status: r.status || "Not started",
        leadEngineer: r.leadEngineer?.trim() || null,
        phase: r.phase?.trim() || null,
        trelloLink: r.trelloLink?.trim() || null,
        prototypeLink: r.prototypeLink?.trim() || null,
        slackLink: r.slackLink?.trim() || null,
        estimatedDays: est,
        actualDays: r.actualDays ?? null,
        startDate: r.startDate ? parseUtcDate(r.startDate) : null,
        endDate: r.endDate ? parseUtcDate(r.endDate) : null,
        checkboxBc: booleanToDbCheckbox(r.checkboxBc),
        checkboxTrello: booleanToDbCheckbox(r.checkboxTrello),
        checkboxWa: booleanToDbCheckbox(r.checkboxWa),
        checkboxWs: booleanToDbCheckbox(r.checkboxWs),
        notes: r.notes?.trim() || null,
        updatedById: actor.employeeId,
        updatedByName: actor.employeeName,
      };

      if (r._isNew || !r.id) {
        await tx.addProject.create({
          data: {
            ...commonData,
            createdById: actor.employeeId,
            createdByName: actor.employeeName,
          },
        });
        createdCount += 1;
      } else {
        await tx.addProject.update({
          where: { id: BigInt(r.id) },
          data: commonData,
        });
        updatedCount += 1;
      }
    }
  });

  return {
    message: `Saved ${createdCount} new and ${updatedCount} existing staged project(s).`,
    createdCount,
    updatedCount,
  };
}

export async function bulkDeleteAddProjects(ids: Array<string | number>) {
  const bigIds = ids.map((id) => BigInt(id));
  const res = await prisma.addProject.deleteMany({
    where: { id: { in: bigIds } },
  });
  return { message: `Deleted ${res.count} staged project(s).`, deletedCount: res.count };
}

export async function markAddProjectsExportStatus(
  ids: Array<string | number>,
  exported: boolean,
  admin: AuthenticatedContext
) {
  const bigIds = ids.map((id) => BigInt(id));
  const res = await prisma.addProject.updateMany({
    where: { id: { in: bigIds } },
    data: exported
      ? {
          isExported: true,
          fmpAdded: true,
          fmpAddedAt: new Date(),
          fmpAddedById: admin.employeeId,
          fmpAddedByName: admin.employeeName,
        }
      : {
          isExported: false,
          fmpAdded: false,
          fmpAddedAt: null,
          fmpAddedById: null,
          fmpAddedByName: null,
        },
  });

  return {
    message: `Updated ${res.count} project(s) as ${exported ? "Exported" : "Non-Exported"}.`,
    updatedCount: res.count,
  };
}

export async function exportAddProjectsWorkbook(
  format: "fmp" | "ts",
  exportFilter: "all" | "exported" | "non-exported" = "all",
  ids?: string[]
) {
  const rows = await prisma.addProject.findMany({
    where: {
      ...(ids && ids.length > 0 ? { id: { in: ids.map((i) => BigInt(i)) } } : {}),
      ...(exportFilter === "exported"
        ? { isExported: true }
        : exportFilter === "non-exported"
          ? { OR: [{ isExported: false }, { isExported: null }] }
          : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  const formatted = rows.map((r) => ({
    ...r,
    startDate: r.startDate ? formatUtcDate(r.startDate) : null,
    endDate: r.endDate ? formatUtcDate(r.endDate) : null,
  }));

  return buildAddProjectXlsx(formatted, format);
}
