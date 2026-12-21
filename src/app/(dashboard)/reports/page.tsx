"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Mail, RotateCcw } from "lucide-react";

interface ReportSummaryResponse {
  period: { startDate: string; endDate: string; weekdays: string[] };
  kpis: {
    totalEmployees: number;
    completedEmployees: number;
    uncompletedEmployees: number;
    totalHoursMonFri: number;
    totalDaysMonFri: number;
  };
  employeeRows: Array<{
    employeeId: string;
    employeeName: string;
    statusLabel: string;
    totalHours: number;
    totalDays: number;
    dailyHours: Record<string, number>;
    dailyLeaveLabel?: Record<string, string>;
    missingWeekdays: string[];
  }>;
  projectSummary: Array<{
    projectCode: string;
    projectName: string;
    status: string;
    totalHours: number;
    totalDays: number;
  }>;
  pieSlices: Array<{
    label: string;
    projectCode: string;
    days: number;
    percentage: number;
    showLabel: boolean;
    color: string;
  }>;
  barSegments: Array<{
    projectCode: string;
    projectName: string;
    status: string;
    segmentIndex: number;
    segmentDays: number;
    totalDays: number;
    color: string;
  }>;
}

export default function ReportsPage() {
  const [preset, setPreset] = useState("this_week");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [data, setData] = useState<ReportSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadReport = useCallback(async () => {
    if (preset === "custom" && (!customStart || !customEnd)) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === "custom") {
        qs.set("startDate", customStart);
        qs.set("endDate", customEnd);
      }
      const res = await fetch(`/api/reports/summary?${qs.toString()}`);
      const json = await res.json();
      if (res.ok) setData(json);
      else showToast("err", json?.error?.message || "Failed to load report.");
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  function exportHref(type: string) {
    const qs = new URLSearchParams({ type, preset });
    if (preset === "custom" && customStart && customEnd) {
      qs.set("startDate", customStart);
      qs.set("endDate", customEnd);
    }
    return `/api/reports/export?${qs.toString()}`;
  }

  async function handleSendEmailReport() {
    setSendingEmail(true);
    try {
      const res = await fetch("/api/reports/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset,
          ...(preset === "custom" ? { startDate: customStart, endDate: customEnd } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) showToast("err", json?.error?.message || "Failed to send email report.");
      else showToast("ok", json.message);
    } finally {
      setSendingEmail(false);
    }
  }

  // Group bar segments per project for clean horizontal bar display
  const barGroups = React.useMemo(() => {
    if (!data) return [];
    const map = new Map<
      string,
      { projectCode: string; projectName: string; totalDays: number; segs: typeof data.barSegments }
    >();
    for (const seg of data.barSegments) {
      const g = map.get(seg.projectCode) ?? {
        projectCode: seg.projectCode,
        projectName: seg.projectName,
        totalDays: seg.totalDays,
        segs: [],
      };
      g.segs.push(seg);
      map.set(seg.projectCode, g);
    }
    return Array.from(map.values());
  }, [data]);

  const maxBarDays = Math.max(15, ...barGroups.map((g) => g.totalDays));

  // Build SVG Donut arcs
  const donutSegments = React.useMemo(() => {
    if (!data || data.pieSlices.length === 0) return [];
    const total = data.pieSlices.reduce((a, s) => a + s.days, 0);
    let cumulative = 0;
    return data.pieSlices.map((s) => {
      const pct = total > 0 ? s.days / total : 0;
      const startAngle = cumulative * 2 * Math.PI - Math.PI / 2;
      cumulative += pct;
      const endAngle = cumulative * 2 * Math.PI - Math.PI / 2;
      const largeArc = pct > 0.5 ? 1 : 0;
      const r = 80;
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
      return { ...s, d };
    });
  }, [data]);

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Controls */}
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
          <button
            type="button"
            onClick={() => {
              setPreset("this_week");
              setCustomStart("");
              setCustomEnd("");
            }}
            className="btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filters
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={exportHref("summary-xlsx")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Summary .xlsx
          </a>
          <a
            href={exportHref("phase-xlsx")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            By Phase .xlsx
          </a>
          <a
            href={exportHref("incomplete-json")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Incomplete .json
          </a>
          <a
            href={exportHref("pie-pdf")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Pie PDF
          </a>
          <a
            href={exportHref("bar-pdf")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Bar PDF
          </a>
          <button
            onClick={handleSendEmailReport}
            disabled={sendingEmail}
            className="btn-primary inline-flex items-center gap-1 px-3 py-2 text-xs"
          >
            <Mail className="h-3.5 w-3.5" />
            {sendingEmail ? "Sending..." : "Send Email Report"}
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Total Employees</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{data.kpis.totalEmployees}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Completed</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {data.kpis.completedEmployees}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Uncompleted</p>
              <p className="mt-1 text-2xl font-bold text-rose-600">
                {data.kpis.uncompletedEmployees}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Total Hours (Mon–Fri)</p>
              <p className="mt-1 text-2xl font-bold text-blue-600">
                {data.kpis.totalHoursMonFri}h
              </p>
              <p className="text-xs text-slate-400">
                {data.kpis.totalDaysMonFri.toFixed(2)} working days
              </p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Donut Pie Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-base font-bold text-slate-900">
                Project Share (Days, Excl. Leave & Holiday)
              </h2>
              {donutSegments.length === 0 ? (
                <p className="text-xs text-slate-500">No project hours logged in this period.</p>
              ) : (
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                  <svg viewBox="0 0 200 200" className="h-48 w-48 shrink-0">
                    {donutSegments.map((seg) => (
                      <path key={seg.projectCode} d={seg.d} fill={seg.color} />
                    ))}
                    <circle cx="100" cy="100" r="42" fill="#ffffff" />
                  </svg>
                  <div className="max-h-48 flex-1 space-y-1.5 overflow-y-auto text-xs">
                    {data.pieSlices.map((s) => (
                      <div key={s.projectCode} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: s.color }}
                          />
                          <span className="truncate text-slate-700">{s.label}</span>
                        </div>
                        <span className="shrink-0 font-semibold text-slate-900">
                          {s.days}d ({s.percentage}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Segmented Horizontal Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-base font-bold text-slate-900">
                Top 30 Projects (15-Day Segmented Bars)
              </h2>
              {barGroups.length === 0 ? (
                <p className="text-xs text-slate-500">No project effort data available.</p>
              ) : (
                <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                  {barGroups.map((g) => (
                    <div key={g.projectCode} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="truncate font-medium text-slate-700">
                          {g.projectCode} — {g.projectName}
                        </span>
                        <span className="shrink-0 font-semibold text-slate-900">
                          {g.totalDays.toFixed(1)}d
                        </span>
                      </div>
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                        {g.segs.map((seg) => (
                          <div
                            key={`${seg.projectCode}-${seg.segmentIndex}`}
                            style={{
                              width: `${(seg.segmentDays / maxBarDays) * 100}%`,
                              backgroundColor: seg.color,
                            }}
                            className="mr-0.5 h-full last:mr-0"
                            title={`${seg.segmentDays}d`}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Employee Attendance Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-bold text-slate-900">
                Employee Details ({data.period.startDate} to {data.period.endDate})
              </h2>
            </div>
            <div className="max-h-[65vh] overflow-y-auto overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-600">
                <tr>
                  <th className="sticky left-0 z-30 bg-slate-50 px-4 py-2.5">Employee Name</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Hours</th>
                  <th className="px-3 py-2.5">Days</th>
                  {data.period.weekdays.map((wd) => (
                    <th key={wd} className="px-2.5 py-2.5 font-mono">
                      {wd.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.employeeRows.map((emp) => (
                  <tr key={emp.employeeId} className="hover:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white px-4 py-2.5 font-medium text-slate-900">
                      {emp.employeeName}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">{emp.statusLabel}</td>
                    <td className="px-3 py-2.5 font-semibold">{emp.totalHours}h</td>
                    <td className="px-3 py-2.5">{emp.totalDays.toFixed(2)}d</td>
                    {data.period.weekdays.map((wd) => {
                      const hrs = emp.dailyHours[wd] || 0;
                      const leaveLabel = emp.dailyLeaveLabel?.[wd];
                      const isMissing = emp.missingWeekdays.includes(wd);
                      return (
                        <td
                          key={wd}
                          className={`px-2.5 py-2.5 font-mono ${
                            isMissing
                              ? "bg-yellow-100 text-amber-900"
                              : leaveLabel
                                ? "font-semibold text-blue-700"
                                : "text-slate-700"
                          }`}
                        >
                          {leaveLabel ?? hrs}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
