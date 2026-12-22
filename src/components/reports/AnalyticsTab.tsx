"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, RotateCcw } from "lucide-react";

interface AnalyticsEmployeeItem {
  empId: string;
  name: string;
  initials: string;
}

interface AnalyticsProjectItem {
  projectCode: string;
  projectName: string;
  submissionCount: number;
  employeeCount: number;
  totalHours: number;
  color: string;
  employees: AnalyticsEmployeeItem[];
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

// Client-side in-memory cache for fast tab switching and repeat filter views
const CLIENT_CACHE_TTL_MS = 60_000;
const clientAnalyticsCache = new Map<string, { expiresAt: number; data: AnalyticsResponse }>();

export function clearClientAnalyticsCache() {
  clientAnalyticsCache.clear();
}

export function AnalyticsTab() {
  const [preset, setPreset] = useState("this_week");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [empFilter, setEmpFilter] = useState("");
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredPie, setHoveredPie] = useState<AnalyticsProjectItem | null>(null);
  const [hoveredBar, setHoveredBar] = useState<AnalyticsProjectItem | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const cacheKey = useMemo(
    () => `${preset}|${customStart}|${customEnd}|${projectFilter}|${empFilter}`,
    [preset, customStart, customEnd, projectFilter, empFilter]
  );

  const loadAnalytics = useCallback(async () => {
    if (preset === "custom" && (!customStart || !customEnd)) return;

    const cached = clientAnalyticsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      setData(cached.data);
      setError(null);
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === "custom") {
        qs.set("startDate", customStart);
        qs.set("endDate", customEnd);
      }
      if (projectFilter) qs.set("projectCode", projectFilter);
      if (empFilter) qs.set("empId", empFilter);

      const res = await fetch(`/api/reports/analytics?${qs.toString()}`, {
        signal: controller.signal,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Failed to load analytics.");
        return;
      }
      clientAnalyticsCache.set(cacheKey, {
        expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
        data: json,
      });
      setData(json);
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setError("Network error while loading analytics.");
      }
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, [cacheKey, preset, customStart, customEnd, projectFilter, empFilter]);

  useEffect(() => {
    loadAnalytics();
    return () => abortRef.current?.abort();
  }, [loadAnalytics]);

