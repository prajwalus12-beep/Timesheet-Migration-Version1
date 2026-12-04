# FMP Timesheet Application — Simple Architecture & Technical Guide

This document explains in plain terms how the **frontend**, **backend API**, **security (OWASP)**, **performance optimizations**, and **cron / manual triggers** work in this Next.js project, along with the exact file location for every page and API endpoint.

---

## 1. How Frontend and Backend Work Together

Instead of separate Python and React iframe servers, everything runs in one **Next.js App Router** codebase:

```text
User Browser (React Pages in src/app/)
   │  Sends HTTP request + HttpOnly JWE Session Cookie
   ▼
src/middleware.ts
   │  Checks session cookie, 2FA completion, and Origin header (CSRF guard)
   ▼
src/app/api/**/route.ts  (Backend REST API)
   │  1. Checks RBAC permissions (src/lib/rbac.ts)
   │  2. Validates JSON/FormData input with Zod (src/validations/schemas.ts)
   │  3. Calls business logic (src/services/*.service.ts)
   ▼
src/services/*.service.ts  (Business Rules)
   │  Runs validations, date/cycle math, Fernet/bcrypt crypto, Excel/PDF/Email helpers
   ▼
Prisma ORM (src/lib/prisma.ts -> prisma/schema.prisma)
   │  Parameterized queries & $transaction over PgBouncer
   ▼
Supabase PostgreSQL Database
```

- **Frontend (`"use client"` pages + Server Layout)** never talks to PostgreSQL directly. It calls `/api/...` endpoints using `fetch()`.
- **Backend (`src/app/api/**/route.ts`)** handles HTTP requests, checks user role/status on the server, validates inputs, runs database queries via Prisma, and returns JSON or downloadable `.xlsx` / `.pdf` / `.json` files.

---

## 2. Frontend Pages — Exact Locations

### Layout & Shell
| Component / Layout | File Path | Purpose |
|---|---|---|
| Root HTML Layout | `src/app/layout.tsx` | Loads global Tailwind CSS & metadata |
| Root Redirect | `src/app/page.tsx` | Redirects logged-in users to `/timesheets`, others to `/login` |
| Protected Dashboard Layout | `src/app/(dashboard)/layout.tsx` | Server-side auth check (`requireAuth()`); passes user info to shell |
| Sidebar, Mobile Drawer & Help Banner | `src/components/layout/DashboardShell.tsx` | Responsive navigation, password change modal, logout button, Help banner |

### Authentication Pages (`src/app/(auth)/`)
| URL Route | File Path | What It Does |
|---|---|---|
| `/login` | `src/app/(auth)/login/page.tsx` | Username dropdown + password login form with lockout messages |
| `/2fa/setup` | `src/app/(auth)/2fa/setup/page.tsx` | Displays QR code, Base32 key, 8 recovery codes, and 6-digit activation |
| `/2fa/verify` | `src/app/(auth)/2fa/verify/page.tsx` | 6-digit TOTP verification or `XXXX-XXXX` recovery code login step |

