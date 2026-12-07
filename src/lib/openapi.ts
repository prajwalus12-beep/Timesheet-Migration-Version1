export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "FMP Timesheet Management API",
    version: "1.0.0",
    description:
      "REST API documentation for the FMP Timesheet Management Application (Next.js App Router + Prisma + Supabase PostgreSQL).",
  },
  servers: [
    {
      url: "/",
      description: "Current Host (Local / Vercel)",
    },
  ],
  tags: [
    { name: "Auth", description: "Login, logout, session profile, password rotation & forgot password" },
    { name: "2FA", description: "RFC 6238 TOTP setup, activation, verification & self-disable" },
    { name: "Timesheets", description: "Work entries, multi-day leave, holiday overrides & exports" },
    { name: "Projects", description: "Project V1 master list & employee-project assignments" },
    { name: "Project Updates", description: "Project Update V2 inline tracking, exports & PDF reminders" },
    { name: "Add Projects", description: "Pre-FMP staging portal CRUD, export status & FMP/TS exports" },
    { name: "Employees", description: "Admin employee directory, account lifecycle & 2FA audit logs" },
    { name: "Reports", description: "KPIs, attendance matrix, Excel/JSON/PDF exports & email reports" },
    { name: "Imports", description: "Bulk Excel/CSV imports, conflict validation & sample templates" },
    { name: "Settings", description: "Weekly lockout, permissions, reminder & report schedules" },
    { name: "Holidays", description: "Company holiday CRUD & employee exclusions" },
    { name: "Cron", description: "Scheduled & manual fallback jobs (reports, reminders, cleanup)" },
    { name: "Help", description: "Role-filtered help documentation" },
  ],
  components: {
    securitySchemes: {
      SessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "fmp_ts_session",
        description: "Encrypted HttpOnly JWE session cookie issued after login/2FA.",
      },
      CronBearer: {
        type: "http",
        scheme: "bearer",
        description: "Bearer CRON_SECRET token for automated cron invocations.",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string", example: "Validation failed." },
              details: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    field: { type: "string" },
                    issue: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  paths: {
    "/api/auth/users": {
      get: {
        tags: ["Auth"],
        summary: "List login usernames",
        description: "Public endpoint returning usernames and display names for the login dropdown.",
        responses: { "200": { description: "List of users" } },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Sign in with username & password",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["username", "password"],
                properties: {
                  username: { type: "string", example: "admin" },
                  password: { type: "string", example: "QaTestPass!123" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "AUTHENTICATED or 2FA_REQUIRED" },
          "401": { description: "Invalid credentials" },
          "423": { description: "Account locked after 5 failed attempts" },
        },
      },
    },
    "/api/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Sign out and clear session cookies",
        responses: { "200": { description: "Signed out" } },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current authenticated user profile",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "User profile & permissions" }, "401": { description: "Unauthorized" } },
      },
    },
    "/api/auth/change-password": {
      post: {
        tags: ["Auth"],
        summary: "Change password for logged-in user",
        security: [{ SessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["currentPassword", "newPassword", "confirmPassword"],
                properties: {
                  currentPassword: { type: "string" },
                  newPassword: { type: "string" },
                  confirmPassword: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Password updated" }, "400": { description: "Validation error" } },
      },
    },
    "/api/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Send temporary password to registered email",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email"],
                properties: { email: { type: "string", format: "email" } },
              },
            },
          },
        },
        responses: { "200": { description: "Email sent (if registered)" } },
      },
      patch: {
        tags: ["Auth"],
        summary: "Change password using emailed temporary password",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "tempPassword", "newPassword", "confirmPassword"],
                properties: {
                  email: { type: "string", format: "email" },
                  tempPassword: { type: "string" },
                  newPassword: { type: "string" },
                  confirmPassword: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Password changed" }, "401": { description: "Invalid temporary password" } },
      },
    },
    "/api/auth/2fa/setup": {
      post: {
        tags: ["2FA"],
        summary: "Generate TOTP secret, QR code & 8 recovery codes",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "QR Data URL, Base32 secret & recovery codes" } },
      },
    },
    "/api/auth/2fa/activate": {
      post: {
        tags: ["2FA"],
        summary: "Verify initial 6-digit TOTP and enable 2FA",
        security: [{ SessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object", required: ["code"], properties: { code: { type: "string" } } },
            },
          },
        },
        responses: { "200": { description: "2FA activated" } },
      },
    },
    "/api/auth/2fa/verify": {
      post: {
        tags: ["2FA"],
        summary: "Verify 6-digit TOTP or XXXX-XXXX recovery code",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object", required: ["code"], properties: { code: { type: "string" } } },
            },
          },
        },
        responses: { "200": { description: "AUTHENTICATED" }, "423": { description: "2FA locked" } },
      },
    },
    "/api/auth/2fa/disable": {
      post: {
        tags: ["2FA"],
        summary: "Disable 2FA for current user",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "2FA disabled" } },
      },
    },
    "/api/timesheets": {
      get: {
        tags: ["Timesheets"],
        summary: "List timesheet entries & synthesized active holidays",
        security: [{ SessionCookie: [] }],
        parameters: [
          { name: "preset", in: "query", schema: { type: "string", enum: ["this_week", "last_week", "current_cycle", "previous_cycle", "custom"] } },
          { name: "startDate", in: "query", schema: { type: "string", format: "date" } },
          { name: "endDate", in: "query", schema: { type: "string", format: "date" } },
          { name: "empId", in: "query", schema: { type: "string" } },
          { name: "projectCode", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Timesheet entries & resolved date range" } },
      },
      post: {
        tags: ["Timesheets"],
        summary: "Create a work timesheet entry",
        security: [{ SessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["projectCode", "date", "hours", "phase", "comment"],
                properties: {
                  projectCode: { type: "string", example: "9001" },
                  date: { type: "string", format: "date", example: "2026-12-07" },
                  hours: { type: "number", example: 8 },
                  phase: { type: "string", example: "3" },
                  comment: { type: "string", maxLength: 400 },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Entry created" }, "409": { description: "Leave or Holiday conflict" } },
      },
    },
    "/api/timesheets/{id}": {
      patch: {
        tags: ["Timesheets"],
        summary: "Update a timesheet entry (Admin or current-week employee)",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated" }, "403": { description: "Week or 4-week cycle locked" } },
      },
      delete: {
        tags: ["Timesheets"],
        summary: "Delete entry or override holiday",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Deleted or holiday excluded" } },
      },
    },
    "/api/timesheets/{id}/duplicate": {
      post: {
        tags: ["Timesheets"],
        summary: "Duplicate an existing timesheet entry",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Duplicated" } },
      },
    },
    "/api/timesheets/leave": {
      post: {
        tags: ["Timesheets"],
        summary: "Log single or multi-day leave (8.0h/day)",
        security: [{ SessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["leaveTypeCode", "startDate", "endDate"],
                properties: {
                  leaveTypeCode: { type: "string", enum: ["LEAVE-CL", "LEAVE-SL", "LEAVE-PL", "LEAVE-UL", "HOLIDAY"] },
                  startDate: { type: "string", format: "date" },
                  endDate: { type: "string", format: "date" },
                  comment: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Leave range created" } },
      },
    },
    "/api/timesheets/export": {
      get: {
        tags: ["Timesheets"],
        summary: "Export clean billable timesheets as .xlsx",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Excel workbook binary" } },
      },
    },
    "/api/timesheets/reminders": {
      post: {
        tags: ["Timesheets"],
        summary: "Admin: Send missing-timesheet reminder emails",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Reminder dispatch summary" } },
      },
    },
    "/api/projects": {
      get: {
        tags: ["Projects"],
        summary: "List Project V1 master directory",
        security: [{ SessionCookie: [] }],
        parameters: [
          { name: "statusFilter", in: "query", schema: { type: "string" } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Decrypted project list" } },
      },
    },
    "/api/project-assignments": {
      get: {
        tags: ["Projects"],
        summary: "List employee-project assignments",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Assignments list" } },
      },
      post: {
        tags: ["Projects"],
        summary: "Admin: Assign employee to project",
        security: [{ SessionCookie: [] }],
        responses: { "201": { description: "Assigned" } },
      },
      delete: {
        tags: ["Projects"],
        summary: "Admin: Revoke employee-project assignment",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Revoked" } },
      },
    },
    "/api/project-updates": {
      get: {
        tags: ["Project Updates"],
        summary: "List Project Update V2 rows & readOnly lock state",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Project reports & lock state" } },
      },
      patch: {
        tags: ["Project Updates"],
        summary: "Batch save Project Update V2 edits & set *_updated flags",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Saved edits" }, "403": { description: "Locked or no permission" } },
      },
    },
    "/api/project-updates/export": {
      get: {
        tags: ["Project Updates"],
        summary: "Export Project Update V2 .xlsx (all or updated with yellow highlights)",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "scope", in: "query", schema: { type: "string", enum: ["all", "updated"] } }],
        responses: { "200": { description: "Excel workbook" } },
      },
    },
    "/api/project-updates/reminders": {
      post: {
        tags: ["Project Updates"],
        summary: "Admin: Email PDF validation reminders to Lead Engineers",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Reminder counts" } },
      },
    },
    "/api/add-projects": {
      get: {
        tags: ["Add Projects"],
        summary: "List staged add_project rows",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "exportFilter", in: "query", schema: { type: "string", enum: ["all", "exported", "non-exported"] } }],
        responses: { "200": { description: "Staged projects" } },
      },
    },
    "/api/add-projects/batch-save": {
      post: {
        tags: ["Add Projects"],
        summary: "Create/update staged projects in batch",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Batch saved" }, "409": { description: "Duplicate project_code" } },
      },
    },
    "/api/add-projects/bulk-delete": {
      post: {
        tags: ["Add Projects"],
        summary: "Bulk delete staged project IDs",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Deleted count" } },
      },
    },
    "/api/add-projects/export-status": {
      patch: {
        tags: ["Add Projects"],
        summary: "Admin: Mark staged projects as Exported or Non-Exported",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Status updated" } },
      },
    },
    "/api/add-projects/export": {
      get: {
        tags: ["Add Projects"],
        summary: "Export staged projects in FMP or TS Excel format",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "format", in: "query", schema: { type: "string", enum: ["fmp", "ts"] } }],
        responses: { "200": { description: "Excel workbook" } },
      },
    },
    "/api/employees": {
      get: {
        tags: ["Employees"],
        summary: "List employees (full directory for Admin; dropdown list for Employee)",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Employee list" } },
      },
      post: {
        tags: ["Employees"],
        summary: "Admin: Create employee & user account",
        security: [{ SessionCookie: [] }],
        responses: { "201": { description: "Employee created" } },
      },
    },
    "/api/employees/{employeeId}": {
      get: {
        tags: ["Employees"],
        summary: "Admin: Get single employee details",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "employeeId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Employee details" } },
      },
      patch: {
        tags: ["Employees"],
        summary: "Admin: Update employee or reset password",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "employeeId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated" } },
      },
    },
    "/api/employees/{employeeId}/2fa": {
      patch: {
        tags: ["Employees"],
        summary: "Admin: Enable or disable 2FA for an employee",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "employeeId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "2FA state updated" } },
      },
    },
    "/api/employees/2fa/audit-logs": {
      get: {
        tags: ["Employees"],
        summary: "Admin: View recent 2FA audit logs",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Audit log list" } },
      },
    },
    "/api/reports/summary": {
      get: {
        tags: ["Reports"],
        summary: "Admin: Compute KPIs, chart datasets & attendance matrix",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Report summary" } },
      },
    },
    "/api/reports/export": {
      get: {
        tags: ["Reports"],
        summary: "Admin: Download Summary .xlsx, Phase .xlsx, Incomplete .json, Pie PDF, or Bar PDF",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "type", in: "query", schema: { type: "string", enum: ["summary-xlsx", "phase-xlsx", "incomplete-json", "pie-pdf", "bar-pdf"] } }],
        responses: { "200": { description: "Report file download" } },
      },
    },
    "/api/reports/email": {
      post: {
        tags: ["Reports"],
        summary: "Admin: Email weekly report with Bar Chart PDF attachment",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Email sent" } },
      },
    },
    "/api/imports/employees": {
      post: {
        tags: ["Imports"],
        summary: "Admin: Bulk import employees (.xlsx / .csv)",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Import summary" } },
      },
    },
    "/api/imports/assignments": {
      post: {
        tags: ["Imports"],
        summary: "Admin: Bulk import project_employee assignments",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Import summary" } },
      },
    },
    "/api/imports/holidays": {
      post: {
        tags: ["Imports"],
        summary: "Admin: Bulk import holidays & synthesize holiday timesheet rows",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Import summary" } },
      },
    },
    "/api/imports/projects/validate": {
      post: {
        tags: ["Imports"],
        summary: "Admin: Validate project sheet columns & detect UI update conflicts",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Validation & conflict diff preview" } },
      },
    },
    "/api/imports/projects/commit": {
      post: {
        tags: ["Imports"],
        summary: "Admin: Commit unified import into project & project_reports",
        security: [{ SessionCookie: [] }],
        responses: { "200": { description: "Synced project count" } },
      },
    },
    "/api/imports/samples/{type}": {
      get: {
        tags: ["Imports"],
        summary: "Admin: Download sample Excel import template",
        security: [{ SessionCookie: [] }],
        parameters: [{ name: "type", in: "path", required: true, schema: { type: "string", enum: ["employees", "projects", "assignments", "holidays"] } }],
        responses: { "200": { description: "Sample .xlsx file" } },
      },
    },
    "/api/settings/lockout": {
      get: { tags: ["Settings"], summary: "Get 7-day weekly lockout schedule", security: [{ SessionCookie: [] }], responses: { "200": { description: "Lockout schedule" } } },
      put: { tags: ["Settings"], summary: "Admin: Save weekly lockout schedule", security: [{ SessionCookie: [] }], responses: { "200": { description: "Saved" } } },
    },
    "/api/settings/permissions": {
      patch: { tags: ["Settings"], summary: "Admin: Update employee projectUpdateAccess / allowAddProject", security: [{ SessionCookie: [] }], responses: { "200": { description: "Updated" } } },
    },
    "/api/settings/reminders": {
      get: { tags: ["Settings"], summary: "Admin: Get reminder cron settings", security: [{ SessionCookie: [] }], responses: { "200": { description: "Reminder settings" } } },
      put: { tags: ["Settings"], summary: "Admin: Save reminder cron settings", security: [{ SessionCookie: [] }], responses: { "200": { description: "Saved" } } },
    },
    "/api/settings/reports": {
      get: { tags: ["Settings"], summary: "Admin: Get automatic report email settings", security: [{ SessionCookie: [] }], responses: { "200": { description: "Report settings" } } },
      put: { tags: ["Settings"], summary: "Admin: Save automatic report email settings", security: [{ SessionCookie: [] }], responses: { "200": { description: "Saved" } } },
    },
    "/api/settings/reports/test-email": {
      post: { tags: ["Settings"], summary: "Admin: Send test email to first configured recipient", security: [{ SessionCookie: [] }], responses: { "200": { description: "Test email sent" } } },
    },
    "/api/holidays": {
      get: { tags: ["Holidays"], summary: "List active holidays", security: [{ SessionCookie: [] }], responses: { "200": { description: "Holiday list" } } },
      post: { tags: ["Holidays"], summary: "Admin: Create holiday & physical holiday timesheet rows", security: [{ SessionCookie: [] }], responses: { "201": { description: "Created" } } },
    },
    "/api/holidays/{id}": {
      patch: { tags: ["Holidays"], summary: "Admin: Update holiday", security: [{ SessionCookie: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }], responses: { "200": { description: "Updated" } } },
      delete: { tags: ["Holidays"], summary: "Admin: Soft-delete holiday & remove rows", security: [{ SessionCookie: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }], responses: { "200": { description: "Deleted" } } },
    },
    "/api/holidays/{id}/exclude": {
      post: { tags: ["Holidays"], summary: "Exclude holiday for employee so work can be logged", security: [{ SessionCookie: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }], responses: { "200": { description: "Excluded" } } },
    },
    "/api/cron/run": {
      get: {
        tags: ["Cron"],
        summary: "Run scheduled cron jobs (Vercel Cron GET)",
        security: [{ CronBearer: [] }, { SessionCookie: [] }],
        parameters: [
          { name: "job", in: "query", schema: { type: "string", enum: ["all", "weekly-report", "reminders", "cleanup"] } },
          { name: "force", in: "query", schema: { type: "boolean" } },
        ],
        responses: { "200": { description: "Execution summary" }, "401": { description: "Unauthorized" } },
      },
      post: {
        tags: ["Cron"],
        summary: "Run scheduled or manual fallback cron jobs (POST)",
        security: [{ CronBearer: [] }, { SessionCookie: [] }],
        parameters: [
          { name: "job", in: "query", schema: { type: "string", enum: ["all", "weekly-report", "reminders", "cleanup"] } },
          { name: "force", in: "query", schema: { type: "boolean" } },
        ],
        responses: { "200": { description: "Execution summary" }, "401": { description: "Unauthorized" } },
      },
    },
    "/api/cron/history": {
      get: { tags: ["Cron"], summary: "Admin: View recent report email & reminder execution logs", security: [{ SessionCookie: [] }], responses: { "200": { description: "History logs" } } },
    },
    "/api/help": {
      get: { tags: ["Help"], summary: "Get role-filtered Markdown help documents", security: [{ SessionCookie: [] }], responses: { "200": { description: "Help docs" } } },
    },
  },
} as const;
