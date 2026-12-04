"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Lock, User } from "lucide-react";

interface LoginUserOption {
  username: string;
  employeeId: string | null;
  employeeName: string;
  isActive: boolean;
}

export default function LoginPage() {
  const router = useRouter();
  const [users, setUsers] = useState<LoginUserOption[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/60 bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md">
            <Clock className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">FMP Timesheet</h1>
          <p className="mt-1 text-sm text-slate-500">Sign in to manage timesheets and projects</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <User className="h-4 w-4 text-slate-400" />
              <span>Username</span>
            </label>
            {loadingUsers ? (
              <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ) : users.length > 0 ? (
              <select
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                required
              >
                {users.map((u) => (
                  <option key={u.username} value={u.username}>
                    {u.employeeName} ({u.username}){u.isActive ? "" : " [Inactive]"}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
                required
              />
            )}
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <Lock className="h-4 w-4 text-slate-400" />
              <span>Password</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
              required
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !username}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}