### Dashboard Pages (`src/app/(dashboard)/`)
| URL Route | File Path | Who Can Use It | What It Does |
|---|---|---|---|
| `/timesheets` | `src/app/(dashboard)/timesheets/page.tsx` | All (Add/Leave for active employees; Reminders for Admin) | Log work/leave, edit/duplicate/delete, holiday override, filter/sort/paginate, export `.xlsx`, Admin missing-timesheet reminders |
| `/projects` | `src/app/(dashboard)/projects/page.tsx` | All | Project V1 read-only master directory with search & status filter |
| `/project-updates` | `src/app/(dashboard)/project-updates/page.tsx` | All read; Edit if Admin or permitted employee on unlocked day | Inline Project Update V2 grid, yellow `*_updated` highlights, validation, FMP `.xlsx` export, Admin PDF reminder emails |
| `/add-project` | `src/app/(dashboard)/add-project/page.tsx` | Admin or `allow_add_project=true` | Staging workspace to add/edit/delete pre-FMP projects, mark Exported/Non-Exported, export FMP/TS `.xlsx` |
| `/employees` | `src/app/(dashboard)/employees/page.tsx` | Admin only | 4-tab console: Directory (no passwords shown), Add Employee (one-time password), Edit Employee (with inactive lock & password reset), 2FA Controls & Audit Logs |
| `/reports` | `src/app/(dashboard)/reports/page.tsx` | Admin only | KPI cards, Donut Pie chart, 15-day segmented Bar chart, Attendance table, Excel/JSON/PDF exports, Send Email Report |
| `/import` | `src/app/(dashboard)/import/page.tsx` | Admin only | Bulk upload `.xlsx`/`.csv` for Employees, Unified Projects & Updates (with Conflict Preview), Assignments, Holidays + sample templates |
| `/settings` | `src/app/(dashboard)/settings/page.tsx` | Admin only | 5 tabs: Weekly Lockout days, Employee Permissions, Reminder Cron (+ manual fallback), Automatic Report Email (+ test & manual fallback), Holidays CRUD |
| `/security-2fa` | `src/app/(dashboard)/security-2fa/page.tsx` | All | Self-service enable or disable TOTP 2FA |
| `/help` | `src/app/(dashboard)/help/page.tsx` | All (role-filtered) | Searchable Markdown Help Center reading `content/help-documentation/` |

---

## 3. Backend APIs & Services — Exact Locations

### API Route Handlers (`src/app/api/`)

| Feature Area | HTTP Methods & URL | File Location (`src/app/api/...`) |
|---|---|---|
| **Auth** | `GET /api/auth/users` | `auth/users/route.ts` |
| | `POST /api/auth/login` | `auth/login/route.ts` |
| | `POST /api/auth/logout` | `auth/logout/route.ts` |
| | `GET /api/auth/me` | `auth/me/route.ts` |
| | `POST /api/auth/change-password` | `auth/change-password/route.ts` |
| **2FA** | `POST /api/auth/2fa/setup` | `auth/2fa/setup/route.ts` |
| | `POST /api/auth/2fa/activate` | `auth/2fa/activate/route.ts` |
| | `POST /api/auth/2fa/verify` | `auth/2fa/verify/route.ts` |
| | `POST /api/auth/2fa/disable` | `auth/2fa/disable/route.ts` |
| **Timesheets** | `GET, POST /api/timesheets` | `timesheets/route.ts` |
| | `PATCH, DELETE /api/timesheets/[id]` | `timesheets/[id]/route.ts` |
| | `POST /api/timesheets/[id]/duplicate` | `timesheets/[id]/duplicate/route.ts` |
| | `POST /api/timesheets/leave` | `timesheets/leave/route.ts` |
| | `GET /api/timesheets/export` | `timesheets/export/route.ts` |
| | `POST /api/timesheets/reminders` | `timesheets/reminders/route.ts` |
| **Projects** | `GET /api/projects` | `projects/route.ts` |
| | `GET, POST, DELETE /api/project-assignments` | `project-assignments/route.ts` |
| **Project Updates** | `GET, PATCH /api/project-updates` | `project-updates/route.ts` |
| | `GET /api/project-updates/export` | `project-updates/export/route.ts` |
| | `POST /api/project-updates/reminders` | `project-updates/reminders/route.ts` |
| **Add Project** | `GET /api/add-projects` | `add-projects/route.ts` |
| | `POST /api/add-projects/batch-save` | `add-projects/batch-save/route.ts` |
| | `POST /api/add-projects/bulk-delete` | `add-projects/bulk-delete/route.ts` |
| | `PATCH /api/add-projects/export-status` | `add-projects/export-status/route.ts` |
| | `GET /api/add-projects/export` | `add-projects/export/route.ts` |
| **Employees** | `GET, POST /api/employees` | `employees/route.ts` |
| | `GET, PATCH /api/employees/[employeeId]` | `employees/[employeeId]/route.ts` |
| | `PATCH /api/employees/[employeeId]/2fa` | `employees/[employeeId]/2fa/route.ts` |
| | `GET /api/employees/2fa/audit-logs` | `employees/2fa/audit-logs/route.ts` |
| **Reports** | `GET /api/reports/summary` | `reports/summary/route.ts` |
| | `GET /api/reports/export` | `reports/export/route.ts` |
| | `POST /api/reports/email` | `reports/email/route.ts` |
| **Bulk Imports** | `POST /api/imports/employees` | `imports/employees/route.ts` |
| | `POST /api/imports/assignments` | `imports/assignments/route.ts` |
| | `POST /api/imports/holidays` | `imports/holidays/route.ts` |
| | `POST /api/imports/projects/validate` | `imports/projects/validate/route.ts` |
| | `POST /api/imports/projects/commit` | `imports/projects/commit/route.ts` |
| | `GET /api/imports/samples/[type]` | `imports/samples/[type]/route.ts` |
| **Settings** | `GET, PUT /api/settings/lockout` | `settings/lockout/route.ts` |
| | `PATCH /api/settings/permissions` | `settings/permissions/route.ts` |
| | `GET, PUT /api/settings/reminders` | `settings/reminders/route.ts` |
| | `GET, PUT /api/settings/reports` | `settings/reports/route.ts` |
| | `POST /api/settings/reports/test-email` | `settings/reports/test-email/route.ts` |
| **Holidays** | `GET, POST /api/holidays` | `holidays/route.ts` |
| | `PATCH, DELETE /api/holidays/[id]` | `holidays/[id]/route.ts` |
| | `POST /api/holidays/[id]/exclude` | `holidays/[id]/exclude/route.ts` |
| **Cron & Help** | `GET, POST /api/cron/run` | `cron/run/route.ts` |
| | `GET /api/cron/history` | `cron/history/route.ts` |
| | `GET /api/help` | `help/route.ts` |

