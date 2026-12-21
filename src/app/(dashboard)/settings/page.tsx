"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Play, Plus, Send, Trash2 } from "lucide-react";
import { WEEKDAY_KEYS, type WeekdayKey } from "@/config/constants";

interface EmployeePerm {
  employeeId: string;
  employeeName: string;
  projectUpdateAccess: boolean;
  allowAddProject: boolean;
}

interface HolidayItem {
  id: number;
  holidayDate: string;
  holidayName: string;
  isActive: boolean;
}

export default function SettingsPage() {
  const [tab, setTab] = useState<
    "lockout" | "permissions" | "reminders" | "reports" | "holidays" | "timesheet-cleanup"
  >("lockout");
  const [lockout, setLockout] = useState<Record<WeekdayKey, boolean>>({
    SUN: false,
    MON: false,
    TUE: false,
    WED: false,
    THU: false,
    FRI: false,
    SAT: false,
  });
  const [employees, setEmployees] = useState<EmployeePerm[]>([]);
  const [reminderCfg, setReminderCfg] = useState({ enabled: false, days: "thu", time: "10:00" });
  const [reportCfg, setReportCfg] = useState({
    enabled: false,
    recipientsText: "",
    day: "fri",
    time: "17:00",
    timezone: "Asia/Kolkata",
    dateRangeFilter: "last_week",
  });
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayName, setNewHolidayName] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [cronHistory, setCronHistory] = useState<{
    reportHistory: Array<{ id: number; sentAt: string; period: string; status: number; triggerType: string }>;
    reminderLogs: Array<{ id: string; employeeId: string; weekStart: string; status: number; type: string }>;
  } | null>(null);
  const [cleanupCfg, setCleanupCfg] = useState({
    enabled: false,
    scheduleTime: "02:00",
    timezone: "Asia/Kolkata",
    retentionMonths: 2,
    nextCutoffDate: "",
  });
  const [cleanupLatestLog, setCleanupLatestLog] = useState<{
    id: string;
    jobName: string;
    status: number;
    statusLabel: "SUCCESS" | "FAILED";
    deletedCount: number;
    cutoffDate: string;
    startedAt: string;
    completedAt: string;
    errorMessage: string | null;
  } | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 6000);
  };

  const loadAll = useCallback(async () => {
    const [lockRes, empRes, remRes, rptRes, holRes, histRes, cleanupRes] = await Promise.all([
      fetch("/api/settings/lockout").then((r) => r.json()),
      fetch("/api/employees?excludeAdmin=true").then((r) => r.json()),
      fetch("/api/settings/reminders").then((r) => r.json()),
      fetch("/api/settings/reports").then((r) => r.json()),
      fetch("/api/holidays").then((r) => r.json()),
      fetch("/api/cron/history").then((r) => r.json()),
      fetch("/api/settings/timesheet-cleanup").then((r) => r.json()),
    ]);
    if (lockRes.schedule) setLockout(lockRes.schedule);
    setEmployees(empRes.employees || []);
    if (remRes.settings) setReminderCfg(remRes.settings);
    if (rptRes.settings) {
      setReportCfg({
        enabled: rptRes.settings.enabled,
        recipientsText: (rptRes.settings.recipients || []).join(", "),
        day: rptRes.settings.day,
        time: rptRes.settings.time,
        timezone: rptRes.settings.timezone,
        dateRangeFilter: rptRes.settings.dateRangeFilter,
      });
    }
    setHolidays(holRes.holidays || []);
    if (!histRes.error) setCronHistory(histRes);
    if (cleanupRes.settings) setCleanupCfg(cleanupRes.settings);
    if (!cleanupRes.error) setCleanupLatestLog(cleanupRes.latestLog ?? null);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveLockout() {
    const res = await fetch("/api/settings/lockout", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lockout),
    });
    const d = await res.json();
    showToast(res.ok ? "ok" : "err", res.ok ? d.message : d?.error?.message);
  }

  async function togglePermission(
    employeeId: string,
    field: "projectUpdateAccess" | "allowAddProject",
    value: boolean
  ) {
    const res = await fetch("/api/settings/permissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId, [field]: value }),
    });
    const d = await res.json();
    if (res.ok) {
      setEmployees((prev) =>
        prev.map((e) => (e.employeeId === employeeId ? { ...e, [field]: value } : e))
      );
      showToast("ok", "Permission updated.");
    } else {
      showToast("err", d?.error?.message || "Failed to update permission.");
    }
  }

  async function saveReminders(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings/reminders", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reminderCfg),
    });
    const d = await res.json();
    showToast(res.ok ? "ok" : "err", res.ok ? d.message : d?.error?.message);
  }

  async function saveReportSettings(e: React.FormEvent) {
    e.preventDefault();
    const recipients = reportCfg.recipientsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch("/api/settings/reports", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: reportCfg.enabled,
        recipients,
        day: reportCfg.day,
        time: reportCfg.time,
        timezone: reportCfg.timezone,
        dateRangeFilter: reportCfg.dateRangeFilter,
      }),
    });
    const d = await res.json();
    showToast(res.ok ? "ok" : "err", res.ok ? d.message : d?.error?.message);
  }

  async function saveCleanupSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey("save-cleanup");
    try {
      const res = await fetch("/api/settings/timesheet-cleanup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: cleanupCfg.enabled,
          scheduleTime: cleanupCfg.scheduleTime,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        if (d.settings) setCleanupCfg(d.settings);
        setCleanupLatestLog(d.latestLog ?? null);
        showToast("ok", d.message || "Timesheet deletion cron settings saved.");
      } else {
        showToast("err", d?.error?.message || "Failed to save cron settings.");
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function triggerManualJob(
    job: "reminders" | "weekly-report" | "cleanup" | "timesheet-cleanup"
  ) {
    const res = await fetch(`/api/cron/run?job=${job}&force=true`, { method: "POST" });
    const d = await res.json();
    if (res.ok) {
      showToast("ok", `Manual job '${job}' executed.`);
      loadAll();
    } else {
      showToast("err", d?.error?.message || "Manual job execution failed.");
    }
  }

  async function handleCreateHoliday(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey("create-holiday");
    try {
      const res = await fetch("/api/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        holidayDate: newHolidayDate,
        holidayName: newHolidayName,
        isActive: true,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      showToast("ok", d.message);
      setNewHolidayDate("");
      setNewHolidayName("");
      loadAll();
    } else {
      showToast("err", d?.error?.message || "Failed to add holiday.");
    }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteHoliday(id: number) {
    if (!confirm("Delete this holiday and remove its auto-generated timesheet rows?")) return;
    setBusyKey(`del-holiday:${id}`);
    try {
      const res = await fetch(`/api/holidays/${id}`, { method: "DELETE" });
    const d = await res.json();
    if (res.ok) {
      showToast("ok", d.message);
      loadAll();
    } else {
      showToast("err", d?.error?.message || "Delete failed.");
    }
    } finally {
      setBusyKey(null);
    }
  }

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

      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
        {[
          ["lockout", "Weekly Lockout"],
          ["permissions", "Employee Permissions"],
          ["reminders", "Reminder Cron & Logs"],
          ["reports", "Automatic Reports"],
          ["holidays", "Holidays"],
          ["timesheet-cleanup", "Cron Job Timesheet Entries Deletion"],
        ].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k as typeof tab)}
            className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === k
                ? "bg-[#10182C] text-white"
                : "border border-[#E2E8F0] bg-white text-[#4B5563] hover:bg-[#F8FAFC]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "lockout" && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">
            Project Update V2 Weekly Lockout Schedule
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Checked weekdays disable Project Update V2 edits for non-admin employees (stored in PostgreSQL `app_settings`).
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {WEEKDAY_KEYS.map((day) => (
              <label
                key={day}
                className="flex min-h-[48px] cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"
              >
                <span>{day}</span>
                <input
                  type="checkbox"
                  checked={lockout[day]}
                  onChange={(e) => setLockout((prev) => ({ ...prev, [day]: e.target.checked }))}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            ))}
          </div>
          <button
            onClick={saveLockout}
            className="btn-primary mt-4 px-4 py-2 text-sm"
          >
            Save Lockout Schedule
          </button>
        </div>
      )}

      {tab === "permissions" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3 text-center">Project Update V2 Edit</th>
                <th className="px-4 py-3 text-center">Add Project Staging</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((e) => (
                <tr key={e.employeeId}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {e.employeeName}{" "}
                    <span className="font-mono text-xs text-slate-400">({e.employeeId})</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={e.projectUpdateAccess}
                      onChange={(ev) =>
                        togglePermission(e.employeeId, "projectUpdateAccess", ev.target.checked)
                      }
                      className="h-5 w-5 accent-blue-600"
                    />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={e.allowAddProject}
                      onChange={(ev) =>
                        togglePermission(e.employeeId, "allowAddProject", ev.target.checked)
                      }
                      className="h-5 w-5 accent-blue-600"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "reminders" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={saveReminders}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <h2 className="text-base font-bold text-slate-900">Timesheet Reminder Schedule</h2>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={reminderCfg.enabled}
                onChange={(e) => setReminderCfg((p) => ({ ...p, enabled: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
              Enable Scheduled Timesheet Reminders
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Days (e.g. thu,fri)</label>
                <input
                  value={reminderCfg.days}
                  onChange={(e) => setReminderCfg((p) => ({ ...p, days: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Time (HH:MM)</label>
                <input
                  value={reminderCfg.time}
                  onChange={(e) => setReminderCfg((p) => ({ ...p, time: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="btn-primary px-4 py-2 text-sm"
              >
                Save Settings
              </button>
              <button
                type="button"
                onClick={() => triggerManualJob("reminders")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
              >
                <Play className="h-3.5 w-3.5" />
                Manual Fallback: Run Reminders Now
              </button>
              <button
                type="button"
                onClick={() => triggerManualJob("cleanup")}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                Run 28-Day Cleanup
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-bold text-slate-900">Recent Reminder Logs</h2>
            <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
              {(cronHistory?.reminderLogs || []).map((l) => (
                <div key={l.id} className="flex justify-between rounded border p-2">
                  <span>
                    {l.employeeId} ({l.weekStart}) · {l.type}
                  </span>
                  <span className={l.status === 1 ? "text-emerald-700 font-semibold" : "text-red-600"}>
                    {l.status === 1 ? "Sent" : "Failed"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "reports" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={saveReportSettings}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <h2 className="text-base font-bold text-slate-900">Automatic Report Email Settings</h2>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={reportCfg.enabled}
                onChange={(e) => setReportCfg((p) => ({ ...p, enabled: e.target.checked }))}
                className="h-4 w-4 accent-blue-600"
              />
              Enable Scheduled Weekly Report Emails
            </label>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Recipients (comma-separated emails)
              </label>
              <input
                value={reportCfg.recipientsText}
                onChange={(e) =>
                  setReportCfg((p) => ({ ...p, recipientsText: e.target.value }))
                }
                placeholder="manager@example.com, lead@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Day</label>
                <input
                  value={reportCfg.day}
                  onChange={(e) => setReportCfg((p) => ({ ...p, day: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Time</label>
                <input
                  value={reportCfg.time}
                  onChange={(e) => setReportCfg((p) => ({ ...p, time: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Date Range</label>
                <select
                  value={reportCfg.dateRangeFilter}
                  onChange={(e) =>
                    setReportCfg((p) => ({ ...p, dateRangeFilter: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="last_week">Last Week</option>
                  <option value="this_week">This Week</option>
                  <option value="current_cycle">Current Cycle</option>
                  <option value="previous_cycle">Previous Cycle</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="btn-primary px-4 py-2 text-sm"
              >
                Save Report Settings
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/settings/reports/test-email", { method: "POST" });
                  const d = await res.json();
                  showToast(res.ok ? "ok" : "err", res.ok ? d.message : d?.error?.message);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <Send className="h-3.5 w-3.5" />
                Send Test Email
              </button>
              <button
                type="button"
                onClick={() => triggerManualJob("weekly-report")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
              >
                <Play className="h-3.5 w-3.5" />
                Manual Fallback: Send Weekly Report
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-bold text-slate-900">Report Email History</h2>
            <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
              {(cronHistory?.reportHistory || []).map((h) => (
                <div key={h.id} className="flex justify-between rounded border p-2">
                  <span>
                    {h.period} ({h.triggerType})
                  </span>
                  <span className={h.status === 1 ? "text-emerald-700 font-semibold" : "text-red-600"}>
                    {h.status === 1 ? "Sent" : "Failed"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "holidays" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleCreateHoliday}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Plus className="h-4 w-4 text-blue-600" />
              Add Company Holiday
            </h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Date</label>
              <input
                type="date"
                required
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Holiday Name</label>
              <input
                type="text"
                required
                maxLength={255}
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                placeholder="e.g. Republic Day"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busyKey === "create-holiday"}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
            >
              {busyKey === "create-holiday" && <Loader2 className="h-4 w-4 animate-spin" />}
              {busyKey === "create-holiday" ? "Creating..." : "Create Holiday"}
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-bold text-slate-900">Configured Holidays</h2>
            <div className="divide-y divide-slate-100">
              {holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      {h.holidayDate}
                    </span>
                    <span className="ml-2 font-medium text-slate-900">{h.holidayName}</span>
                  </div>
                  <button
                    onClick={() => handleDeleteHoliday(h.id)}
                    disabled={busyKey !== null}
                    className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                    aria-label="Delete holiday"
                  >
                    {busyKey === `del-holiday:${h.id}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "timesheet-cleanup" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={saveCleanupSettings}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Cron Job Timesheet Entries Deletion
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Automatically deletes timesheet entries older than 3 months based on the dynamic
                  cutoff date ({cleanupCfg.nextCutoffDate || "calculated daily"}).
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  cleanupCfg.enabled
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {cleanupCfg.enabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-900">
              <span>Enable Automated Deletion Cron Job</span>
              <input
                type="checkbox"
                checked={cleanupCfg.enabled}
                onChange={(e) => setCleanupCfg((p) => ({ ...p, enabled: e.target.checked }))}
                className="h-4 w-4 accent-[#10182C]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Daily Run Time (HH:MM)
                </label>
                <input
                  type="time"
                  value={cleanupCfg.scheduleTime}
                  onChange={(e) => setCleanupCfg((p) => ({ ...p, scheduleTime: e.target.value }))}
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Timezone</label>
                <input
                  type="text"
                  disabled
                  value={cleanupCfg.timezone}
                  className="input-field w-full bg-slate-50 px-3 py-2 text-sm text-slate-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={busyKey === "save-cleanup"}
                className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
              >
                {busyKey === "save-cleanup" && <Loader2 className="h-4 w-4 animate-spin" />}
                {busyKey === "save-cleanup" ? "Saving..." : "Save Configuration"}
              </button>
              <button
                type="button"
                onClick={() => triggerManualJob("timesheet-cleanup")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
              >
                <Play className="h-3.5 w-3.5" />
                Run Now
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-3 text-base font-bold text-slate-900">Latest Execution Status</h2>
            {!cleanupLatestLog ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                No execution history available.
              </p>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Status</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      cleanupLatestLog.status === 1
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {cleanupLatestLog.status === 1 ? "SUCCESS" : "FAILED"}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Executed At</span>
                  <span className="font-mono text-xs text-slate-900">
                    {cleanupLatestLog.startedAt.replace("T", " ").slice(0, 19)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Cutoff Date</span>
                  <span className="font-mono text-xs text-slate-900">
                    {cleanupLatestLog.cutoffDate}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Deleted Entries</span>
                  <span className="font-semibold text-slate-900">
                    {cleanupLatestLog.deletedCount}
                  </span>
                </div>
                {cleanupLatestLog.status === 0 && cleanupLatestLog.errorMessage && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <p className="font-semibold">Error Details</p>
                    <p className="mt-1 break-words">{cleanupLatestLog.errorMessage}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
