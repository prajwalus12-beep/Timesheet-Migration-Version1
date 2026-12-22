"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, FileSpreadsheet, Mail, RotateCcw } from "lucide-react";
import { AnalyticsTab } from "@/components/reports/AnalyticsTab";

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
  const [activeTab, setActiveTab] = useState<"analytics" | "report">("analytics");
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
    if (activeTab !== "report") return;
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
  }, [activeTab, preset, customStart, customEnd]);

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

  return (
    <div className="space-y-5">
      {/* Two-Tab Navigation: Analytics | Report */}
      <div className="flex gap-2 border-b border-[#E2E8F0] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("analytics")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "analytics"
              ? "bg-[#10182C] text-white"
              : "border border-[#E2E8F0] bg-white text-[#4B5563] hover:bg-[#F8FAFC]"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Analytics
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("report")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "report"
              ? "bg-[#10182C] text-white"
              : "border border-[#E2E8F0] bg-white text-[#4B5563] hover:bg-[#F8FAFC]"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Report
        </button>
      </div>

      {activeTab === "analytics" ? (
        <AnalyticsTab />
      ) : (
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
      )}
    </div>
  );
}