### Business Logic, Validation & Integration Layers
- **Services (`src/services/`):** `auth.service.ts`, `twoFactor.service.ts`, `employee.service.ts`, `project.service.ts`, `settings.service.ts`, `holiday.service.ts`, `timesheet.service.ts`, `reminder.service.ts`, `projectUpdate.service.ts`, `addProject.service.ts`, `import.service.ts`, `report.service.ts`, `cron.service.ts`.
- **Auth & RBAC Helpers (`src/lib/`):** `rbac.ts`, `session.ts`, `sessionEdge.ts`, `crypto.ts`, `dates.ts`, `projectValidation.ts`, `reportMetrics.ts`, `apiResponse.ts`, `prisma.ts`.
- **Zod Input Schemas (`src/validations/`):** `schemas.ts`.
- **External Integrations (`src/integrations/`):** `excelExport.ts` (ExcelJS), `pdfReport.ts` (PDFKit), `nodemailer.ts` (SMTP).

---

## 4. How OWASP Top 10:2021 Rules Are Implemented

| OWASP Rule | How It Is Implemented & Exact File |
|---|---|
| **A01 — Broken Access Control** | Every API route calls server-side guards in `src/lib/rbac.ts` (`requireAuth`, `requireAdmin`, `requireActiveEmployee`, `requireProjectUpdateWritable`, `requireAddProjectWriteAccess`). Non-admins are restricted to their own `employeeId` in `src/services/timesheet.service.ts`, and `src/middleware.ts` blocks unauthenticated or pending-2FA access to dashboard routes and APIs. |
| **A02 — Cryptographic Failures** | Passwords use one-way `bcrypt` hashing (`src/lib/crypto.ts`) with automatic progressive upgrade from legacy Fernet passwords on login (`src/services/auth.service.ts`). Plaintext passwords are never returned in `src/services/employee.service.ts` or `/employees`. Sessions use encrypted `HttpOnly; SameSite=Lax; Secure` (in production) JWE cookies (`src/lib/session.ts`). TLS is enforced on SMTP (`src/integrations/nodemailer.ts`) with no SSL bypass. |
| **A03 — Injection** | All database queries use parameterized Prisma ORM calls (`prisma/schema.prisma`, `src/lib/prisma.ts`) with zero raw SQL string concatenation. Inputs are validated via Zod (`src/validations/schemas.ts`). HTML in emails is escaped (`escapeHtml()` in `src/integrations/nodemailer.ts`), Help Markdown is sanitized with `rehype-sanitize` (`src/app/(dashboard)/help/page.tsx`), and Excel exports neutralize formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) via `sanitizeSpreadsheetCell()` (`src/integrations/excelExport.ts`). |
| **A04 — Insecure Design** | Domain validation rules in `src/lib/projectValidation.ts` run on both UI and server APIs. `project_reports.project_code` enforces `UNIQUE` in `prisma/schema.prisma` and `sql/qa_schema_setup.sql`. Multi-table imports and holiday creation run atomically inside `prisma.$transaction(...)`. Weekly lockout state is stored in PostgreSQL `app_settings` instead of a local JSON file. |
| **A05 — Security Misconfiguration** | `next.config.ts` sets `poweredByHeader: false` and HTTP security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`). `src/lib/apiResponse.ts` strips internal stack traces from HTTP responses. |
| **A06 — Vulnerable Components** | Dependencies are locked via `package-lock.json` and `package.json`. |
| **A07 — Identification & Auth Failures** | Replaced URL `?session=` query tokens with `HttpOnly` JWE cookies. Login (`users`) and 2FA (`user_2fa`) enforce a 5-attempt / 15-minute lockout. TOTP replay attacks within the same 30s window are blocked via `lastUsedTimestep` (`src/services/twoFactor.service.ts`). `src/middleware.ts` checks `Origin` vs `Host` on mutating API calls. |
| **A08 — Software & Data Integrity** | File uploads validate `.xlsx`/`.csv` extensions and a `4.5 MB` size limit before parsing (`src/services/import.service.ts`). Cron execution verifies `Authorization: Bearer <CRON_SECRET>` using constant-time `crypto.timingSafeEqual` (`timingSafeBearerCheck()` in `src/lib/crypto.ts`). |
| **A09 — Security Logging & Monitoring** | 2FA events log to `two_factor_audit_logs`, email deliveries log to `timesheet_reminder_logs`, `project_update_reminder_logs`, and `report_email_history`, and unhandled API errors emit structured JSON logs without secrets (`src/lib/apiResponse.ts`). |
| **A10 — SSRF** | User-supplied URLs (`trelloLink`, `prototypeLink`, `slackLink`) only allow `http://` or `https://` (`src/validations/schemas.ts`, `isValidHttpUrl` in `src/lib/projectValidation.ts`) and the backend never fetches user-provided URLs. |

