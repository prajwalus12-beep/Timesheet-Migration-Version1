"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, ExternalLink, Mail, RotateCcw, Save, Search } from "lucide-react";
import { PROJECT_PHASES, PROJECT_STATUSES } from "@/config/constants";
import { calculateEstimatedDays, roundActualDaysHalfUp } from "@/lib/projectValidation";
import {
  DEFAULT_SELECTED_STATUSES,
  MultiSelectStatus,
} from "@/components/shared/MultiSelectStatus";

interface ProjectUpdateRow {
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
}

export default function ProjectUpdatesV2Page() {
  const [rows, setRows] = useState<ProjectUpdateRow[]>([]);
  const [dirtyMap, setDirtyMap] = useState<Map<number, Partial<ProjectUpdateRow>>>(new Map());
  const [readOnly, setReadOnly] = useState(true);
  const [lockReason, setLockReason] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [search, setSearch] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(DEFAULT_SELECTED_STATUSES);
  const [priorityFilter, setPriorityFilter] = useState("");
  const [leadFilter, setLeadFilter] = useState("");
  const [defaultLead, setDefaultLead] = useState("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 6000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, puRes] = await Promise.all([
        fetch("/api/auth/me").then((r) => r.json()),
        fetch("/api/project-updates").then((r) => r.json()),
      ]);
      setIsAdmin(Boolean(meRes?.user?.isAdmin));
      const empName = meRes?.user?.employeeName || "";
      setDefaultLead(empName);
      setLeadFilter((prev) => prev || empName);
      setRows(puRes.rows || []);
      setReadOnly(Boolean(puRes.readOnly));
      setLockReason(puRes.lockReason || null);
      setDirtyMap(new Map());
    } catch {
      showToast("err", "Failed to load Project Update V2 data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const leadOptions = useMemo(() => {
    const set = new Set(rows.map((r) => r.leadEngineer).filter(Boolean));
    if (defaultLead) set.add(defaultLead);
    return Array.from(set).sort();
  }, [rows, defaultLead]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const prio = priorityFilter.trim().toLowerCase();
    const statusSet = new Set(selectedStatuses.map((s) => s.toLowerCase()));
    const leadLower = leadFilter.trim().toLowerCase();

    return rows.filter((r) => {
      if (statusSet.size > 0 && !statusSet.has(r.status.trim().toLowerCase())) return false;
      if (leadLower && r.leadEngineer.trim().toLowerCase() !== leadLower) return false;
      if (prio && r.priority.trim().toLowerCase() !== prio) return false;
      if (
        q &&
        !r.projectCode.toLowerCase().includes(q) &&
        !r.projectName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    }).sort((a, b) =>
      b.projectCode.localeCompare(a.projectCode, undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }, [rows, search, selectedStatuses, priorityFilter, leadFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, selectedStatuses, priorityFilter, leadFilter]);

  function handleClearFilters() {
    setSearch("");
    setSelectedStatuses([...DEFAULT_SELECTED_STATUSES]);
    setPriorityFilter("");
    setLeadFilter(defaultLead);
  }

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const pagedRows = visibleRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function getDisplayRow(row: ProjectUpdateRow): ProjectUpdateRow {
    const patch = dirtyMap.get(row.id);
    return patch ? { ...row, ...patch } : row;
  }

  function updateField(id: number, field: keyof ProjectUpdateRow, value: unknown) {
    if (readOnly) return;
    setDirtyMap((prev) => {
      const next = new Map(prev);
      const base = rows.find((r) => r.id === id);
      const curPatch = next.get(id) ?? {};
      const updatedPatch: Partial<ProjectUpdateRow> = { ...curPatch, [field]: value };

      if ((field === "startDate" || field === "endDate") && base) {
        const s = field === "startDate" ? (value as string | null) : curPatch.startDate ?? base.startDate;
        const e = field === "endDate" ? (value as string | null) : curPatch.endDate ?? base.endDate;
        updatedPatch.estimatedDays = calculateEstimatedDays(s, e);
      }

      next.set(id, updatedPatch);
      return next;
    });
  }

  async function handleSaveChanges() {
    if (dirtyMap.size === 0) return;
    setSaving(true);
    try {
      const edits = Array.from(dirtyMap.entries()).map(([id, patch]) => ({
        id,
        ...patch,
      }));
      const res = await fetch("/api/project-updates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edits }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Validation failed while saving.");
      } else {
        showToast("ok", data.message || "Project updates saved.");
        loadData();
      }
    } catch {
      showToast("err", "Network error saving project updates.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendReminders() {
    setSendingReminders(true);
    try {
      const res = await fetch("/api/project-updates/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadNames: leadFilter ? [leadFilter] : undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Failed to send reminders.");
      } else {
        showToast("ok", data.message);
      }
    } finally {
      setSendingReminders(false);
    }
  }

  function cellBg(row: ProjectUpdateRow, flagKey: string) {
    if (dirtyMap.has(row.id) && flagKey in (dirtyMap.get(row.id) || {})) {
      return "bg-blue-50";
    }
    return row.updatedFlags[flagKey] ? "bg-yellow-100" : "";
  }

  return (
    <div className="space-y-4 pb-20">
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

      {readOnly && lockReason && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Read-Only Mode: {lockReason}</span>
        </div>
      )}

      {/* Toolbar & Filters */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">
            {visibleRows.length} project(s) · Yellow cells indicate manual UI updates since last FMP import
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/project-updates/export?scope=all"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download All
            </a>
            <a
              href="/api/project-updates/export?scope=updated"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Download className="h-3.5 w-3.5" />
              Download Updated
            </a>
            {isAdmin && (
              <button
                onClick={handleSendReminders}
                disabled={sendingReminders}
                className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Mail className="h-3.5 w-3.5" />
                {sendingReminders ? "Sending..." : "Send Reminders"}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#718096]" />
            <input
              type="text"
              placeholder="Search code or project name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field w-full py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <MultiSelectStatus selected={selectedStatuses} onChange={setSelectedStatuses} />
          <input
            type="text"
            inputMode="decimal"
            placeholder="Priority (e.g. 1, 1.1)"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <select
            value={leadFilter}
            onChange={(e) => setLeadFilter(e.target.value)}
            className="input-field w-full px-3 py-2 text-sm"
          >
            <option value="">All Lead Engineers</option>
            {leadOptions.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleClearFilters}
            className="btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Filters
          </button>
        </div>
      </div>

      {/* Inline Editable Grid */}
      {loading ? (
        <div className="card-surface h-64 animate-pulse" />
      ) : (
        <div className="card-surface overflow-hidden">
          <div className="max-h-[65vh] overflow-y-auto overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#718096]">
                <tr>
                  <th className="sticky left-0 z-30 bg-[#F8FAFC] px-3 py-2.5">Code</th>
                  <th className="sticky left-[78px] z-30 bg-[#F8FAFC] px-3 py-2.5">Project Name</th>
                  <th className="px-3 py-2.5">Lead Engineer</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Start Date</th>
                  <th className="px-3 py-2.5">End Date</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Phase</th>
                  <th className="px-3 py-2.5">Est</th>
                  <th className="px-3 py-2.5">Actual</th>
                  <th className="px-2 py-2.5 text-center">BC</th>
                  <th className="px-2 py-2.5 text-center">TR</th>
                  <th className="px-2 py-2.5 text-center">WA</th>
                  <th className="px-2 py-2.5 text-center">WS</th>
                  <th className="px-3 py-2.5">Trello Link</th>
                  <th className="px-3 py-2.5">Prototype Link</th>
                  <th className="px-3 py-2.5">Slack Link</th>
                  <th className="px-3 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {pagedRows.map((orig) => {
                const r = getDisplayRow(orig);
                return (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 w-[78px] bg-white px-3 py-2 font-mono font-semibold text-blue-700">
                      {r.projectCode}
                    </td>
                    <td
                      className={`sticky left-[78px] z-10 w-[220px] max-w-[220px] truncate bg-white px-3 py-2 font-medium text-slate-900 ${cellBg(
                        orig,
                        "projectName"
                      )}`}
                      title={`${r.projectCode} ${r.projectName}`}
                    >
                      {r.projectName}
                    </td>
                    <td className={`px-2 py-1.5 ${cellBg(orig, "leadEngineer")}`}>
                      <input
                        disabled={readOnly}
                        value={r.leadEngineer}
                        onChange={(e) => updateField(r.id, "leadEngineer", e.target.value)}
                        className="w-32 rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      />
                    </td>
                    <td className={`px-2 py-1.5 ${cellBg(orig, "priority")}`}>
                      <input
                        disabled={readOnly}
                        value={r.priority}
                        onChange={(e) => updateField(r.id, "priority", e.target.value)}
                        className="w-16 rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      />
                    </td>
                    <td className={`px-2 py-1.5 ${cellBg(orig, "startDate")}`}>
                      <input
                        type="date"
                        disabled={readOnly}
                        value={r.startDate || ""}
                        onChange={(e) => updateField(r.id, "startDate", e.target.value || null)}
                        className="rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      />
                    </td>
                    <td className={`px-2 py-1.5 ${cellBg(orig, "endDate")}`}>
                      <input
                        type="date"
                        disabled={readOnly}
                        value={r.endDate || ""}
                        onChange={(e) => updateField(r.id, "endDate", e.target.value || null)}
                        className="rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      />
                    </td>
                    <td className={`px-2 py-1.5 ${cellBg(orig, "status")}`}>
                      <select
                        disabled={readOnly}
                        value={r.status}
                        onChange={(e) => updateField(r.id, "status", e.target.value)}
                        className="rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      >
                        {PROJECT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={`px-2 py-1.5 ${cellBg(orig, "phase")}`}>
                      <select
                        disabled={readOnly}
                        value={r.phase}
                        onChange={(e) => updateField(r.id, "phase", e.target.value)}
                        className="rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      >
                        {PROJECT_PHASES.map((ph) => (
                          <option key={ph} value={ph}>
                            {ph}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={`px-2 py-1.5 text-center ${cellBg(orig, "estimatedDays")}`}>
                      <span className="font-mono">{r.estimatedDays ?? "—"}</span>
                    </td>
                    <td className={`px-2 py-1.5 text-center ${cellBg(orig, "actualDays")}`}>
                      <span className="font-mono">
                        {r.actualDays !== null ? roundActualDaysHalfUp(r.actualDays) : "—"}
                      </span>
                    </td>
                    {(
                      [
                        ["checkboxBc", "BC"],
                        ["checkboxTrello", "TR"],
                        ["checkboxWa", "WA"],
                        ["checkboxWs", "WS"],
                      ] as const
                    ).map(([key]) => (
                      <td key={key} className={`px-2 py-1.5 text-center ${cellBg(orig, key)}`}>
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={Boolean(r[key])}
                          onChange={(e) => updateField(r.id, key, e.target.checked)}
                          className="h-4 w-4 accent-blue-600"
                        />
                      </td>
                    ))}
                    {(
                      [
                        ["trelloLink", "Trello Link"],
                        ["prototypeLink", "Prototype Link"],
                        ["slackLink", "Slack Link"],
                      ] as const
                    ).map(([field, label]) => {
                      const val = r[field];
                      const isHttp = /^https?:\/\//i.test(val.trim());
                      return (
                        <td key={field} className={`px-2 py-1.5 ${cellBg(orig, field)}`}>
                          <div className="flex items-center gap-1">
                            <input
                              disabled={readOnly}
                              value={val}
                              onChange={(e) => updateField(r.id, field, e.target.value)}
                              placeholder="https://..."
                              className="w-36 rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                            />
                            {isHttp && (
                              <a
                                href={val.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Open ${label}`}
                                className="shrink-0 rounded p-1 text-[#10182C] hover:bg-[#F1F4F9]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className={`px-2 py-1.5 ${cellBg(orig, "notes")}`}>
                      <input
                        disabled={readOnly}
                        value={r.notes}
                        onChange={(e) => updateField(r.id, "notes", e.target.value)}
                        className="w-48 rounded border border-slate-200 px-2 py-1 disabled:bg-transparent"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#718096]">
            <span>
              Showing {visibleRows.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, visibleRows.length)} of {visibleRows.length} · Page{" "}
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

      {/* Sticky Save Bar */}
      {!readOnly && dirtyMap.size > 0 && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-xl border border-blue-200 bg-white px-4 py-3 shadow-xl">
          <span className="text-sm font-medium text-slate-700">
            {dirtyMap.size} modified project(s)
          </span>
          <button
            onClick={() => setDirtyMap(new Map())}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600"
          >
            Discard
          </button>
          <button
            onClick={handleSaveChanges}
            disabled={saving}
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-sm"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : `Save Changes (${dirtyMap.size})`}
          </button>
        </div>
      )}
    </div>
  );
}
