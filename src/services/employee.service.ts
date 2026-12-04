import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import {
  generateSecurePassword,
  hashPassword,
  validatePasswordStrength,
} from "@/lib/crypto";

export async function listEmployees(options: {
  isAdmin: boolean;
  search?: string;
  excludeAdmin?: boolean;
  activeOnly?: boolean;
}) {
  const employees = await prisma.employee.findMany({
    where: {
      ...(options.excludeAdmin
        ? { employeeId: { notIn: ["admin", "ADMIN"] } }
        : {}),
      ...(options.activeOnly ? { status: 1 } : {}),
      ...(options.search
        ? {
            OR: [
              { employeeId: { contains: options.search, mode: "insensitive" } },
              { employeeName: { contains: options.search, mode: "insensitive" } },
              { email: { contains: options.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      user: { select: { username: true } },
    },
    orderBy: { employeeName: "asc" },
  });

  if (!options.isAdmin) {
    // Non-admin only needs lightweight employee directory for dropdowns
    return employees.map((e) => ({
      employeeId: e.employeeId,
      employeeName: e.employeeName,
      status: e.status,
      empType: e.empType || "Full-Time Employee",
    }));
  }

  const twoFaRows = await prisma.user2fa.findMany({
    select: { username: true, twoFaEnabled: true, setupVerified: true },
  });
  const twoFaMap = new Map(twoFaRows.map((r) => [r.username.toLowerCase(), r]));

  return employees.map((e) => {
    const username = e.user?.username ?? e.employeeName.trim().toLowerCase();
    const twoFa = twoFaMap.get(username.toLowerCase());
    return {
      employeeId: e.employeeId,
      employeeName: e.employeeName,
      username,
      email: e.email,
      slackId: e.slackId,
      status: e.status,
      empType: e.empType || "Full-Time Employee",
      projectUpdateAccess: Boolean(e.projectUpdateAccess),
      allowAddProject: Boolean(e.allowAddProject),
      twoFaEnabled: Boolean(twoFa?.twoFaEnabled),
      twoFaSetupVerified: Boolean(twoFa?.setupVerified),
    };
  });
}

export async function getEmployeeById(employeeId: string) {
  const emp = await prisma.employee.findUnique({
    where: { employeeId },
    include: { user: { select: { username: true } } },
  });
  if (!emp) {
    throw new AppError(404, "EMPLOYEE_NOT_FOUND", `Employee '${employeeId}' not found.`);
  }
  return {
    employeeId: emp.employeeId,
    employeeName: emp.employeeName,
    username: emp.user?.username ?? null,
    email: emp.email,
    slackId: emp.slackId,
    status: emp.status,
    empType: emp.empType || "Full-Time Employee",
    projectUpdateAccess: Boolean(emp.projectUpdateAccess),
    allowAddProject: Boolean(emp.allowAddProject),
  };
}

export async function createEmployee(input: {
  employeeId: string;
  employeeName: string;
  email: string;
  slackId?: string | null;
  empType: string;
  status: number;
}) {
  const existingId = await prisma.employee.findUnique({
    where: { employeeId: input.employeeId },
  });
  if (existingId) {
    throw new AppError(409, "DUPLICATE_EMPLOYEE_ID", `Employee ID '${input.employeeId}' already exists.`);
  }

  const existingEmail = await prisma.employee.findFirst({
    where: { email: { equals: input.email, mode: "insensitive" } },
  });
  if (existingEmail) {
    throw new AppError(409, "DUPLICATE_EMAIL", `Email '${input.email}' is already registered.`);
  }

  // Lowercase space-collapsed or trimmed username matching Streamlit queries.py
  const baseUsername = input.employeeName.trim().toLowerCase().replace(/\s+/g, " ");
  let username = baseUsername;
  const conflictUser = await prisma.user.findUnique({ where: { username } });
  if (conflictUser) {
    username = `${baseUsername}_${input.employeeId.toLowerCase()}`;
  }

  const initialPassword = generateSecurePassword(16);
  const hashedPassword = await hashPassword(initialPassword);

  const created = await prisma.$transaction(async (tx) => {
    const emp = await tx.employee.create({
      data: {
        employeeId: input.employeeId,
        employeeName: input.employeeName,
        email: input.email,
        slackId: input.slackId || null,
        empType: input.empType,
        status: input.status,
      },
    });

    await tx.user.create({
      data: {
        employeeId: emp.employeeId,
        username,
        password: hashedPassword,
      },
    });

    return emp;
  });

  return {
    message: "Employee created successfully.",
    employee: {
      employeeId: created.employeeId,
      employeeName: created.employeeName,
      username,
      status: created.status,
    },
    temporaryPassword: initialPassword,
  };
}

export async function updateEmployee(
  employeeId: string,
  input: {
    employeeName?: string;
    email?: string | null;
    slackId?: string | null;
    empType?: string;
    status?: number;
    resetPassword?: string;
  }
) {
  const existing = await prisma.employee.findUnique({
    where: { employeeId },
    include: { user: true },
  });
  if (!existing) {
    throw new AppError(404, "EMPLOYEE_NOT_FOUND", `Employee '${employeeId}' not found.`);
  }

  // Inactive lock parity: cannot edit other fields while inactive unless reactivating to status=1
  if (existing.status === 0 && input.status !== 1) {
    throw new AppError(
      403,
      "INACTIVE_EMPLOYEE_LOCKED",
      "Inactive employee cannot be modified until reactivated (status = Active)."
    );
  }

  if (input.email && input.email.toLowerCase() !== (existing.email || "").toLowerCase()) {
    const dup = await prisma.employee.findFirst({
      where: {
        email: { equals: input.email, mode: "insensitive" },
        employeeId: { not: employeeId },
      },
    });
    if (dup) {
      throw new AppError(409, "DUPLICATE_EMAIL", `Email '${input.email}' is already in use.`);
    }
  }

  let newPasswordHash: string | null = null;
  if (input.resetPassword) {
    const check = validatePasswordStrength(input.resetPassword);
    if (!check.valid) {
      throw new AppError(400, "WEAK_PASSWORD", check.errors[0]);
    }
    newPasswordHash = await hashPassword(input.resetPassword);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const emp = await tx.employee.update({
      where: { employeeId },
      data: {
        ...(input.employeeName !== undefined ? { employeeName: input.employeeName } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.slackId !== undefined ? { slackId: input.slackId || null } : {}),
        ...(input.empType !== undefined ? { empType: input.empType } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });

    if (newPasswordHash && existing.user) {
      await tx.user.update({
        where: { id: existing.user.id },
        data: { password: newPasswordHash, failedAttempts: 0, lockedUntil: null },
      });
    }

    return emp;
  });

  return {
    message: newPasswordHash
      ? "Employee updated and password reset successfully."
      : "Employee updated successfully.",
    employee: updated,
  };
}

export async function adminSetEmployee2fa(
  actorUsername: string,
  targetEmployeeId: string,
  enabled: boolean
) {
  if (targetEmployeeId.toLowerCase() === "admin") {
    throw new AppError(400, "CANNOT_MODIFY_ADMIN_2FA", "Admin 2FA can only be managed from Security Settings.");
  }

  const emp = await prisma.employee.findUnique({
    where: { employeeId: targetEmployeeId },
    include: { user: true },
  });
  if (!emp || !emp.user) {
    throw new AppError(404, "EMPLOYEE_NOT_FOUND", "Employee user account not found.");
  }

  const targetUsername = emp.user.username.toLowerCase();

  await prisma.$transaction([
    prisma.user2fa.upsert({
      where: { username: targetUsername },
      update: enabled
        ? { twoFaEnabled: true }
        : {
            twoFaEnabled: false,
            setupVerified: false,
            encryptedSecret: null,
            recoveryCodesHashed: [],
            failedAttempts: 0,
            lockedUntil: null,
          },
      create: {
        userId: emp.employeeId,
        username: targetUsername,
        userType: "employee",
        twoFaEnabled: enabled,
        setupVerified: false,
      },
    }),
    prisma.twoFactorAuditLog.create({
      data: {
        eventType: enabled ? "ADMIN_ENABLED_2FA" : "ADMIN_DISABLED_2FA",
        actorUsername: actorUsername.toLowerCase(),
        targetUsername,
        userType: "employee",
        details: `Admin ${enabled ? "enabled" : "disabled"} 2FA for ${emp.employeeName} (${emp.employeeId}).`,
      },
    }),
  ]);

  return {
    message: `2FA ${enabled ? "enabled" : "disabled"} for ${emp.employeeName}.`,
  };
}

export async function listTwoFactorAuditLogs(limit = 50) {
  const logs = await prisma.twoFactorAuditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return logs.map((l) => ({
    id: l.id.toString(),
    eventType: l.eventType,
    actorUsername: l.actorUsername,
    targetUsername: l.targetUsername,
    userType: l.userType,
    details: l.details,
    createdAt: l.createdAt.toISOString(),
  }));
}
