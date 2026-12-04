import crypto from "crypto";
import bcrypt from "bcryptjs";
import { PASSWORD_MIN_LENGTH } from "@/config/constants";

/**
 * Decode a 44-char URL-safe base64 Fernet key into signing (16 bytes) and encryption (16 bytes) keys.
 */
function getFernetKeys(): { signingKey: Buffer; encryptionKey: Buffer } | null {
  const raw = process.env.FERNET_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  try {
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const keyBytes = Buffer.from(padded, "base64");
    if (keyBytes.length !== 32) return null;
    return {
      signingKey: keyBytes.subarray(0, 16),
      encryptionKey: keyBytes.subarray(16, 32),
    };
  } catch {
    return null;
  }
}

function toBase64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64Url(str: string): Buffer {
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

/**
 * Encrypt plaintext using Python cryptography.fernet compatible format:
 * 0x80 || 8-byte BE timestamp || 16-byte IV || AES-128-CBC ciphertext || 32-byte HMAC-SHA256
 */
export function encryptFernet(plaintext: string): string {
  const keys = getFernetKeys();
  if (!keys) return plaintext;

  const version = Buffer.from([0x80]);
  const timestamp = Buffer.alloc(8);
  timestamp.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000)));
  const iv = crypto.randomBytes(16);

  const cipher = crypto.createCipheriv("aes-128-cbc", keys.encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);

  const body = Buffer.concat([version, timestamp, iv, encrypted]);
  const hmac = crypto.createHmac("sha256", keys.signingKey).update(body).digest();
  return toBase64Url(Buffer.concat([body, hmac]));
}

/**
 * Decrypt a Python Fernet token. Gracefully falls back to returning the input string
 * when the value is plaintext or not valid Fernet ciphertext (mirrors Streamlit decrypt_data()).
 */
export function decryptFernet(token: string | null | undefined): string {
  if (!token) return "";
  const keys = getFernetKeys();
  if (!keys) return token;

  try {
    const raw = fromBase64Url(token.trim());
    if (raw.length < 57 || raw[0] !== 0x80) return token;

    const body = raw.subarray(0, raw.length - 32);
    const mac = raw.subarray(raw.length - 32);
    const expectedMac = crypto.createHmac("sha256", keys.signingKey).update(body).digest();

    if (!crypto.timingSafeEqual(mac, expectedMac)) return token;

    const iv = body.subarray(9, 25);
    const ciphertext = body.subarray(25);
    const decipher = crypto.createDecipheriv("aes-128-cbc", keys.encryptionKey, iv);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return token;
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

/**
 * Verify password against bcrypt hash first, then legacy Fernet ciphertext (for progressive migration).
 */
export async function verifyPassword(
  plain: string,
  stored: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (!stored) return { valid: false, needsRehash: false };

  if (stored.startsWith("$2a$") || stored.startsWith("$2b$") || stored.startsWith("$2y$")) {
    const valid = await bcrypt.compare(plain, stored);
    return { valid, needsRehash: false };
  }

  // Legacy Fernet token or plaintext fallback
  const decrypted = decryptFernet(stored);
  const a = Buffer.from(plain, "utf8");
  const b = Buffer.from(decrypted, "utf8");
  if (a.length !== b.length) return { valid: false, needsRehash: false };
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsRehash: valid };
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`);
  }
  if (!/[A-Z]/.test(password)) {
    errors.push("Password must contain at least one uppercase letter.");
  }
  if (!/[a-z]/.test(password)) {
    errors.push("Password must contain at least one lowercase letter.");
  }
  if (!/[0-9]/.test(password)) {
    errors.push("Password must contain at least one digit.");
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push("Password must contain at least one special character.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Generate a 16-character CSPRNG password satisfying the 12-char complexity policy.
 */
export function generateSecurePassword(length = 16): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const specials = "!@#$%^&*-_=+";
  const all = upper + lower + digits + specials;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    specials[crypto.randomInt(specials.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/[-\s]/g, "");
}

export function generateRecoveryCodes(count = 8): string[] {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    let part1 = "";
    let part2 = "";
    for (let j = 0; j < 4; j++) {
      part1 += alphabet[crypto.randomInt(alphabet.length)];
      part2 += alphabet[crypto.randomInt(alphabet.length)];
    }
    codes.push(`${part1}-${part2}`);
  }
  return codes;
}

export function timingSafeBearerCheck(headerValue: string | null, secret: string | undefined): boolean {
  if (!headerValue || !secret) return false;
  const prefix = "Bearer ";
  if (!headerValue.startsWith(prefix)) return false;
  const provided = headerValue.slice(prefix.length).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
