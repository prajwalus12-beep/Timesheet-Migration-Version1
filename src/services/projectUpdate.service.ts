import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import { formatUtcDate, parseUtcDate } from "@/lib/dates";
import {
  booleanToDbCheckbox,
  calculateEstimatedDays,
  dbCheckboxToBoolean,
  getProjectComplianceWarnings,
  normalizePriority,
  validateProjectReportRow,
} from "@/lib/projectValidation";
import { isTodayLockedOut, type AuthenticatedContext } from "@/lib/rbac";
import { buildProjectUpdateXlsx, type ProjectUpdateExportRow } from "@/integrations/excelExport";
import { buildProjectValidationPdf } from "@/integrations/pdfReport";
import { escapeHtml, sendMail } from "@/integrations/nodemailer";

export interface ProjectUpdateRowDto {
  id: number;
  projectCode: string;
  projectName: string;
  leadEngineer: string;
  priority: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
  phase: string;
  trelloLink: string;
  prototypeLink: string;
  slackLink: string;
  checkboxBc: boolean;
  checkboxTrello: boolean;
  checkboxWa: boolean;
  checkboxWs: boolean;
  estimatedDays: number | null;
  actualDays: number | null;
  notes: string;
  updatedFlags: Record<string, boolean>;
  updatedAt: string;
}

export async function listProjectUpdates(actor: AuthenticatedContext) {
  const [reports, employees, lockoutInfo] = await Promise.all([
    prisma.projectReport.findMany({ orderBy: { projectCode: "desc" } }),
    prisma.employee.findMany({ select: { employeeName: true } }),
    isTodayLockedOut(),
  ]);

  // Preserve Streamlit filter: only show rows whose lead_engineer matches an employee record
  const validLeadNames = new Set(employees.map((e) => e.employeeName.trim().toLowerCase()));
  const filtered = reports.filter((r) => validLeadNames.has(r.leadEngineer.trim().toLowerCase()));

  const readOnly =
    !actor.isAdmin && (!actor.isActive || !actor.projectUpdateAccess || lockoutInfo.locked);

  let lockReason: string | null = null;
  if (!actor.isAdmin) {
    if (!actor.isActive) lockReason = "Inactive account (read-only).";
    else if (!actor.projectUpdateAccess) lockReason = "Project Update edit permission not granted.";
    else if (lockoutInfo.locked) lockReason = `Editing locked on ${lockoutInfo.day} by admin schedule.`;
  }

  let lastModified: string | null = null;
  const rows: ProjectUpdateRowDto[] = filtered.map((r) => {
    const iso = r.updatedAt.toISOString();
    if (!lastModified || iso > lastModified) lastModified = iso;
    return {
      id: r.id,
      projectCode: r.projectCode,
      projectName: r.projectName,
      leadEngineer: r.leadEngineer,
      priority: normalizePriority(r.priority),
      startDate: r.startDate ? formatUtcDate(r.startDate) : null,
      endDate: r.endDate ? formatUtcDate(r.endDate) : null,
      status: r.status,
      phase: r.phase,
      trelloLink: r.trelloLink || "",
      prototypeLink: r.prototypeLink || "",
      slackLink: r.slackLink || "",
      checkboxBc: dbCheckboxToBoolean(r.checkboxBc),
      checkboxTrello: dbCheckboxToBoolean(r.checkboxTrello),
      checkboxWa: dbCheckboxToBoolean(r.checkboxWa),
      checkboxWs: dbCheckboxToBoolean(r.checkboxWs),
      estimatedDays: r.estimatedDays,
      actualDays: r.actualDays,
      notes: r.notes || "",
      updatedFlags: {
        projectCode: r.projectCodeUpdated,
        projectName: r.projectNameUpdated,
        leadEngineer: r.leadEngineerUpdated,
        priority: r.priorityUpdated,
        startDate: r.startDateUpdated,
        endDate: r.endDateUpdated,
        status: r.statusUpdated,
        phase: r.phaseUpdated,
        trelloLink: r.trelloLinkUpdated,
        prototypeLink: r.prototypeLinkUpdated,
        slackLink: r.slackLinkUpdated,
        checkboxBc: r.checkboxBcUpdated,
        checkboxTrello: r.checkboxTrelloUpdated,
        checkboxWa: r.checkboxWaUpdated,
        checkboxWs: r.checkboxWsUpdated,
        estimatedDays: r.estimatedDaysUpdated,
        actualDays: r.actualDaysUpdated,
        notes: r.notesUpdated,
      },
      updatedAt: iso,
    };
  });

  return {
    rows,
    readOnly,
    lockReason,
    lastModified,
  };
}

