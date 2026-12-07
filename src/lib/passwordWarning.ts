export function isWeakPassword(password: string): boolean {
  if (!password) return false;
  return (
    password.length < 12 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  );
}

export const WEAK_PASSWORD_WARNING =
  "Weak password: for better security, consider 12+ characters with uppercase, lowercase, digit, and special character.";
