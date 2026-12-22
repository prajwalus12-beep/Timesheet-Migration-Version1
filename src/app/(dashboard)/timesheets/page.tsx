"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  Copy,
  Download,
  Edit2,
  Loader2,
  Mail,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { LEAVE_TYPES, TIMESHEET_PHASES } from "@/config/constants";
import { SearchableSelect } from "@/components/shared/SearchableSelect";

interface CurrentUser {
  employeeId: string;
  employeeName: string;
  isAdmin: boolean;
  isActive: boolean;
}

interface TimesheetEntry {
  id: string;
  isVirtualHoliday: boolean;
  holidayId?: number;
  empId: string;
  empName: string;
  projectCode: string;
  projectName: string;
  date: string;
  hours: number;
  phase: string;
  phaseLabel: string;
  projectStatus: string;
  comment: string;
  isLocked?: boolean;
}

interface ProjectOption {
  projectCode: string;
  projectName: string;
  status: string;
}

interface EmployeeOption {
  employeeId: string;
  employeeName: string;
}

const PAGE_SIZE = 10;

function formatProjectOption(code: string, name: string, maxLen = 38): string {
  const truncated = name.length > maxLen ? `${name.slice(0, maxLen).trimEnd()}...` : name;
  return `${code} — ${truncated}`;
}

