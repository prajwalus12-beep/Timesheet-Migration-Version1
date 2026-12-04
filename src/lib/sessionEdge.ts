import { jwtDecrypt } from "jose";
import { PENDING_2FA_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/config/constants";
import type { SessionPayload } from "@/lib/session";

async function getEdgeSecretKey(): Promise<Uint8Array> {
  const raw = process.env.SESSION_SECRET || "local-dev-insecure-fallback-key";
  const encoded = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return new Uint8Array(digest);
}

export async function unsealEdgeToken(token: string): Promise<SessionPayload | null> {
  try {
    const key = await getEdgeSecretKey();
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
      twoFaMode:
        payload.twoFaMode === "setup" || payload.twoFaMode === "verify" ? payload.twoFaMode : undefined,
    };
  } catch {
    return null;
  }
}

export { SESSION_COOKIE_NAME, PENDING_2FA_COOKIE_NAME };
