import { z } from "zod";
import {
  EMPLOYEE_TYPES,
  MAX_COMMENT_LENGTH,
  MAX_HOURS_PER_ENTRY,
  PROJECT_STATUSES,
  WEEKDAY_KEYS,
} from "@/config/constants";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const optionalHttpUrl = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const u = new URL(val);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "URL must start with http:// or https://" }
  );

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required."),
  password: z.string().min(1, "Password is required."),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: z.string().min(1, "New password is required."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "New password and confirmation do not match.",
    path: ["confirmPassword"],
  });

export const twoFaVerifySchema = z.object({
  code: z.string().trim().min(6, "Verification code is required.").max(16),
});

export const createEmployeeSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee ID is required.").max(50),
  employeeName: z.string().trim().min(1, "Employee name is required.").max(255),
  email: z.string().trim().email("Valid email address is required.").max(255),
  slackId: z.string().trim().max(100).optional().nullable(),
  empType: z.enum(EMPLOYEE_TYPES).default("Full-Time Employee"),
  status: z.number().int().min(0).max(1).default(1),
  password: z.string().optional(),
});

export const updateEmployeeSchema = z.object({
  employeeName: z.string().trim().min(1).max(255).optional(),
  email: z.string().trim().email().max(255).optional().nullable(),
  slackId: z.string().trim().max(100).optional().nullable(),
  empType: z.enum(EMPLOYEE_TYPES).optional(),
  status: z.number().int().min(0).max(1).optional(),
  resetPassword: z.string().min(1).optional(),
});

export const adminSet2faSchema = z.object({
  enabled: z.boolean(),
});

export const createTimesheetSchema = z
  .object({
    projectCode: z.string().trim().min(1, "Project is required.").max(50),
    date: z.string().regex(dateRegex, "Date must be YYYY-MM-DD.").optional(),
    dates: z.array(z.string().regex(dateRegex, "Each date must be YYYY-MM-DD.")).optional(),
    hours: z
      .number()
      .gt(0, "Hours must be greater than 0.")
      .lte(MAX_HOURS_PER_ENTRY, `Hours cannot exceed ${MAX_HOURS_PER_ENTRY}.`),
    phase: z.string().trim().min(1, "Phase is required.").max(20),
    comment: z
      .string()
      .trim()
      .min(1, "Comment is required. Please provide details before submitting.")
      .max(MAX_COMMENT_LENGTH, `Comment cannot exceed ${MAX_COMMENT_LENGTH} characters.`),
  })
  .refine((d) => Boolean(d.date) || (Array.isArray(d.dates) && d.dates.length > 0), {
    message: "At least one date is required.",
    path: ["date"],
  });

export const updateTimesheetSchema = z.object({
  projectCode: z.string().trim().min(1).max(50).optional(),
  date: z.string().regex(dateRegex, "Date must be YYYY-MM-DD.").optional(),
  dates: z.array(z.string().regex(dateRegex, "Each date must be YYYY-MM-DD.")).optional(),
  hours: z.number().gt(0).lte(MAX_HOURS_PER_ENTRY).optional(),
  phase: z.string().trim().min(1).max(20).optional(),
  comment: z.string().trim().min(1).max(MAX_COMMENT_LENGTH).optional(),
});

export const createLeaveSchema = z
  .object({
    leaveTypeCode: z.enum(["LEAVE-CL", "LEAVE-SL", "LEAVE-PL", "LEAVE-UL", "HOLIDAY"]),
    startDate: z.string().regex(dateRegex, "Start date must be YYYY-MM-DD."),
    endDate: z.string().regex(dateRegex, "End date must be YYYY-MM-DD."),
    comment: z.string().trim().max(MAX_COMMENT_LENGTH).optional(),
  })
  .refine((d) => d.startDate <= d.endDate, {
    message: "End date must be on or after start date.",
    path: ["endDate"],
  });

