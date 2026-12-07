import ExcelJS from "exceljs";
import { Readable } from "stream";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import { encryptFernet, generateSecurePassword, hashPassword } from "@/lib/crypto";
import { formatUtcDate, parseUtcDate } from "@/lib/dates";
import {
  booleanToDbCheckbox,
  dbCheckboxToBoolean,
  normalizePriority,
  roundActualDaysHalfUp,
} from "@/lib/projectValidation";

const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;

export async function parseSpreadsheetFile(file: File): Promise<{
  headers: string[];
  rows: Record<string, string>[];
}> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new AppError(400, "FILE_TOO_LARGE", "File exceeds the 4.5 MB serverless upload limit.");
  }

  const lower = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  const wb = new ExcelJS.Workbook();

  if (lower.endsWith(".csv")) {
    await wb.csv.read(Readable.from(buf));
  } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } else {
    throw new AppError(400, "UNSUPPORTED_FILE_TYPE", "Upload an .xlsx or .csv file.");
  }

  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) {
    throw new AppError(400, "EMPTY_SPREADSHEET", "Uploaded spreadsheet contains no data rows.");
  }

  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber - 1] = cellToText(cell.value).trim();
  });

  const rows: Record<string, string>[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const obj: Record<string, string> = {};
    let hasAnyValue = false;
    headers.forEach((h, idx) => {
      if (!h) return;
      const val = cellToText(row.getCell(idx + 1).value).trim();
      if (val !== "") hasAnyValue = true;
      obj[h] = val;
    });
    if (hasAnyValue) rows.push(obj);
  }

  return { headers: headers.filter(Boolean), rows };
}

function cellToText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return formatUtcDate(value);
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((rt) => rt.text).join("");
    }
    if ("result" in value) return String(value.result ?? "");
  }
  return String(value);
}

function normalizeDateCell(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return formatUtcDate(
      new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()))
    );
  }
  return null;
}

function parseCheckboxCell(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  // Legacy FMP/Streamlit _parse_checkbox_value:
  // '1', 'true', 'x', 'yes', 'checked' -> DB 1 (Unchecked -> false)
  // Blank, '0', 'false', 'no', 'unchecked' -> DB NULL (Checked -> true)
  if (s === "1" || s === "true" || s === "x" || s === "yes" || s === "checked") return false;
  return true;
}

const PROJECT_COLUMN_ALIASES: Record<string, string[]> = {
  projectCode: ["job no", "project code", "job_no", "project_code", "code"],
  projectName: ["project", "project name", "project_name", "name", "priority"],
  leadEngineer: ["lead engineer", "lead_engineer", "lead"],
  priority: [
    "job priority",
    "priority level",
    "job_priority",
    "priority_level",
    "job priority level",
    "priority",
  ],
  startDate: ["start date", "date start", "date_start", "start_date", "start"],
  endDate: [
    "end date",
    "date end",
    "finish date",
    "date finish",
    "finish",
    "date_finish",
    "end_date",
    "end",
  ],
  status: ["status", "project status", "search_project"],
  phase: ["phase", "project phase", "current phase_g"],
  trelloLink: ["trello link", "trello_link", "trello"],
  prototypeLink: ["prototype link", "prototype_link", "prototype"],
  slackLink: ["slack link", "slack url", "slack_link", "slack"],
  checkboxBc: ["checkboxe bc", "checkboxe_bc", "brd", "bc", "checkbox_bc"],
  checkboxTrello: ["checkboxe trello", "checkboxe_trello", "trello check", "checkbox_trello"],
  checkboxWa: ["checkboxe wa", "checkboxe_wa", "wa", "checkbox_wa"],
  checkboxWs: ["checkboxe ws", "checkboxe_ws", "ws", "checkbox_ws"],
  estimatedDays: ["estimated days", "estimate days", "days", "estimated_days", "est days"],
  actualDays: ["actual days", "actual_days", "actualdays"],
  notes: ["notes", "note", "comments", "comment"],
};

const REQUIRED_PROJECT_FIELDS: Array<{ field: string; label: string }> = [
  { field: "projectCode", label: "Job No (Project Code)" },
  { field: "projectName", label: "Project Name (Project)" },
];

export function resolveProjectColumnMapping(headers: string[]) {
  const fieldToHeader: Record<string, string> = {};
  const normalizedHeaderSet = new Set(headers.map((h) => h.trim().toLowerCase()));

  for (const [field, aliases] of Object.entries(PROJECT_COLUMN_ALIASES)) {
    for (const alias of aliases) {
      if (normalizedHeaderSet.has(alias)) {
        const original = headers.find((h) => h.trim().toLowerCase() === alias);
        if (original) {
          fieldToHeader[field] = original;
          break;
        }
      }
    }
  }

  const missingRequiredColumns = REQUIRED_PROJECT_FIELDS.filter(
    ({ field }) => !fieldToHeader[field]
  ).map(({ label }) => label);

  return { fieldToHeader, missingRequiredColumns };
}