---

## 5. Performance Optimization Approaches Used

1. **Parallel Database Queries (`Promise.all`):**
   - `src/services/timesheet.service.ts`, `src/services/report.service.ts`, `src/services/projectUpdate.service.ts`, `src/services/settings.service.ts`, and `src/services/cron.service.ts` run independent Prisma queries concurrently via `Promise.all([...])` instead of sequential waterfall requests.
2. **Batched Writes Instead of Row-by-Row Loops:**
   - Holiday creation (`src/services/holiday.service.ts`) and multi-day leave creation (`src/services/timesheet.service.ts`) insert all employee/date rows in a single `createMany()` inside `prisma.$transaction`.
   - Project Update V2 (`src/services/projectUpdate.service.ts`) and Unified Imports (`src/services/import.service.ts`) group updates inside a single `prisma.$transaction`.
3. **Database Composite Indexes & Serverless Connection Pooling:**
   - Added `idx_timesheet_emp_date` (`emp_id, date DESC`) and `idx_project_reports_lead_status` (`lead_engineer, status`) in `prisma/schema.prisma` and `sql/qa_schema_setup.sql`.
   - Configured `DATABASE_URL` for Supabase PgBouncer Transaction Pooler (`:6543?pgbouncer=true&connection_limit=1`) in `.env.example` and `LOCAL_AND_VERCEL_GUIDE.md` to avoid PostgreSQL connection exhaustion on Vercel.