  // Extract unique filter options from loaded dataset without extra API calls
  const projectOptions = useMemo(() => data?.projects ?? [], [data]);
  const employeeOptions = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, AnalyticsEmployeeItem>();
    for (const p of data.projects) {
      for (const e of p.employees) {
        if (!map.has(e.empId)) map.set(e.empId, e);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  const donutSegments = useMemo(() => {
    if (!data || data.projects.length === 0) return [];
    const total = data.totalSubmissions || 1;
    let cumulative = 0;
    return data.projects.map((p) => {
      const pct = p.submissionCount / total;
      const startAngle = cumulative * 2 * Math.PI - Math.PI / 2;
      cumulative += pct;
      const endAngle = cumulative * 2 * Math.PI - Math.PI / 2;
      const largeArc = pct > 0.5 ? 1 : 0;
      const r = 82;
      const cx = 100;
      const cy = 100;
      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const d =
        pct >= 0.999
          ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
          : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
      return { ...p, pct: pct * 100, d };
    });
  }, [data]);

  const maxBarCount = useMemo(
    () => Math.max(1, ...(data?.projects ?? []).map((p) => p.submissionCount)),
    [data]
  );

  async function handleExportPdf() {
    if (!data) return;
    setExportingPdf(true);
    setError(null);
    try {
      const res = await fetch("/api/reports/analytics/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setError(json?.error?.message || "Failed to generate Analytics PDF.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `analytics_${data.range.startDate}_${data.range.endDate}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Network error while exporting Analytics PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  function handleClearFilters() {
    setPreset("this_week");
    setCustomStart("");
    setCustomEnd("");
    setProjectFilter("");
    setEmpFilter("");
  }

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Period</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="this_week">This Week</option>
              <option value="last_week">Last Week</option>
              <option value="current_cycle">Current 4-Week Cycle</option>
              <option value="previous_cycle">Previous 4-Week Cycle</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {preset === "custom" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Start</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">End</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Project</label>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="max-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All Projects</option>
              {projectOptions.map((p) => (
                <option key={p.projectCode} value={p.projectCode}>
                  {p.projectCode} — {p.projectName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Employee</label>
            <select
              value={empFilter}
              onChange={(e) => setEmpFilter(e.target.value)}
              className="max-w-[180px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All Employees</option>
              {employeeOptions.map((e) => (
                <option key={e.empId} value={e.empId}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleClearFilters}
            className="btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filters
          </button>
        </div>

        <button
          type="button"
          disabled={!data || data.projects.length === 0 || exportingPdf}
          onClick={handleExportPdf}
          className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
        >
          {exportingPdf ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          {exportingPdf ? "Exporting..." : "Export PDF"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : !data || data.projects.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No timesheet submissions found for the selected filters.
        </div>
      ) : (
        <div className={`space-y-5 ${loading ? "opacity-60 transition-opacity" : ""}`}>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Active Projects</p>
              <p className="mt-1 text-2xl font-bold text-[#10182C]">{data.totalProjects}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Total Submissions</p>
              <p className="mt-1 text-2xl font-bold text-[#2563EB]">{data.totalSubmissions}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Total Hours Logged</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {data.totalHours.toFixed(1)}h
              </p>
            </div>
          </div>

          {/* Charts Stack (full-width for larger, clearer Pie & Vertical Bar charts) */}
          <div className="grid grid-cols-1 gap-6">
            {/* Pie Chart Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#10182C]">
                  Project-wise Submissions (Pie Chart)
                </h2>
                <span className="text-xs text-slate-500">
                  {data.range.startDate} to {data.range.endDate}
                </span>
              </div>

              <div className="flex flex-col items-center gap-8 lg:flex-row">
                <div className="relative shrink-0">
                  <svg viewBox="0 0 200 200" className="h-72 w-72 sm:h-80 sm:w-80">
                    {donutSegments.map((seg) => (
                      <path
                        key={seg.projectCode}
                        d={seg.d}
                        fill={seg.color}
                        className="cursor-pointer transition-opacity hover:opacity-85"
                        onMouseEnter={() => setHoveredPie(seg)}
                        onMouseLeave={() => setHoveredPie(null)}
                      />
                    ))}
                    <circle cx="100" cy="100" r="46" fill="#ffffff" />
                    <text
                      x="100"
                      y="96"
                      textAnchor="middle"
                      className="fill-[#10182C] text-2xl font-bold"
                    >
                      {hoveredPie ? hoveredPie.submissionCount : data.totalSubmissions}
                    </text>
                    <text
                      x="100"
                      y="113"
                      textAnchor="middle"
                      className="fill-[#718096] text-[10px] font-semibold uppercase"
                    >
                      {hoveredPie ? hoveredPie.projectCode : "Submissions"}
                    </text>
                  </svg>
                </div>

                {/* Legend with Compact Employee Initials */}
                <div className="max-h-80 w-full flex-1 space-y-2.5 overflow-y-auto pr-1 text-xs">
                  {data.projects.map((p) => {
                    const shown = p.employees.slice(0, 5);
                    const extra = p.employees.length - shown.length;
                    return (
                      <div
                        key={p.projectCode}
                        onMouseEnter={() => setHoveredPie(p)}
                        onMouseLeave={() => setHoveredPie(null)}
                        className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 hover:border-slate-300"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: p.color }}
                            />
                            <span
                              className="truncate font-semibold text-[#10182C]"
                              title={`${p.projectCode} ${p.projectName}`}
                            >
                              {p.projectCode} {p.projectName}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold text-[#10182C]">
                            {p.submissionCount}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-4">
                          {shown.map((emp) => (
                            <span
                              key={emp.empId}
                              title={emp.name}
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-[9px] font-bold text-[#10182C]"
                            >
                              {emp.initials}
                            </span>
                          ))}
                          {extra > 0 && (
                            <span
                              title={p.employees
                                .slice(5)
                                .map((e) => e.name)
                                .join(", ")}
                              className="inline-flex h-5 items-center rounded-full bg-slate-200 px-1.5 text-[9px] font-semibold text-slate-700"
                            >
                              +{extra}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Vertical Bar Chart Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#10182C]">
                  Project-wise Submissions (Vertical Bar Chart)
                </h2>
                {hoveredBar && (
                  <div className="flex max-w-full flex-col rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-[#10182C] sm:items-end">
                    <span className="font-semibold">
                      {hoveredBar.projectCode} — {hoveredBar.projectName} ·{" "}
                      {hoveredBar.submissionCount} subm. ({hoveredBar.employeeCount} emp)
                    </span>
                    <span className="text-[11px] text-slate-600">
                      Employees: {hoveredBar.employees.map((e) => e.name).join(", ")}
                    </span>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto pb-2">
                <div className="flex h-80 min-w-max items-end gap-4 border-b border-slate-300 px-3 pt-8">
                  {data.projects.slice(0, 18).map((p) => {
                    const heightPct = Math.max(6, (p.submissionCount / maxBarCount) * 100);
                    return (
                      <div
                        key={p.projectCode}
                        className="flex w-16 flex-col items-center gap-1.5"
                        onMouseEnter={() => setHoveredBar(p)}
                        onMouseLeave={() => setHoveredBar(null)}
                        title={`${p.projectCode} ${p.projectName}\nSubmissions: ${
                          p.submissionCount
                        }\nEmployees: ${p.employees.map((e) => e.name).join(", ")}`}
                      >
                        <span className="text-xs font-bold text-[#10182C]">
                          {p.submissionCount}
                        </span>
                        <div className="flex h-64 w-full items-end justify-center">
                          <div
                            className="w-11 rounded-t-md transition-opacity hover:opacity-85"
                            style={{ height: `${heightPct}%`, backgroundColor: p.color }}
                          />
                        </div>
                        <span className="w-full truncate text-center text-[11px] font-medium text-slate-600">
                          {p.projectCode}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              {data.projects.length > 18 && (
                <p className="mt-2 text-xs text-slate-500">
                  Showing top 18 projects by submission count.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
