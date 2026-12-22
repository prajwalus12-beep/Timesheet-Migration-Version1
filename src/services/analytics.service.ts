import { prisma } from "@/lib/prisma";
import { decryptFernet } from "@/lib/crypto";
import { parseUtcDate } from "@/lib/dates";

export const ANALYTICS_PALETTE = [
  "#10182C",
  "#2563EB",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#14B8A6",
  "#F97316",
  "#6366F1",
  "#84CC16",
];

export interface AnalyticsEmployeeItem {
  empId: string;
  name: string;
  initials: string;
}

export interface AnalyticsProjectItem {
  projectCode: string;
  projectName: string;
  status: string;
  submissionCount: number;
  employeeCount: number;
  totalHours: number;
  color: string;
  employees: AnalyticsEmployeeItem[];
}

export function getProjectStatusColor(status: string): string {
  const s = (status || "").trim().toLowerCase();
  if (s === "in progress") return "#86EFAC"; // light green
  if (s === "in testing") return "#FDE047"; // light yellow
  if (s === "not started") return "#111827"; // black
  if (s === "complete" || s === "completed") return "#FCA5A5"; // light red
  return "#93C5FD"; // light blue for all other statuses
}

export interface AnalyticsResponse {
  range: { startDate: string; endDate: string };
  filters: { projectCode: string; empId: string };
  totalProjects: number;
  totalSubmissions: number;
  totalHours: number;
  projects: AnalyticsProjectItem[];
  generatedAt: string;
}

export function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

// Lightweight bounded in-memory TTL cache for free-tier hosting (no Redis needed)
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 40;
const analyticsCache = new Map<string, { expiresAt: number; data: AnalyticsResponse }>();

export function invalidateAnalyticsCache() {
  analyticsCache.clear();
}

export async function getProjectAnalytics(options: {
  startDate: string;
  endDate: string;
  projectCode?: string;
  empId?: string;
}): Promise<AnalyticsResponse> {
  const projectFilter = options.projectCode?.trim() || "";
  const empFilter = options.empId?.trim() || "";
  const cacheKey = `${options.startDate}|${options.endDate}|${projectFilter}|${empFilter}`;

  const cached = analyticsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const startDt = parseUtcDate(options.startDate);
  const endDt = parseUtcDate(options.endDate);

  // Single minimal query with only required columns (no joins, excludes Leave & Holiday)
  const rows = await prisma.timesheet.findMany({
    where: {
      date: { gte: startDt, lte: endDt },
      NOT: [
        { projectCode: { startsWith: "LEAVE-" } },
        { projectCode: { startsWith: "HOLIDAY" } },
      ],
      ...(projectFilter ? { projectCode: projectFilter } : {}),
      ...(empFilter ? { empId: empFilter } : {}),
    },
    select: {
      projectCode: true,
      projectName: true,
      projectStatus: true,
      empId: true,
      empName: true,
      date: true,
      hours: true,
    },
  });

  const projectMap = new Map<
    string,
    {
      projectCode: string;
      projectName: string;
      status: string;
      totalHours: number;
      uniqueSubmissions: Set<string>;
      employeesMap: Map<string, AnalyticsEmployeeItem>;
    }
  >();

  for (const r of rows) {
    const code = (r.projectCode || "").trim();
    if (!code) continue;

    let entry = projectMap.get(code);
    if (!entry) {
      let decodedName = code;
      if (r.projectName) {
        try {
          decodedName = decryptFernet(r.projectName) || code;
        } catch {
          decodedName = r.projectName;
        }
      }
      entry = {
        projectCode: code,
        projectName: decodedName,
        status: (r.projectStatus || "").trim(),
        totalHours: 0,
        uniqueSubmissions: new Set<string>(),
        employeesMap: new Map<string, AnalyticsEmployeeItem>(),
      };
      projectMap.set(code, entry);
    } else if (!entry.status && r.projectStatus) {
      entry.status = r.projectStatus.trim();
    }

    entry.totalHours += r.hours || 0;

    const empId = (r.empId || "").trim();
    const empName = (r.empName || empId || "Unknown").trim();
    const dateKey = r.date.toISOString().slice(0, 10);

    // Deduplicate employee+date per project so duplicate entries don't inflate submission count
    if (empId) {
      entry.uniqueSubmissions.add(`${empId}|${dateKey}`);
      if (!entry.employeesMap.has(empId)) {
        entry.employeesMap.set(empId, {
          empId,
          name: empName,
          initials: getInitials(empName),
        });
      }
    }
  }

  const sorted = Array.from(projectMap.values()).sort(
    (a, b) => b.uniqueSubmissions.size - a.uniqueSubmissions.size || b.totalHours - a.totalHours
  );

  let totalSubmissions = 0;
  let totalHours = 0;

  const projects: AnalyticsProjectItem[] = sorted.map((p) => {
    const submissionCount = p.uniqueSubmissions.size;
    const employees = Array.from(p.employeesMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    totalSubmissions += submissionCount;
    totalHours += p.totalHours;

    return {
      projectCode: p.projectCode,
      projectName: p.projectName,
      status: p.status || "Other",
      submissionCount,
      employeeCount: employees.length,
      totalHours: Number(p.totalHours.toFixed(2)),
      color: getProjectStatusColor(p.status),
      employees,
    };
  });

  const data: AnalyticsResponse = {
    range: { startDate: options.startDate, endDate: options.endDate },
    filters: { projectCode: projectFilter, empId: empFilter },
    totalProjects: projects.length,
    totalSubmissions,
    totalHours: Number(totalHours.toFixed(2)),
    projects,
    generatedAt: new Date().toISOString(),
  };

  if (analyticsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = analyticsCache.keys().next().value;
    if (oldestKey) analyticsCache.delete(oldestKey);
  }
  analyticsCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data });

  return data;
}