export async function importEmployeesFromRows(rows: Record<string, string>[]) {
  let created = 0;
  let updated = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const empId = (r["a__Serial"] || r["employee_id"] || r["Employee ID"] || "").trim();
    const empName = (r["Name"] || r["employee_name"] || r["Employee Name"] || "").trim();
    const slackId = (r["Slack ID"] || r["slack_id"] || "").trim() || null;
    const email = (r["Email"] || r["email"] || "").trim();
    const empType = (r["Type"] || r["emp_type"] || "Full-Time Employee").trim() || "Full-Time Employee";

    if (!empId || !empName || !email) {
      errors.push(`Row ${i + 2}: Employee ID, Name, and Email are required.`);
      continue;
    }

    const emailConflict = await prisma.employee.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
        employeeId: { not: empId },
      },
    });
    if (emailConflict) {
      errors.push(`Row ${i + 2}: Email '${email}' is already used by ${emailConflict.employeeId}.`);
      continue;
    }

    const existing = await prisma.employee.findUnique({ where: { employeeId: empId } });
    if (existing) {
      await prisma.employee.update({
        where: { employeeId: empId },
        data: { employeeName: empName, slackId, email, empType },
      });
      updated += 1;
    } else {
      const baseUser = empName.toLowerCase().replace(/\s+/g, " ");
      const existingUsername = await prisma.user.findUnique({ where: { username: baseUser } });
      const username = existingUsername ? `${baseUser}_${empId.toLowerCase()}` : baseUser;
      const tempPassHash = await hashPassword(generateSecurePassword(16));

      await prisma.$transaction([
        prisma.employee.create({
          data: {
            employeeId: empId,
            employeeName: empName,
            slackId,
            email,
            empType,
            status: 1,
          },
        }),
        prisma.user.create({
          data: {
            employeeId: empId,
            username,
            password: tempPassHash,
          },
        }),
      ]);
      created += 1;
    }
  }

  return { created, updated, errors };
}

export async function importAssignmentsFromRows(rows: Record<string, string>[]) {
  let assigned = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const employeeId = (r["employee_id"] || r["Employee ID"] || "").trim();
    const projectCode = (r["project_code"] || r["Project Code"] || r["Job No"] || "").trim();
    if (!employeeId || !projectCode) {
      errors.push(`Row ${i + 2}: employee_id and project_code are required.`);
      continue;
    }
    const [emp, proj] = await Promise.all([
      prisma.employee.findUnique({ where: { employeeId } }),
      prisma.project.findUnique({ where: { projectCode } }),
    ]);
    if (!emp || !proj) {
      errors.push(`Row ${i + 2}: Unknown employee '${employeeId}' or project '${projectCode}'.`);
      continue;
    }
    await prisma.projectEmployee.upsert({
      where: { employeeId_projectCode: { employeeId, projectCode } },
      update: {},
      create: { employeeId, projectCode },
    });
    assigned += 1;
  }

  return { assigned, errors };
}

