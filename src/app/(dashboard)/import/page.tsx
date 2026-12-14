"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Upload } from "lucide-react";

interface ValidationResult {
  totalRows: number;
  uniqueProjects: number;
  duplicateInFileCount: number;
  missingRequiredColumns: string[];
  conflicts: Array<{
    projectCode: string;
    field: string;
    dbValue: string;
    incomingValue: string;
  }>;
}

export default function ImportDataPage() {
  const [empFile, setEmpFile] = useState<File | null>(null);
  const [assignFile, setAssignFile] = useState<File | null>(null);
  const [holidayFile, setHolidayFile] = useState<File | null>(null);
  const [projFile, setProjFile] = useState<File | null>(null);

  const [projValidation, setProjValidation] = useState<ValidationResult | null>(null);
  const [syncSummary, setSyncSummary] = useState<{
    syncedCount: number;
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    failedCount: number;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 7000);
  };

  async function uploadSimple(endpoint: string, file: File | null, label: string) {
    if (!file) return;
    setBusy(label);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(endpoint, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data?.error?.message || `${label} import failed.`);
      } else if (data.errors && data.errors.length > 0) {
        showToast("err", `${label}: ${data.errors[0]} (${data.errors.length} error(s))`);
      } else {
        showToast("ok", `${label} import succeeded: ${JSON.stringify(data)}`);
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleValidateProjects() {
    if (!projFile) return;
    setBusy("validate");
    setProjValidation(null);
    try {
      const fd = new FormData();
      fd.append("file", projFile);
      const res = await fetch("/api/imports/projects/validate", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) showToast("err", data?.error?.message || "Validation failed.");
      else setProjValidation(data);
    } finally {
      setBusy(null);
    }
  }

  async function handleCommitProjects() {
    if (!projFile) return;
    setBusy("commit");
    setSyncSummary(null);
    try {
      const fd = new FormData();
      fd.append("file", projFile);
      const res = await fetch("/api/imports/projects/commit", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) showToast("err", data?.error?.message || "Commit failed.");
      else {
        showToast("ok", data.message);
        setSyncSummary({
          syncedCount: data.syncedCount ?? 0,
          createdCount: data.createdCount ?? 0,
          updatedCount: data.updatedCount ?? 0,
          skippedCount: data.skippedCount ?? 0,
          failedCount: data.failedCount ?? 0,
        });
        setProjValidation(null);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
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

      {/* Unified Projects & Project Updates Card */}
      <div className="rounded-xl border border-blue-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Unified Projects & Project Updates Import
            </h2>
            <p className="text-xs text-slate-500">
              Validates conflicts against UI-modified cells (`*_updated`) before syncing Project Master and Project Update V2.
            </p>
          </div>
          <a
            href="/api/imports/samples/projects"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Sample Template
          </a>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              setProjFile(e.target.files?.[0] || null);
              setProjValidation(null);
            }}
            className="text-sm text-slate-600"
          />
          <button
            onClick={handleValidateProjects}
            disabled={!projFile || busy === "validate"}
            className="btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <Upload className="h-3.5 w-3.5" />
            {busy === "validate" ? "Validating..." : "1. Validate & Check Conflicts"}
          </button>
          {projValidation && projValidation.missingRequiredColumns.length === 0 && (
            <button
              onClick={handleCommitProjects}
              disabled={busy === "commit"}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy === "commit" ? "Syncing..." : "2. Confirm & Sync Projects"}
            </button>
          )}
        </div>

        {busy === "commit" && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <span>Synchronizing projects in bulk batches... Please wait.</span>
          </div>
        )}

        {syncSummary && (
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-emerald-700">Created</p>
              <p className="text-lg font-bold text-emerald-900">{syncSummary.createdCount}</p>
            </div>
            <div>
              <p className="text-emerald-700">Updated</p>
              <p className="text-lg font-bold text-emerald-900">{syncSummary.updatedCount}</p>
            </div>
            <div>
              <p className="text-slate-600">Skipped (Duplicates/Blank)</p>
              <p className="text-lg font-bold text-slate-900">{syncSummary.skippedCount}</p>
            </div>
            <div>
              <p className="text-red-600">Failed</p>
              <p className="text-lg font-bold text-red-700">{syncSummary.failedCount}</p>
            </div>
          </div>
        )}

        {projValidation && (
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="flex flex-wrap gap-4 font-semibold text-slate-700">
              <span>Rows: {projValidation.totalRows}</span>
              <span>Unique Projects: {projValidation.uniqueProjects}</span>
              <span>In-file Duplicates Skipped: {projValidation.duplicateInFileCount}</span>
              <span>Conflicts Found: {projValidation.conflicts.length}</span>
            </div>

            {projValidation.missingRequiredColumns.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Missing required column(s):{" "}
                  <strong>{projValidation.missingRequiredColumns.join(", ")}</strong>
                </span>
              </div>
            )}

            {projValidation.conflicts.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-1 font-semibold text-red-700">
                  <AlertTriangle className="h-4 w-4" />
                  Conflict Preview (Committing will overwrite these UI-modified fields):
                </p>
                <div className="max-h-52 overflow-auto rounded-lg border border-red-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-red-50 text-red-900">
                      <tr>
                        <th className="px-3 py-2">Project Code</th>
                        <th className="px-3 py-2">Field</th>
                        <th className="px-3 py-2">Current DB Value</th>
                        <th className="px-3 py-2">Incoming Sheet Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-red-100">
                      {projValidation.conflicts.map((c, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5 font-mono font-semibold">{c.projectCode}</td>
                          <td className="px-3 py-1.5">{c.field}</td>
                          <td className="px-3 py-1.5 text-slate-600">{c.dbValue}</td>
                          <td className="px-3 py-1.5 font-medium text-red-700">
                            {c.incomingValue}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3 Other Bulk Imports */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {[
          {
            title: "Employees Import",
            desc: "Columns: a__Serial, Name, Slack ID, Email, Type",
            sample: "/api/imports/samples/employees",
            endpoint: "/api/imports/employees",
            file: empFile,
            setFile: setEmpFile,
            key: "Employees",
          },
          {
            title: "Assignments Import",
            desc: "Columns: employee_id, project_code",
            sample: "/api/imports/samples/assignments",
            endpoint: "/api/imports/assignments",
            file: assignFile,
            setFile: setAssignFile,
            key: "Assignments",
          },
          {
            title: "Holidays Import",
            desc: "Columns: date, holiday name",
            sample: "/api/imports/samples/holidays",
            endpoint: "/api/imports/holidays",
            file: holidayFile,
            setFile: setHolidayFile,
            key: "Holidays",
          },
        ].map((card) => (
          <div
            key={card.key}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">{card.title}</h3>
                <a
                  href={card.sample}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Sample
                </a>
              </div>
              <p className="mt-1 text-xs text-slate-500">{card.desc}</p>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => card.setFile(e.target.files?.[0] || null)}
                className="mt-4 w-full text-xs text-slate-600"
              />
            </div>
            <button
              onClick={() => uploadSimple(card.endpoint, card.file, card.key)}
              disabled={!card.file || busy === card.key}
              className="btn-primary mt-4 inline-flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              {busy === card.key ? "Importing..." : `Import ${card.key}`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
