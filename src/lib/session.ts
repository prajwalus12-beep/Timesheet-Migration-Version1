import crypto from "crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { cookies } from "next/headers";
import {
  PENDING_2FA_COOKIE_NAME,
  PENDING_2FA_TTL_SECONDS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
} from "@/config/constants";

export interface SessionPayload {
  employeeId: string;
  username: string;
  employeeName: string;
  role: "admin" | "employee";
  twoFaVerified: boolean;
  twoFaMode?: "setup" | "verify";
}

function getSecretKey(): Uint8Array {
  const raw = process.env.SESSION_SECRET;
  if (!raw || raw.length < 16) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET environment variable must be set (min 32 chars).");
    }
    // Local dev fallback only when .env.local isn't configured yet
    return crypto.createHash("sha256").update("local-dev-insecure-fallback-key").digest();
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export async function sealToken(payload: SessionPayload, ttlSeconds: number): Promise<string> {
  const key = getSecretKey();
  return new EncryptJWT({ ...payload })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .encrypt(key);
}

export async function unsealToken(token: string): Promise<SessionPayload | null> {
  try {
    const key = getSecretKey();
    const { payload } = await jwtDecrypt(token, key);
    if (
      typeof payload.employeeId !== "string" ||
      typeof payload.username !== "string" ||
      (payload.role !== "admin" && payload.role !== "employee")
    ) {
      return null;
    }
    return {
      employeeId: payload.employeeId,
      username: payload.username,
      employeeName: String(payload.employeeName || payload.username),
      role: payload.role,
      twoFaVerified: Boolean(payload.twoFaVerified),
      twoFaMode: payload.twoFaMode === "setup" || payload.twoFaMode === "verify" ? payload.twoFaMode : undefined,
    };
  } catch {
    return null;
  }
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function setFullSessionCookie(payload: Omit<SessionPayload, "twoFaVerified" | "twoFaMode">) {
  const token = await sealToken({ ...payload, twoFaVerified: true }, SESSION_TTL_SECONDS);
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, cookieOptions(SESSION_TTL_SECONDS));
  store.delete(PENDING_2FA_COOKIE_NAME);
}

export async function setPending2faCookie(
  payload: Omit<SessionPayload, "twoFaVerified"> & { twoFaMode: "setup" | "verify" }
) {
  const token = await sealToken({ ...payload, twoFaVerified: false }, PENDING_2FA_TTL_SECONDS);
  const store = await cookies();
  store.set(PENDING_2FA_COOKIE_NAME, token, cookieOptions(PENDING_2FA_TTL_SECONDS));
  store.delete(SESSION_COOKIE_NAME);
}

export async function clearAuthCookies() {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  store.delete(PENDING_2FA_COOKIE_NAME);
}

export async function readFullSessionFromCookies(): Promise<SessionPayload | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const parsed = await unsealToken(raw);
  if (!parsed || !parsed.twoFaVerified) return null;
  return parsed;
}

export async function readPending2faFromCookies(): Promise<SessionPayload | null> {
  const store = await cookies();
  const raw = store.get(PENDING_2FA_COOKIE_NAME)?.value;
  if (!raw) return null;
  return unsealToken(raw);
}
