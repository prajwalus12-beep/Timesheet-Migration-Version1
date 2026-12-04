import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import {
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/crypto";
import { LOGIN_LOCKOUT_MINUTES, LOGIN_MAX_ATTEMPTS } from "@/config/constants";
import { setFullSessionCookie, setPending2faCookie } from "@/lib/session";

export async function listLoginUsers() {
  const users = await prisma.user.findMany({
    select: {
      username: true,
      employeeId: true,
      employee: {
        select: {
          employeeName: true,
          status: true,
        },
      },
    },
    orderBy: { username: "asc" },
  });

  return users.map((u) => ({
    username: u.username,
    employeeId: u.employeeId,
    employeeName: u.employee?.employeeName ?? u.username,
    isActive: (u.employee?.status ?? 1) === 1,
  }));
}

export async function authenticateUser(usernameInput: string, passwordInput: string) {
  const username = usernameInput.trim().toLowerCase();
  const user = await prisma.user.findFirst({
    where: {
      username: { equals: username, mode: "insensitive" },
    },
    include: { employee: true },
  });

  if (!user || !user.employee) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid username or password.");
  }

  // Check account lockout
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const minsRemaining = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000)
    );
    throw new AppError(
      423,
      "ACCOUNT_LOCKED",
      `Account locked for security. Please try again in ${minsRemaining} min.`
    );
  }

  const { valid, needsRehash } = await verifyPassword(passwordInput, user.password);
  if (!valid) {
    const nextAttempts = (user.failedAttempts ?? 0) + 1;
    const shouldLock = nextAttempts >= LOGIN_MAX_ATTEMPTS;
    const lockedUntil = shouldLock
      ? new Date(Date.now() + LOGIN_LOCKOUT_MINUTES * 60_000)
      : null;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedAttempts: nextAttempts,
        lockedUntil,
      },
    });

    if (shouldLock) {
      throw new AppError(
        423,
        "ACCOUNT_LOCKED",
        `Too many failed login attempts. Account locked for ${LOGIN_LOCKOUT_MINUTES} minutes.`
      );
    }

    const remaining = LOGIN_MAX_ATTEMPTS - nextAttempts;
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      `Invalid username or password. ${remaining} attempt(s) remaining before lockout.`
    );
  }

  // Progressive migration: upgrade legacy Fernet/plaintext password to bcrypt on valid login
  const updateData: { failedAttempts: number; lockedUntil: null; password?: string } = {
    failedAttempts: 0,
    lockedUntil: null,
  };
  if (needsRehash) {
    updateData.password = await hashPassword(passwordInput);
  }
  await prisma.user.update({
    where: { id: user.id },
    data: updateData,
  });

  const isAdmin = user.employee.employeeId.toLowerCase() === "admin" || user.username.toLowerCase() === "admin";
  const role: "admin" | "employee" = isAdmin ? "admin" : "employee";

  // Check 2FA requirement
  const twoFa = await prisma.user2fa.findUnique({
    where: { username: user.username.toLowerCase() },
  });

  if (twoFa?.twoFaEnabled) {
    const mode = twoFa.setupVerified ? "verify" : "setup";
    await setPending2faCookie({
      employeeId: user.employee.employeeId,
      username: user.username,
      employeeName: user.employee.employeeName,
      role,
      twoFaMode: mode,
    });
    return {
      status: "2FA_REQUIRED" as const,
      mode,
      role,
    };
  }

  await setFullSessionCookie({
    employeeId: user.employee.employeeId,
    username: user.username,
    employeeName: user.employee.employeeName,
    role,
  });

  return {
    status: "AUTHENTICATED" as const,
    user: {
      employeeId: user.employee.employeeId,
      username: user.username,
      employeeName: user.employee.employeeName,
      role,
      isActive: user.employee.status === 1,
      projectUpdateAccess: isAdmin || Boolean(user.employee.projectUpdateAccess),
      allowAddProject: isAdmin || Boolean(user.employee.allowAddProject),
    },
  };
}

export async function changeUserPassword(
  username: string,
  currentPassword: string,
  newPassword: string
) {
  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    throw new AppError(400, "WEAK_PASSWORD", strength.errors[0]);
  }

  const user = await prisma.user.findFirst({
    where: { username: { equals: username, mode: "insensitive" } },
  });
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User account not found.");
  }

  const { valid } = await verifyPassword(currentPassword, user.password);
  if (!valid) {
    throw new AppError(400, "INVALID_CURRENT_PASSWORD", "Current password is incorrect.");
  }

  const newHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { password: newHash },
  });

  return { message: "Password updated successfully." };
}
