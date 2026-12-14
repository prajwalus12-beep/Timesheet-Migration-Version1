"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { isWeakPassword, WEAK_PASSWORD_WARNING } from "@/lib/passwordWarning";
import {
  BarChart3,
  Clock,
  FolderGit2,
  FolderPlus,
  HelpCircle,
  KeyRound,
  Loader2,
  LogOut,
  Menu,
  Search,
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

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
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
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");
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

  const initials = user.employeeName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "U";

  useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  async function handleLogout() {
    setLoggingOut(true);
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

  function handleQuickSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = quickSearch.trim().toLowerCase();
    if (!q) return;
    const match = navItems.find(
      (item) => item.visible && item.label.toLowerCase().includes(q)
    );
    if (match) {
      router.push(match.href);
      setQuickSearch("");
    }
  }

  const pageMeta = PAGE_TITLES[pathname] ?? {
    title: "FMP Timesheet",
    subtitle: "Workspace overview",
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-[#E2E8F0] bg-white text-[#111827]">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
        <div>
          <p className="text-base font-bold tracking-tight text-[#10182C]">FMP Timesheet</p>
          <p className="text-xs font-medium text-[#718096]">
            {user.isAdmin ? "Administrator Console" : "Employee Portal"}
          </p>
        </div>
        <button
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-[#718096] hover:bg-[#F1F4F9] hover:text-[#10182C] lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!user.isActive && (
        <div className="mx-3 mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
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
                onClick={() => {
                  setDrawerOpen(false);
                  if (item.href !== pathname) setNavigatingTo(item.href);
                }}
                className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? "border border-[#94A3B8] bg-[#F1F4F9] font-semibold text-[#10182C]"
                    : "border border-transparent font-medium text-[#4B5563] hover:bg-[#F8FAFC] hover:text-[#10182C]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#10182C]" : "text-[#718096]"}`} />
                  <span>{item.label}</span>
                </span>
                {navigatingTo === item.href && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10182C]" />
                )}
              </Link>
            );
          })}
      </nav>

      <div className="border-t border-[#E2E8F0] p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F1F4F9] text-xs font-bold text-[#10182C]">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#111827]">{user.employeeName}</p>
            <p className="truncate text-xs text-[#718096]">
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
            className="btn-secondary flex min-h-[36px] items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#718096]" />
            <span>Password</span>
          </button>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="btn-danger flex min-h-[36px] items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs"
          >
            {loggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            <span>{loggingOut ? "Exiting..." : "Logout"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F1F4F9]">
      {/* Desktop persistent white sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile off-canvas drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#10182C]/40 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {navigatingTo && (
          <div className="fixed inset-x-0 top-0 z-50 h-0.5 bg-[#E2E8F0]">
            <div className="h-full w-1/2 animate-pulse bg-[#10182C]" />
          </div>
        )}
        {/* Top White Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
          <div className="flex flex-1 items-center gap-3">
            <button
              onClick={() => setDrawerOpen(true)}
              className="btn-secondary flex h-9 w-9 items-center justify-center lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={handleQuickSearchSubmit} className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#718096]" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Jump to page..."
                className="input-field w-full py-1.5 pl-9 pr-3 text-sm"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/help?topic=${encodeURIComponent(pathname.replace("/", "") || "timesheets")}`}
              className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#10182C]"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#718096]" />
              <span className="hidden sm:inline">Help</span>
            </Link>
            <div
              title={`${user.employeeName} (${user.role})`}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F1F4F9] text-xs font-bold text-[#10182C]"
            >
              {initials}
            </div>
          </div>
        </header>

        {/* Clean Page Header */}
        <div className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6">
          <div className="border-b border-[#E2E8F0] pb-4">
            <h1 className="text-2xl font-bold tracking-tight text-[#10182C]">{pageMeta.title}</h1>
            <p className="mt-1 text-sm text-[#718096]">{pageMeta.subtitle}</p>
          </div>
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>

      {/* Password Rotation Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10182C]/50 p-4">
          <div className="card-surface w-full max-w-md p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#10182C]">Change Password</h2>
              <button
                onClick={() => setPwModalOpen(false)}
                className="rounded-lg p-1 text-[#718096] hover:bg-[#F1F4F9] hover:text-[#10182C]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-xs text-[#718096]">
              Enter your current password and choose a new password.
            </p>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm"
                />
                {isWeakPassword(newPassword) && (
                  <p className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                    {WEAK_PASSWORD_WARNING}
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#111827]">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>
              {pwError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {pwError}
                </div>
              )}
              {pwSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {pwSuccess}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="btn-secondary px-4 py-2 text-sm"
                >
                  Close
                </button>
                <button type="submit" disabled={pwSaving} className="btn-primary px-4 py-2 text-sm">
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
