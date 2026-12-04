"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Shield, UserPlus } from "lucide-react";
import { EMPLOYEE_TYPES } from "@/config/constants";

interface EmployeeRecord {
  employeeId: string;
  employeeName: string;
  username: string;
  email: string | null;
  slackId: string | null;
  status: number;
  empType: string;
  twoFaEnabled: boolean;
  twoFaSetupVerified: boolean;
}

interface AuditLogRecord {
  id: string;
  eventType: string;
  actorUsername: string;
  targetUsername: string;
  details: string | null;
  createdAt: string;
}

export default function EmployeesPage() {
  const [tab, setTab] = useState<"directory" | "add" | "edit" | "2fa">("directory");
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add Employee form
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newSlack, setNewSlack] = useState("");
  const [newType, setNewType] = useState<string>("Full-Time Employee");
  const [createdTempPass, setCreatedTempPass] = useState<string | null>(null);

  // Edit Employee form
  const [selectedEmpId, setSelectedEmpId] = useState("");
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editSlack, setEditSlack] = useState("");
  const [editType, setEditType] = useState("Full-Time Employee");
  const [editStatus, setEditStatus] = useState(1);
  const [editResetPassword, setEditResetPassword] = useState("");

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 6000);
  };

  const loadData = useCallback(async () => {
    const [empRes, logRes] = await Promise.all([
      fetch(`/api/employees?search=${encodeURIComponent(search)}`).then((r) => r.json()),
      fetch("/api/employees/2fa/audit-logs").then((r) => r.json()),
    ]);
    const list: EmployeeRecord[] = empRes.employees || [];
    setEmployees(list);
    setAuditLogs(logRes.logs || []);
    if (!selectedEmpId && list.length > 0) {
      const firstNonAdmin = list.find((e) => e.employeeId !== "admin") || list[0];
      populateEditForm(firstNonAdmin);
    }
  }, [search, selectedEmpId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function populateEditForm(emp: EmployeeRecord) {
    setSelectedEmpId(emp.employeeId);
    setEditName(emp.employeeName);
    setEditEmail(emp.email || "");
    setEditSlack(emp.slackId || "");
    setEditType(emp.empType || "Full-Time Employee");
    setEditStatus(emp.status);
    setEditResetPassword("");
  }

  async function handleCreateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setCreatedTempPass(null);
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: newId,
        employeeName: newName,
        email: newEmail,
        slackId: newSlack || null,
        empType: newType,
        status: 1,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data?.error?.message || "Failed to create employee.");
    } else {
      setCreatedTempPass(data.temporaryPassword);
      showToast("ok", data.message);
      setNewId("");
      setNewName("");
      setNewEmail("");
      setNewSlack("");
      loadData();
    }
  }

  async function handleUpdateEmployee(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/employees/${encodeURIComponent(selectedEmpId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeName: editName,
        email: editEmail || null,
        slackId: editSlack || null,
        empType: editType,
        status: editStatus,
        ...(editResetPassword ? { resetPassword: editResetPassword } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data?.error?.message || "Failed to update employee.");
    } else {
      showToast("ok", data.message);
      setEditResetPassword("");
      loadData();
    }
  }

  async function toggleEmployee2fa(emp: EmployeeRecord) {
    const res = await fetch(`/api/employees/${encodeURIComponent(emp.employeeId)}/2fa`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !emp.twoFaEnabled }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data?.error?.message || "Failed to toggle 2FA.");
    } else {
      showToast("ok", data.message);
      loadData();
    }
  }

  const selectedOriginal = employees.find((e) => e.employeeId === selectedEmpId);
  const editFieldsDisabled = selectedOriginal?.status === 0 && editStatus === 0;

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

      {/* Horizontal Scrollable Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
        {[
          ["directory", "Employee Directory"],
          ["add", "Add Employee"],
          ["edit", "Edit Employee"],
          ["2fa", "2FA Management & Audit"],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key as typeof tab)}
            className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === key
                ? "bg-blue-600 text-white"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "directory" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search employees..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">2FA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => (
                  <tr key={e.employeeId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-700">
                      {e.employeeId}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{e.employeeName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{e.username}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{e.email || "—"}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{e.empType}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          e.status === 1
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {e.status === 1 ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {e.twoFaEnabled ? (
                        <span className="font-semibold text-emerald-700">Enabled</span>
                      ) : (
                        <span className="text-slate-400">Disabled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "add" && (
        <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
            <UserPlus className="h-5 w-5 text-blue-600" />
            Create Employee Account
          </h2>
          <form onSubmit={handleCreateEmployee} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Employee ID *</label>
                <input
                  required
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email *</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Slack ID</label>
                <input
                  value={newSlack}
                  onChange={(e) => setNewSlack(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {EMPLOYEE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Create Employee
            </button>
          </form>

          {createdTempPass && (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="font-semibold">One-Time Initial Password Generated:</p>
              <code className="mt-1 inline-block rounded bg-white px-3 py-1 font-mono text-sm font-bold border">
                {createdTempPass}
              </code>
              <p className="mt-1 text-xs text-amber-800">
                Copy and share securely with the employee. Passwords are stored as one-way bcrypt hashes and cannot be viewed again.
              </p>
            </div>
          )}
        </div>
      )}

      {tab === "edit" && (
        <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4">
            <label className="mb-1 block text-xs font-medium text-slate-700">Select Employee</label>
            <select
              value={selectedEmpId}
              onChange={(e) => {
                const found = employees.find((x) => x.employeeId === e.target.value);
                if (found) populateEditForm(found);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {employees.map((e) => (
                <option key={e.employeeId} value={e.employeeId}>
                  {e.employeeName} ({e.employeeId})
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleUpdateEmployee} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value={1}>Active (1)</option>
                <option value={0}>Inactive (0)</option>
              </select>
            </div>

            {editFieldsDisabled && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Inactive accounts are locked. Change status to Active to edit other fields.
              </p>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
              <input
                disabled={editFieldsDisabled}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
              <input
                disabled={editFieldsDisabled}
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Slack ID</label>
                <input
                  disabled={editFieldsDisabled}
                  value={editSlack}
                  onChange={(e) => setEditSlack(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Type</label>
                <select
                  disabled={editFieldsDisabled}
                  value={editType}
                  onChange={(e) => setEditType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                >
                  {EMPLOYEE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Reset Password (optional, min 12 complex chars)
              </label>
              <input
                disabled={editFieldsDisabled}
                type="password"
                value={editResetPassword}
                onChange={(e) => setEditResetPassword(e.target.value)}
                placeholder="Leave blank to keep existing password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Save Changes
            </button>
          </form>
        </div>
      )}

      {tab === "2fa" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
              <Shield className="h-4 w-4 text-blue-600" />
              Employee 2FA Controls
            </h2>
            <div className="divide-y divide-slate-100">
              {employees
                .filter((e) => e.employeeId.toLowerCase() !== "admin")
                .map((emp) => (
                  <div key={emp.employeeId} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{emp.employeeName}</p>
                      <p className="text-xs text-slate-500">
                        {emp.employeeId} · {emp.twoFaEnabled ? "2FA Active" : "2FA Disabled"}
                      </p>
                    </div>
                    <button
                      onClick={() => toggleEmployee2fa(emp)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        emp.twoFaEnabled
                          ? "border border-red-200 bg-red-50 text-red-700"
                          : "border border-blue-200 bg-blue-50 text-blue-700"
                      }`}
                    >
                      {emp.twoFaEnabled ? "Disable 2FA" : "Enable 2FA"}
                    </button>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-bold text-slate-900">Recent 2FA Audit Logs</h2>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No 2FA audit events recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                    <div className="flex justify-between font-semibold text-slate-800">
                      <span>{log.eventType}</span>
                      <span className="text-slate-400">{log.createdAt.slice(0, 16)}</span>
                    </div>
                    <p className="mt-1 text-slate-600">
                      Actor: {log.actorUsername} → Target: {log.targetUsername}
                    </p>
                    {log.details && <p className="mt-0.5 text-slate-500">{log.details}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