function formatDmy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export default function TimesheetsPage() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [entries, setEntries] = useState<TimesheetEntry[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [range, setRange] = useState<{ startDate: string; endDate: string }>({
    startDate: "",
    endDate: "",
  });

  const [preset, setPreset] = useState<string>("ytd");
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [filterEmpId, setFilterEmpId] = useState<string>("");
  const [filterProjectCode, setFilterProjectCode] = useState<string>("");
  const [activeTileFilter, setActiveTileFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"date" | "projectCode" | "projectName">("date");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);
  const [deletingConfirm, setDeletingConfirm] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add / Edit Entry Modal state
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimesheetEntry | null>(null);
  const [statusGroup, setStatusGroup] = useState<"IN_PROGRESS" | "COMPLETE">("IN_PROGRESS");
  const [projectSearch, setProjectSearch] = useState("");
  const [formProjectCode, setFormProjectCode] = useState("");
  const [formDates, setFormDates] = useState<string[]>(() => [new Date().toISOString().slice(0, 10)]);
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [formHours, setFormHours] = useState("8");
  const [formPhase, setFormPhase] = useState("3");
  const [formComment, setFormComment] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);

  // Leave Modal state
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveCode, setLeaveCode] = useState<string>("LEAVE-CL");
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveComment, setLeaveComment] = useState("");
  const [savingLeave, setSavingLeave] = useState(false);

  // Admin reminder state
  const [forceResend, setForceResend] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadTimesheets = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === "custom" && customStart && customEnd) {
        qs.set("startDate", customStart);
        qs.set("endDate", customEnd);
      }
      if (filterEmpId) qs.set("empId", filterEmpId);
      if (filterProjectCode) qs.set("projectCode", filterProjectCode);

      const res = await fetch(`/api/timesheets?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Failed to load timesheets.");
      } else {
        setEntries(data.entries || []);
        if (data.range) setRange(data.range);
        setPage(1);
      }
    } catch {
      showToast("err", "Network error loading timesheets.");
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd, filterEmpId, filterProjectCode]);

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => r.json()),
      fetch("/api/projects").then((r) => r.json()),
    ]).then(([meData, projData]) => {
      if (meData.user) {
        setUser(meData.user);
        if (meData.user.isAdmin) {
          fetch("/api/employees?excludeAdmin=true")
            .then((r) => r.json())
            .then((empData) => setEmployees(empData.employees || []));
        }
      }
      setProjects(projData.projects || []);
    });
  }, []);

  useEffect(() => {
    if (preset === "custom" && (!customStart || !customEnd)) return;
    loadTimesheets();
  }, [loadTimesheets, preset, customStart, customEnd]);

  const summaryCounts = useMemo(() => {
    let sl = 0;
    let pl = 0;
    let cl = 0;
    let ul = 0;
    for (const e of entries) {
      if (e.projectCode === "LEAVE-SL") sl += 1;
      else if (e.projectCode === "LEAVE-PL") pl += 1;
      else if (e.projectCode === "LEAVE-CL") cl += 1;
      else if (e.projectCode === "LEAVE-UL") ul += 1;
    }
    return {
      total: entries.length,
      sl,
      pl,
      cl,
      ul,
    };
  }, [entries]);

  const tileFilteredEntries = useMemo(() => {
    if (activeTileFilter === "ALL") return entries;
    return entries.filter((e) => e.projectCode === activeTileFilter);
  }, [entries, activeTileFilter]);

  const sortedEntries = useMemo(() => {
    const copy = [...tileFilteredEntries];
    copy.sort((a, b) => {
      if (sortBy === "projectCode") return a.projectCode.localeCompare(b.projectCode);
      if (sortBy === "projectName") return a.projectName.localeCompare(b.projectName);
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return 0;
    });
    return copy;
  }, [tileFilteredEntries, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedEntries.length / PAGE_SIZE));
  const pagedEntries = sortedEntries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalHours = tileFilteredEntries.reduce((acc, e) => acc + e.hours, 0);

  const pickerProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return projects.filter((p) => {
      const isComplete = p.status.toLowerCase() === "complete";
      if (statusGroup === "COMPLETE" && !isComplete) return false;
      if (statusGroup === "IN_PROGRESS" && isComplete) return false;
      if (!q) return true;
      return (
        p.projectCode.toLowerCase().includes(q) || p.projectName.toLowerCase().includes(q)
      );
    });
  }, [projects, statusGroup, projectSearch]);

  function openAddModal() {
    const todayStr = new Date().toISOString().slice(0, 10);
    const now = new Date();
    setEditingEntry(null);
    setStatusGroup("IN_PROGRESS");
    setProjectSearch("");
    const firstActive = projects.find((p) => p.status.toLowerCase() !== "complete");
    setFormProjectCode(firstActive?.projectCode || "");
    setFormDates([todayStr]);
    setCalMonth({ year: now.getFullYear(), month: now.getMonth() });
    setFormHours("8");
    setFormPhase("3");
    setFormComment("");
    setEntryModalOpen(true);
  }

  function openEditModal(entry: TimesheetEntry) {
    const [y, m] = entry.date.split("-").map(Number);
    setEditingEntry(entry);
    setFormProjectCode(entry.projectCode);
    setFormDates([entry.date]);
    if (y && m) setCalMonth({ year: y, month: m - 1 });
    setFormHours(String(entry.hours));
    setFormPhase(entry.phase || "3");
    setFormComment(entry.comment);
    setEntryModalOpen(true);
  }

  function toggleDateSelection(dateStr: string) {
    if (!dateStr) return;
    setFormDates((prev) => {
      if (prev.includes(dateStr)) {
        return prev.length > 1 ? prev.filter((d) => d !== dateStr) : prev;
      }
      return [...prev, dateStr].sort();
    });
  }

  function removeDateFromSelection(dateStr: string) {
    setFormDates((prev) => (prev.length > 1 ? prev.filter((d) => d !== dateStr) : prev));
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    // Frontend leave conflict check
    const hasLeaveConflict = entries.some(
      (en) =>
        (!user || en.empId === user.employeeId) &&
        en.projectCode.startsWith("LEAVE-") &&
        formDates.includes(en.date)
    );
    if (hasLeaveConflict) {
      showToast("err", "A leave entry already exists for this date. You cannot add a timesheet entry.");
      return;
    }

    setSavingEntry(true);
    try {
      const payload = {
        projectCode: formProjectCode,
        dates: formDates,
        hours: Number(formHours),
        phase: formPhase,
        comment: formComment,
      };
      const url = editingEntry
        ? `/api/timesheets/${encodeURIComponent(editingEntry.id)}`
        : "/api/timesheets";
      const method = editingEntry ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Could not save entry.");
      } else {
        setEntryModalOpen(false);
        showToast("ok", data.message || "Saved.");
        loadTimesheets();
      }
    } catch {
      showToast("err", "Network error saving entry.");
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleSaveLeave(e: React.FormEvent) {
    e.preventDefault();
    // Frontend timesheet conflict check
    const hasWorkConflict = entries.some(
      (en) =>
        (!user || en.empId === user.employeeId) &&
        !en.projectCode.startsWith("LEAVE-") &&
        en.projectCode !== "HOLIDAY" &&
        !en.projectCode.startsWith("HOLIDAY-") &&
        en.date >= leaveStart &&
        en.date <= leaveEnd
    );
    if (hasWorkConflict) {
      showToast("err", "A timesheet entry already exists for this date. You cannot add a leave entry.");
      return;
    }

    setSavingLeave(true);
    try {
      const res = await fetch("/api/timesheets/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaveTypeCode: leaveCode,
          startDate: leaveStart,
          endDate: leaveEnd,
          comment: leaveComment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Could not log leave.");
      } else {
        setLeaveModalOpen(false);
        showToast("ok", data.message || "Leave logged.");
        loadTimesheets();
      }
    } catch {
      showToast("err", "Network error logging leave.");
    } finally {
      setSavingLeave(false);
    }
  }

  async function handleDuplicate(entry: TimesheetEntry) {
    setBusyRowId(`dup:${entry.id}`);
    try {
      const res = await fetch(`/api/timesheets/${encodeURIComponent(entry.id)}/duplicate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Unable to duplicate entry.");
      } else {
        showToast("ok", "Entry duplicated.");
        loadTimesheets();
      }
    } finally {
      setBusyRowId(null);
    }
  }

  function requestDelete(ids: string[]) {
    if (ids.length === 0) return;
    setConfirmDeleteIds(ids);
  }

  async function executeConfirmedDelete() {
    if (!confirmDeleteIds || confirmDeleteIds.length === 0) return;
    setDeletingConfirm(true);
    try {
      const results = await Promise.all(
        confirmDeleteIds.map(async (id) => {
          const res = await fetch(`/api/timesheets/${encodeURIComponent(id)}`, {
            method: "DELETE",
          });
          const data = await res.json().catch(() => ({}));
          return { ok: res.ok, message: data?.error?.message || data?.message };
        })
      );
      const failed = results.filter((r) => !r.ok);
      if (failed.length > 0) {
        showToast("err", failed[0].message || `Failed to delete ${failed.length} record(s).`);
      } else {
        showToast(
          "ok",
          confirmDeleteIds.length === 1
            ? "Timesheet entry deleted."
            : `Deleted ${confirmDeleteIds.length} timesheet entries.`
        );
      }
      setSelectedIds(new Set());
      setConfirmDeleteIds(null);
      loadTimesheets();
    } finally {
      setDeletingConfirm(false);
    }
  }

  async function handleSendReminders() {
    setSendingReminders(true);
    try {
      const res = await fetch("/api/timesheets/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceResend }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Failed to send reminders.");
      } else {
        showToast(
          "ok",
          `Reminders complete — Sent: ${data.sentCount}, Skipped: ${data.skippedCount}, Failed: ${data.failedCount}`
        );
      }
    } finally {
      setSendingReminders(false);
    }
  }

  const exportUrl = useMemo(() => {
    const qs = new URLSearchParams({ preset });
    if (preset === "custom" && customStart && customEnd) {
      qs.set("startDate", customStart);
      qs.set("endDate", customEnd);
    }
    if (filterEmpId) qs.set("empId", filterEmpId);
    if (filterProjectCode) qs.set("projectCode", filterProjectCode);
    if (activeTileFilter !== "ALL") qs.set("leaveType", activeTileFilter);
    return `/api/timesheets/export?${qs.toString()}`;
  }, [preset, customStart, customEnd, filterEmpId, filterProjectCode, activeTileFilter]);

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`fixed right-4 top-4 z-[100] max-w-md rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {toast.text}
              </div>
      )}

      {/* Clickable Summary Count Tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { key: "ALL", label: "Total Timesheet Entries", count: summaryCounts.total },
          { key: "LEAVE-SL", label: "Total SL (Sick Leave)", count: summaryCounts.sl },
          { key: "LEAVE-PL", label: "Total PL (Earned/Paid)", count: summaryCounts.pl },
          { key: "LEAVE-CL", label: "Total CL (Casual Leave)", count: summaryCounts.cl },
          { key: "LEAVE-UL", label: "Total UL (Unpaid Leave)", count: summaryCounts.ul },
        ].map((tile) => {
          const isSelected = activeTileFilter === tile.key;
          return (
            <button
              key={tile.key}
              type="button"
              onClick={() => {
                setActiveTileFilter((prev) =>
                  prev === tile.key && tile.key !== "ALL" ? "ALL" : tile.key
                );
                setPage(1);
              }}
              className={`card-surface p-4 text-left transition ${
                isSelected
                  ? "border-2 border-[#10182C] bg-[#F1F4F9]"
                  : "hover:border-[#94A3B8]"
              }`}
            >
              <p className="text-xs font-medium text-[#718096]">{tile.label}</p>
              <p className="mt-1 text-2xl font-bold text-[#10182C]">{tile.count}</p>
            </button>
          );
        })}
            </div>

      {/* Action Bar */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Showing {tileFilteredEntries.length} entry/entries · {totalHours.toFixed(1)} hrs total
          </p>
          {range.startDate && (
            <p className="text-xs text-slate-500">
              Period: {range.startDate} to {range.endDate}
            </p>
          )}
              </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && !user.isAdmin && user.isActive && (
            <>
              <button
                onClick={openAddModal}
                className="btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-sm"
              >
                <Plus className="h-4 w-4" />
                Add Entry
              </button>
              <button
                onClick={() => setLeaveModalOpen(true)}
                className="btn-secondary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-sm"
              >
                <CalendarPlus className="h-4 w-4" />
                Add Leave
              </button>
            </>
          )}

          {user?.isAdmin && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={forceResend}
                  onChange={(e) => setForceResend(e.target.checked)}
                />
                Force resend
              </label>
              <button
                onClick={handleSendReminders}
                disabled={sendingReminders}
                className="btn-primary inline-flex min-h-[34px] items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Mail className="h-3.5 w-3.5" />
                {sendingReminders ? "Sending..." : "Send Reminder"}
              </button>
                  </div>
          )}

          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => requestDelete(Array.from(selectedIds))}
              className="btn-danger inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-sm"
            >
              <Trash2 className="h-4 w-4" />
              Delete Selected ({selectedIds.size})
            </button>
          )}

          <a
            href={exportUrl}
            onClick={() =>
              showToast("ok", "Note: Leave entries are not included in the exported timesheet.")
            }
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Export .xlsx
          </a>

          {activeTileFilter.startsWith("LEAVE-") && (
            <a
              href={exportUrl}
              className="btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-sm"
            >
              <Download className="h-4 w-4" />
              Export {activeTileFilter.replace("LEAVE-", "")} .xlsx
            </a>
          )}
              </div>
            </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Date Period</label>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="ytd">Year to Date (YTD)</option>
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
              <label className="mb-1 block text-xs font-medium text-slate-600">Start Date</label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
                  </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">End Date</label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
                  </div>
          </>
        )}

        {user?.isAdmin && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Employee</label>
            <select
              value={filterEmpId}
              onChange={(e) => setFilterEmpId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All Employees</option>
              {employees.map((emp) => (
                <option key={emp.employeeId} value={emp.employeeId}>
                  {emp.employeeName}
                </option>
              ))}
            </select>
                </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Project</label>
          <SearchableSelect
            value={filterProjectCode}
            onChange={setFilterProjectCode}
            placeholder="All Projects"
            searchPlaceholder="Search project..."
            options={[
              { value: "", label: "All Projects" },
              ...projects.map((p) => ({
                value: p.projectCode,
                label: formatProjectOption(p.projectCode, p.projectName),
              })),
            ]}
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Sort By</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "date" | "projectCode" | "projectName")}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="date">Date (Newest first)</option>
            <option value="projectCode">Project Code</option>
            <option value="projectName">Project Name</option>
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              setPreset("ytd");
              setCustomStart("");
              setCustomEnd("");
              setFilterEmpId("");
              setFilterProjectCode("");
              setActiveTileFilter("ALL");
              setSortBy("date");
              setPage(1);
            }}
            className="btn-secondary inline-flex w-full items-center justify-center gap-1.5 px-3 py-2 text-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filters
          </button>
        </div>
            </div>

      {/* Entries Table (Responsive across Mobile, Tablet, Desktop) */}
      {loading ? (
        <div className="card-surface h-48 animate-pulse" />
      ) : pagedEntries.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-[#718096]">
          No timesheet entries found for the selected filters.
              </div>
      ) : (
        <div className="card-surface overflow-hidden">
          <div className="max-h-[65vh] overflow-y-auto overflow-x-auto">
            <table className="w-max min-w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#718096]">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all on page"
                      checked={
                        pagedEntries.some((e) => !e.isLocked) &&
                        pagedEntries
                          .filter((e) => !e.isLocked)
                          .every((e) => selectedIds.has(e.id))
                      }
                      onChange={(ev) => {
                        const selectable = pagedEntries.filter((e) => !e.isLocked).map((e) => e.id);
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (ev.target.checked) selectable.forEach((id) => next.add(id));
                          else selectable.forEach((id) => next.delete(id));
                          return next;
                        });
                      }}
                    />
                  </th>
                  <th className="px-4 py-3">Date</th>
                  {user?.isAdmin && <th className="px-4 py-3">Employee</th>}
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Phase / Hrs</th>
                  <th className="px-4 py-3">Comment</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {pagedEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                    <td className="w-10 px-3 py-3 text-center">
                      {!entry.isLocked && user?.isActive && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(entry.id)}
                          onChange={(ev) => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (ev.target.checked) next.add(entry.id);
                              else next.delete(entry.id);
                              return next;
                            });
                          }}
                          aria-label={`Select ${entry.id}`}
                        />
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#111827]">
                      {entry.date}
                    </td>
                    {user?.isAdmin && (
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-[#111827]">
                        {entry.empName}
                      </td>
                    )}
                    <td
                      className="max-w-[260px] px-4 py-3"
                      title={`${entry.projectCode} ${entry.projectName}`}
                    >
                      <span className="font-mono text-xs font-semibold text-[#10182C]">
                        {entry.projectCode}
                      </span>
                      <div className="truncate text-xs font-medium text-[#4B5563]">
                        {entry.projectName}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-block rounded border border-[#E2E8F0] bg-[#F1F4F9] px-2 py-0.5 text-xs text-[#10182C]">
                        {entry.phaseLabel}
                      </span>
                      <span className="ml-2 font-semibold text-[#111827]">{entry.hours}h</span>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-[#718096]">
                      {entry.comment}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {user?.isActive && !entry.isLocked ? (
                        <div className="inline-flex items-center gap-1">
                          {!entry.projectCode.startsWith("HOLIDAY") && (
                            <>
                              <button
                                onClick={() => openEditModal(entry)}
                                title="Edit"
                                className="rounded-lg p-1.5 text-[#718096] hover:bg-[#F1F4F9] hover:text-[#10182C]"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleDuplicate(entry)}
                                disabled={busyRowId !== null}
                                title="Duplicate"
                                className="rounded-lg p-1.5 text-[#718096] hover:bg-[#F1F4F9] hover:text-emerald-600 disabled:opacity-50"
                              >
                                {busyRowId === `dup:${entry.id}` ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => requestDelete([entry.id])}
                            disabled={busyRowId !== null}
                            title={
                              entry.projectCode.startsWith("HOLIDAY")
                                ? "Remove Holiday Override"
                                : "Delete"
                            }
                            className="rounded-lg p-1.5 text-[#718096] hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                              </div>
                      ) : entry.isLocked ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                          Locked
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
                </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#718096]">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, sortedEntries.length)} of {sortedEntries.length} · Page{" "}
              {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                Next
              </button>
                  </div>
                </div>
              </div>
      )}

      {/* Add / Edit Entry Modal */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingEntry ? "Edit Timesheet Entry" : "Add Timesheet Entry"}
              </h2>
              <button
                onClick={() => setEntryModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
                  </div>

            <form onSubmit={handleSaveEntry} className="space-y-4">
              {!editingEntry && (
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setStatusGroup("IN_PROGRESS")}
                    className={`rounded-md py-1.5 text-xs font-semibold ${
                      statusGroup === "IN_PROGRESS"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    In-Progress Projects
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusGroup("COMPLETE")}
                    className={`rounded-md py-1.5 text-xs font-semibold ${
                      statusGroup === "COMPLETE"
                        ? "bg-white text-blue-700 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    Complete Projects
                  </button>
                      </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Select Project
                </label>
                <SearchableSelect
                  value={formProjectCode}
                  onChange={setFormProjectCode}
                  placeholder="Select project..."
                  searchPlaceholder="Search by code or name..."
                  options={(editingEntry ? projects : pickerProjects).map((p) => ({
                    value: p.projectCode,
                    label: formatProjectOption(p.projectCode, p.projectName),
                  }))}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Select one or more dates from the calendar below (click dates to toggle) —{" "}
                  <span className="font-semibold text-[#10182C]">{formDates.length} selected</span>
                </label>

                {/* Inline Persistent Multi-Date Calendar Picker */}
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() =>
                        setCalMonth((prev) =>
                          prev.month === 0
                            ? { year: prev.year - 1, month: 11 }
                            : { year: prev.year, month: prev.month - 1 }
                        )
                      }
                      className="btn-secondary px-2 py-1 text-xs"
                    >
                      Prev
                    </button>
                    <span className="text-xs font-bold text-[#10182C]">
                      {new Date(calMonth.year, calMonth.month, 1).toLocaleString("en-US", {
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCalMonth((prev) =>
                          prev.month === 11
                            ? { year: prev.year + 1, month: 0 }
                            : { year: prev.year, month: prev.month + 1 }
                        )
                      }
                      className="btn-secondary px-2 py-1 text-xs"
                    >
                      Next
                    </button>
                        </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#718096]">
                    {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                      <div key={d} className="py-1">
                        {d}
                            </div>
                    ))}
                        </div>

                  <div className="grid grid-cols-7 gap-1">
                    {(() => {
                      const firstDay = new Date(calMonth.year, calMonth.month, 1).getDay();
                      const daysInMonth = new Date(
                        calMonth.year,
                        calMonth.month + 1,
                        0
                      ).getDate();
                      const cells: React.ReactNode[] = [];
                      for (let i = 0; i < firstDay; i++) {
                        cells.push(<div key={`empty-${i}`} />);
                      }
                      for (let day = 1; day <= daysInMonth; day++) {
                        const dateStr = `${calMonth.year}-${String(calMonth.month + 1).padStart(
                          2,
                          "0"
                        )}-${String(day).padStart(2, "0")}`;
                        const selected = formDates.includes(dateStr);
                        cells.push(
                          <button
                            key={dateStr}
                            type="button"
                            onClick={() => toggleDateSelection(dateStr)}
                            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                              selected
                                ? "bg-[#10182C] font-bold text-white"
                                : "bg-white text-[#111827] hover:bg-[#E2E8F0]"
                            }`}
                          >
                            {day}
                          </button>
                        );
                      }
                      return cells;
                    })()}
                        </div>
                      </div>

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {formDates.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F1F4F9] px-2.5 py-0.5 font-mono text-xs font-medium text-[#10182C]"
                    >
                      {formatDmy(d)}
                      {formDates.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeDateFromSelection(d)}
                          className="ml-0.5 text-[#718096] hover:text-red-600"
                          aria-label={`Remove ${d}`}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                      </div>
                    </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Hours</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.25"
                    min="0.25"
                    max="24"
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
                    required
                  />
                      </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Phase</label>
                  <select
                    value={formPhase}
                    onChange={(e) => setFormPhase(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
                  >
                    {TIMESHEET_PHASES.map((ph) => (
                      <option key={ph.code} value={ph.code}>
                        {ph.label}
                      </option>
                    ))}
                  </select>
                      </div>
                    </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Comment (required, max 400 chars)
                </label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={formComment}
                  onChange={(e) => setFormComment(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Describe work completed..."
                  required
                />
                    </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
                >
                  {savingEntry && <Loader2 className="h-4 w-4 animate-spin" />}
                  {savingEntry ? "Saving..." : editingEntry ? "Save Changes" : "Add Entry"}
                </button>
                    </div>
            </form>
                </div>
              </div>
      )}

      {/* Add Leave Modal */}
      {leaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add Leave / Holiday</h2>
              <button
                onClick={() => setLeaveModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
                  </div>
            <form onSubmit={handleSaveLeave} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Leave Type</label>
                <select
                  value={leaveCode}
                  onChange={(e) => setLeaveCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {LEAVE_TYPES.map((lt) => (
                    <option key={lt.code} value={lt.code}>
                      {lt.name}
                    </option>
                  ))}
                </select>
                    </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Start Date</label>
                  <input
                    type="date"
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    required
                  />
                      </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">End Date</label>
                  <input
                    type="date"
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    required
                  />
                      </div>
                    </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Optional Note
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={leaveComment}
                  onChange={(e) => setLeaveComment(e.target.value)}
                  placeholder="Optional leave description..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                    </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLeaveModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLeave}
                  className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
                >
                  {savingLeave && <Loader2 className="h-4 w-4 animate-spin" />}
                  {savingLeave ? "Saving..." : "Submit Leave"}
                </button>
                    </div>
            </form>
                </div>
              </div>
      )}
      {/* Delete Confirmation Modal */}
      {confirmDeleteIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="card-surface w-full max-w-sm p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#10182C]">Confirm Delete</h2>
            <p className="mt-2 text-sm text-[#4B5563]">
              {confirmDeleteIds.length === 1
                ? "Are you sure you want to delete this record?"
                : `Are you sure you want to delete ${confirmDeleteIds.length} selected records?`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingConfirm}
                onClick={() => setConfirmDeleteIds(null)}
                className="btn-secondary px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingConfirm}
                onClick={executeConfirmedDelete}
                className="btn-danger inline-flex items-center gap-1.5 px-4 py-2 text-sm"
              >
                {deletingConfirm && <Loader2 className="h-4 w-4 animate-spin" />}
                {deletingConfirm ? "Deleting..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