export interface ProjectUpdateEditInput {
  id: number;
  projectCode?: string;
  projectName?: string;
  leadEngineer?: string;
  priority?: string;
  startDate?: string | null;
  endDate?: string | null;
  status?: string;
  phase?: string;
  trelloLink?: string | null;
  prototypeLink?: string | null;
  slackLink?: string | null;
  checkboxBc?: boolean;
  checkboxTrello?: boolean;
  checkboxWa?: boolean;
  checkboxWs?: boolean;
  estimatedDays?: number | null;
  actualDays?: number | null;
  notes?: string | null;
}

export async function batchSaveProjectUpdates(edits: ProjectUpdateEditInput[]) {
  const ids = edits.map((e) => e.id);
  const existingRows = await prisma.projectReport.findMany({
    where: { id: { in: ids } },
  });
  const existingMap = new Map(existingRows.map((r) => [r.id, r]));

  const validationErrors: Array<{ field: string; issue: string }> = [];
  const updates: Array<{ id: number; data: Record<string, unknown> }> = [];

  for (const edit of edits) {
    const prev = existingMap.get(edit.id);
    if (!prev) {
      throw new AppError(404, "PROJECT_REPORT_NOT_FOUND", `Project report ID ${edit.id} not found.`);
    }

    const nextStart = edit.startDate !== undefined ? edit.startDate : prev.startDate ? formatUtcDate(prev.startDate) : null;
    const nextEnd = edit.endDate !== undefined ? edit.endDate : prev.endDate ? formatUtcDate(prev.endDate) : null;

    const autoEst =
      edit.estimatedDays !== undefined
        ? edit.estimatedDays
        : edit.startDate !== undefined || edit.endDate !== undefined
          ? calculateEstimatedDays(nextStart, nextEnd)
          : prev.estimatedDays;

    const merged = {
      projectCode: edit.projectCode ?? prev.projectCode,
      projectName: edit.projectName ?? prev.projectName,
      leadEngineer: edit.leadEngineer ?? prev.leadEngineer,
      priority: edit.priority !== undefined ? normalizePriority(edit.priority) : prev.priority,
      startDate: nextStart,
      endDate: nextEnd,
      status: edit.status ?? prev.status,
      phase: edit.phase ?? prev.phase,
      trelloLink: edit.trelloLink !== undefined ? edit.trelloLink : prev.trelloLink,
      prototypeLink: edit.prototypeLink !== undefined ? edit.prototypeLink : prev.prototypeLink,
      slackLink: edit.slackLink !== undefined ? edit.slackLink : prev.slackLink,
      checkboxBc: edit.checkboxBc !== undefined ? edit.checkboxBc : dbCheckboxToBoolean(prev.checkboxBc),
      checkboxTrello:
        edit.checkboxTrello !== undefined ? edit.checkboxTrello : dbCheckboxToBoolean(prev.checkboxTrello),
      checkboxWa: edit.checkboxWa !== undefined ? edit.checkboxWa : dbCheckboxToBoolean(prev.checkboxWa),
      checkboxWs: edit.checkboxWs !== undefined ? edit.checkboxWs : dbCheckboxToBoolean(prev.checkboxWs),
      estimatedDays: autoEst,
      actualDays: edit.actualDays !== undefined ? edit.actualDays : prev.actualDays,
      notes: edit.notes !== undefined ? edit.notes : prev.notes,
    };

    const issues = validateProjectReportRow(merged);
    if (issues.length > 0) {
      for (const i of issues) {
        validationErrors.push({
          field: `${merged.projectCode}.${i.field}`,
          issue: i.message,
        });
      }
      continue;
    }

    const data: Record<string, unknown> = {};
    if (merged.projectCode !== prev.projectCode) {
      data.projectCode = merged.projectCode;
      data.projectCodeUpdated = true;
    }
    if (merged.projectName !== prev.projectName) {
      data.projectName = merged.projectName;
      data.projectNameUpdated = true;
    }
    if (merged.leadEngineer !== prev.leadEngineer) {
      data.leadEngineer = merged.leadEngineer;
      data.leadEngineerUpdated = true;
    }
    if (merged.priority !== prev.priority) {
      data.priority = merged.priority;
      data.priorityUpdated = true;
    }
    const prevStart = prev.startDate ? formatUtcDate(prev.startDate) : null;
    if (merged.startDate !== prevStart) {
      data.startDate = merged.startDate ? parseUtcDate(merged.startDate) : null;
      data.startDateUpdated = true;
    }
    const prevEnd = prev.endDate ? formatUtcDate(prev.endDate) : null;
    if (merged.endDate !== prevEnd) {
      data.endDate = merged.endDate ? parseUtcDate(merged.endDate) : null;
      data.endDateUpdated = true;
    }
    if (merged.status !== prev.status) {
      data.status = merged.status;
      data.statusUpdated = true;
    }
    if (merged.phase !== prev.phase) {
      data.phase = merged.phase;
      data.phaseUpdated = true;
    }
    if ((merged.trelloLink || null) !== (prev.trelloLink || null)) {
      data.trelloLink = merged.trelloLink || null;
      data.trelloLinkUpdated = true;
    }
    if ((merged.prototypeLink || null) !== (prev.prototypeLink || null)) {
      data.prototypeLink = merged.prototypeLink || null;
      data.prototypeLinkUpdated = true;
    }
    if ((merged.slackLink || null) !== (prev.slackLink || null)) {
      data.slackLink = merged.slackLink || null;
      data.slackLinkUpdated = true;
    }
    if (merged.checkboxBc !== dbCheckboxToBoolean(prev.checkboxBc)) {
      data.checkboxBc = booleanToDbCheckbox(merged.checkboxBc);
      data.checkboxBcUpdated = true;
    }
    if (merged.checkboxTrello !== dbCheckboxToBoolean(prev.checkboxTrello)) {
      data.checkboxTrello = booleanToDbCheckbox(merged.checkboxTrello);
      data.checkboxTrelloUpdated = true;
    }
    if (merged.checkboxWa !== dbCheckboxToBoolean(prev.checkboxWa)) {
      data.checkboxWa = booleanToDbCheckbox(merged.checkboxWa);
      data.checkboxWaUpdated = true;
    }
    if (merged.checkboxWs !== dbCheckboxToBoolean(prev.checkboxWs)) {
      data.checkboxWs = booleanToDbCheckbox(merged.checkboxWs);
      data.checkboxWsUpdated = true;
    }
    if (merged.estimatedDays !== prev.estimatedDays) {
      data.estimatedDays = merged.estimatedDays;
      data.estimatedDaysUpdated = true;
    }
    if (merged.actualDays !== prev.actualDays) {
      data.actualDays = merged.actualDays;
      data.actualDaysUpdated = true;
    }
    if ((merged.notes || null) !== (prev.notes || null)) {
      data.notes = merged.notes || null;
      data.notesUpdated = true;
    }

    if (Object.keys(data).length > 0) {
      updates.push({ id: edit.id, data });
    }
  }

  if (validationErrors.length > 0) {
    throw new AppError(
      400,
      "PROJECT_VALIDATION_ERROR",
      validationErrors[0].issue,
      validationErrors
    );
  }

  if (updates.length > 0) {
    await prisma.$transaction(
      updates.map((u) =>
        prisma.projectReport.update({
          where: { id: u.id },
          data: u.data,
        })
      )
    );
  }

  return {
    message: `Saved ${updates.length} updated project(s).`,
    updatedCount: updates.length,
  };
}

