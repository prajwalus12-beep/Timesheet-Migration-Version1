"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Edit2, Eye, KeyRound, Loader2, Search, Shield, UserPlus, X } from "lucide-react";
import { EMPLOYEE_TYPES } from "@/config/constants";
import { isWeakPassword, WEAK_PASSWORD_WARNING } from "@/lib/passwordWarning";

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

const PAGE_SIZE = 15;

export default function EmployeesPage() {
  const [tab, setTab] = useState<"directory" | "2fa">("directory");
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [search, setSearch] = useState("");
  const [directoryPage, setDirectoryPage] = useState(1);
  const [twoFaPage, setTwoFaPage] = useState(1);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add Employee Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newSlack, setNewSlack] = useState("");
  const [newType, setNewType] = useState<string>("Full-Time Employee");
  const [newPassword, setNewPassword] = useState("");
  const [createdTempPass, setCreatedTempPass] = useState<string | null>(null);

  // View Employee Modal
  const [viewEmployee, setViewEmployee] = useState<EmployeeRecord | null>(null);

  // Dedicated Change Password Modal
  const [pwModalEmp, setPwModalEmp] = useState<EmployeeRecord | null>(null);
  const [pwModalValue, setPwModalValue] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Edit Employee Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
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
    setEmployees(empRes.employees || []);
    setAuditLogs(logRes.logs || []);
  }, [search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setDirectoryPage(1);
  }, [search]);

  const directoryTotalPages = Math.max(1, Math.ceil(employees.length / PAGE_SIZE));
  const pagedEmployees = employees.slice(
    (directoryPage - 1) * PAGE_SIZE,
    directoryPage * PAGE_SIZE
  );

  const twoFaEmployees = employees.filter((e) => e.employeeId.toLowerCase() !== "admin");
  const twoFaTotalPages = Math.max(1, Math.ceil(twoFaEmployees.length / PAGE_SIZE));
  const pagedTwoFaEmployees = twoFaEmployees.slice(
    (twoFaPage - 1) * PAGE_SIZE,
    twoFaPage * PAGE_SIZE
  );

  function openEditModal(emp: EmployeeRecord) {
    setSelectedEmpId(emp.employeeId);
    setEditName(emp.employeeName);
    setEditEmail(emp.email || "");
    setEditSlack(emp.slackId || "");
    setEditType(emp.empType || "Full-Time Employee");
    setEditStatus(emp.status);
    setEditResetPassword("");
    setEditModalOpen(true);
  }

  async function handleCreateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setCreatedTempPass(null);
    setBusyAction("create");
    try {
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
        ...(newPassword.trim() ? { password: newPassword.trim() } : {}),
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
      setNewPassword("");
      loadData();
    }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpdateEmployee(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction("edit");
    try {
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
      setEditModalOpen(false);
      loadData();
    }
    } finally {
      setBusyAction(null);
    }
  }

  async function toggleEmployee2fa(emp: EmployeeRecord) {
    setBusyAction(`2fa:${emp.employeeId}`);
    try {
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
    } finally {
      setBusyAction(null);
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

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-[#E2E8F0] pb-2">
        {[
          ["directory", "Employee Directory"],
          ["2fa", "2FA Management & Audit"],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key as typeof tab)}
            className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === key
                ? "bg-[#10182C] text-white"
                : "border border-[#E2E8F0] bg-white text-[#4B5563] hover:bg-[#F8FAFC]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "directory" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#718096]" />
              <input
                type="text"
                placeholder="Search employees..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-field w-full bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <button
              onClick={() => {
                setCreatedTempPass(null);
                setAddModalOpen(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
            >
              <UserPlus className="h-4 w-4" />
              Add Employee
            </button>
          </div>

          <div className="card-surface overflow-hidden">
            <div className="max-h-[65vh] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase text-[#718096]">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">2FA</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {pagedEmployees.map((e) => (
                  <tr key={e.employeeId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#10182C]">
                      {e.employeeId}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#111827]">{e.employeeName}</td>
                    <td className="px-4 py-3 text-xs text-[#718096]">{e.username}</td>
                    <td className="px-4 py-3 text-xs text-[#718096]">{e.email || "—"}</td>
                    <td className="px-4 py-3 text-xs text-[#718096]">{e.empType}</td>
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
                        <span className="text-[#718096]">Disabled</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setViewEmployee(e)}
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          onClick={() => openEditModal(e)}
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setPwModalEmp(e);
                            setPwModalValue("");
                          }}
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Change Password
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#718096]">
              <span>
                Showing {employees.length === 0 ? 0 : (directoryPage - 1) * PAGE_SIZE + 1}–
                {Math.min(directoryPage * PAGE_SIZE, employees.length)} of {employees.length} · Page{" "}
                {directoryPage} of {directoryTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={directoryPage <= 1}
                  onClick={() => setDirectoryPage((p) => p - 1)}
                  className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  disabled={directoryPage >= directoryTotalPages}
                  onClick={() => setDirectoryPage((p) => p + 1)}
                  className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "2fa" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="card-surface p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-[#10182C]">
              <Shield className="h-4 w-4 text-[#10182C]" />
              Employee 2FA Controls
            </h2>
            <div className="max-h-[60vh] divide-y divide-[#E2E8F0] overflow-y-auto pr-1">
              {pagedTwoFaEmployees.map((emp) => (
                  <div key={emp.employeeId} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[#111827]">{emp.employeeName}</p>
                      <p className="text-xs text-[#718096]">
                        {emp.employeeId} · {emp.twoFaEnabled ? "2FA Active" : "2FA Disabled"}
                      </p>
                    </div>
                    <button
                      onClick={() => toggleEmployee2fa(emp)}
                      className={
                        emp.twoFaEnabled
                          ? "btn-danger px-3 py-1.5 text-xs"
                          : "btn-secondary px-3 py-1.5 text-xs"
                      }
                    >
                      {emp.twoFaEnabled ? "Disable 2FA" : "Enable 2FA"}
                    </button>
                  </div>
                ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 text-xs text-[#718096]">
              <span>
                Showing {twoFaEmployees.length === 0 ? 0 : (twoFaPage - 1) * PAGE_SIZE + 1}–
                {Math.min(twoFaPage * PAGE_SIZE, twoFaEmployees.length)} of {twoFaEmployees.length}{" "}
                · Page {twoFaPage} of {twoFaTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={twoFaPage <= 1}
                  onClick={() => setTwoFaPage((p) => p - 1)}
                  className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  disabled={twoFaPage >= twoFaTotalPages}
                  onClick={() => setTwoFaPage((p) => p + 1)}
                  className="btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="card-surface p-5">
            <h2 className="mb-3 text-base font-bold text-[#10182C]">Recent 2FA Audit Logs</h2>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-[#718096]">No 2FA audit events recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                  >
                    <div className="flex justify-between font-semibold text-[#111827]">
                      <span>{log.eventType}</span>
                      <span className="text-[#718096]">{log.createdAt.slice(0, 16)}</span>
                    </div>
                    <p className="mt-1 text-[#4B5563]">
                      Actor: {log.actorUsername} → Target: {log.targetUsername}
                    </p>
                    {log.details && <p className="mt-0.5 text-[#718096]">{log.details}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Employee Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/50 p-4">
          <div className="card-surface max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#10182C]">Add Employee</h2>
              <button
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateEmployee} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">
                    Employee ID *
                  </label>
                  <input
                    required
                    value={newId}
                    onChange={(e) => setNewId(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">
                    Full Name *
                  </label>
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">Email *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">Slack ID</label>
                  <input
                    value={newSlack}
                    onChange={(e) => setNewSlack(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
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
                <label className="mb-1 block text-xs font-medium text-[#111827]">
                  Password (optional — leave blank to auto-generate)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter password or leave blank"
                  className="input-field w-full px-3 py-2 text-sm"
                />
                {isWeakPassword(newPassword) && (
                  <p className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                    {WEAK_PASSWORD_WARNING}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="btn-secondary px-4 py-2 text-sm"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busyAction === "create"}
                  className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm"
                >
                  {busyAction === "create" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busyAction === "create" ? "Creating..." : "Create Employee"}
                </button>
              </div>
            </form>

            {createdTempPass && (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                <p className="font-semibold">One-Time Initial Password Generated:</p>
                <code className="mt-1 inline-block rounded border bg-white px-3 py-1 font-mono text-sm font-bold">
                  {createdTempPass}
                </code>
                <p className="mt-1 text-xs text-amber-800">
                  Copy and share securely with the employee. Passwords are stored as one-way bcrypt hashes and cannot be viewed again.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/50 p-4">
          <div className="card-surface max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#10182C]">
                Edit Employee ({selectedEmpId})
              </h2>
              <button
                onClick={() => setEditModalOpen(false)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateEmployee} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(Number(e.target.value))}
                  className="input-field w-full px-3 py-2 text-sm"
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
                <label className="mb-1 block text-xs font-medium text-[#111827]">Full Name</label>
                <input
                  disabled={editFieldsDisabled}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">Email</label>
                <input
                  disabled={editFieldsDisabled}
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">Slack ID</label>
                  <input
                    disabled={editFieldsDisabled}
                    value={editSlack}
                    onChange={(e) => setEditSlack(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#111827]">Type</label>
                  <select
                    disabled={editFieldsDisabled}
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm disabled:bg-slate-100"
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
                <label className="mb-1 block text-xs font-medium text-[#111827]">
                  Password (optional — leave blank to keep existing)
                </label>
                <input
                  disabled={editFieldsDisabled}
                  type="password"
                  value={editResetPassword}
                  onChange={(e) => setEditResetPassword(e.target.value)}
                  placeholder="Leave blank to keep existing password"
                  className="input-field w-full px-3 py-2 text-sm disabled:bg-slate-100"
                />
                {isWeakPassword(editResetPassword) && (
                  <p className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                    {WEAK_PASSWORD_WARNING}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="btn-secondary px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction === "edit"}
                  className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm"
                >
                  {busyAction === "edit" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busyAction === "edit" ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Employee Modal */}
      {viewEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/50 p-4">
          <div className="card-surface w-full max-w-md p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#10182C]">Employee Details</h2>
              <button
                onClick={() => setViewEmployee(null)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="space-y-2.5 text-sm">
              {[
                ["Employee ID", viewEmployee.employeeId],
                ["Full Name", viewEmployee.employeeName],
                ["Username", viewEmployee.username],
                ["Email", viewEmployee.email || "—"],
                ["Slack ID", viewEmployee.slackId || "—"],
                ["Employee Type", viewEmployee.empType],
                ["Status", viewEmployee.status === 1 ? "Active" : "Inactive"],
                ["2FA", viewEmployee.twoFaEnabled ? "Enabled" : "Disabled"],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between border-b border-[#E2E8F0] pb-1.5">
                  <dt className="font-medium text-[#718096]">{label}</dt>
                  <dd className="font-semibold text-[#111827]">{val}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex justify-end">
              <button onClick={() => setViewEmployee(null)} className="btn-primary px-4 py-2 text-sm">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Change Employee Password Modal */}
      {pwModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/50 p-4">
          <div className="card-surface w-full max-w-md p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#10182C]">
                Change Password ({pwModalEmp.employeeName})
              </h2>
              <button
                onClick={() => setPwModalEmp(null)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch(
                  `/api/employees/${encodeURIComponent(pwModalEmp.employeeId)}`,
                  {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ resetPassword: pwModalValue }),
                  }
                );
                const d = await res.json();
                if (!res.ok) {
                  showToast("err", d?.error?.message || "Failed to update password.");
                } else {
                  showToast("ok", d.message);
                  setPwModalEmp(null);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={pwModalValue}
                  onChange={(e) => setPwModalValue(e.target.value)}
                  placeholder="Enter new password"
                  className="input-field w-full px-3 py-2 text-sm"
                />
                {isWeakPassword(pwModalValue) && (
                  <p className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                    {WEAK_PASSWORD_WARNING}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPwModalEmp(null)}
                  className="btn-secondary px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary px-4 py-2 text-sm">
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
