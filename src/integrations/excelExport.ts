import ExcelJS from "exceljs";
import { formatPhaseLabel } from "@/config/constants";
import { dbCheckboxToBoolean, roundActualDaysHalfUp } from "@/lib/projectValidation";

/**
 * Neutralize Excel formula injection (OWASP A03) for user-controlled string cells.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function toNumericOrSanitizedCell(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const str = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(str)) {
    return Number(str);
  }
  return sanitizeSpreadsheetCell(str);
}

function autoFitColumns(sheet: ExcelJS.Worksheet, minWidth = 10, maxWidth = 48) {
  sheet.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len + 3 > maxLen) maxLen = len + 3;
    });
    col.width = Math.min(maxLen, maxWidth);
  });
}

export interface TimesheetExportRow {
  date: string;
  empId: string;
  empName: string;
  projectCode: string;
  projectName: string;
  phase: string;
  hours: number;
  projectStatus: string;
  comment: string;
}

function formatDmy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export async function buildCleanTimesheetXlsx(rows: TimesheetExportRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Timesheets");

  ws.addRow([
    "Date",
    "Emp_Code",
    "Emp_Name",
    "Project_Code",
    "Project_Name",
    "Status",
    "Phases",
    "Comment",
    "Hours",
  ]);
  ws.getRow(1).font = { bold: true };

  for (const r of rows) {
    ws.addRow([
      formatDmy(r.date),
      toNumericOrSanitizedCell(r.empId),
      sanitizeSpreadsheetCell(r.empName),
      toNumericOrSanitizedCell(r.projectCode),
      sanitizeSpreadsheetCell(r.projectName),
      sanitizeSpreadsheetCell(r.projectStatus),
      sanitizeSpreadsheetCell(formatPhaseLabel(r.phase)),
      sanitizeSpreadsheetCell(r.comment),
      r.hours,
    ]);
  }

  autoFitColumns(ws);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export interface ProjectUpdateExportRow {
  projectCode: string;
  projectCodeUpdated: boolean;
  projectName: string;
  projectNameUpdated: boolean;
  leadEngineer: string;
  leadEngineerUpdated: boolean;
  priority: string;
  priorityUpdated: boolean;
  startDate: string | null;
  startDateUpdated: boolean;
  endDate: string | null;
  endDateUpdated: boolean;
  status: string;
  statusUpdated: boolean;
  phase: string;
  phaseUpdated: boolean;
  trelloLink: string | null;
  trelloLinkUpdated: boolean;
  prototypeLink: string | null;
  prototypeLinkUpdated: boolean;
  slackLink: string | null;
  slackLinkUpdated: boolean;
  checkboxBc: number | null;
  checkboxBcUpdated: boolean;
  checkboxTrello: number | null;
  checkboxTrelloUpdated: boolean;
  checkboxWa: number | null;
  checkboxWaUpdated: boolean;
  checkboxWs: number | null;
  checkboxWsUpdated: boolean;
  estimatedDays: number | null;
  estimatedDaysUpdated: boolean;
  actualDays: number | null;
  actualDaysUpdated: boolean;
  notes: string | null;
  notesUpdated: boolean;
}

export async function buildProjectUpdateXlsx(
  rows: ProjectUpdateExportRow[],
  leadNameToEmployeeId: Map<string, string>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Project Updates");

  const headers = [
    "Job No",
    "Project Name",
    "Lead Engineer ID",
    "Lead Engineer",
    "Priority",
    "Start Date",
    "End Date",
    "Status",
    "Phase",
    "Trello Link",
    "Prototype Link",
    "Slack Link",
    "BC",
    "Trello",
    "WA",
    "WS",
    "Estimated Days",
    "Actual Days",
    "Notes",
  ];
  ws.addRow(headers);
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };

  const yellowFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFFFFF00" },
  };

  rows.forEach((r) => {
    const leadId = leadNameToEmployeeId.get(r.leadEngineer.trim().toLowerCase()) || "";
    const rowValues = [
      sanitizeSpreadsheetCell(r.projectCode),
      sanitizeSpreadsheetCell(r.projectName),
      sanitizeSpreadsheetCell(leadId),
      sanitizeSpreadsheetCell(r.leadEngineer),
      sanitizeSpreadsheetCell(r.priority),
      r.startDate ?? "",
      r.endDate ?? "",
      sanitizeSpreadsheetCell(r.status),
      sanitizeSpreadsheetCell(r.phase),
      sanitizeSpreadsheetCell(r.trelloLink ?? ""),
      sanitizeSpreadsheetCell(r.prototypeLink ?? ""),
      sanitizeSpreadsheetCell(r.slackLink ?? ""),
      dbCheckboxToBoolean(r.checkboxBc) ? "Yes" : "No",
      dbCheckboxToBoolean(r.checkboxTrello) ? "Yes" : "No",
      dbCheckboxToBoolean(r.checkboxWa) ? "Yes" : "No",
      dbCheckboxToBoolean(r.checkboxWs) ? "Yes" : "No",
      r.estimatedDays ?? "",
      r.actualDays !== null && r.actualDays !== undefined ? roundActualDaysHalfUp(r.actualDays) : "",
      sanitizeSpreadsheetCell(r.notes ?? ""),
    ];

    const added = ws.addRow(rowValues);
    const updatedFlags = [
      r.projectCodeUpdated,
      r.projectNameUpdated,
      r.leadEngineerUpdated,
      r.leadEngineerUpdated,
      r.priorityUpdated,
      r.startDateUpdated,
      r.endDateUpdated,
      r.statusUpdated,
      r.phaseUpdated,
      r.trelloLinkUpdated,
      r.prototypeLinkUpdated,
      r.slackLinkUpdated,
      r.checkboxBcUpdated,
      r.checkboxTrelloUpdated,
      r.checkboxWaUpdated,
      r.checkboxWsUpdated,
      r.estimatedDaysUpdated,
      r.actualDaysUpdated,
      r.notesUpdated,
    ];

    updatedFlags.forEach((flag, idx) => {
      if (flag) {
        added.getCell(idx + 1).fill = yellowFill;
      }
    });
  });

  autoFitColumns(ws);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export interface AddProjectExportRow {
  projectCode: string | null;
  projectName: string;
  priority: string | null;
  status: string | null;
  leadEngineer: string | null;
  phase: string | null;
  trelloLink: string | null;
  prototypeLink: string | null;
  slackLink: string | null;
  estimatedDays: number | null;
  actualDays: number | null;
  startDate: string | null;
  endDate: string | null;
  checkboxBc: number | null;
  checkboxTrello: number | null;
  checkboxWa: number | null;
  checkboxWs: number | null;
  notes: string | null;
  isExported: boolean | null;
}

export async function buildAddProjectXlsx(
  rows: AddProjectExportRow[],
  format: "fmp" | "ts"
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(format === "fmp" ? "FMP Export" : "Timesheet Export");

  if (format === "ts") {
    ws.addRow(["Job No", "Project Name", "Status", "Priority", "Lead Engineer", "Trello Link"]);
    ws.getRow(1).font = { bold: true };
    for (const r of rows) {
      ws.addRow([
        sanitizeSpreadsheetCell(r.projectCode ?? ""),
        sanitizeSpreadsheetCell(r.projectName),
        sanitizeSpreadsheetCell(r.status ?? "Not started"),
        sanitizeSpreadsheetCell(r.priority ?? ""),
        sanitizeSpreadsheetCell(r.leadEngineer ?? ""),
        sanitizeSpreadsheetCell(r.trelloLink ?? ""),
      ]);
    }
  } else {
    ws.addRow([
      "Job No",
      "Project Name",
      "Lead Engineer",
      "Priority",
      "Start Date",
      "End Date",
      "Status",
      "Phase",
      "Trello Link",
      "Prototype Link",
      "Slack Link",
      "BC",
      "Trello",
      "WA",
      "WS",
      "Estimated Days",
      "Actual Days",
      "Notes",
    ]);
    ws.getRow(1).font = { bold: true };
    for (const r of rows) {
      ws.addRow([
        sanitizeSpreadsheetCell(r.projectCode ?? ""),
        sanitizeSpreadsheetCell(r.projectName),
        sanitizeSpreadsheetCell(r.leadEngineer ?? ""),
        sanitizeSpreadsheetCell(r.priority ?? ""),
        r.startDate ?? "",
        r.endDate ?? "",
        sanitizeSpreadsheetCell(r.status ?? "Not started"),
        sanitizeSpreadsheetCell(r.phase ?? ""),
        sanitizeSpreadsheetCell(r.trelloLink ?? ""),
        sanitizeSpreadsheetCell(r.prototypeLink ?? ""),
        sanitizeSpreadsheetCell(r.slackLink ?? ""),
        dbCheckboxToBoolean(r.checkboxBc) ? "Yes" : "No",
        dbCheckboxToBoolean(r.checkboxTrello) ? "Yes" : "No",
        dbCheckboxToBoolean(r.checkboxWa) ? "Yes" : "No",
        dbCheckboxToBoolean(r.checkboxWs) ? "Yes" : "No",
        r.estimatedDays ?? "",
        r.actualDays ?? "",
        sanitizeSpreadsheetCell(r.notes ?? ""),
      ]);
    }
  }

  autoFitColumns(ws);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export interface SummaryReportEmployeeRow {
  employeeId: string;
  employeeName: string;
  statusLabel: string;
  totalHours: number;
  totalDays: number;
  dailyHours: Record<string, number>;
  dailyLeaveLabel?: Record<string, string>;
  missingWeekdays: string[];
}

export async function buildStyledSummaryXlsx(
  weekdays: string[],
  rows: SummaryReportEmployeeRow[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employee Summary");

  const headers = ["Employee ID", "Employee Name", "Completion", "Total Hours", "Total Days", ...weekdays];
  ws.addRow(headers);
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF729FCF" } };

  const yellowFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFFFFF00" },
  };
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin" },
    left: { style: "thin" },
    bottom: { style: "thin" },
    right: { style: "thin" },
  };

  headerRow.eachCell((c) => {
    c.border = thinBorder;
  });

  for (const emp of rows) {
    const dayVals = weekdays.map((d) => emp.dailyLeaveLabel?.[d] ?? (emp.dailyHours[d] ?? 0));
    const r = ws.addRow([
      sanitizeSpreadsheetCell(emp.employeeId),
      sanitizeSpreadsheetCell(emp.employeeName),
      emp.statusLabel,
      Number(emp.totalHours.toFixed(2)),
      Number(emp.totalDays.toFixed(2)),
      ...dayVals,
    ]);
    r.eachCell((c, colNum) => {
      c.border = thinBorder;
      if (colNum > 5) {
        const dayStr = weekdays[colNum - 6];
        if (emp.missingWeekdays.includes(dayStr)) {
          c.fill = yellowFill;
        }
      }
    });
  }

  autoFitColumns(ws);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export async function buildPhaseReportXlsx(
  rows: Array<{
    projectCode: string;
    projectName: string;
    phases: Record<string, number>;
    totalHours: number;
    totalDays: number;
  }>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Hours By Phase");
  const phaseNames = ["Analysis", "Design", "Development", "Testing", "Deployment", "Maintenance"];
  ws.addRow(["Project Code", "Project Name", ...phaseNames, "Total Hours", "Total Days"]);
  const hRow = ws.getRow(1);
  hRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  hRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF729FCF" } };

  for (const r of rows) {
    ws.addRow([
      sanitizeSpreadsheetCell(r.projectCode),
      sanitizeSpreadsheetCell(r.projectName),
      ...phaseNames.map((p) => Number((r.phases[p] || 0).toFixed(2))),
      Number(r.totalHours.toFixed(2)),
      Number(r.totalDays.toFixed(2)),
    ]);
  }
  autoFitColumns(ws);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export async function buildImportSampleXlsx(
  type: "employees" | "projects" | "assignments" | "holidays"
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sample");

  if (type === "employees") {
    ws.addRow(["a__Serial", "Name", "Slack ID", "Email", "Type"]);
    ws.addRow(["101", "Jane Doe", "U012345", "jane.doe@example.com", "Full-Time Employee"]);
  } else if (type === "projects") {
    ws.addRow([
      "Job No",
      "Project Name",
      "Lead engineer",
      "Job Priority",
      "Start Date",
      "End Date",
      "Status",
      "Phase",
      "Trello Link",
      "Prototype Link",
      "Slack Link",
      "BC",
      "Trello",
      "WA",
      "WS",
      "Estimated Days",
      "Actual Days",
      "Notes",
    ]);
    ws.addRow([
      "1061",
      "Sample Customer Portal",
      "Alice Tester",
      "1",
      "2026-01-05",
      "2026-01-25",
      "In progress",
      "Development",
      "https://trello.com/b/example",
      "",
      "",
      "Yes",
      "Yes",
      "Yes",
      "Yes",
      20,
      4.5,
      "Sample project row",
    ]);
  } else if (type === "assignments") {
    ws.addRow(["employee_id", "project_code"]);
    ws.addRow(["QA101", "9001"]);
  } else {
    ws.addRow(["date", "holiday name"]);
    ws.addRow(["2026-12-25", "Christmas Day"]);
  }

  ws.getRow(1).font = { bold: true };
  autoFitColumns(ws);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}
