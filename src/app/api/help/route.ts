import fs from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { requireAuth } from "@/lib/rbac";

export async function GET() {
  try {
    const actor = await requireAuth();
    const baseDir = path.join(process.cwd(), "content", "help-documentation");
    const docs: Array<{ id: string; title: string; role: string; content: string }> = [];

    const employeeGuide = await fs.readFile(path.join(baseDir, "employee", "guide.md"), "utf8");
    docs.push({
      id: "employee-guide",
      title: "Employee User Guide",
      role: "employee",
      content: employeeGuide,
    });

    if (actor.isAdmin) {
      const adminGuide = await fs.readFile(path.join(baseDir, "admin", "guide.md"), "utf8");
      docs.unshift({
        id: "admin-guide",
        title: "Administrator Guide",
        role: "admin",
        content: adminGuide,
      });
    }

    return NextResponse.json({ docs });
  } catch (err) {
    return handleApiError(err);
  }
}