export const projectUpdateEditItemSchema = z.object({
  id: z.number().int().positive(),
  projectCode: z.string().trim().min(1).max(50).optional(),
  projectName: z.string().trim().min(1).max(255).optional(),
  leadEngineer: z.string().trim().min(1).max(255).optional(),
  priority: z.string().trim().max(50).optional(),
  startDate: z.string().regex(dateRegex).nullable().optional(),
  endDate: z.string().regex(dateRegex).nullable().optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  phase: z.string().trim().min(1).max(100).optional(),
  trelloLink: optionalHttpUrl,
  prototypeLink: optionalHttpUrl,
  slackLink: optionalHttpUrl,
  checkboxBc: z.boolean().optional(),
  checkboxTrello: z.boolean().optional(),
  checkboxWa: z.boolean().optional(),
  checkboxWs: z.boolean().optional(),
  estimatedDays: z.number().int().min(0).nullable().optional(),
  actualDays: z.number().min(0).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
});

export const projectUpdateBatchSchema = z.object({
  edits: z.array(projectUpdateEditItemSchema).min(1, "No edits provided."),
});

export const addProjectRowSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  _isNew: z.boolean().optional(),
  projectCode: z.string().trim().max(50).nullable().optional(),
  projectName: z.string().trim().min(1, "Project name is required.").max(255),
  priority: z.string().trim().max(50).nullable().optional(),
  status: z.string().trim().max(50).default("Not started"),
  leadEngineer: z.string().trim().max(255).nullable().optional(),
  phase: z.string().trim().max(100).nullable().optional(),
  trelloLink: optionalHttpUrl,
  prototypeLink: optionalHttpUrl,
  slackLink: optionalHttpUrl,
  estimatedDays: z.number().int().min(0).nullable().optional(),
  actualDays: z.number().min(0).nullable().optional(),
  startDate: z.string().regex(dateRegex).nullable().optional(),
  endDate: z.string().regex(dateRegex).nullable().optional(),
  checkboxBc: z.boolean().default(true),
  checkboxTrello: z.boolean().default(true),
  checkboxWa: z.boolean().default(true),
  checkboxWs: z.boolean().default(true),
  notes: z.string().max(4000).nullable().optional(),
});

export const addProjectBatchSaveSchema = z.object({
  rows: z.array(addProjectRowSchema).min(1),
});

export const addProjectIdsSchema = z.object({
  ids: z.array(z.union([z.number(), z.string()])).min(1),
});

export const addProjectExportStatusSchema = z.object({
  ids: z.array(z.union([z.number(), z.string()])).min(1),
  exported: z.boolean(),
});

export const holidaySchema = z.object({
  holidayDate: z.string().regex(dateRegex, "Holiday date must be YYYY-MM-DD."),
  holidayName: z.string().trim().min(1, "Holiday name is required.").max(255),
  isActive: z.boolean().optional().default(true),
});

export const lockoutScheduleSchema = z.object(
  Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, z.boolean()])) as Record<
    (typeof WEEKDAY_KEYS)[number],
    z.ZodBoolean
  >
);

export const employeePermissionSchema = z.object({
  employeeId: z.string().trim().min(1),
  projectUpdateAccess: z.boolean().optional(),
  allowAddProject: z.boolean().optional(),
});

export const reminderSettingsSchema = z.object({
  enabled: z.boolean(),
  days: z.string().trim().min(1),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Time must be HH:MM"),
});

export const reportSettingsSchema = z.object({
  enabled: z.boolean(),
  recipients: z.array(z.string().email()),
  day: z.string().trim().min(1),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Time must be HH:MM"),
  timezone: z.string().trim().min(1),
  dateRangeFilter: z.enum([
    "this_week",
    "last_week",
    "current_cycle",
    "previous_cycle",
    "custom",
  ]),
  customStartDate: z.string().regex(dateRegex).nullable().optional(),
  customEndDate: z.string().regex(dateRegex).nullable().optional(),
});