4. **Native Lightweight Exports & Charts (Zero Headless Browser):**
   - Replaced Python `matplotlib`/`plotly` + `kaleido` + `reportlab` with native React SVG charts (`src/app/(dashboard)/reports/page.tsx`) and pure Node.js `pdfkit` (`src/integrations/pdfReport.ts`) + `exceljs` (`src/integrations/excelExport.ts`).
5. **UI Debouncing, Client Pagination & Serverless Function Timeouts:**
   - `src/app/(dashboard)/projects/page.tsx` debounces search input (`250ms`), and `src/app/(dashboard)/timesheets/page.tsx` paginates entries (`10/page`).
   - `vercel.json` and heavy API routes (`/api/imports/**`, `/api/reports/**`, `/api/cron/**`) configure `maxDuration: 60` so large Excel imports and PDF email runs do not hit the default 10s serverless timeout.

---

## 6. Where Cron Schedules and Manual Triggers Are Configured

Because Vercel Serverless functions do not stay running like Python's `APScheduler`, scheduled jobs are triggered over HTTP via **`/api/cron/run`** and backed by **`src/services/cron.service.ts`**.

### Automated Cron Schedules
1. **Vercel Cron (`vercel.json`):**
   - Runs daily at `12:00 UTC` (`"schedule": "0 12 * * *"`), calling `GET /api/cron/run?job=all` with `Authorization: Bearer $CRON_SECRET`.
2. **GitHub Actions Cron (`.github/workflows/automated-emails.yml`):**
   - Runs Monday–Friday at `12:00 UTC` (`"0 12 * * 1-5"`) and also supports manual **Run workflow** (`workflow_dispatch`) inside GitHub Actions using `APP_URL` and `CRON_SECRET` repository secrets.
3. **Backend Cron Endpoint & Job Runner:**
   - Route Handler: `src/app/api/cron/run/route.ts` (accepts `GET` or `POST`, verifies `Bearer CRON_SECRET` **or** an authenticated Admin session).
   - Job Logic: `src/services/cron.service.ts` (`runScheduledJobs`):
     - `weekly-report`: Sends weekly summary + Bar Chart PDF email (guarded by `report_email_enabled` and `report_email_last_sent` duplicate check).
     - `reminders`: Sends missing Mon–Fri timesheet reminders via `src/services/reminder.service.ts` (guarded by `timesheet_reminder_enabled` and `timesheet_reminder_logs` week duplicate check).
     - `cleanup`: Deletes `timesheet_reminder_logs` older than 28 days (`cleanupOldReminderLogs(28)`).
   - Execution Logs API: `src/app/api/cron/history/route.ts`.

### Manual Triggers (Fallback Options)
Admins can manually trigger every automated job from the UI (passing `force=true` to bypass schedule toggles when needed):

| Where in UI | Button / Action | API Endpoint Called |
|---|---|---|
| **Settings → Reminder Cron & Logs** (`src/app/(dashboard)/settings/page.tsx`) | **Manual Fallback: Run Reminders Now** | `POST /api/cron/run?job=reminders&force=true` |
| **Settings → Reminder Cron & Logs** (`src/app/(dashboard)/settings/page.tsx`) | **Run 28-Day Cleanup** | `POST /api/cron/run?job=cleanup&force=true` |
| **Settings → Automatic Reports** (`src/app/(dashboard)/settings/page.tsx`) | **Send Test Email** | `POST /api/settings/reports/test-email` |
| **Settings → Automatic Reports** (`src/app/(dashboard)/settings/page.tsx`) | **Manual Fallback: Send Weekly Report** | `POST /api/cron/run?job=weekly-report&force=true` |
| **Timesheet Entries** (`src/app/(dashboard)/timesheets/page.tsx`) | **Send Reminder** (+ Force resend checkbox) | `POST /api/timesheets/reminders` |
| **Reports** (`src/app/(dashboard)/reports/page.tsx`) | **Send Email Report** | `POST /api/reports/email` |
| **Project Update V2** (`src/app/(dashboard)/project-updates/page.tsx`) | **Send Reminders** | `POST /api/project-updates/reminders` |