export async function importHolidaysFromRows(
  rows: Record<string, string>[],
  actorEmployeeId: string
) {
  const seenDates = new Set<string>();
  const toInsert: Array<{ holidayDate: string; holidayName: string }> = [];
  const errors: string[] = [];

  const existingHolidays = await prisma.holiday.findMany({
    where: { deletedAt: null },
    select: { holidayDate: true },
  });
  const dbDates = new Set(existingHolidays.map((h) => formatUtcDate(h.holidayDate)));

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const dateRaw = r["date"] || r["Date"] || r["holiday_date"] || "";
    const name = (r["holiday name"] || r["Holiday Name"] || r["holiday_name"] || "").trim();
    const dateNorm = normalizeDateCell(dateRaw);

    if (!dateNorm || !name) {
      errors.push(`Row ${i + 2}: Valid date and holiday name are required.`);
      continue;
    }
    if (name.length > 255) {
      errors.push(`Row ${i + 2}: Holiday name exceeds 255 characters.`);
      continue;
    }
    if (seenDates.has(dateNorm)) {
      errors.push(`Row ${i + 2}: Duplicate date '${dateNorm}' in uploaded file.`);
      continue;
    }
    if (dbDates.has(dateNorm)) {
      errors.push(`Row ${i + 2}: Holiday already exists in DB on '${dateNorm}'.`);
      continue;
    }
    seenDates.add(dateNorm);
    toInsert.push({ holidayDate: dateNorm, holidayName: name });
  }

  if (errors.length > 0) {
    return { imported: 0, errors };
  }

  const activeEmps = await prisma.employee.findMany({
    where: { status: 1, employeeId: { notIn: ["admin", "ADMIN"] } },
    select: { employeeId: true, employeeName: true },
  });

  await prisma.$transaction(async (tx) => {
    for (const item of toInsert) {
      const h = await tx.holiday.create({
        data: {
          holidayDate: parseUtcDate(item.holidayDate),
          holidayName: item.holidayName,
          isActive: true,
          createdBy: actorEmployeeId,
          updatedBy: actorEmployeeId,
        },
      });
      const sentinelCode = `HOLIDAY-${h.id}`;
      await tx.project.upsert({
        where: { projectCode: sentinelCode },
        update: { projectName: encryptFernet(h.holidayName) },
        create: {
          projectCode: sentinelCode,
          projectName: encryptFernet(h.holidayName),
          status: "Holiday",
        },
      });
      if (activeEmps.length > 0) {
        await tx.timesheet.createMany({
          data: activeEmps.map((emp) => ({
            empId: emp.employeeId,
            empName: emp.employeeName,
            projectCode: sentinelCode,
            projectName: encryptFernet(h.holidayName),
            date: parseUtcDate(item.holidayDate),
            hours: 8.0,
            phase: "Holiday",
            projectStatus: "Holiday",
            comment: `Company Holiday: ${h.holidayName}`,
          })),
        });
      }
    }
  });

  return { imported: toInsert.length, errors: [] };
}

export interface ProjectConflictItem {
  projectCode: string;
  field: string;
  dbValue: string;
  incomingValue: string;
}

export async function validateProjectUpdatesImport(
  headers: string[],
  rows: Record<string, string>[]
) {
  const { fieldToHeader, missingRequiredColumns } = resolveProjectColumnMapping(headers);
  if (missingRequiredColumns.length > 0) {
    return {
      totalRows: rows.length,
      uniqueProjects: 0,
      duplicateInFileCount: 0,
      missingRequiredColumns,
      conflicts: [],
    };
  }

  const existing = await prisma.projectReport.findMany();
  const existingMap = new Map(existing.map((r) => [r.projectCode.trim().toUpperCase(), r]));

  const conflicts: ProjectConflictItem[] = [];
  const seenCodes = new Set<string>();
  let duplicateInFileCount = 0;

  for (const r of rows) {
    const code = (r[fieldToHeader.projectCode] || "").trim();
    if (!code) continue;
    const upper = code.toUpperCase();
    if (seenCodes.has(upper)) {
      duplicateInFileCount += 1;
      continue;
    }
    seenCodes.add(upper);

    const dbRow = existingMap.get(upper);
    if (!dbRow) continue;

    const checkConflict = (
      flag: boolean,
      fieldLabel: string,
      dbVal: string,
      incomingRaw: string | undefined
    ) => {
      if (!flag || incomingRaw === undefined) return;
      if (dbVal.trim() !== incomingRaw.trim()) {
        conflicts.push({
          projectCode: code,
          field: fieldLabel,
          dbValue: dbVal,
          incomingValue: incomingRaw,
        });
      }
    };

    if (fieldToHeader.projectName) {
      checkConflict(dbRow.projectNameUpdated, "Project Name", dbRow.projectName, r[fieldToHeader.projectName]);
    }
    if (fieldToHeader.leadEngineer) {
      checkConflict(dbRow.leadEngineerUpdated, "Lead Engineer", dbRow.leadEngineer, r[fieldToHeader.leadEngineer]);
    }
    if (fieldToHeader.priority) {
      checkConflict(
        dbRow.priorityUpdated,
        "Priority",
        normalizePriority(dbRow.priority),
        normalizePriority(r[fieldToHeader.priority])
      );
    }
    if (fieldToHeader.status) {
      checkConflict(dbRow.statusUpdated, "Status", dbRow.status, r[fieldToHeader.status]);
    }
    if (fieldToHeader.phase) {
      checkConflict(dbRow.phaseUpdated, "Phase", dbRow.phase, r[fieldToHeader.phase]);
    }
    if (fieldToHeader.startDate) {
      checkConflict(
        dbRow.startDateUpdated,
        "Start Date",
        dbRow.startDate ? formatUtcDate(dbRow.startDate) : "",
        normalizeDateCell(r[fieldToHeader.startDate]) || ""
      );
    }
    if (fieldToHeader.endDate) {
      checkConflict(
        dbRow.endDateUpdated,
        "End Date",
        dbRow.endDate ? formatUtcDate(dbRow.endDate) : "",
        normalizeDateCell(r[fieldToHeader.endDate]) || ""
      );
    }
    if (fieldToHeader.notes) {
      checkConflict(dbRow.notesUpdated, "Notes", dbRow.notes || "", r[fieldToHeader.notes]);
    }
    if (fieldToHeader.checkboxBc) {
      checkConflict(
        dbRow.checkboxBcUpdated,
        "BC",
        dbCheckboxToBoolean(dbRow.checkboxBc) ? "Yes" : "No",
        parseCheckboxCell(r[fieldToHeader.checkboxBc]) ? "Yes" : "No"
      );
    }
  }

  return {
    totalRows: rows.length,
    uniqueProjects: seenCodes.size,
    duplicateInFileCount,
    missingRequiredColumns: [] as string[],
    conflicts,
  };
}

