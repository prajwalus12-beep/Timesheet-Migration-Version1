import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import { readFullSessionFromCookies, readPending2faFromCookies } from "@/lib/session";
import { APP_SETTING_KEYS, DEFAULT_LOCKOUT_SCHEDULE, DEFAULT_TIMEZONE, type WeekdayKey } from "@/config/constants";
import { getDayCodeInTimezone } from "@/lib/dates";
import { getCached, invalidateCache, setCached } from "@/lib/cache";

const AUTH_EMP_TTL_MS = 15_000;
const LOCKOUT_TTL_MS = 30_000;

export function invalidateAuthCache(employeeId: string) {
  invalidateCache(`auth:emp:${employeeId}`);
}

export function invalidateLockoutCache() {
  invalidateCache("settings:lockout");
}

export interface AuthenticatedContext {
  employeeId: string;
  username: string;
  employeeName: string;
  role: "admin" | "employee";
  isAdmin: boolean;
  isActive: boolean;
  empType: string;
  projectUpdateAccess: boolean;
  allowAddProject: boolean;
  email: string | null;
}

/**
 * Resolve full authenticated session + live DB employee flags.
 * Throws 401 if unauthenticated or 403 if pending 2FA.
 */
export async function requireAuth(): Promise<AuthenticatedContext> {
  const session = await readFullSessionFromCookies();
  if (!session) {
    const pending = await readPending2faFromCookies();
    if (pending) {
      throw new AppError(403, "TWO_FA_REQUIRED", "Two-factor authentication verification is required.");
    }
    throw new AppError(401, "UNAUTHORIZED", "Authentication required. Please sign in.");
  }

  const cacheKey = `auth:emp:${session.employeeId}`;
  let emp = getCached<{
    employeeId: string;
    employeeName: string;
    status: number;
    empType: string | null;
    projectUpdateAccess: boolean;
    allowAddProject: boolean | null;
    email: string | null;
  }>(cacheKey);

  if (!emp) {
    const dbEmp = await prisma.employee.findUnique({
      where: { employeeId: session.employeeId },
      select: {
        employeeId: true,
        employeeName: true,
        status: true,
        empType: true,
        projectUpdateAccess: true,
        allowAddProject: true,
        email: true,
      },
    });
    if (!dbEmp) {
      throw new AppError(401, "USER_NOT_FOUND", "Employee record no longer exists.");
    }
    emp = dbEmp;
    setCached(cacheKey, emp, AUTH_EMP_TTL_MS);
  }

  const isAdmin = session.role === "admin" || emp.employeeId.toLowerCase() === "admin";
  return {
    employeeId: emp.employeeId,
    username: session.username,
    employeeName: emp.employeeName,
    role: isAdmin ? "admin" : "employee",
    isAdmin,
    isActive: emp.status === 1,
    empType: emp.empType || "Full-Time Employee",
    projectUpdateAccess: isAdmin || Boolean(emp.projectUpdateAccess),
    allowAddProject: isAdmin || Boolean(emp.allowAddProject),
    email: emp.email ?? null,
  };
}

export async function requireAdmin(): Promise<AuthenticatedContext> {
  const ctx = await requireAuth();
  if (!ctx.isAdmin) {
    throw new AppError(403, "FORBIDDEN", "Administrator privileges are required for this action.");
  }
  return ctx;
}

export async function requireActiveEmployee(): Promise<AuthenticatedContext> {
  const ctx = await requireAuth();
  if (!ctx.isActive) {
    throw new AppError(403, "INACTIVE_EMPLOYEE", "Inactive accounts have read-only access and cannot perform mutations.");
  }
  return ctx;
}

export async function getWeeklyLockoutSchedule(): Promise<Record<WeekdayKey, boolean>> {
  const cached = getCached<Record<WeekdayKey, boolean>>("settings:lockout");
  if (cached) return cached;

  const row = await prisma.appSetting.findUnique({
    where: { key: APP_SETTING_KEYS.WEEKLY_LOCKOUT_SCHEDULE },
    select: { value: true },
  });
  if (!row?.value) {
    const def = { ...DEFAULT_LOCKOUT_SCHEDULE };
    setCached("settings:lockout", def, LOCKOUT_TTL_MS);
    return def;
  }
  try {
    const parsed = JSON.parse(row.value) as Partial<Record<WeekdayKey, boolean>>;
    const schedule: Record<WeekdayKey, boolean> = {
      SUN: Boolean(parsed.SUN),
      MON: Boolean(parsed.MON),
      TUE: Boolean(parsed.TUE),
      WED: Boolean(parsed.WED),
      THU: Boolean(parsed.THU),
      FRI: Boolean(parsed.FRI),
      SAT: Boolean(parsed.SAT),
    };
    setCached("settings:lockout", schedule, LOCKOUT_TTL_MS);
    return schedule;
  } catch {
    return { ...DEFAULT_LOCKOUT_SCHEDULE };
  }
}

export async function isTodayLockedOut(): Promise<{ locked: boolean; day: WeekdayKey }> {
  const schedule = await getWeeklyLockoutSchedule();
  const day = getDayCodeInTimezone(DEFAULT_TIMEZONE);
  return { locked: Boolean(schedule[day]), day };
}

export async function requireProjectUpdateWritable(): Promise<AuthenticatedContext> {
  const ctx = await requireActiveEmployee();
  if (ctx.isAdmin) return ctx;

  if (!ctx.projectUpdateAccess) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to edit Project Updates.");
  }

  const { locked, day } = await isTodayLockedOut();
  if (locked) {
    throw new AppError(
      403,
      "WEEKLY_LOCKOUT_ACTIVE",
      `Project Update edits are locked on ${day} by administrator lockout schedule.`
    );
  }
  return ctx;
}

export async function requireAddProjectWriteAccess(): Promise<AuthenticatedContext> {
  const ctx = await requireActiveEmployee();
  if (ctx.isAdmin || ctx.allowAddProject) return ctx;
  throw new AppError(403, "FORBIDDEN", "You do not have permission to access Add Project.");
}

export async function requireAddProjectReadAccess(): Promise<AuthenticatedContext> {
  const ctx = await requireAuth();
  if (ctx.isAdmin || ctx.allowAddProject) return ctx;
  throw new AppError(403, "FORBIDDEN", "You do not have permission to view Add Project.");
}
