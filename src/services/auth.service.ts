import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import {
  generateSecurePassword,
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/crypto";
import { escapeHtml, sendMail } from "@/integrations/nodemailer";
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

export async function sendForgotPasswordEmail(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const emp = await prisma.employee.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    include: { user: true },
  });

  if (!emp || !emp.user || !emp.email) {
    // Generic response to avoid email enumeration
    return {
      message:
        "If an account is registered with that email address, a temporary password has been sent.",
    };
  }

  const tempPassword = generateSecurePassword(16);
  const hashed = await hashPassword(tempPassword);

  await prisma.user.update({
    where: { id: emp.user.id },
    data: { password: hashed, failedAttempts: 0, lockedUntil: null },
  });

  const mailRes = await sendMail({
    to: emp.email,
    subject: "FMP Timesheet — Temporary Password Reset",
    html: `
      <p>Hi ${escapeHtml(emp.employeeName)},</p>
      <p>Your temporary password for <strong>FMP Timesheet</strong> is:</p>
      <p style="font-family:monospace;font-size:16px;font-weight:bold;background:#f1f4f9;padding:10px 14px;border-radius:6px;display:inline-block;">${escapeHtml(
        tempPassword
      )}</p>
      <p>Username: <strong>${escapeHtml(emp.user.username)}</strong></p>
      <p>You can sign in with this password or change it immediately from the login screen.</p>
    `,
    text: `Hi ${emp.employeeName}, your temporary password is: ${tempPassword} (Username: ${emp.user.username})`,
  });

  if (!mailRes.success) {
    throw new AppError(
      500,
      "SMTP_SEND_FAILED",
      mailRes.error || "Unable to send password reset email."
    );
  }

  return {
    message:
      "A temporary password has been sent to your registered email address.",
  };
}

export async function resetPasswordWithTemp(
  emailInput: string,
  tempPassword: string,
  newPassword: string
) {
  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    throw new AppError(400, "WEAK_PASSWORD", strength.errors[0]);
  }

  const emp = await prisma.employee.findFirst({
    where: { email: { equals: emailInput.trim(), mode: "insensitive" } },
    include: { user: true },
  });

  if (!emp || !emp.user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or temporary password.");
  }

  const { valid } = await verifyPassword(tempPassword, emp.user.password);
  if (!valid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Temporary password is incorrect.");
  }

  const newHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: emp.user.id },
    data: { password: newHash, failedAttempts: 0, lockedUntil: null },
  });

  return { message: "Password changed successfully. You can now log in with your new password." };
}
