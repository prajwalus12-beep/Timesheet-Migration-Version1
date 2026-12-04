"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Clock,
  FolderGit2,
  FolderPlus,
  HelpCircle,
  KeyRound,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  TableProperties,
  Upload,
  Users,
  X,
} from "lucide-react";

export interface DashboardUser {
  employeeId: string;
  username: string;
  employeeName: string;
  role: "admin" | "employee";
  isAdmin: boolean;
  isActive: boolean;
  projectUpdateAccess: boolean;
  allowAddProject: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

const HELP_BANNER_HINTS: Record<string, { title: string; subtitle: string }> = {
  "/timesheets": {
    title: "Timesheet Entries",
    subtitle: "Log work hours, multi-day leave, or override holidays for the current week.",
  },
  "/projects": {
    title: "Projects Master (V1)",
    subtitle: "Read-only canonical directory of active and completed projects.",
  },
  "/project-updates": {
    title: "Project Updates (V2)",
    subtitle: "Inline project delivery tracking with yellow change flags and validation.",
  },
  "/add-project": {
    title: "Add Project Staging",
    subtitle: "Stage new projects prior to FMP entry and export FMP/TS spreadsheets.",
  },
  "/employees": {
    title: "Employee Management",
    subtitle: "Create and edit employee accounts, active status, and 2FA enforcement.",
  },
  "/reports": {
    title: "Reports & Analytics",
    subtitle: "Track Mon–Fri attendance, project days (8h = 1d), PDFs, and Excel exports.",
  },
  "/import": {
    title: "Bulk Data Import",
    subtitle: "Upload Excel/CSV sheets for Employees, Projects, Assignments, and Holidays.",
  },
  "/settings": {
    title: "System Settings",
    subtitle: "Configure weekly lockout days, permissions, reminders, report cron, and holidays.",
  },
  "/security-2fa": {
    title: "Two-Factor Security",
    subtitle: "Manage your authenticator app TOTP verification and recovery codes.",
  },
  "/help": {
    title: "Help Center",
    subtitle: "Role-specific guides for using the FMP Timesheet platform.",
  },
};

export function DashboardShell({
  user,
  children,
}: {
  user: DashboardUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const navItems: NavItem[] = [
    { href: "/timesheets", label: "Timesheet Entries", icon: Clock, visible: true },
    { href: "/projects", label: "Projects (V1)", icon: FolderGit2, visible: true },
    { href: "/project-updates", label: "Project Update V2", icon: TableProperties, visible: true },
    {
      href: "/add-project",
      label: "Add Project",
      icon: FolderPlus,
      visible: user.isAdmin || user.allowAddProject,
    },
    { href: "/employees", label: "Employees", icon: Users, visible: user.isAdmin },
    { href: "/reports", label: "Reports", icon: BarChart3, visible: user.isAdmin },
    { href: "/import", label: "Import Data", icon: Upload, visible: user.isAdmin },
    { href: "/settings", label: "Settings", icon: Settings, visible: user.isAdmin },
    { href: "/security-2fa", label: "2FA Security", icon: ShieldCheck, visible: true },
    { href: "/help", label: "Help Center", icon: HelpCircle, visible: true },
  ];

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    setPwSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data?.error?.message || "Failed to update password.");
      } else {
        setPwSuccess("Password changed successfully.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      setPwError("Network error while updating password.");
    } finally {
      setPwSaving(false);
    }
  }

  const banner = HELP_BANNER_HINTS[pathname] ?? {
    title: "FMP Timesheet",
    subtitle: "Workspace overview",
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div>
          <p className="text-base font-bold tracking-tight text-white">FMP Timesheet</p>
          <p className="text-xs text-slate-400">
            {user.isAdmin ? "Administrator Console" : "Employee Portal"}
          </p>
        </div>
        <button
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!user.isActive && (
        <div className="mx-3 mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Inactive account — read-only mode
        </div>
      )}

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
            {user.employeeName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{user.employeeName}</p>
            <p className="truncate text-xs text-slate-400">
              {user.employeeId} · {user.role}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              setPwError(null);
              setPwSuccess(null);
              setPwModalOpen(true);
            }}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Password</span>
          </button>
          <button
            onClick={handleLogout}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-red-900/50 bg-red-950/40 px-2.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile off-canvas drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Mobile App Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button
            onClick={() => setDrawerOpen(true)}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-slate-900">FMP Timesheet</span>
          <Link
            href="/help"
            className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-3 py-1.5 text-xs font-semibold text-slate-900"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Help
          </Link>
        </header>

        {/* Contextual Help Banner */}
        <div className="border-b border-blue-100 bg-gradient-to-r from-blue-50 via-indigo-50 to-sky-50 px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">
                {banner.title}
              </h1>
              <p className="hidden truncate text-xs text-slate-600 sm:block sm:text-sm">
                {banner.subtitle}
              </p>
            </div>
            <Link
              href={`/help?topic=${encodeURIComponent(pathname.replace("/", "") || "timesheets")}`}
              className="hidden shrink-0 items-center gap-1.5 rounded-full bg-amber-300 px-3.5 py-1.5 text-xs font-semibold text-slate-900 shadow-xs transition hover:bg-amber-400 sm:inline-flex"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Help</span>
            </Link>
          </div>
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>

      {/* Password Rotation Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Change Password</h2>
              <button
                onClick={() => setPwModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              Must be at least 12 characters with uppercase, lowercase, digit, and special character.
            </p>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              {pwError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{pwError}</div>
              )}
              {pwSuccess && (
                <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {pwSuccess}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {pwSaving ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
