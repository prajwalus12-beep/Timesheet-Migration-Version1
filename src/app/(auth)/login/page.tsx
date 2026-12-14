"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye, EyeOff, Loader2, Lock, Mail, User, X } from "lucide-react";
import { isWeakPassword, WEAK_PASSWORD_WARNING } from "@/lib/passwordWarning";

interface LoginUserOption {
  username: string;
  employeeId: string | null;
  employeeName: string;
  isActive: boolean;
}

function formatProperName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export default function LoginPage() {
  const router = useRouter();
  const [users, setUsers] = useState<LoginUserOption[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot Password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"email" | "choice" | "change">("email");
  const [forgotEmail, setForgotEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotMsg, setForgotMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/users")
      .then((r) => r.json())
      .then((d) => {
        const list: LoginUserOption[] = d.users || [];
        setUsers(list);
        if (list.length > 0) setUsername(list[0].username);
      })
      .catch(() => setError("Unable to load user list."))
      .finally(() => setLoadingUsers(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message || "Invalid credentials.");
        return;
      }
      if (data.status === "2FA_REQUIRED") {
        router.push(data.mode === "setup" ? "/2fa/setup" : "/2fa/verify");
      } else {
        router.push("/timesheets");
      }
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F1F4F9] p-4 sm:p-6">
      <div className="mb-4 text-left sm:px-4">
        <span className="text-lg font-bold tracking-tight text-[#10182C]">FMP Timesheet</span>
      </div>

      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-[400px] rounded-xl border border-[#E2E8F0] bg-white p-7 shadow-sm sm:p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#10182C] text-sm font-bold tracking-wider text-white">
              FMP
            </div>
            <p className="text-sm font-medium text-[#111827]">
              Log in to access your Timesheet account
            </p>
            <p className="mt-1 text-xs font-medium text-[#718096]">
              Authorized Personnel Only
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#718096]" />
              {loadingUsers ? (
                <div className="h-10 animate-pulse rounded-lg bg-[#F8FAFC]" />
              ) : users.length > 0 ? (
                <div className="relative">
                  <select
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="input-field w-full appearance-none py-2.5 pl-9 pr-9 text-sm"
                    required
                  >
                    {users.map((u) => (
                      <option key={u.username} value={u.username}>
                        {formatProperName(u.employeeName)}
                        {u.isActive ? "" : " [Inactive]"}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-[#718096]" />
                </div>
              ) : (
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username"
                  className="input-field w-full py-2.5 pl-9 pr-3 text-sm"
                  required
                />
              )}
            </div>

            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#718096]" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="input-field w-full py-2.5 pl-9 pr-10 text-sm"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-2.5 text-[#718096] hover:text-[#10182C]"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !username}
              className="btn-primary inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Signing in..." : "Login"}</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setForgotStep("email");
                  setForgotMsg(null);
                  setForgotEmail("");
                  setTempPassword("");
                  setNewPassword("");
                  setConfirmPassword("");
                  setForgotOpen(true);
                }}
                className="text-xs font-medium text-[#10182C] hover:underline"
              >
                Forgot Password?
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/50 p-4">
          <div className="card-surface w-full max-w-md p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#10182C]">Forgot Password</h2>
              <button
                onClick={() => setForgotOpen(false)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {forgotMsg && (
              <div
                className={`mb-4 rounded-lg border px-3 py-2 text-xs ${
                  forgotMsg.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {forgotMsg.text}
              </div>
            )}

            {forgotStep === "email" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setForgotBusy(true);
                  setForgotMsg(null);
                  try {
                    const res = await fetch("/api/auth/forgot-password", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ email: forgotEmail }),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      setForgotMsg({
                        type: "err",
                        text: d?.error?.message || "Unable to process request.",
                      });
                    } else {
                      setForgotMsg({ type: "ok", text: d.message });
                      setForgotStep("choice");
                    }
                  } finally {
                    setForgotBusy(false);
                  }
                }}
                className="space-y-4"
              >
                <p className="text-xs text-[#718096]">
                  Enter your registered email address to receive a temporary password.
                </p>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#718096]" />
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="Registered email address"
                    className="input-field w-full py-2.5 pl-9 pr-3 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="btn-secondary px-4 py-2 text-sm"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={forgotBusy} className="btn-primary px-4 py-2 text-sm">
                    {forgotBusy ? "Sending..." : "Send Password"}
                  </button>
                </div>
              </form>
            )}

            {forgotStep === "choice" && (
              <div className="space-y-3">
                <p className="text-xs text-[#718096]">
                  Would you like to keep the emailed temporary password or change it to your own password now?
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="btn-secondary flex-1 px-3 py-2 text-xs font-semibold"
                  >
                    Keep Emailed Password & Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMsg(null);
                      setForgotStep("change");
                    }}
                    className="btn-primary flex-1 px-3 py-2 text-xs"
                  >
                    Change Password Now
                  </button>
                </div>
              </div>
            )}

            {forgotStep === "change" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setForgotBusy(true);
                  setForgotMsg(null);
                  try {
                    const res = await fetch("/api/auth/forgot-password", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        email: forgotEmail,
                        tempPassword,
                        newPassword,
                        confirmPassword,
                      }),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      setForgotMsg({
                        type: "err",
                        text: d?.error?.message || "Failed to change password.",
                      });
                    } else {
                      setForgotMsg({ type: "ok", text: d.message });
                      setTimeout(() => setForgotOpen(false), 1500);
                    }
                  } finally {
                    setForgotBusy(false);
                  }
                }}
                className="space-y-3"
              >
                <input
                  type="text"
                  required
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Temporary password from email"
                  className="input-field w-full px-3 py-2 text-sm"
                />
                <div>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    className="input-field w-full px-3 py-2 text-sm"
                  />
                  {isWeakPassword(newPassword) && (
                    <p className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                      {WEAK_PASSWORD_WARNING}
                    </p>
                  )}
                </div>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="input-field w-full px-3 py-2 text-sm"
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="btn-secondary px-4 py-2 text-sm"
                  >
                    Close
                  </button>
                  <button type="submit" disabled={forgotBusy} className="btn-primary px-4 py-2 text-sm">
                    {forgotBusy ? "Updating..." : "Update Password"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