export async function exportProjectUpdatesWorkbook(scope: "all" | "updated") {
  const [rows, employees] = await Promise.all([
    prisma.projectReport.findMany({ orderBy: { projectCode: "desc" } }),
    prisma.employee.findMany({ select: { employeeId: true, employeeName: true } }),
  ]);

  const leadMap = new Map(
    employees.map((e) => [e.employeeName.trim().toLowerCase(), e.employeeId])
  );

  const validLeadSet = new Set(leadMap.keys());
  const visible = rows.filter((r) => validLeadSet.has(r.leadEngineer.trim().toLowerCase()));

  const filtered =
    scope === "updated"
      ? visible.filter(
          (r) =>
            r.projectCodeUpdated ||
            r.projectNameUpdated ||
            r.leadEngineerUpdated ||
            r.priorityUpdated ||
            r.startDateUpdated ||
            r.endDateUpdated ||
            r.statusUpdated ||
            r.phaseUpdated ||
            r.trelloLinkUpdated ||
            r.prototypeLinkUpdated ||
            r.slackLinkUpdated ||
            r.checkboxBcUpdated ||
            r.checkboxTrelloUpdated ||
            r.checkboxWaUpdated ||
            r.checkboxWsUpdated ||
            r.estimatedDaysUpdated ||
            r.actualDaysUpdated ||
            r.notesUpdated
        )
      : visible;

  const exportRows: ProjectUpdateExportRow[] = filtered.map((r) => ({
    ...r,
    startDate: r.startDate ? formatUtcDate(r.startDate) : null,
    endDate: r.endDate ? formatUtcDate(r.endDate) : null,
  }));

  return buildProjectUpdateXlsx(exportRows, leadMap);
}