export async function commitProjectUpdatesImport(
  headers: string[],
  rows: Record<string, string>[]
) {
  const { fieldToHeader } = resolveProjectColumnMapping(headers);
  if (!fieldToHeader.projectCode || !fieldToHeader.projectName) {
    throw new AppError(400, "MISSING_REQUIRED_COLUMNS", "Project Code and Project Name are required.");
  }

  const employees = await prisma.employee.findMany({
    select: { employeeId: true, employeeName: true },
  });
  const empLookup = new Map<string, string>();
  for (const e of employees) {
    empLookup.set(e.employeeId.trim().toLowerCase(), e.employeeName);
    empLookup.set(e.employeeName.trim().toLowerCase(), e.employeeName);
  }

  // Deduplicate project_code within file (last or first wins cleanly; Streamlit keeps first seen)
  const seenCodes = new Set<string>();
  const deduped: Record<string, string>[] = [];
  for (const r of rows) {
    const code = (r[fieldToHeader.projectCode] || "").trim();
    if (!code) continue;
    const upper = code.toUpperCase();
    if (seenCodes.has(upper)) continue;
    seenCodes.add(upper);
    deduped.push(r);
  }

  let syncedCount = 0;

  await prisma.$transaction(
    async (tx) => {
      const BATCH_SIZE = 20;
      for (let i = 0; i < deduped.length; i += BATCH_SIZE) {
        const chunk = deduped.slice(i, i + BATCH_SIZE);
        await Promise.all(
          chunk.map(async (r) => {
            const projectCode = r[fieldToHeader.projectCode].trim();
            const projectName = r[fieldToHeader.projectName].trim();
            const leadRaw = fieldToHeader.leadEngineer ? r[fieldToHeader.leadEngineer].trim() : "";
            const leadEngineer = empLookup.get(leadRaw.toLowerCase()) || leadRaw || "Unassigned";
            const priority = fieldToHeader.priority
              ? normalizePriority(r[fieldToHeader.priority]) || "1"
              : "1";
            const status = fieldToHeader.status
              ? r[fieldToHeader.status].trim() || "In progress"
              : "In progress";
            const phase = fieldToHeader.phase
              ? r[fieldToHeader.phase].trim() || "Analysis"
              : "Analysis";
            const trelloLink = fieldToHeader.trelloLink
              ? r[fieldToHeader.trelloLink].trim() || null
              : null;
            const prototypeLink = fieldToHeader.prototypeLink
              ? r[fieldToHeader.prototypeLink].trim() || null
              : null;
            const slackLink = fieldToHeader.slackLink
              ? r[fieldToHeader.slackLink].trim() || null
              : null;
            const startDate = fieldToHeader.startDate
              ? normalizeDateCell(r[fieldToHeader.startDate])
              : null;
            const endDate = fieldToHeader.endDate
              ? normalizeDateCell(r[fieldToHeader.endDate])
              : null;
            const estNum = fieldToHeader.estimatedDays
              ? Number(r[fieldToHeader.estimatedDays])
              : NaN;
            const estimatedDays = Number.isFinite(estNum) ? Math.round(estNum) : null;
            const actNum = fieldToHeader.actualDays ? Number(r[fieldToHeader.actualDays]) : NaN;
            const actualDays = Number.isFinite(actNum) ? roundActualDaysHalfUp(actNum) : null;
            const notes = fieldToHeader.notes ? r[fieldToHeader.notes].trim() || null : null;

            // 1. Upsert canonical project master row (Fernet-encrypted project_name)
            await tx.project.upsert({
              where: { projectCode },
              update: {
                projectName: encryptFernet(projectName),
                status,
                priority,
                leadEngineer,
                trelloLink,
              },
              create: {
                projectCode,
                projectName: encryptFernet(projectName),
                status,
                priority,
                leadEngineer,
                trelloLink,
              },
            });

            // 2. Upsert project_reports row & reset *_updated flags for columns present in sheet
            const updatePayload: Record<string, unknown> = {
              projectName,
              projectNameUpdated: false,
            };
            if (fieldToHeader.leadEngineer) {
              updatePayload.leadEngineer = leadEngineer;
              updatePayload.leadEngineerUpdated = false;
            }
            if (fieldToHeader.priority) {
              updatePayload.priority = priority;
              updatePayload.priorityUpdated = false;
            }
            if (fieldToHeader.status) {
              updatePayload.status = status;
              updatePayload.statusUpdated = false;
            }
            if (fieldToHeader.phase) {
              updatePayload.phase = phase;
              updatePayload.phaseUpdated = false;
            }
            if (fieldToHeader.startDate) {
              updatePayload.startDate = startDate ? parseUtcDate(startDate) : null;
              updatePayload.startDateUpdated = false;
            }
            if (fieldToHeader.endDate) {
              updatePayload.endDate = endDate ? parseUtcDate(endDate) : null;
              updatePayload.endDateUpdated = false;
            }
            if (fieldToHeader.trelloLink) {
              updatePayload.trelloLink = trelloLink;
              updatePayload.trelloLinkUpdated = false;
            }
            if (fieldToHeader.prototypeLink) {
              updatePayload.prototypeLink = prototypeLink;
              updatePayload.prototypeLinkUpdated = false;
            }
            if (fieldToHeader.slackLink) {
              updatePayload.slackLink = slackLink;
              updatePayload.slackLinkUpdated = false;
            }
            if (fieldToHeader.checkboxBc) {
              updatePayload.checkboxBc = booleanToDbCheckbox(
                parseCheckboxCell(r[fieldToHeader.checkboxBc])
              );
              updatePayload.checkboxBcUpdated = false;
            }
            if (fieldToHeader.checkboxTrello) {
              updatePayload.checkboxTrello = booleanToDbCheckbox(
                parseCheckboxCell(r[fieldToHeader.checkboxTrello])
              );
              updatePayload.checkboxTrelloUpdated = false;
            }
            if (fieldToHeader.checkboxWa) {
              updatePayload.checkboxWa = booleanToDbCheckbox(
                parseCheckboxCell(r[fieldToHeader.checkboxWa])
              );
              updatePayload.checkboxWaUpdated = false;
            }
            if (fieldToHeader.checkboxWs) {
              updatePayload.checkboxWs = booleanToDbCheckbox(
                parseCheckboxCell(r[fieldToHeader.checkboxWs])
              );
              updatePayload.checkboxWsUpdated = false;
            }
            if (fieldToHeader.estimatedDays) {
              updatePayload.estimatedDays = estimatedDays;
              updatePayload.estimatedDaysUpdated = false;
            }
            if (fieldToHeader.actualDays) {
              updatePayload.actualDays = actualDays;
              updatePayload.actualDaysUpdated = false;
            }
            if (fieldToHeader.notes) {
              updatePayload.notes = notes;
              updatePayload.notesUpdated = false;
            }

            await tx.projectReport.upsert({
              where: { projectCode },
              update: updatePayload,
              create: {
                projectCode,
                projectName,
                leadEngineer,
                priority,
                status,
                phase,
                startDate: startDate ? parseUtcDate(startDate) : null,
                endDate: endDate ? parseUtcDate(endDate) : null,
                trelloLink,
                prototypeLink,
                slackLink,
                checkboxBc: fieldToHeader.checkboxBc
                  ? booleanToDbCheckbox(parseCheckboxCell(r[fieldToHeader.checkboxBc]))
                  : null,
                checkboxTrello: fieldToHeader.checkboxTrello
                  ? booleanToDbCheckbox(parseCheckboxCell(r[fieldToHeader.checkboxTrello]))
                  : null,
                checkboxWa: fieldToHeader.checkboxWa
                  ? booleanToDbCheckbox(parseCheckboxCell(r[fieldToHeader.checkboxWa]))
                  : null,
                checkboxWs: fieldToHeader.checkboxWs
                  ? booleanToDbCheckbox(parseCheckboxCell(r[fieldToHeader.checkboxWs]))
                  : null,
                estimatedDays,
                actualDays,
                notes,
              },
            });

            syncedCount += 1;
          })
        );
      }
    },
    { maxWait: 10000, timeout: 60000 }
  );

  return {
    message: `Successfully synchronized ${syncedCount} project(s) into Project Master and Project Updates.`,
    syncedCount,
  };
}
