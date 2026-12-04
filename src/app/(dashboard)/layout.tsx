import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/rbac";
import { DashboardShell, type DashboardUser } from "@/components/layout/DashboardShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let user: DashboardUser;
  try {
    const ctx = await requireAuth();
    user = {
      employeeId: ctx.employeeId,
      username: ctx.username,
      employeeName: ctx.employeeName,
      role: ctx.role,
      isAdmin: ctx.isAdmin,
      isActive: ctx.isActive,
      projectUpdateAccess: ctx.projectUpdateAccess,
      allowAddProject: ctx.allowAddProject,
    };
  } catch {
    redirect("/login");
  }

  return <DashboardShell user={user}>{children}</DashboardShell>;
}
