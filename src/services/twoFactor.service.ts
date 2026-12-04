import { authenticator } from "otplib";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/apiResponse";
import {
  decryptFernet,
  encryptFernet,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  sha256Hex,
} from "@/lib/crypto";
import {
  APP_NAME,
  TWO_FA_LOCKOUT_MINUTES,
  TWO_FA_MAX_ATTEMPTS,
} from "@/config/constants";
import { setFullSessionCookie } from "@/lib/session";

authenticator.options = {
  step: 30,
  window: 1, // +/- 1 step (30s) tolerance matching pyotp valid_window=1
};

/**
 * Find matching TOTP timestep within [-1, 0, +1] window for replay protection.
 */
export function findMatchingTotpTimestep(secret: string, code: string): number | null {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return null;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    const candidateStep = currentStep + delta;
    const epochMs = candidateStep * 30 * 1000;
    const prevEpoch = authenticator.options.epoch;
    try {
      authenticator.options = { ...authenticator.options, epoch: epochMs, window: 0 };
      if (authenticator.check(clean, secret)) {
        return candidateStep;
      }
    } finally {
      authenticator.options = { ...authenticator.options, epoch: prevEpoch, window: 1 };
    }
  }
  return null;
}

export async function generate2faSetup(actor: {
  employeeId: string;
  username: string;
  role: "admin" | "employee";
}) {
  const secret = authenticator.generateSecret(20);
  const otpauthUri = authenticator.keyuri(actor.username, APP_NAME, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 2 });

  const recoveryCodes = generateRecoveryCodes(8);
  const recoveryCodesHashed = recoveryCodes.map((c) => sha256Hex(normalizeRecoveryCode(c)));
  const encryptedSecret = encryptFernet(secret);

  await prisma.user2fa.upsert({
    where: { username: actor.username.toLowerCase() },
    update: {
      encryptedSecret,
      recoveryCodesHashed,
      setupVerified: false,
    },
    create: {
      userId: actor.employeeId,
      username: actor.username.toLowerCase(),
      userType: actor.role,
      twoFaEnabled: false,
      setupVerified: false,
      encryptedSecret,
      recoveryCodesHashed,
    },
  });

  return {
    secret,
    qrDataUrl,
    recoveryCodes,
  };
}

export async function activate2faSetup(
  actor: {
    employeeId: string;
    username: string;
    employeeName: string;
    role: "admin" | "employee";
  },
  code: string,
  upgradeCookie: boolean
) {
  const record = await prisma.user2fa.findUnique({
    where: { username: actor.username.toLowerCase() },
  });
  if (!record?.encryptedSecret) {
    throw new AppError(400, "TWO_FA_NOT_INITIALIZED", "2FA setup has not been started.");
  }

  const secret = decryptFernet(record.encryptedSecret);
  const matchedStep = findMatchingTotpTimestep(secret, code);
  if (matchedStep === null) {
    throw new AppError(400, "INVALID_TOTP_CODE", "Invalid 6-digit verification code.");
  }

  await prisma.$transaction([
    prisma.user2fa.update({
      where: { id: record.id },
      data: {
        twoFaEnabled: true,
        setupVerified: true,
        lastUsedTimestep: BigInt(matchedStep),
        failedAttempts: 0,
        lockedUntil: null,
        lastVerifiedAt: new Date(),
      },
    }),
    prisma.twoFactorAuditLog.create({
      data: {
        eventType: "2FA_ENABLED",
        actorUsername: actor.username.toLowerCase(),
        targetUsername: actor.username.toLowerCase(),
        userType: actor.role,
        details: "User completed TOTP setup verification.",
      },
    }),
  ]);

  if (upgradeCookie) {
    await setFullSessionCookie({
      employeeId: actor.employeeId,
      username: actor.username,
      employeeName: actor.employeeName,
      role: actor.role,
    });
  }

  return { message: "Two-factor authentication enabled successfully." };
}