export async function sendProjectValidationReminders(leadNames?: string[]) {
  const [reports, employees] = await Promise.all([
    prisma.projectReport.findMany({ orderBy: { projectCode: "asc" } }),
    prisma.employee.findMany({
      where: { status: 1 },
      select: { employeeId: true, employeeName: true, email: true },
    }),
  ]);

  const empByName = new Map(
    employees.map((e) => [e.employeeName.trim().toLowerCase(), e])
  );

  const grouped = new Map<
    string,
    {
      employee: { employeeId: string; employeeName: string; email: string | null };
      flagged: Array<{ projectCode: string; projectName: string; warnings: string[] }>;
    }
  >();

  for (const r of reports) {
    const key = r.leadEngineer.trim().toLowerCase();
    const emp = empByName.get(key);
    if (!emp) continue;
    if (leadNames && leadNames.length > 0) {
      const want = leadNames.some((n) => n.trim().toLowerCase() === key);
      if (!want) continue;
    }

    const warnings = getProjectComplianceWarnings({
      projectCode: r.projectCode,
      projectName: r.projectName,
      leadEngineer: r.leadEngineer,
      status: r.status,
      startDate: r.startDate ? formatUtcDate(r.startDate) : null,
      endDate: r.endDate ? formatUtcDate(r.endDate) : null,
      trelloLink: r.trelloLink,
      prototypeLink: r.prototypeLink,
      slackLink: r.slackLink,
      estimatedDays: r.estimatedDays,
      actualDays: r.actualDays,
      checkboxBc: dbCheckboxToBoolean(r.checkboxBc),
      checkboxTrello: dbCheckboxToBoolean(r.checkboxTrello),
      checkboxWa: dbCheckboxToBoolean(r.checkboxWa),
      checkboxWs: dbCheckboxToBoolean(r.checkboxWs),
    });

    if (warnings.length === 0) continue;
    const entry = grouped.get(emp.employeeId) ?? { employee: emp, flagged: [] };
    entry.flagged.push({
      projectCode: r.projectCode,
      projectName: r.projectName,
      warnings,
    });
    grouped.set(emp.employeeId, entry);
  }

  let sentCount = 0;
  let failedCount = 0;

  for (const { employee, flagged } of grouped.values()) {
    if (!employee.email) continue;

    const pdfBuf = await buildProjectValidationPdf(employee.employeeName, flagged);
    const subject = `Action Required: ${flagged.length} Project Update(s) Need Attention`;
    const listHtml = flagged
      .map(
        (f) =>
          `<li><strong>${escapeHtml(f.projectCode)} — ${escapeHtml(f.projectName)}</strong>: ${escapeHtml(
            f.warnings.join("; ")
          )}</li>`
      )
      .join("");

    const bodyHtml = `
      <p>Hi ${escapeHtml(employee.employeeName)},</p>
      <p>The following project(s) have incomplete or invalid fields in <strong>Project Update V2</strong>:</p>
      <ul>${listHtml}</ul>
      <p>A PDF summary is attached for your reference.</p>
    `;

    const mailRes = await sendMail({
      to: employee.email,
      subject,
      html: bodyHtml,
      attachments: [{ filename: "project_validation_summary.pdf", content: pdfBuf }],
    });

    await prisma.projectUpdateReminderLog.create({
      data: {
        employeeId: employee.employeeId,
        recipientEmail: employee.email,
        projectIds: flagged.map((f) => f.projectCode),
        emailSubject: subject,
        emailBody: bodyHtml,
        status: mailRes.success ? 1 : -1,
        errorMessage: mailRes.error || null,
        sentAt: mailRes.success ? new Date() : null,
      },
    });

    if (mailRes.success) sentCount += 1;
    else failedCount += 1;
  }

  return {
    message: `Validation reminders processed. Sent: ${sentCount}, Failed: ${failedCount}.`,
    sentCount,
    failedCount,
  };
}
