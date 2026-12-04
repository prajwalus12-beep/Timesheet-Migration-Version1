import crypto from "crypto";
import { describe, expect, it, beforeAll } from "vitest";
import {
  calculateReportDateRange,
  getCurrentCycleDates,
  getWeekBounds,
} from "@/lib/dates";
import {
  booleanToDbCheckbox,
  calculateEstimatedDays,
  dbCheckboxToBoolean,
  normalizePriority,
  roundActualDaysHalfUp,
  validateProjectReportRow,
} from "@/lib/projectValidation";
import {
  decryptFernet,
  encryptFernet,
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/crypto";
import { buildPieDistribution, convertHoursToDays, segmentBarDays } from "@/lib/reportMetrics";
import { sanitizeSpreadsheetCell } from "@/integrations/excelExport";

beforeAll(() => {
  process.env.FERNET_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64url");
});

describe("Date & 4-Week Billing Cycle Math", () => {
  it("computes Mon-Sun week bounds accurately", () => {
    expect(getWeekBounds("2026-12-03")).toEqual({
      monday: "2026-11-30",
      sunday: "2026-12-06",
    });
    expect(getWeekBounds("2026-12-06")).toEqual({
      monday: "2026-11-30",
      sunday: "2026-12-06",
    });
  });

  it("anchors 4-week billing cycle to first Monday of year (28-day span)", () => {
    // 2026-01-05 is the first Monday of 2026
    const cycle1 = getCurrentCycleDates("2026-01-07");
    expect(cycle1).toEqual({ startDate: "2026-01-05", endDate: "2026-02-01" });

    // Date before first Monday of 2026 anchors to 2025's first Monday (2025-01-06)
    const earlyJan = getCurrentCycleDates("2026-01-02");
    expect(earlyJan.startDate <= "2026-01-02").toBe(true);
    expect(earlyJan.endDate >= "2026-01-02").toBe(true);
  });

  it("handles custom range ordering safely", () => {
    expect(calculateReportDateRange("custom", "2026-12-10", "2026-12-01")).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-10",
    });
  });
});

describe("Project Update Validation & Encodings", () => {
  it("preserves NULL/0=checked and 1=unchecked checkbox encoding", () => {
    expect(dbCheckboxToBoolean(null)).toBe(true);
    expect(dbCheckboxToBoolean(0)).toBe(true);
    expect(dbCheckboxToBoolean(1)).toBe(false);
    expect(booleanToDbCheckbox(true)).toBe(null);
    expect(booleanToDbCheckbox(false)).toBe(1);
  });

  it("normalizes priority strings without dropping decimals", () => {
    expect(normalizePriority("1.0")).toBe("1");
    expect(normalizePriority("1.1")).toBe("1.1");
    expect(normalizePriority(2)).toBe("2");
  });

  it("rounds actual days half-up and computes estimated days", () => {
    expect(roundActualDaysHalfUp(4.5)).toBe(5);
    expect(roundActualDaysHalfUp(4.49)).toBe(4);
    expect(calculateEstimatedDays("2026-12-01", "2026-12-11")).toBe(10);
  });

  it("rejects Not started projects with actualDays > 1 and invalid URLs", () => {
    const issues = validateProjectReportRow({
      projectCode: "9001",
      projectName: "Test",
      leadEngineer: "Alice",
      status: "Not started",
      startDate: "2026-12-10",
      endDate: "2026-12-05",
      trelloLink: "javascript:alert(1)",
      actualDays: 2,
      checkboxBc: true,
      checkboxTrello: true,
      checkboxWa: true,
      checkboxWs: true,
    });
    expect(issues.some((i) => i.field === "endDate")).toBe(true);
    expect(issues.some((i) => i.field === "trelloLink")).toBe(true);
    expect(issues.some((i) => i.field === "status")).toBe(true);
  });
});

describe("Crypto, Fernet Parity, Password Policy & Spreadsheet Sanitization", () => {
  it("roundtrips Fernet encryption and falls back gracefully on plaintext", () => {
    const token = encryptFernet("QA Customer Portal");
    expect(token.startsWith("gAAAAA")).toBe(true);
    expect(decryptFernet(token)).toBe("QA Customer Portal");
    expect(decryptFernet("Plaintext Project")).toBe("Plaintext Project");
  });

  it("enforces 12-char password complexity and progressive bcrypt rehash", async () => {
    expect(validatePasswordStrength("Short1!").valid).toBe(false);
    expect(validatePasswordStrength("ValidPass!1234").valid).toBe(true);

    const legacyFernet = encryptFernet("LegacyPass!123");
    const legacyCheck = await verifyPassword("LegacyPass!123", legacyFernet);
    expect(legacyCheck).toEqual({ valid: true, needsRehash: true });

    const bcryptHash = await hashPassword("ModernPass!123");
    const modernCheck = await verifyPassword("ModernPass!123", bcryptHash);
    expect(modernCheck).toEqual({ valid: true, needsRehash: false });
  });

  it("neutralizes spreadsheet formula injection", () => {
    expect(sanitizeSpreadsheetCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeSpreadsheetCell("+1234")).toBe("'+1234");
    expect(sanitizeSpreadsheetCell("Normal comment")).toBe("Normal comment");
  });
});

describe("Report Metrics & Bar Segmentation", () => {
  it("converts hours to 8h working days and segments >15d bars", () => {
    expect(convertHoursToDays(20)).toBe(2.5);
    const segments = segmentBarDays([
      { projectCode: "9001", projectName: "Portal", status: "In progress", totalDays: 32 },
    ]);
    expect(segments.map((s) => s.segmentDays)).toEqual([15, 15, 2]);

    const pie = buildPieDistribution([
      { projectCode: "9001", projectName: "Portal", totalDays: 10 },
      { projectCode: "9002", projectName: "API", totalDays: 10 },
    ]);
    expect(pie[0].percentage).toBe(50);
    expect(pie[0].showLabel).toBe(true);
  });
});