export async function verify2faChallenge(
  actor: {
    employeeId: string;
    username: string;
    employeeName: string;
    role: "admin" | "employee";
  },
  codeInput: string
) {
  const record = await prisma.user2fa.findUnique({
    where: { username: actor.username.toLowerCase() },
  });
  if (!record || !record.twoFaEnabled || !record.encryptedSecret) {
    throw new AppError(400, "TWO_FA_NOT_ENABLED", "Two-factor authentication is not active.");
  }

  if (record.lockedUntil && record.lockedUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((record.lockedUntil.getTime() - Date.now()) / 60_000));
    throw new AppError(
      423,
      "TWO_FA_LOCKED",
      `Too many invalid 2FA attempts. Locked for ${mins} minute(s).`
    );
  }

  const cleanDigits = codeInput.replace(/\s+/g, "");
  let verified = false;
  let newLastUsedTimestep = record.lastUsedTimestep;
  let updatedRecoveryHashes: string[] | null = null;
  let auditEvent: string | null = null;

  if (/^\d{6}$/.test(cleanDigits)) {
    const secret = decryptFernet(record.encryptedSecret);
    const matchedStep = findMatchingTotpTimestep(secret, cleanDigits);
    if (matchedStep !== null) {
      const lastStep = record.lastUsedTimestep !== null ? Number(record.lastUsedTimestep) : -1;
      if (matchedStep <= lastStep) {
        throw new AppError(
          401,
          "TOTP_REPLAY_REJECTED",
          "This verification code was already used. Wait for the next 30-second code."
        );
      }
      verified = true;
      newLastUsedTimestep = BigInt(matchedStep);
    }
  } else {
    // Try single-use recovery code
    const normalized = normalizeRecoveryCode(codeInput);
    const hashed = sha256Hex(normalized);
    const existing = Array.isArray(record.recoveryCodesHashed)
      ? (record.recoveryCodesHashed as string[])
      : [];
    const idx = existing.indexOf(hashed);
    if (idx !== -1) {
      verified = true;
      updatedRecoveryHashes = existing.filter((_, i) => i !== idx);
      auditEvent = "2FA_RECOVERY_CODE_USED";
    }
  }

  if (!verified) {
    const nextAttempts = record.failedAttempts + 1;
    const shouldLock = nextAttempts >= TWO_FA_MAX_ATTEMPTS;
    await prisma.user2fa.update({
      where: { id: record.id },
      data: {
        failedAttempts: nextAttempts,
        lockedUntil: shouldLock
          ? new Date(Date.now() + TWO_FA_LOCKOUT_MINUTES * 60_000)
          : null,
      },
    });
    if (shouldLock) {
      throw new AppError(
        423,
        "TWO_FA_LOCKED",
        `2FA locked for ${TWO_FA_LOCKOUT_MINUTES} minutes after repeated failures.`
      );
    }
    throw new AppError(
      401,
      "INVALID_2FA_CODE",
      `Invalid TOTP or recovery code. ${TWO_FA_MAX_ATTEMPTS - nextAttempts} attempt(s) remaining.`
    );
  }

  await prisma.user2fa.update({
    where: { id: record.id },
    data: {
      failedAttempts: 0,
      lockedUntil: null,
      lastUsedTimestep: newLastUsedTimestep,
      lastVerifiedAt: new Date(),
      ...(updatedRecoveryHashes ? { recoveryCodesHashed: updatedRecoveryHashes } : {}),
    },
  });

  if (auditEvent) {
    await prisma.twoFactorAuditLog.create({
      data: {
        eventType: auditEvent,
        actorUsername: actor.username.toLowerCase(),
        targetUsername: actor.username.toLowerCase(),
        userType: actor.role,
        details: `Remaining recovery codes: ${updatedRecoveryHashes?.length ?? 0}`,
      },
    });
  }

  await setFullSessionCookie({
    employeeId: actor.employeeId,
    username: actor.username,
    employeeName: actor.employeeName,
    role: actor.role,
  });

  return {
    status: "AUTHENTICATED" as const,
    remainingRecoveryCodes: updatedRecoveryHashes?.length,
  };
}

export async function disableOwn2fa(actor: {
  username: string;
  role: "admin" | "employee";
}) {
  await prisma.$transaction([
    prisma.user2fa.updateMany({
      where: { username: actor.username.toLowerCase() },
      data: {
        twoFaEnabled: false,
        setupVerified: false,
        encryptedSecret: null,
        recoveryCodesHashed: [],
        failedAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.twoFactorAuditLog.create({
      data: {
        eventType: "2FA_SELF_DISABLED",
        actorUsername: actor.username.toLowerCase(),
        targetUsername: actor.username.toLowerCase(),
        userType: actor.role,
        details: "User disabled 2FA from security settings.",
      },
    }),
  ]);

  return { message: "Two-factor authentication has been disabled." };
}
