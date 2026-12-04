"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckSquare, Download, Plus, Save, Trash2 } from "lucide-react";
import { PROJECT_PHASES, PROJECT_STATUSES } from "@/config/constants";

interface AddProjectRow {
  id: string;
  _isNew?: boolean;
  projectCode: string;
  projectName: string;
  priority: string;
  status: string;
  leadEngineer: string;
  phase: string;
  trelloLink: string;
  startDate: string;
  endDate: string;
  checkboxBc: boolean;
  checkboxTrello: boolean;
  checkboxWa: boolean;
  checkboxWs: boolean;
  notes: string;
  isExported: boolean;
}

export default function AddProjectPage() {
  const [rows, setRows] = useState<AddProjectRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exportFilter, setExportFilter] = useState<"all" | "non-exported" | "exported">("all");
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, listRes] = await Promise.all([
        fetch("/api/auth/me").then((r) => r.json()),
        fetch(`/api/add-projects?exportFilter=${exportFilter}`).then((r) => r.json()),
      ]);
      setIsAdmin(Boolean(meRes?.user?.isAdmin));
      if (listRes.error) {
        showToast("err", listRes.error.message);
      } else {
        setRows(
          (listRes.rows || []).map((r: AddProjectRow) => ({
            ...r,
            startDate: r.startDate || "",
            endDate: r.endDate || "",
          }))
        );
        setSelectedIds(new Set());
      }
    } finally {
      setLoading(false);
    }
  }, [exportFilter]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  function addBlankRow() {
    const tempId = `new-${Date.now()}`;
    setRows((prev) => [
      {
        id: tempId,
        _isNew: true,
        projectCode: "",
        projectName: "",
        priority: "1",
        status: "Not started",
        leadEngineer: "",
        phase: "Analysis",
        trelloLink: "",
        startDate: "",
        endDate: "",
        checkboxBc: true,
        checkboxTrello: true,
        checkboxWa: true,
        checkboxWs: true,
        notes: "",
        isExported: false,
      },
      ...prev,
    ]);
  }

  function updateRow(id: string, field: keyof AddProjectRow, value: unknown) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  }

  async function handleSaveBatch() {
    if (rows.length === 0) return;
    setSaving(true);
    try {
      const payloadRows = rows.map((r) => ({
        id: r._isNew ? undefined : r.id,
        _isNew: Boolean(r._isNew),
        projectCode: r.projectCode || null,
        projectName: r.projectName,
        priority: r.priority || null,
        status: r.status || "Not started",
        leadEngineer: r.leadEngineer || null,
        phase: r.phase || null,
        trelloLink: r.trelloLink || null,
        startDate: r.startDate || null,
        endDate: r.endDate || null,
        checkboxBc: r.checkboxBc,
        checkboxTrello: r.checkboxTrello,
        checkboxWa: r.checkboxWa,
        checkboxWs: r.checkboxWs,
        notes: r.notes || null,
      }));
      const res = await fetch("/api/add-projects/batch-save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payloadRows }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || "Failed to save staged projects.");
      } else {
        showToast("ok", data.message);
        loadRows();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkDelete() {
    const persistedIds = Array.from(selectedIds).filter((id) => !id.startsWith("new-"));
    if (persistedIds.length === 0) {
      setRows((prev) => prev.filter((r) => !selectedIds.has(r.id)));
      setSelectedIds(new Set());
      return;
    }
    if (!confirm(`Delete ${persistedIds.length} staged project(s)?`)) return;

    const res = await fetch("/api/add-projects/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: persistedIds }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data?.error?.message || "Delete failed.");
    } else {
      showToast("ok", data.message);
      loadRows();
    }
  }

  async function handleExportStatus(exported: boolean) {
    const persistedIds = Array.from(selectedIds).filter((id) => !id.startsWith("new-"));
    if (persistedIds.length === 0) return;

    const res = await fetch("/api/add-projects/export-status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: persistedIds, exported }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data?.error?.message || "Failed to update export status.");
    } else {
      showToast("ok", data.message);
      loadRows();
    }
  }

  return (
    <div className="space-y-4">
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

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={addBlankRow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add Row
          </button>
          <button
            onClick={handleSaveBatch}
            disabled={saving || rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save All"}
          </button>

          {selectedIds.size > 0 && (
            <>
              <button
                onClick={handleBulkDelete}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete ({selectedIds.size})
              </button>
              {isAdmin && (
                <>
                  <button
                    onClick={() => handleExportStatus(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700"
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    Mark Exported
                  </button>
                  <button
                    onClick={() => handleExportStatus(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    Mark Non-Exported
                  </button>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={exportFilter}
            onChange={(e) =>
              setExportFilter(e.target.value as "all" | "non-exported" | "exported")
            }
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">All Staging Rows</option>
            <option value="non-exported">Non-Exported Only</option>
            <option value="exported">Exported Only</option>
          </select>
          <a
            href={`/api/add-projects/export?format=fmp&exportFilter=${exportFilter}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export → FMP
          </a>
          <a
            href={`/api/add-projects/export?format=ts&exportFilter=${exportFilter}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export → TS
          </a>
        </div>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="w-max min-w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Sel</th>
                <th className="px-3 py-2.5">Exported</th>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Project Name *</th>
                <th className="px-3 py-2.5">Lead Engineer</th>
                <th className="px-3 py-2.5">Priority</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Phase</th>
                <th className="px-3 py-2.5">Start Date</th>
                <th className="px-3 py-2.5">End Date</th>
                <th className="px-3 py-2.5">Trello Link</th>
                <th className="px-3 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className={r._isNew ? "bg-blue-50/40" : ""}>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(r.id)}
                      onChange={(e) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(r.id);
                          else next.delete(r.id);
                          return next;
                        });
                      }}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        r.isExported
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {r.isExported ? "Exported" : "Staged"}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={r.projectCode}
                      onChange={(e) => updateRow(r.id, "projectCode", e.target.value)}
                      placeholder="Code"
                      className="w-24 rounded border border-slate-200 px-2 py-1 font-mono"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={r.projectName}
                      onChange={(e) => updateRow(r.id, "projectName", e.target.value)}
                      placeholder="Project name"
                      className="w-48 rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={r.leadEngineer}
                      onChange={(e) => updateRow(r.id, "leadEngineer", e.target.value)}
                      placeholder="Lead engineer"
                      className="w-32 rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={r.priority}
                      onChange={(e) => updateRow(r.id, "priority", e.target.value)}
                      className="w-14 rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={r.status}
                      onChange={(e) => updateRow(r.id, "status", e.target.value)}
                      className="rounded border border-slate-200 px-2 py-1"
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={r.phase}
                      onChange={(e) => updateRow(r.id, "phase", e.target.value)}
                      className="rounded border border-slate-200 px-2 py-1"
                    >
                      {PROJECT_PHASES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="date"
                      value={r.startDate}
                      onChange={(e) => updateRow(r.id, "startDate", e.target.value)}
                      className="rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="date"
                      value={r.endDate}
                      onChange={(e) => updateRow(r.id, "endDate", e.target.value)}
                      className="rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={r.trelloLink}
                      onChange={(e) => updateRow(r.id, "trelloLink", e.target.value)}
                      placeholder="https://..."
                      className="w-36 rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={r.notes}
                      onChange={(e) => updateRow(r.id, "notes", e.target.value)}
                      className="w-40 rounded border border-slate-200 px-2 py-1"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
