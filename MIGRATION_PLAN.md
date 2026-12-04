# Next.js Migration Blueprint — FMP Timesheet Management Application

> **Target Output:** Full-stack migration of `Timesheet-App-Version-3` (Streamlit + Supabase) to **Next.js (App Router) + TypeScript + Node.js Route Handlers + Prisma/PostgreSQL (Supabase)** deployed on **Vercel**.
> **Scope Notice:** This document is strictly grounded in inspected source files (`app.py`, `pages/`, `components/`, `services/`, `database/queries.py`, `database*.sql`, `utils/`, `config/`, `.github/workflows/`, and `help-documentation/`). Unsupported concepts (e.g., Timesheet Approval/Rejection, Task CRUD, Client Management, Overtime Engine) are explicitly marked **Not Implemented in Current Codebase**.

---

## 1. Executive Summary

The existing **FMP Timesheet Application** (`Timesheet-App-Version-3`) is a multi-role enterprise timesheet, project tracking, leave/holiday, reporting, and bulk Excel/CSV synchronization platform built on **Streamlit `1.57.0`**, **three custom React `18.2.0` iframe components**, **Supabase (PostgreSQL)**, **APScheduler**, **ReportLab**, **Plotly**, and **OpenPyXL**.

Because Streamlit couples UI rendering, session state, background cron threads (`APScheduler`), file system state (`config/lockout_settings.json`), and direct Supabase SDK calls inside a single stateful Python server process, it creates scaling, deployment, cold-start, iframe-communication, and serverless-compatibility bottlenecks.

This migration plan defines how to re-architect the application into a clean, layered **Next.js + TypeScript** web application deployed on **Vercel**, reusing the existing **Supabase PostgreSQL** database while resolving critical architectural and security gaps (local JSON persistence, reversible password storage, SSL-verification bypass, in-process background cron threads, and missing DB unique constraints).

---

## 2. Existing Application Overview

### 2.1 Active Functional Scope
1. **Authentication & 2FA Gate** (`pages/login_page.py`, `pages/employee_2fa_page.py`, `pages/admin_2fa_page.py`, `services/auth_service.py`, `services/two_factor_service.py`):
   - Username selectbox + password login with 5-attempt / 15-minute account lockout.
   - Fernet-encrypted `?session=` query parameter token bound to `User-Agent` and `2fa_verified` flag (24h expiration).
   - Independent Employee and Admin RFC 6238 TOTP 2FA (base64 inline QR, manual Base32 setup key, `±1` step verification with replay protection `last_used_timestep`, 8 SHA-256 single-use recovery codes, 5-attempt 15-minute 2FA lockout, self-disable).
   - Self-service password rotation (`components/dialogs.py` `update_password_dialog` enforcing 12-char complexity via `is_password_strong`).
2. **Timesheet Entries & Leave/Holiday Tracking** (`pages/timesheet_page/__init__.py`, `components/dialogs.py`, `database/queries.py`):
   - Employee: Log daily work hours (`Add Entry`), log multi-day/single-day leave (`Add Leave`), edit/delete current-week (`Mon–Sun`) entries, duplicate any entry, override active company holidays by removing the holiday row (`exclude_holiday_for_employee`), export clean `.xlsx`.
   - Admin: View/filter/sort all employees' entries, edit/delete/duplicate across all weeks (no week lock), trigger manual missing-timesheet reminder emails (`Send Reminder` + `Force resend`), export clean `.xlsx`.
   - Note: `Add Entry` and `Add Leave` header buttons are rendered only for non-admins (`if not is_admin:`).
3. **Project Master View — Project V1** (`pages/projects_page.py` + `components/project_update_react` in `is_compact=True, read_only=True` mode):
   - Compact read-only directory reading from `project` table (`get_all_projects`), decrypting `project_name`.
4. **Project Updates — Project Update V2** (`pages/project_update_page_v2.py` + `components/project_update_react`):
   - Inline editing of `project_reports` fields (`project_name`, `lead_engineer`, `start_date`, `end_date`, `status`, `trello_link`, `prototype_link`, `slack_link`, `checkbox_bc/trello/wa/ws`, `estimated_days`, `notes`), client-side validation rules, `<field>_updated` yellow highlight tracking, FMP-compatible Excel exports (`Download All`, `Download Updated` with yellow fills), and Admin validation reminder emails with ReportLab PDF attachments (`Send Reminders`).
5. **Add Project Staging Portal** (`pages/add_project_page.py` + `components/add_project_react`):
   - Staging workspace (`add_project` table) for pre-FMP projects with inline row creation, duplicate code check, Export Status filter (`All`, `Exported`, `Non-Exported`), bulk delete, Admin-only `Mark as Exported` / `Mark as Non - Exported`, and dual Excel exports (`Export → FMP`, `Export → TS`).
6. **Employee Management** (`pages/employees_page.py`):
   - Admin-only 4-tab console: Employee Directory (search + active/inactive badge + decrypted password view), Add Employee, Edit Employee (inactive lock except status toggle), and 2FA Management (Admin enable/disable per employee + `two_factor_audit_logs` viewer).
7. **Reports & Analytics** (`pages/reports_page.py`, `utils/chart_helpers.py`, `services/report_email_service.py`):
   - Admin-only summary KPIs (`Total Employees`, `Completed`, `Uncompleted`, `Total Hours (Mon-Fri)`), Plotly Donut Pie Chart + ReportLab PDF export, Plotly Horizontal Bar Chart (Top 30, 15-day segmenting, status color gradient) + ReportLab PDF export, styled `Employee Details` table, `Export Summary (Excel)`, `Export By Phase (Excel)`, `Export Incomplete Logs (JSON)`, and `Send Email Report`.
8. **Bulk Data Import & Conflict Preview** (`pages/import_page.py`, `utils/project_update_import_validator.py`):
   - Admin-only Excel/CSV uploaders + sample generators for Employees, Unified Projects & Project Updates (syncs both `project` and `project_reports` with conflict diff preview table), Assignments (`project_employee`), and Holidays (`holidays` + physical `timesheet` rows).
9. **System Settings** (`pages/settings_page.py`, `components/report_settings_panel.py`, `utils/lockout_helpers.py`):
   - Admin-only 5 tabs: Weekly Lockout Schedule (`config/lockout_settings.json`, disables Project Update V2 edits for non-admins on blocked weekdays), Employee Permissions (`project_update_access`, `allow_add_project`), Timesheet Reminder Cron, Automatic Report Settings, Holiday Management (CRUD + import).
10. **Interactive Help Center** (`pages/help_page.py`, `components/help_banner.py`, `components/help_react`):
    - Contextual top help banner + yellow pill `❓ Help` button routing into `help_react` Markdown portal reading `help-documentation/admin/*.md` and `employee/*.md`.

### 2.2 Unused / Orphaned Files Identified (Excluded from Active Feature Scope)
- `frontend/timesheet/` (Vite + React 18) and `frontend/timesheet_v2/` (Vite + React 19 + Tailwind 4): Standalone frontend prototypes not imported by `pages/timesheet_page/__init__.py` or `app.py`.
- `components/navbar.py`: Defined but never imported.
- `multiple_entry_dialog` (`components/dialogs.py` L219–283): Defined but not bound to any button.
- `mark_fmp_added` (`database/queries.py` L925, imported in `pages/add_project_page.py` L17): Superseded in UI by `mark_projects_exported` / `mark_projects_non_exported`.

---

## 3. Existing Architecture

### 3.1 File & Module Structure
- **Entrypoint & Router:** `app.py` (sets page config, injects `assets/css/style.css`, runs `init_db()`, calls `initialize_scheduler()`, gates on `check_login()`, dispatches `st.session_state["page"]`).
- **Pages:** `pages/*.py` and `pages/timesheet_page/__init__.py`.
- **UI Components:** `components/sidebar.py`, `components/help_banner.py`, `components/dialogs.py`, `components/report_settings_panel.py`, and built React components (`components/project_update_react`, `components/add_project_react`, `components/help_react`).
- **Services:** `services/auth_service.py`, `services/two_factor_service.py`, `services/scheduler_service.py`, `services/automated_scheduler.py`, `services/email_service.py`, `services/report_email_service.py`, `services/timesheet_reminder_service.py`.
- **Data Access:** `database/connection.py` (Supabase REST/PostgREST client with SSL verification disabled globally), `database/queries.py` (2,662 lines containing all DB reads/writes, Fernet encryption calls, imports, holiday synthesis, 2FA persistence).
- **Config & State:** `config/constants.py`, `config/lockout_settings.json`, `.streamlit/secrets.toml`, `.streamlit/config.toml`.
- **External Automation:** `.github/workflows/automated-emails.yml` running `python services/automated_scheduler.py weekly-report` weekly (`cron: '0 12 * * 1'`).

### 3.2 Structural Limitations of Current Architecture
1. **No Frontend/Backend Boundary:** React iframes pass deltas via `Streamlit.setComponentValue`, while Python `pages/*.py` mix Streamlit UI widgets, caching (`@st.cache_data`), validation, encryption, and direct Supabase writes (e.g., `pages/project_update_page_v2.py` L550 writes directly to `supabase.table('project_reports')`).
2. **Ephemeral File State:** `config/lockout_settings.json` breaks in multi-instance or serverless deployments.
3. **In-Process Thread Scheduler:** `APScheduler` in `services/scheduler_service.py` relies on an always-on Python process.
4. **SSL Verification Bypass:** `database/connection.py` and `startup_wrapper.py` disable TLS certificate verification globally (`PYTHONHTTPSVERIFY=0`, `httpx.HTTPTransport(verify=False)`).

---

## 4. Streamlit Feature Inventory

| Feature | Current Implementation | Business Purpose | Dependencies | Migration Priority |
|---|---|---|---|---|
| **Login & Lockout** | `pages/login_page.py`, `auth_service.py` (`login_user`, `create_session_token`) | Authenticate users, enforce 5-attempt / 15-min lockout | `users`, `employee`, `user_2fa`, Fernet/bcrypt | **P0 (Phase 4)** |
| **Employee & Admin 2FA** | `employee_2fa_page.py`, `admin_2fa_page.py`, `two_factor_service.py` | TOTP enrollment (QR + secret), login verify, recovery codes, self-disable | `user_2fa`, `two_factor_audit_logs`, `app_settings` fallback, `pyotp`, `qrcode` | **P0 (Phase 4)** |
| **Sidebar Navigation & Profile Popover** | `components/sidebar.py`, `dialogs.py` (`update_password_dialog`) | Role-based navigation, 12-char password change, logout | `auth_service`, `get_employee_add_project_access` | **P0 (Phase 4)** |
| **Employee Management** | `pages/employees_page.py`, `queries.py` (`add_employee`, `update_employee`, `admin_set_employee_2fa`) | Directory search, create/edit employees, Active/Inactive control, Admin 2FA toggle & audit log | `employee`, `users`, `user_2fa`, `two_factor_audit_logs` | **P1 (Phase 5)** |
| **Project V1 (Master List)** | `pages/projects_page.py`, `project_update_react` (`is_compact=True`) | Read-only master directory of projects | `project`, `decrypt_data` | **P1 (Phase 5)** |
| **Add Project Staging Portal** | `pages/add_project_page.py`, `add_project_react` | Pre-FMP project staging, inline CRUD, duplicate code validation, Mark Exported/Non-Exported, FMP/TS Excel export | `add_project`, `employee`, `allow_add_project`, `xlsx_export` | **P2 (Phase 5/9)** |
| **Project Update V2** | `pages/project_update_page_v2.py`, `project_update_react`, `email_service.py` | Inline updates, field highlight flags (`*_updated`), validation reminders (PDF email), FMP Excel exports | `project_reports`, `employee`, `lockout_settings.json`, ReportLab, SMTP | **P1 (Phase 5/9)** |
| **Timesheet Entries & Leave** | `pages/timesheet_page/__init__.py`, `components/dialogs.py` | Log work hours, single/multi-day leave, holiday overrides, week lock, duplicate, filter/sort/paginate, `.xlsx` export, missing-TS reminders | `timesheet`, `project`, `employee`, `holidays`, `employee_holiday_exclusions`, SMTP | **P0 (Phase 6)** |
| **Bulk Data Import** | `pages/import_page.py`, `project_update_import_validator.py` | Bulk import Employees, Unified Projects/Updates (with conflict diff UI), Assignments, Holidays | `employee`, `users`, `project`, `project_reports`, `project_employee`, `holidays`, `timesheet` | **P1 (Phase 6/8)** |
| **Reports & Analytics** | `pages/reports_page.py`, `utils/chart_helpers.py`, `report_email_service.py` | KPI cards, Plotly Pie & Bar charts, styled employee attendance matrix, Excel/JSON/PDF exports, Send Email Report | `timesheet`, `employee`, `project`, `project_reports`, `holidays`, `report_email_history`, ReportLab | **P2 (Phase 8)** |
| **System Settings & Holidays** | `pages/settings_page.py`, `report_settings_panel.py`, `dialogs.py` | Weekly lockout toggles, employee permissions, reminder & report schedules, Holiday CRUD/import | `app_settings`, `employee`, `holidays`, `timesheet`, `lockout_settings.json` | **P1 (Phase 5/8)** |
| **Scheduled Cron Emails & Cleanup** | `scheduler_service.py`, `automated_scheduler.py`, `.github/workflows/automated-emails.yml` | Weekly report emails, missing timesheet reminders, 28-day log cleanup | `app_settings`, `timesheet_reminder_logs`, `report_email_history`, SMTP | **P2 (Phase 11)** |
| **Help Banner & Center** | `pages/help_page.py`, `help_banner.py`, `help_react` | Contextual banner deep-links & searchable role-based Markdown viewer | `help-documentation/` Markdown files | **P3 (Phase 9)** |

---

## 5. Business Requirements

### 5.1 Functional Requirements

| Req ID | Description | Current Implementation Reference | Business Purpose | Expected Behavior | Related APIs | Acceptance Criteria |
|---|---|---|---|---|---|---|
| **FR-001** | Role-Based Authentication & Account Lockout | `pages/login_page.py`, `services/auth_service.py` L84–130 | Prevent unauthorized access & brute-force attacks | Validate username/password; 5 failed attempts lock user for 15 minutes; reset counter on valid login | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Locked account blocked until `locked_until` expires; HTTP `423`/`401` returned with remaining wait time |
| **FR-002** | Two-Factor Authentication (TOTP & Recovery Codes) | `pages/*_2fa_page.py`, `services/two_factor_service.py` | Enforce RFC 6238 2FA for Admin & Employee | Setup displays QR + Base32 key; verifies 6-digit TOTP (`±1` step, replay-protected); issues 8 single-use `XXXX-XXXX` recovery codes; 5 failures lock 2FA 15 min; supports self-disable and Admin toggle | `POST /api/auth/2fa/setup`, `POST /api/auth/2fa/enable`, `POST /api/auth/2fa/verify`, `POST /api/auth/2fa/disable` | Replay within same 30s window rejected; valid recovery code succeeds once and removes hash; audit log recorded |
| **FR-003** | Password Complexity Rotation | `components/dialogs.py` L20–49, `services/auth_service.py` L75–82 | Enforce strong user passwords | Require current password match + new == confirm + `>=12` chars, upper, lower, digit, special char | `POST /api/auth/change-password` | Passwords `<12` chars or missing char class rejected with exact error |
| **FR-004** | Employee Directory & Lifecycle Management | `pages/employees_page.py`, `queries.py` L1645–1700 | Manage employee accounts, status, and types | Admin creates/edits employees (`employee_id`, `employee_name`, `email`, `slack_id`, `status`, `emp_type`), enforces unique email, auto-generates lowercase space-collapsed username | `GET/POST /api/employees`, `PATCH /api/employees/[id]`, `PATCH /api/employees/[id]/2fa` | Inactive employee (`status=0`) blocked from mutations in UI & APIs |
| **FR-005** | Timesheet Logging, Editing, Duplication, Deletion | `pages/timesheet_page/__init__.py`, `components/dialogs.py`, `queries.py` L143–444 | Track daily employee hours per project & phase | Active employee creates entries (`hours > 0 && <= 24`, non-empty `comment` max 400, valid `Phase`, `date <= end_of_week`); edits/deletes current week only; Admin edits/deletes any week | `GET/POST /api/timesheets`, `PATCH/DELETE /api/timesheets/[id]`, `POST /api/timesheets/[id]/duplicate` | Work log blocked on leave dates & un-overridden holiday dates; inactive employee returns `403` |
| **FR-006** | Leave & Company Holiday Handling | `components/dialogs.py` L470–761, `queries.py` L200–387, L1925–2254 | Account for approved leave & public holidays in attendance and reminders | Multi-day leave creates `8.0h` `LEAVE-*` rows per day; Admin holiday creates `HOLIDAY-<id>` rows for active employees; employee deleting holiday inserts `employee_holiday_exclusions` | `POST /api/timesheets/leave`, `GET/POST /api/holidays`, `PATCH/DELETE /api/holidays/[id]`, `POST /api/holidays/[id]/exclude` | Leave/Holiday excluded from billable Excel export & missing-timesheet reminders; removing holiday allows work log |
| **FR-007** | Project V1 Master View & Add Entry Sync | `pages/projects_page.py`, `queries.py` L51–64 | Provide canonical read-only project list | Fetch `project` rows excluding `LEAVE-%`, decrypt `project_name`, sort descending by code | `GET /api/projects` | Unified import & Project V1 show identical project codes/names with zero duplicates |
| **FR-008** | Project Update V2 Inline Tracking & Validation Reminders | `pages/project_update_page_v2.py`, `project_update_react`, `email_service.py` | Track extended delivery metrics, change flags, and email missing-field reminders | Update `project_reports` fields and set `<field>_updated = true`; validate dates (`start <= end`, no past `end_date` for active statuses), Trello URL, `est_days`, `actual > 1 && Not started`, 4 checkboxes; respect `project_update_access` and weekly lockout | `GET/PATCH /api/project-updates`, `GET /api/project-updates/export`, `POST /api/project-updates/reminders` | Non-admin on locked day or without `project_update_access` receives `403` |
| **FR-009** | Add Project Staging Portal | `pages/add_project_page.py`, `add_project_react` | Stage new candidate projects prior to FMP entry | Users with `allow_add_project` or Admin create/edit/delete `add_project` rows; enforce unique `project_code`; Admin toggles `is_exported`/`fmp_added`; export FMP & TS Excel schemas | `GET/POST /api/add-projects`, `PATCH /api/add-projects/[id]`, `POST /api/add-projects/bulk-delete`, `POST /api/add-projects/export-status`, `GET /api/add-projects/export` | Duplicate `project_code` rejected; non-admin blocked from marking exported |
| **FR-010** | Bulk Excel/CSV Imports & Conflict Validation | `pages/import_page.py`, `project_update_import_validator.py`, `queries.py` L679–790, L1171–1508, L2110–2206 | Sync external FMP/HR sheets reliably | Validate columns; unified project import runs conflict diff against `*_updated` flags, deduplicates `project_code`, upserts both `project` and `project_reports` | `POST /api/imports/employees`, `POST /api/imports/projects/validate`, `POST /api/imports/projects/commit`, `POST /api/imports/assignments`, `POST /api/imports/holidays` | Re-importing identical `project_code` updates existing record without duplicate rows |
| **FR-011** | Reports, KPIs, Charts & Multi-Format Exports | `pages/reports_page.py`, `utils/chart_helpers.py`, `xlsx_export.py` | Measure employee completion & project effort (`8h = 1d`) | Compute Mon–Fri completion (`✅`/`❌`), filter active non-intern employees, export Summary `.xlsx`, Phase Pivot `.xlsx`, Incomplete JSON, Pie PDF, Bar PDF, and send email report | `GET /api/reports/summary`, `GET /api/reports/export`, `POST /api/reports/email` | `total_days = hours / 8.0`; leaves/holidays excluded from project charts; interns excluded from attendance headcount |
| **FR-012** | System Settings & Permissions | `pages/settings_page.py`, `report_settings_panel.py` | Admin configuration of lockout, RBAC flags, and email cron | Configure 7-day lockout flags, `project_update_access`, `allow_add_project`, reminder cron & report email schedule/recipients | `GET/PUT /api/settings/lockout`, `PATCH /api/settings/permissions`, `GET/PUT /api/settings/reminders`, `GET/PUT /api/settings/reports`, `POST /api/settings/reports/test-email` | Changes persist in DB (`app_settings` / `employee`) and enforce immediately across endpoints |
| **FR-013** | Automated Scheduled Emails & Cleanup | `scheduler_service.py`, `automated_scheduler.py`, `.github/workflows/automated-emails.yml` | Deliver weekly reports, missing-TS reminders, and prune 28-day logs | Send weekly report PDF email, missing-TS reminders (skipping leaves/holidays & duplicate-guarded per week), delete `timesheet_reminder_logs` older than 28 days | `POST /api/cron/weekly-report`, `POST /api/cron/timesheet-reminders`, `POST /api/cron/cleanup-logs` | Secured via `CRON_SECRET`; respects `enabled` flags and week duplicate guard |

### 5.2 Explicit Gaps — Requirements Mentioned in Generic Prompt Not Present in Codebase
- **Timesheet Approval / Rejection Workflow:** **Not Implemented.** Entries are immediately live upon creation (`timesheet` table has no approval status, approver ID, or rejection reason).
- **Manager Role:** **Not Implemented.** Only two roles exist in `config/constants.py` and `services/auth_service.py` (`"admin"` and `"employee"`), plus two granular employee feature flags (`project_update_access`, `allow_add_project`).
- **Task / Client Management Modules:** **Not Implemented.** Time is logged against `project` + fixed `Phase` codes (`1..6`); no `client` or `task` entities exist.
- **Overtime Calculation:** **Not Implemented.** Attendance status checks `>= len(all_weekdays)` filled days in summary and `< 8.0` hours/weekday in Incomplete JSON export (`pages/reports_page.py` L231, L948), with no overtime multiplier.

### 5.3 Non-Functional Requirements
- **Mobile Responsiveness:** Full mobile-first responsive UI supporting Mobile (`<640px`), Tablet (`640–1023px`), Laptop (`1024–1279px`), and Desktop (`>=1280px`) viewports (see Section 9.1).
- **Performance & Caching:** Target LCP `<1.8s`, INP `<100ms`, CLS `<0.05`, `<250ms` p95 for standard CRUD APIs, and eliminate Streamlit's `ttl=30–120` stale cache issues and N+1 loops (see Section 16.1).
- **OWASP Security:** Full alignment with **OWASP Top 10:2021**: replace plaintext/Fernet reversible user passwords with mandatory `bcrypt`, remove global TLS verification bypass (`verify=False`), eliminate decrypted password display in Employee List, move `lockout_settings.json` to DB, use HttpOnly/Secure/SameSite session cookies, and enforce server-side RBAC on every Route Handler (see Section 15.1).
- **Scalability & Availability:** Stateless API handlers compatible with Vercel Serverless functions using Supabase PgBouncer connection pooling (`?pgbouncer=true`).
- **Auditability & Data Integrity:** Enforce unique constraints on `project_reports.project_code`, transactional multi-table imports, and persistent `two_factor_audit_logs` + email delivery logs.

---

## 6. Database Analysis

### 6.1 Technology & Connection Handling
- **Database Engine:** PostgreSQL hosted on **Supabase**.
- **Current Connection (`database/connection.py`):** Singleton `supabase-py` (`<=2.7.4`) client authenticated via `SUPABASE_URL` and `SUPABASE_ANON_KEY` from `.streamlit/secrets.toml`, patched with `httpx.HTTPTransport(verify=False)`.
- **Data Validation & Encryption Patterns:**
  - `project.project_name`, `timesheet.project_name`, and `users.password` (legacy/initial) use **Fernet** (`cryptography.fernet`) with `postgres.encryption_key`.
  - `project_reports.project_name` and `add_project.project_name` are stored in **plaintext**.
  - `user_2fa.encrypted_secret` uses **Fernet**; `user_2fa.recovery_codes_hashed` stores JSONB **SHA-256** hex digests.

### 6.2 Complete Existing Database Schema (All 15 Tables)

> Synthesized from `database.sql`, `database2.sql`–`database10.sql`, `database/migrations/001_add_2fa_tables.sql`, and runtime queries in `database/queries.py`.

#### 1. `employee`
| Column | Data Type | Nullable | Default | Key / Constraint | Notes / Code Reference |
|---|---|---|---|---|---|
| `employee_id` | `VARCHAR(50)` | `NOT NULL` | — | **PRIMARY KEY** | Matches `'admin'` or numeric/string IDs |
| `employee_name` | `VARCHAR(255)` | `NOT NULL` | — | — | Used as Lead Engineer match key |
| `slack_id` | `VARCHAR(100)` | `NULL` | `NULL` | — | Exported in Incomplete Logs JSON |
| `email` | `VARCHAR(255)` | `NULL` | `NULL` | `UNIQUE` (`database.sql` L82) | Used for reminders & uniqueness checks |
| `status` | `SMALLINT` | `NOT NULL` | `1` | `1=Active, 0=Inactive` | `database4.sql` |
| `emp_type` | `VARCHAR(50)` | `NULL` | `'Full-Time Employee'` | `'Full-Time Employee' \| 'Intern'` | `database6.sql` (Interns excluded from Reports) |
| `project_update_access` | `BOOLEAN` | `NOT NULL` | `FALSE` | — | **Missing in SQL scripts**; used in `queries.py` L73, L1550, L1631 |
| `allow_add_project` | `BOOLEAN` | `NULL` | `FALSE` | — | `database9.sql` (also mirrored in `app_settings`) |

#### 2. `users`
| Column | Data Type | Nullable | Default | Key / Constraint | Notes |
|---|---|---|---|---|---|
| `id` | `SERIAL` | `NOT NULL` | `nextval` | **PRIMARY KEY** | Surrogate ID |
| `employee_id` | `VARCHAR(50)` | `NULL` | — | `UNIQUE`, `FK -> employee(employee_id) ON DELETE CASCADE` | 1:1 with `employee` |
| `username` | `VARCHAR(100)` | `NOT NULL` | — | `UNIQUE` | `'admin'` or lowercase `employee_name` |
| `password` | `TEXT` | `NOT NULL` | — | — | Fernet ciphertext or `$2b$` bcrypt hash |
| `failed_attempts` | `INTEGER` | `NULL` | `0` | — | Incremented on wrong password |
| `locked_until` | `TIMESTAMPTZ` | `NULL` | `NULL` | — | Set to `now + 15m` at 5 failures |

#### 3. `project`
| Column | Data Type | Nullable | Default | Key / Constraint | Notes |
|---|---|---|---|---|---|
| `project_code` | `VARCHAR(50)` | `NOT NULL` | — | **PRIMARY KEY** | Also holds `LEAVE-*` and `HOLIDAY-*` FK sentinel rows |
| `project_name` | `VARCHAR(255)` | `NOT NULL` | — | — | **Fernet-encrypted** in application logic |
| `status` | `VARCHAR(50)` | `NULL` | `'In progress'` | — | Drives `In-Progress` vs `Complete` picker |
| `priority` | `VARCHAR(50)` | `NULL` | `NULL` | — | Preserves numeric & decimal strings (`1.1`) |
| `lead_engineer` | `VARCHAR(255)` | `NULL` | `NULL` | — | Engineer name |
| `trello_link` | `TEXT` | `NULL` | `NULL` | — | URL |

#### 4. `timesheet`
| Column | Data Type | Nullable | Default | Key / Constraint | Notes |
|---|---|---|---|---|---|
| `id` | `SERIAL` | `NOT NULL` | `nextval` | **PRIMARY KEY** | — |
| `emp_id` | `VARCHAR(50)` | `NULL` | — | `FK -> employee(employee_id) ON DELETE CASCADE` | Indexed (`idx_timesheet_emp_id`) |
| `emp_name` | `VARCHAR(255)` | `NULL` | — | — | Denormalized employee name |
| `project_code` | `VARCHAR(50)` | `NULL` | — | `FK -> project(project_code) ON DELETE SET NULL` | Indexed (`idx_timesheet_project_code`) |
| `project_name` | `VARCHAR(255)` | `NULL` | — | — | Denormalized & **Fernet-encrypted** |
| `date` | `DATE` | `NOT NULL` | — | — | Indexed (`idx_timesheet_date`) |
| `hours` | `DOUBLE PRECISION` | `NOT NULL` | — | — | `8.0` for Leave/Holiday |
| `"Phase"` | `VARCHAR(20)` | `NULL` | — | Quoted mixed-case identifier | Stores `'1'..'6'` or `'Holiday'` |
| `project_status` | `VARCHAR(50)` | `NULL` | — | — | Project status / `'Approved Leave'` / `'Holiday'` |
| `comment` | `VARCHAR(400)` | `NULL` | `NULL` | — | `database.sql` L79 |

#### 5. `project_employee`
| Column | Data Type | Nullable | Default | Key / Constraint | Notes |
|---|---|---|---|---|---|
| `employee_id` | `VARCHAR(50)` | `NOT NULL` | — | **PK (Composite)**, `FK -> employee ON DELETE CASCADE` | — |
| `project_code` | `VARCHAR(50)` | `NOT NULL` | — | **PK (Composite)**, `FK -> project ON DELETE CASCADE` | — |

#### 6. `project_reports` (`database2.sql` + `database7.sql`)
| Column Group | Columns & Types | Constraints / Defaults | Indexes & Triggers |
|---|---|---|---|
| Key & Identity | `id SERIAL PK`, `project_code VARCHAR(50) NOT NULL`, `project_name VARCHAR(255) NOT NULL` (plaintext!) | `idx_project_reports_code(project_code)`; **MISSING `UNIQUE(project_code)` in legacy DDL** | `trigger_project_reports_updated_at` (`BEFORE UPDATE`) |
| Delivery Fields | `lead_engineer VARCHAR(255) NOT NULL`, `priority VARCHAR(50) NOT NULL`, `start_date DATE`, `end_date DATE`, `status VARCHAR(50) NOT NULL`, `phase VARCHAR(100) NOT NULL`, `trello_link TEXT`, `prototype_link TEXT`, `slack_link TEXT`, `estimated_days INTEGER`, `actual_days DOUBLE PRECISION`, `notes TEXT` | `notes` defaults `NULL` (`database7.sql`) | — |
| Process Checkboxes | `checkbox_bc SMALLINT`, `checkbox_trello SMALLINT`, `checkbox_wa SMALLINT`, `checkbox_ws SMALLINT` | `CHECK (col IS NULL OR col = 1)` (`NULL`=Checked, `1`=Unchecked) | — |
| Change Tracking Flags | 18 boolean columns: `<field>_updated BOOLEAN NOT NULL DEFAULT FALSE` for `project_code`, `project_name`, `lead_engineer`, `priority`, `start_date`, `end_date`, `status`, `phase`, `trello_link`, `prototype_link`, `slack_link`, `checkbox_bc`, `checkbox_trello`, `checkbox_wa`, `checkbox_ws`, `estimated_days`, `actual_days`, `notes` | `DEFAULT FALSE` | Reset to `FALSE` on Unified Import; set `TRUE` on UI save |
| Audit Timestamps | `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` | — | Auto-updated by `update_timestamp()` |

#### 7. `add_project` (`database8.sql` + `database9.sql`)
| Column Group | Columns & Types | Keys / Constraints / Indexes |
|---|---|---|
| Core & Links | `id BIGSERIAL PK`, `project_code VARCHAR(50)`, `project_name VARCHAR(255) NOT NULL`, `priority VARCHAR(50)`, `status VARCHAR(50) DEFAULT 'Not started'`, `lead_engineer VARCHAR(255)`, `phase VARCHAR(100)`, `trello_link TEXT`, `prototype_link TEXT`, `slack_link TEXT` | `idx_add_project_project_code (WHERE project_code IS NOT NULL)`, `idx_add_project_lead_engineer`, `idx_add_project_status` |
| Estimates, Dates & Checkboxes | `estimated_days INTEGER`, `actual_days DOUBLE PRECISION`, `start_date DATE`, `end_date DATE`, `checkbox_bc/trello/wa/ws SMALLINT CHECK (IS NULL OR = 1)`, `notes TEXT` | — |
| Audit & FMP/Export Tracking | `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `created_by_id VARCHAR(50) FK -> employee ON DELETE SET NULL`, `created_by_name VARCHAR(255)`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_by_id VARCHAR(50) FK -> employee ON DELETE SET NULL`, `updated_by_name VARCHAR(255)`, `fmp_added BOOLEAN NOT NULL DEFAULT FALSE`, `fmp_added_at TIMESTAMPTZ`, `fmp_added_by_id VARCHAR(50) FK -> employee ON DELETE SET NULL`, `fmp_added_by_name VARCHAR(255)`, `is_exported BOOLEAN DEFAULT FALSE` | `idx_add_project_created_at`, `idx_add_project_fmp_added`, `idx_add_project_is_exported`, trigger `trigger_add_project_updated_at` |

#### 8. `holidays` & 9. `employee_holiday_exclusions` (`database5.sql`)
- **`holidays`**: `id SERIAL PK`, `holiday_date DATE NOT NULL`, `holiday_name VARCHAR(255) NOT NULL`, `is_active BOOLEAN NOT NULL DEFAULT TRUE`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `created_by VARCHAR(50) FK -> employee ON DELETE SET NULL`, `updated_by VARCHAR(50) FK -> employee ON DELETE SET NULL`, `deleted_at TIMESTAMPTZ NULL`. Partial unique index `uq_holidays_active_date ON (holiday_date) WHERE deleted_at IS NULL`, `idx_holidays_date`, trigger `trigger_holidays_updated_at`.
- **`employee_holiday_exclusions`**: `id SERIAL PK`, `employee_id VARCHAR(50) NOT NULL FK -> employee ON DELETE CASCADE`, `holiday_id INT NOT NULL FK -> holidays ON DELETE CASCADE`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `created_by VARCHAR(50) FK -> employee ON DELETE SET NULL`. `uq_emp_holiday_exclusion UNIQUE(employee_id, holiday_id)`, `idx_exclusions_emp_holiday`.

#### 10. `app_settings` (`database3.sql` + `database10.sql`)
- `key VARCHAR(100) PK`, `value TEXT NOT NULL`, `updated_at TIMESTAMPTZ DEFAULT NOW()`, trigger `trigger_app_settings_updated_at`.
- Seeded keys: `timesheet_reminder_enabled`, `timesheet_reminder_days`, `timesheet_reminder_time`, `add_project_permissions`, `report_email_enabled`, `report_email_recipients`, `report_email_day`, `report_email_time`, `report_email_timezone`, `report_email_last_sent`, `report_email_date_range_filter`, `report_email_custom_start_date`, `report_email_custom_end_date`, `two_factor_auth_records`, `two_factor_audit_logs`, plus new migration key `weekly_lockout_schedule`.

#### 11. `timesheet_reminder_logs`, 12. `project_update_reminder_logs`, 13. `report_email_history`
- **`timesheet_reminder_logs`** (`database3.sql`): `id BIGSERIAL PK`, `employee_id VARCHAR(50) NOT NULL`, `employee_email VARCHAR(255) NOT NULL`, `week_start_date DATE NOT NULL`, `reminder_type VARCHAR(20) NOT NULL CHECK IN ('cron','manual')`, `missing_days JSONB`, `status SMALLINT NOT NULL DEFAULT 0 CHECK IN (1,0,-1)`, `error_message TEXT`, `sent_at TIMESTAMP`, `created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`. Indexes: `idx_ts_reminder_logs_emp_week(employee_id, week_start_date)`, `idx_ts_reminder_logs_status(status)`.
- **`project_update_reminder_logs`** (`database.sql`): `id BIGSERIAL PK`, `employee_id BIGINT NOT NULL` *(schema fix -> `VARCHAR(50)`)*, `recipient_email VARCHAR(255) NOT NULL`, `project_ids JSONB`, `email_subject VARCHAR(500)`, `email_body TEXT`, `status SMALLINT NOT NULL DEFAULT 0 CHECK IN (1,0,-1)`, `error_message TEXT`, `sent_at TIMESTAMP`, `created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`, `updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`. Trigger `update_project_update_reminder_logs_updated_at`; indexes on `employee_id`, `status`, `sent_at`.
- **`report_email_history`** (`database10.sql`): `id SERIAL PK`, `sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`, `recipient_emails TEXT NOT NULL`, `report_period_start DATE NOT NULL`, `report_period_end DATE NOT NULL`, `status INTEGER NOT NULL DEFAULT 0`, `error_message TEXT`, `trigger_type VARCHAR(20) NOT NULL DEFAULT 'manual'`, `sent_by VARCHAR(100)`, `email_subject TEXT`, `total_employees INTEGER`, `total_entries INTEGER`, `total_projects INTEGER`, `total_days DECIMAL(10,2)`. Indexes: `idx_report_email_history_sent_at(sent_at DESC)`, `idx_report_email_history_status(status)`.

#### 14. `user_2fa` & 15. `two_factor_audit_logs` (`database/migrations/001_add_2fa_tables.sql`)
- **`user_2fa`**: `id BIGSERIAL PK`, `user_id TEXT NOT NULL`, `username TEXT UNIQUE NOT NULL`, `user_type TEXT NOT NULL CHECK IN ('admin','employee')`, `two_fa_enabled BOOLEAN NOT NULL DEFAULT FALSE`, `setup_verified BOOLEAN NOT NULL DEFAULT FALSE`, `encrypted_secret TEXT`, `recovery_codes_hashed JSONB NOT NULL DEFAULT '[]'::jsonb`, `last_used_timestep BIGINT`, `failed_attempts INTEGER NOT NULL DEFAULT 0`, `locked_until TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `last_verified_at TIMESTAMPTZ`. Indexes: `idx_user_2fa_username`, `idx_user_2fa_user_id`.
- **`two_factor_audit_logs`**: `id BIGSERIAL PK`, `event_type TEXT NOT NULL`, `actor_username TEXT NOT NULL`, `target_username TEXT NOT NULL`, `user_type TEXT NOT NULL`, `details TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`. Indexes: `idx_2fa_audit_target(target_username)`, `idx_2fa_audit_created(created_at DESC)`.

### 6.3 Entity Relationship Overview

```mermaid
erDiagram
    employee ||--o| users : "has account"
    employee ||--o{ timesheet : "logs"
    project ||--o{ timesheet : "referenced by"
    employee ||--o{ project_employee : "assigned"
    project ||--o{ project_employee : "assigned to"
    employee ||--o{ employee_holiday_exclusions : "overrides"
    holidays ||--o{ employee_holiday_exclusions : "excluded by"
    employee ||--o{ add_project : "creates/updates"
    users ||--o| user_2fa : "secures"
```

### 6.4 Reuse vs. Required Schema Migrations
- **Reuse Directly:** `employee`, `users`, `project`, `timesheet`, `project_employee`, `add_project`, `holidays`, `employee_holiday_exclusions`, `app_settings`, `timesheet_reminder_logs`, `report_email_history`, `user_2fa`, `two_factor_audit_logs`.
- **Schema Modifications Required During Migration:**
  1. Ensure `employee.project_update_access BOOLEAN NOT NULL DEFAULT FALSE` is explicitly codified in Prisma/SQL migration (`database.sql` omitted the `ALTER TABLE` even though `queries.py` queries it).
  2. Add `UNIQUE` constraint on `project_reports(project_code)` after deduplicating any historical duplicates so `UPSERT` is enforced at DB level.
  3. Alter `project_update_reminder_logs.employee_id` from `BIGINT` to `VARCHAR(50)` so non-numeric employee IDs (like `'admin'` or alphanumeric IDs) don't coerce to `0` (`queries.py` L1711).
  4. Migrate `config/lockout_settings.json` into `app_settings` (`key = 'weekly_lockout_schedule'`).
  5. Consider an idempotent migration script to re-hash legacy Fernet-encrypted `users.password` rows into `bcrypt` hashes on next login (progressive upgrade) and optionally decrypt `project.project_name` / `timesheet.project_name` if application-layer encryption is not required internally (or keep Fernet compatibility during transition!).

### 6.5 Complete QA Database Setup Scripts & Instructions

To mirror production safely in an isolated **QA PostgreSQL / Supabase** project without risking production records, run the two idempotent SQL scripts below in order.

#### Step 1: Provision Separate QA Database
1. Create a new Supabase project (`timesheet-qa`) **or** run a local PostgreSQL 15+ container (`docker run --name timesheet-qa-pg -e POSTGRES_PASSWORD=qa_pass -e POSTGRES_DB=timesheet_qa -p 5432:5432 -d postgres:15`).
2. Execute **Script A (`qa_schema_setup.sql`)** via Supabase SQL Editor or `psql` to build all 15 tables, constraints, indexes (including Next.js hardening constraints), and triggers.
3. Execute **Script B (`qa_seed_data.sql`)** to populate anonymized QA users, projects, timesheets, holidays, and settings.
4. Set `.env.qa` with the QA `DATABASE_URL`, `DIRECT_URL`, and a dedicated QA `FERNET_ENCRYPTION_KEY` (never copy production secrets into QA).

#### Script A: `qa_schema_setup.sql` (Complete Mirror Schema + Migration Fixes)
```sql
-- =============================================================================
-- QA DATABASE COMPLETE SCHEMA SETUP (PostgreSQL 15+ / Supabase Compatible)
-- Mirrors all 15 tables from production + applies Next.js migration hardening
-- =============================================================================

-- 0. Shared trigger helper functions
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. EMPLOYEE
CREATE TABLE IF NOT EXISTS employee (
    employee_id           VARCHAR(50) PRIMARY KEY,
    employee_name         VARCHAR(255) NOT NULL,
    slack_id              VARCHAR(100),
    email                 VARCHAR(255) UNIQUE,
    status                SMALLINT NOT NULL DEFAULT 1, -- 1=Active, 0=Inactive
    emp_type              VARCHAR(50) DEFAULT 'Full-Time Employee',
    project_update_access BOOLEAN NOT NULL DEFAULT FALSE,
    allow_add_project     BOOLEAN DEFAULT FALSE
);

-- 2. USERS
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    employee_id     VARCHAR(50) UNIQUE REFERENCES employee(employee_id) ON DELETE CASCADE,
    username        VARCHAR(100) UNIQUE NOT NULL,
    password        TEXT NOT NULL,
    failed_attempts INTEGER DEFAULT 0,
    locked_until    TIMESTAMPTZ
);

-- 3. PROJECT (Master Directory - Project V1 & Timesheet Picker)
CREATE TABLE IF NOT EXISTS project (
    project_code  VARCHAR(50) PRIMARY KEY,
    project_name  VARCHAR(255) NOT NULL,
    status        VARCHAR(50) DEFAULT 'In progress',
    priority      VARCHAR(50),
    lead_engineer VARCHAR(255),
    trello_link   TEXT
);

-- 4. TIMESHEET
CREATE TABLE IF NOT EXISTS timesheet (
    id             SERIAL PRIMARY KEY,
    emp_id         VARCHAR(50) REFERENCES employee(employee_id) ON DELETE CASCADE,
    emp_name       VARCHAR(255),
    project_code   VARCHAR(50) REFERENCES project(project_code) ON DELETE SET NULL,
    project_name   VARCHAR(255),
    date           DATE NOT NULL,
    hours          DOUBLE PRECISION NOT NULL,
    "Phase"        VARCHAR(20),
    project_status VARCHAR(50),
    comment        VARCHAR(400)
);
CREATE INDEX IF NOT EXISTS idx_timesheet_emp_id ON timesheet(emp_id);
CREATE INDEX IF NOT EXISTS idx_timesheet_project_code ON timesheet(project_code);
CREATE INDEX IF NOT EXISTS idx_timesheet_date ON timesheet(date);
-- Performance composite index for Next.js queries
CREATE INDEX IF NOT EXISTS idx_timesheet_emp_date ON timesheet(emp_id, date DESC);

-- 5. PROJECT_EMPLOYEE
CREATE TABLE IF NOT EXISTS project_employee (
    employee_id  VARCHAR(50) REFERENCES employee(employee_id) ON DELETE CASCADE,
    project_code VARCHAR(50) REFERENCES project(project_code) ON DELETE CASCADE,
    PRIMARY KEY (employee_id, project_code)
);

-- 6. PROJECT_REPORTS (Project Update V2)
CREATE TABLE IF NOT EXISTS project_reports (
    id                     SERIAL PRIMARY KEY,
    project_code           VARCHAR(50) NOT NULL UNIQUE, -- Hardened UNIQUE constraint
    project_code_updated   BOOLEAN NOT NULL DEFAULT FALSE,
    project_name           VARCHAR(255) NOT NULL,
    project_name_updated   BOOLEAN NOT NULL DEFAULT FALSE,
    lead_engineer          VARCHAR(255) NOT NULL,
    lead_engineer_updated  BOOLEAN NOT NULL DEFAULT FALSE,
    priority               VARCHAR(50) NOT NULL,
    priority_updated       BOOLEAN NOT NULL DEFAULT FALSE,
    start_date             DATE,
    start_date_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    end_date               DATE,
    end_date_updated       BOOLEAN NOT NULL DEFAULT FALSE,
    status                 VARCHAR(50) NOT NULL,
    status_updated         BOOLEAN NOT NULL DEFAULT FALSE,
    phase                  VARCHAR(100) NOT NULL,
    phase_updated          BOOLEAN NOT NULL DEFAULT FALSE,
    trello_link            TEXT,
    trello_link_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    prototype_link         TEXT,
    prototype_link_updated BOOLEAN NOT NULL DEFAULT FALSE,
    slack_link             TEXT,
    slack_link_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_bc            SMALLINT CHECK (checkbox_bc IS NULL OR checkbox_bc = 1),
    checkbox_bc_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_trello        SMALLINT CHECK (checkbox_trello IS NULL OR checkbox_trello = 1),
    checkbox_trello_updated BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_wa            SMALLINT CHECK (checkbox_wa IS NULL OR checkbox_wa = 1),
    checkbox_wa_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_ws            SMALLINT CHECK (checkbox_ws IS NULL OR checkbox_ws = 1),
    checkbox_ws_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_days         INTEGER,
    estimated_days_updated BOOLEAN NOT NULL DEFAULT FALSE,
    actual_days            DOUBLE PRECISION,
    actual_days_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    notes                  TEXT DEFAULT NULL,
    notes_updated          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_reports_code ON project_reports(project_code);
CREATE INDEX IF NOT EXISTS idx_project_reports_lead_status ON project_reports(lead_engineer, status);
DROP TRIGGER IF EXISTS trigger_project_reports_updated_at ON project_reports;
CREATE TRIGGER trigger_project_reports_updated_at
    BEFORE UPDATE ON project_reports FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 7. ADD_PROJECT (Staging Portal)
CREATE TABLE IF NOT EXISTS add_project (
    id                BIGSERIAL PRIMARY KEY,
    project_code      VARCHAR(50),
    project_name      VARCHAR(255) NOT NULL,
    priority          VARCHAR(50),
    status            VARCHAR(50) DEFAULT 'Not started',
    lead_engineer     VARCHAR(255),
    phase             VARCHAR(100),
    trello_link       TEXT,
    prototype_link    TEXT,
    slack_link        TEXT,
    estimated_days    INTEGER,
    actual_days       DOUBLE PRECISION,
    start_date        DATE,
    end_date          DATE,
    checkbox_bc       SMALLINT CHECK (checkbox_bc IS NULL OR checkbox_bc = 1),
    checkbox_trello   SMALLINT CHECK (checkbox_trello IS NULL OR checkbox_trello = 1),
    checkbox_wa       SMALLINT CHECK (checkbox_wa IS NULL OR checkbox_wa = 1),
    checkbox_ws       SMALLINT CHECK (checkbox_ws IS NULL OR checkbox_ws = 1),
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by_id     VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL,
    created_by_name   VARCHAR(255),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by_id     VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL,
    updated_by_name   VARCHAR(255),
    fmp_added         BOOLEAN NOT NULL DEFAULT FALSE,
    fmp_added_at      TIMESTAMPTZ,
    fmp_added_by_id   VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL,
    fmp_added_by_name VARCHAR(255),
    is_exported       BOOLEAN DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_add_project_created_at ON add_project(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_add_project_fmp_added ON add_project(fmp_added);
CREATE INDEX IF NOT EXISTS idx_add_project_is_exported ON add_project(is_exported);
CREATE INDEX IF NOT EXISTS idx_add_project_project_code ON add_project(project_code) WHERE project_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_add_project_lead_engineer ON add_project(lead_engineer) WHERE lead_engineer IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_add_project_status ON add_project(status);
DROP TRIGGER IF EXISTS trigger_add_project_updated_at ON add_project;
CREATE TRIGGER trigger_add_project_updated_at
    BEFORE UPDATE ON add_project FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 8. HOLIDAYS
CREATE TABLE IF NOT EXISTS holidays (
    id           SERIAL PRIMARY KEY,
    holiday_date DATE NOT NULL,
    holiday_name VARCHAR(255) NOT NULL,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by   VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL,
    updated_by   VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL,
    deleted_at   TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_holidays_active_date ON holidays(holiday_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(holiday_date);
DROP TRIGGER IF EXISTS trigger_holidays_updated_at ON holidays;
CREATE TRIGGER trigger_holidays_updated_at
    BEFORE UPDATE ON holidays FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 9. EMPLOYEE_HOLIDAY_EXCLUSIONS
CREATE TABLE IF NOT EXISTS employee_holiday_exclusions (
    id          SERIAL PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL REFERENCES employee(employee_id) ON DELETE CASCADE,
    holiday_id  INT NOT NULL REFERENCES holidays(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_holiday_exclusion ON employee_holiday_exclusions(employee_id, holiday_id);
CREATE INDEX IF NOT EXISTS idx_exclusions_emp_holiday ON employee_holiday_exclusions(employee_id, holiday_id);

-- 10. APP_SETTINGS
CREATE TABLE IF NOT EXISTS app_settings (
    key        VARCHAR(100) PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trigger_app_settings_updated_at ON app_settings;
CREATE TRIGGER trigger_app_settings_updated_at
    BEFORE UPDATE ON app_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 11. TIMESHEET_REMINDER_LOGS
CREATE TABLE IF NOT EXISTS timesheet_reminder_logs (
    id              BIGSERIAL PRIMARY KEY,
    employee_id     VARCHAR(50) NOT NULL,
    employee_email  VARCHAR(255) NOT NULL,
    week_start_date DATE NOT NULL,
    reminder_type   VARCHAR(20) NOT NULL CHECK (reminder_type IN ('cron', 'manual')),
    missing_days    JSONB,
    status          SMALLINT NOT NULL DEFAULT 0 CHECK (status IN (1, 0, -1)),
    error_message   TEXT,
    sent_at         TIMESTAMP,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ts_reminder_logs_emp_week ON timesheet_reminder_logs(employee_id, week_start_date);
CREATE INDEX IF NOT EXISTS idx_ts_reminder_logs_status ON timesheet_reminder_logs(status);

-- 12. PROJECT_UPDATE_REMINDER_LOGS (employee_id aligned to VARCHAR(50))
CREATE TABLE IF NOT EXISTS project_update_reminder_logs (
    id              BIGSERIAL PRIMARY KEY,
    employee_id     VARCHAR(50) NOT NULL,
    recipient_email VARCHAR(255) NOT NULL,
    project_ids     JSONB NULL,
    email_subject   VARCHAR(500) NULL,
    email_body      TEXT NULL,
    status          SMALLINT NOT NULL DEFAULT 0 CHECK (status IN (1, 0, -1)),
    error_message   TEXT NULL,
    sent_at         TIMESTAMP NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pu_reminder_logs_emp_id ON project_update_reminder_logs(employee_id);
CREATE INDEX IF NOT EXISTS idx_pu_reminder_logs_status ON project_update_reminder_logs(status);
CREATE INDEX IF NOT EXISTS idx_pu_reminder_logs_sent_at ON project_update_reminder_logs(sent_at);
DROP TRIGGER IF EXISTS update_pu_reminder_logs_updated_at ON project_update_reminder_logs;
CREATE TRIGGER update_pu_reminder_logs_updated_at
    BEFORE UPDATE ON project_update_reminder_logs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 13. REPORT_EMAIL_HISTORY
CREATE TABLE IF NOT EXISTS report_email_history (
    id                  SERIAL PRIMARY KEY,
    sent_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    recipient_emails    TEXT NOT NULL,
    report_period_start DATE NOT NULL,
    report_period_end   DATE NOT NULL,
    status              INTEGER NOT NULL DEFAULT 0 CHECK (status IN (1, 0, -1)),
    error_message       TEXT,
    trigger_type        VARCHAR(20) NOT NULL DEFAULT 'manual',
    sent_by             VARCHAR(100),
    email_subject       TEXT,
    total_employees     INTEGER,
    total_entries       INTEGER,
    total_projects      INTEGER,
    total_days          DECIMAL(10,2)
);
CREATE INDEX IF NOT EXISTS idx_report_email_history_sent_at ON report_email_history(sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_report_email_history_status ON report_email_history(status);

-- 14. USER_2FA
CREATE TABLE IF NOT EXISTS user_2fa (
    id                    BIGSERIAL PRIMARY KEY,
    user_id               TEXT NOT NULL,
    username              TEXT UNIQUE NOT NULL,
    user_type             TEXT NOT NULL CHECK (user_type IN ('admin', 'employee')),
    two_fa_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
    setup_verified        BOOLEAN NOT NULL DEFAULT FALSE,
    encrypted_secret      TEXT,
    recovery_codes_hashed JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_used_timestep    BIGINT,
    failed_attempts       INTEGER NOT NULL DEFAULT 0,
    locked_until          TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_verified_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_2fa_username ON user_2fa(username);
CREATE INDEX IF NOT EXISTS idx_user_2fa_user_id ON user_2fa(user_id);

-- 15. TWO_FACTOR_AUDIT_LOGS
CREATE TABLE IF NOT EXISTS two_factor_audit_logs (
    id              BIGSERIAL PRIMARY KEY,
    event_type      TEXT NOT NULL,
    actor_username  TEXT NOT NULL,
    target_username TEXT NOT NULL,
    user_type       TEXT NOT NULL,
    details         TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_2fa_audit_target ON two_factor_audit_logs(target_username);
CREATE INDEX IF NOT EXISTS idx_2fa_audit_created ON two_factor_audit_logs(created_at DESC);
```

#### Script B: `qa_seed_data.sql` (Anonymized QA Test Data)
> **Note:** Replace `$2b$10$QA_BCRYPT_HASH_REPLACE_ME` with a bcrypt hash generated locally for your QA test password (e.g. `node -e "console.log(require('bcryptjs').hashSync('QaTestPass!123', 10))"`). If testing the *legacy Streamlit* app against QA, `project.project_name` and `timesheet.project_name` fall back gracefully via `decrypt_data()` (which returns plaintext if decryption fails), or can be encrypted using the QA Fernet key.

```sql
-- =============================================================================
-- QA DATABASE ANONYMIZED TEST SEED DATA
-- =============================================================================

-- 1. Employees (Admin + Standard, Permitted, Intern, Inactive personas)
INSERT INTO employee (employee_id, employee_name, slack_id, email, status, emp_type, project_update_access, allow_add_project)
VALUES
    ('admin', 'System Administrator', NULL, 'qa-admin@example.test', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA101', 'Alice Tester', 'U_QA_101', 'alice.tester@example.test', 1, 'Full-Time Employee', FALSE, FALSE),
    ('QA102', 'Bob Editor', 'U_QA_102', 'bob.editor@example.test', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA103', 'Charlie Intern', 'U_QA_103', 'charlie.intern@example.test', 1, 'Intern', FALSE, FALSE),
    ('QA104', 'Dana Inactive', 'U_QA_104', 'dana.inactive@example.test', 0, 'Full-Time Employee', FALSE, FALSE)
ON CONFLICT (employee_id) DO NOTHING;

-- 2. Users (All QA passwords set to generated bcrypt hash of QaTestPass!123)
INSERT INTO users (employee_id, username, password, failed_attempts, locked_until)
VALUES
    ('admin', 'admin', '$2b$10$QA_BCRYPT_HASH_REPLACE_ME', 0, NULL),
    ('QA101', 'alice tester', '$2b$10$QA_BCRYPT_HASH_REPLACE_ME', 0, NULL),
    ('QA102', 'bob editor', '$2b$10$QA_BCRYPT_HASH_REPLACE_ME', 0, NULL),
    ('QA103', 'charlie intern', '$2b$10$QA_BCRYPT_HASH_REPLACE_ME', 0, NULL),
    ('QA104', 'dana inactive', '$2b$10$QA_BCRYPT_HASH_REPLACE_ME', 0, NULL)
ON CONFLICT (username) DO NOTHING;

-- 3. Leave & Project Master Records
INSERT INTO project (project_code, project_name, status, priority, lead_engineer, trello_link)
VALUES
    ('LEAVE-CL', 'Casual Leave (CL)', 'Leave', NULL, NULL, NULL),
    ('LEAVE-SL', 'Sick Leave (SL)', 'Leave', NULL, NULL, NULL),
    ('LEAVE-PL', 'Earned/Paid Leave (PL)', 'Leave', NULL, NULL, NULL),
    ('LEAVE-UL', 'Unpaid Leave (UL)', 'Leave', NULL, NULL, NULL),
    ('HOLIDAY',  'Holiday', 'Holiday', NULL, NULL, NULL),
    ('9001', 'QA Customer Portal Redesign', 'In progress', '1', 'Bob Editor', 'https://trello.com/b/qa9001'),
    ('9002', 'QA API Billing Integration', 'In testing', '1.1', 'Alice Tester', 'https://trello.com/b/qa9002'),
    ('9003', 'QA Legacy Archive Migration', 'Complete', '2', 'Bob Editor', 'https://trello.com/b/qa9003')
ON CONFLICT (project_code) DO NOTHING;

-- 4. Project Reports (Project Update V2)
INSERT INTO project_reports (
    project_code, project_name, lead_engineer, priority, start_date, end_date, status, phase,
    trello_link, prototype_link, slack_link, checkbox_bc, checkbox_trello, checkbox_wa, checkbox_ws,
    estimated_days, actual_days, notes, status_updated
)
VALUES
    ('9001', 'QA Customer Portal Redesign', 'Bob Editor', '1', CURRENT_DATE - INTERVAL '5 days', CURRENT_DATE + INTERVAL '14 days',
     'In progress', 'Development', 'https://trello.com/b/qa9001', 'https://figma.com/file/qa9001', 'https://slack.com/archives/C9001',
     NULL, NULL, NULL, NULL, 19, 3.5, 'QA seeded active project', TRUE),
    ('9002', 'QA API Billing Integration', 'Alice Tester', '1.1', CURRENT_DATE - INTERVAL '10 days', CURRENT_DATE + INTERVAL '5 days',
     'In testing', 'Testing', 'https://trello.com/b/qa9002', NULL, NULL,
     NULL, NULL, 1, NULL, 15, 6.0, 'WA unchecked to test validation reminders', FALSE),
    ('9003', 'QA Legacy Archive Migration', 'Bob Editor', '2', CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE - INTERVAL '2 days',
     'Complete', 'Deployment', 'https://trello.com/b/qa9003', 'https://figma.com/file/qa9003', 'https://slack.com/archives/C9003',
     NULL, NULL, NULL, NULL, 28, 26.0, 'Completed benchmark project', FALSE)
ON CONFLICT (project_code) DO NOTHING;

-- 5. Add Project Staging Records
INSERT INTO add_project (
    project_code, project_name, priority, status, lead_engineer, phase,
    trello_link, start_date, end_date, estimated_days, created_by_id, created_by_name, fmp_added, is_exported
)
VALUES
    ('STG-9101', 'QA Staged Non-Exported App', '1', 'Not started', 'Bob Editor', 'Analysis',
     'https://trello.com/b/stg9101', CURRENT_DATE, CURRENT_DATE + INTERVAL '10 days', 10, 'QA102', 'Bob Editor', FALSE, FALSE),
    ('STG-9102', 'QA Staged Exported Service', '2', 'In progress', 'Alice Tester', 'Design',
     'https://trello.com/b/stg9102', CURRENT_DATE, CURRENT_DATE + INTERVAL '7 days', 7, 'admin', 'System Administrator', TRUE, TRUE);

-- 6. Assignments
INSERT INTO project_employee (employee_id, project_code)
VALUES ('QA101', '9001'), ('QA101', '9002'), ('QA102', '9001')
ON CONFLICT DO NOTHING;

-- 7. Sample Timesheet Work & Leave Entries (Current Week)
INSERT INTO timesheet (emp_id, emp_name, project_code, project_name, date, hours, "Phase", project_status, comment)
VALUES
    ('QA101', 'Alice Tester', '9001', 'QA Customer Portal Redesign', CURRENT_DATE, 6.0, '3', 'In progress', 'QA seeded work log'),
    ('QA101', 'Alice Tester', 'LEAVE-CL', 'Casual Leave (CL)', CURRENT_DATE - INTERVAL '1 day', 8.0, '1', 'Approved Leave', 'QA seeded casual leave'),
    ('QA102', 'Bob Editor', '9001', 'QA Customer Portal Redesign', CURRENT_DATE, 8.0, '3', 'In progress', 'QA seeded full day');

-- 8. Sample Holiday + Employee Exclusion
INSERT INTO holidays (holiday_date, holiday_name, is_active, created_by)
VALUES (CURRENT_DATE + INTERVAL '20 days', 'QA Public Holiday', TRUE, 'admin')
ON CONFLICT DO NOTHING;

-- 9. Default App Settings (including migrated weekly_lockout_schedule)
INSERT INTO app_settings (key, value)
VALUES
    ('timesheet_reminder_enabled', 'false'),
    ('timesheet_reminder_days', 'thu'),
    ('timesheet_reminder_time', '10:00'),
    ('report_email_enabled', 'false'),
    ('report_email_recipients', '[]'),
    ('report_email_day', 'fri'),
    ('report_email_time', '17:00'),
    ('report_email_timezone', 'UTC'),
    ('report_email_date_range_filter', 'last_week'),
    ('add_project_permissions', '{"QA102": true}'),
    ('weekly_lockout_schedule', '{"SUN":false,"MON":false,"TUE":false,"WED":false,"THU":false,"FRI":false,"SAT":false}')
ON CONFLICT (key) DO NOTHING;

-- 10. 2FA Initial States (Disabled by default for QA baseline)
INSERT INTO user_2fa (user_id, username, user_type, two_fa_enabled, setup_verified)
VALUES
    ('admin', 'admin', 'admin', FALSE, FALSE),
    ('QA101', 'alice tester', 'employee', FALSE, FALSE)
ON CONFLICT (username) DO NOTHING;
```

---

## 7. Current Workflow Documentation

1. **Auth & 2FA Flow (`login_page.py`, `auth_service.py`, `employee_2fa_page.py`, `admin_2fa_page.py`):**
   - Select username (`get_all_users()`) -> submit password -> check `locked_until` & `verify_password()` -> if `user_2fa.two_fa_enabled`: route to Setup (`setup_verified == false`) or Verify (`setup_verified == true`), verify 6-digit TOTP or recovery code -> issue session token -> land on Timesheet Entries.
2. **Timesheet & Leave Flow (`timesheet_page/__init__.py`, `dialogs.py`):**
   - Filter (`This Week` default, `Last Week`, `Current 4 Week Cycle`, `Previous 4 Week Cycle`, `Custom Range`, Employee, Project) -> sort (`date`, `project_code`, `project_name` + `id` tie-breaker) -> paginate (`10/page`).
   - Employee `Add Entry`: filters `project` by `In-Progress` vs `Complete` (`status != 'Complete'` vs `== 'Complete'`), searches substring, requires non-empty `Comment` (`<=400` chars), `hours > 0 && <= 24`, `date <= end_of_week`, checks no `LEAVE-` or active `holiday` on that date.
   - Employee `Add Leave`: loops daily `start_date..end_date`, ensures leave project codes exist in `project`, inserts `8.0h` entries (`LEAVE-CL/SL/PL/UL` or `HOLIDAY`).
   - Holiday Override: `get_timesheets()` injects virtual `HOLIDAY-<h_id>-<emp_id>` rows alongside physical `HOLIDAY-<id>` rows; deleting `HOLIDAY-...` calls `exclude_holiday_for_employee()` (note: physical vs virtual holiday row mismatch is documented in Risks!).
3. **Unified Project Import Flow (`import_page.py`, `project_update_import_validator.py`, `queries.py` L1171–1508):**
   - Reads `.xlsx`/`.xls`/`.csv` (`dtype=str`, custom NA list) -> `validate_project_updates_import(df)` compares normalized incoming values vs `project_reports` where `*_updated == true` -> shows red Conflict Preview if mismatches/manual updates exist -> on commit (`import_project_updates(df)`): deduplicates `project_code` within file (`seen_codes_in_file`), maps `Lead engineer` ID/name to canonical `employee_name`, parses priority/dates/checkboxes/rounded `actual_days`, upserts core fields into `project` (Fernet-encrypting `project_name`), updates or inserts deduplicated rows into `project_reports` clearing `*_updated` flags for sheet-present columns.
4. **Project Update V2 & Add Project Flows (`project_update_page_v2.py`, `add_project_page.py`, React components):**
   - Project V2 filters out rows whose `lead_engineer` is not in `employee.employee_name` (`project_update_page_v2.py` L644!). Enforces `read_only` when employee inactive, lacks `project_update_access`, or weekday blocked in lockout schedule (Admin exempt).
   - Client-side validation runs before emitting `{ action: "save", edits }`.
5. **Reports Flow (`reports_page.py`, `chart_helpers.py`):**
   - Excludes `admin` and `emp_type == 'Intern'` and inactive employees (`status != 1`). Converts `hours / 8.0` to `days`, excludes `LEAVE-` and `HOLIDAY` from charts, splits bars `> 15d` into 15-day rows (`get_bar_day_segments`), generates ReportLab PDFs and OpenPyXL styled summaries.
6. **Help-Documentation Discrepancies Observed:** 13 documented mismatches exist between `help-documentation/` and code (e.g., 8 vs 12 char password minimum; "no logout button" vs `🚪 Logout`; "Auto-save" vs explicit `Save Changes`; Admin `Add Entry` hidden; Leave types `Annual/Other` vs `Casual/Earned`; `weekly lockout` only affecting Project Update V2 rather than Timesheets). Target Next.js migration **must preserve actual code behavior** unless product owners explicitly approve changing a rule.

---

## 8. Proposed Technology Stack

| Layer | Technology | Rationale & Compatibility With Existing App |
|---|---|---|
| **Frontend & Routing** | **Next.js (App Router, `15.x`) + React `19` / `18`** | Unifies Streamlit shell + the 3 embedded React custom components (`project_update_react`, `add_project_react`, `help_react`) into native React pages with URL-based routing (`/timesheets`, `/projects`, `/project-updates`, `/add-project`, `/employees`, `/reports`, `/import`, `/settings`, `/security/2fa`, `/help`) — eliminating iframe height hacks and full-page reruns. |
| **Language** | **TypeScript (`5.x`, strict)** | Type safety shared across Zod schemas, Route Handlers, Services, Repositories, and React UI. |
| **Backend API** | **Next.js Route Handlers (`app/api/**/route.ts`)** | RESTful JSON/binary endpoints running on Node.js runtime on Vercel. |
| **Styling & UI** | **Tailwind CSS + Lucide React** (`lucide-react` already used in React components) | Preserves clean Tailwind aesthetic (matches `frontend/timesheet_v2` direction & existing CSS tokens) with minimal dependencies. |
| **Database** | **Existing Supabase PostgreSQL** | Zero database engine migration; retains existing tables, triggers, indexes, and historical data. |
| **ORM / Data Access** | **Prisma ORM** (over Supabase PgBouncer transaction pooler) | Introspects existing PostgreSQL tables cleanly (`prisma db pull`), enforces typed queries, handles `$transaction` cleanly for multi-table imports & holidays, and prevents SQL injection. *(Alternative: Drizzle ORM if ultra-light cold starts preferred; Prisma recommended for schema introspection + transactional clarity).* |
| **Validation** | **Zod** | Single schema definition reused across API request validation and React form feedback. |
| **Auth & 2FA** | **Custom HttpOnly Encrypted/Signed Cookie Session (`jose` JWE/JWT) + `bcryptjs` + `otplib` + `qrcode`** | Matches existing DB schema (`users`, `user_2fa`) without forcing migration to Supabase Auth (`auth.users`) and losing existing usernames/2FA/lockout mechanics; keeps Fernet compatibility (`crypto` / `fernet` npm helper) for existing encrypted `project_name` and legacy `users.password` during cutover. |
| **Excel & PDF** | **`exceljs`** (Excel read/write/styling) + **React SVG/Recharts or `@plotly/react` + `@react-pdf/renderer` / `pdfkit`** | Replaces `openpyxl` (including yellow cell fills & styled summary borders) and `reportlab`/`kaleido` purely in Node.js with zero Python or headless-Chrome dependency on Vercel. |
| **Deployment & Cron** | **Vercel + Vercel Cron / GitHub Actions** | Replaces `APScheduler` daemon threads with HTTP-triggered cron endpoints secured by `CRON_SECRET`. |

---

## 9. Target Architecture

Separate the codebase into 7 strict layers:

1. **Presentation Layer (`src/app/(dashboard)/**`, `src/components/**`)**: Next.js Server & Client Components rendering pages, filters, inline grids, modals, charts, and calling REST APIs via typed client hooks. Zero DB imports.
2. **Authentication & Authorization Layer (`src/lib/auth/**`, `src/middleware.ts`)**: Verifies signed HttpOnly session cookies, enforces `2fa_verified` completion before protected routes/APIs, resolves active user status & permissions (`admin`, `project_update_access`, `allow_add_project`), and enforces rate limiting.
3. **API Layer (`src/app/api/**/route.ts`)**: Thin REST Route Handlers responsible ONLY for HTTP method routing, Zod input parsing, invoking Auth guards, calling Service functions, and mapping errors to consistent HTTP status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `423`, `500`).
4. **Business Logic / Service Layer (`src/services/**`)**: Framework-agnostic TypeScript modules containing all validations, 4-week cycle calculations, EST/actual rounding, import conflict detection & deduplication, TOTP/recovery verification, report aggregations, and reminder rules.
5. **Data Access / Repository Layer (`src/repositories/**`)**: Encapsulates all Prisma queries, transactions (`prisma.$transaction`), and Fernet field encryption/decryption mappers.
6. **Database Layer (`prisma/schema.prisma` -> Supabase PostgreSQL)**: Relational store with FK integrity, partial unique holiday index, unique `project_reports.project_code`, and triggers.
7. **Integration Layer (`src/integrations/**`)**: Nodemailer SMTP adapter (with TLS enabled!), ExcelJS parser/builder, and PDF generator.

### 9.1 Mobile & Multi-Device Responsive UI Architecture

Unlike the existing Streamlit layout (which forces fixed iframe widths and wide horizontal tables), the Next.js application must provide a consistent responsive experience across **Mobile (`<640px`, `sm`)**, **Tablet (`640px–1023px`, `md`)**, **Laptop (`1024px–1279px`, `lg`)**, and **Desktop (`>=1280px`, `xl`)** breakpoints using Tailwind CSS mobile-first utilities:

| Area | Mobile (`<640px`) & Tablet (`640–1023px`) Behavior | Laptop / Desktop (`>=1024px`) Behavior | Implementation Notes |
|---|---|---|---|
| **Navigation Shell (`Sidebar`)** | Collapsible off-canvas slide-over drawer triggered from a sticky top mobile app bar (`☰ Menu` + Brand + User avatar) | Persistent `256px` left sidebar with fixed bottom Profile/Password/Logout popover | Backdrop close on outside tap or route change; zero horizontal overflow |
| **Help Banner** | Compact single-line collapsible alert with icon-only or compact `Help` pill button | Full horizontal gradient banner + right-aligned `❓ Help` pill | Never pushes primary page actions below the fold on mobile |
| **Timesheet Entries** | Stacked mobile entry cards showing Date/Code header, Project/Comment body, Phase/Hours badges, and `44x44px` touch action buttons; full-screen bottom-sheet/drawer modals for `Add Entry` & `Add Leave` | Clean 5-column responsive table (`10 rows/page`) + centered dialogs | Use `inputMode="decimal"` for hours and native `<input type="date">` on touch devices |
| **Project V1, V2 & Add Project Grids** | Toggleable **Card List View** (default `<768px`) OR horizontally scrollable table with **sticky `CODE` + `PROJECT NAME`** columns; sticky bottom action bar for `Save Changes (N)` | Multi-column inline-editable data grid with collapsible filter grid (`1->2->5` columns via Tailwind `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5`) | Eliminates current iframe horizontal clipping on mobile/tablet |
| **Employees, Import & Settings** | Horizontally scrollable `st`-free tab bar (`overflow-x-auto whitespace-nowrap`), stacked single-column upload cards & forms (`grid-cols-1 md:grid-cols-2`) | 2x2 Import grid, 7-column `SUN..SAT` lockout grid (`grid-cols-2 sm:grid-cols-4 lg:grid-cols-7`) | All checkboxes/toggles enforce minimum `44x44px` hit areas (WCAG 2.2) |
| **Reports & Analytics** | `2x2` KPI metric grid (`grid-cols-2 lg:grid-cols-4`), full-width responsive chart containers (`aspect-square` / dynamic height), `Employee Details` table with frozen `Employee Name` column | 4-col KPI row + full-width Pie & Bar charts + full attendance matrix | Export options collapse cleanly into an accessible dropdown menu |
| **2FA Setup & Verification** | Centered full-width card (`max-w-md w-full px-4`), stacked QR code above manual Base32 copy-to-clipboard button, `inputMode="numeric"` + `autoComplete="one-time-code"` for 6-digit TOTP | 2-column QR + step instructions card | Supports iOS/Android OS autofill from password managers/authenticators |

---

## 10. Architecture Diagram

```mermaid
flowchart TB
    Browser["Browser (Next.js App Router UI + React 19 + Tailwind)"] -->|HTTPS + HttpOnly Cookie| Middleware["Next.js Middleware (Auth & 2FA Gate)"]
    Middleware --> API["Next.js Route Handlers (/api/* + Zod Validation)"]
    Cron["Vercel Cron / GitHub Actions"] -->|Bearer CRON_SECRET| CronAPI["/api/cron/* Route Handlers"]

    API --> AuthZ["Auth & RBAC Guard Service"]
    API --> Services["Business Logic / Service Layer (src/services/*)"]
    CronAPI --> Services

    Services --> Crypto["Crypto / TOTP Helpers (bcryptjs, otplib, Fernet)"]
    Services --> Integrations["Integration Layer (Nodemailer SMTP, ExcelJS, PDFKit)"]
    Services --> Repos["Data Access / Repository Layer (Prisma)"]

    Repos -->|Pooled TLS PostgreSQL| DB["Supabase PostgreSQL (Existing Schema + Fixes)"]
    Integrations -->|TLS SMTP| Mail["SMTP Mail Server"]
```

---

## 11. REST API Specification

All protected endpoints require a valid authenticated & 2FA-verified HttpOnly session cookie (`401 Unauthorized` if missing/expired, `403 Forbidden` if pending 2FA or insufficient permissions).

> **Note on Candidate API Groups:** Per source inspection, **Timesheet Approval/Rejection** and **Task APIs** do **not** exist in the Streamlit app and are omitted from active endpoints (see Section 19).

### 11.1 Standard Error Response Format
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Comment is required. Please provide details before submitting.",
    "details": [{ "field": "comment", "issue": "Required non-empty string" }]
  }
}
```

### 11.2 Authentication & 2FA APIs

| API ID | Method | Endpoint | Purpose | Auth / Perms | Source Streamlit Ref |
|---|---|---|---|---|---|
| `API-AUTH-01` | `GET` | `/api/auth/users` | Populate Login username selector (usernames + display names only; NO passwords!) | Public | `login_page.py` L14–29 (`get_all_users`) |
| `API-AUTH-02` | `POST` | `/api/auth/login` | Validate credentials, enforce 5-attempt / 15-min lockout, trigger 2FA gate or issue session cookie | Public | `auth_service.py` L84–130, `login_page.py` L41–62 |
| `API-AUTH-03` | `POST` | `/api/auth/logout` | Clear HttpOnly session cookie & pending 2FA cookie | Authenticated / Pending 2FA | `sidebar.py` L194, `auth_service.py` L240 |
| `API-AUTH-04` | `GET` | `/api/auth/me` | Return current user profile, role, active flag, permissions (`project_update_access`, `allow_add_project`), 2FA status | Authenticated | `auth_service.py` L115–123, `app.py` L98 |
| `API-AUTH-05` | `POST` | `/api/auth/change-password` | Verify current password & rotate to 12+ char complex password (`bcrypt`) | Authenticated | `dialogs.py` L20–49 (`update_password_dialog`) |
| `API-AUTH-06` | `POST` | `/api/auth/2fa/setup` | Generate Base32 TOTP secret, QR Data URL, 8 recovery codes; persist pending setup | Authenticated or Pending 2FA (`setup` mode) | `employee_2fa_page.py` L33–43, `admin_2fa_page.py` L33–43 |
| `API-AUTH-07` | `POST` | `/api/auth/2fa/activate` | Verify initial 6-digit TOTP code (`±1` step) and activate `two_fa_enabled=true, setup_verified=true` | Authenticated or Pending 2FA (`setup` mode) | `queries.py` L2545 (`activate_user_2fa`) |
| `API-AUTH-08` | `POST` | `/api/auth/2fa/verify` | Verify 6-digit TOTP (with `last_used_timestep` replay check) OR consume `XXXX-XXXX` recovery code; enforce 5-attempt 15-min lock; upgrade cookie to full session | Pending 2FA (`verify` mode) | `employee_2fa_page.py` L199–241, `queries.py` L2628 |
| `API-AUTH-09` | `POST` | `/api/auth/2fa/disable` | Self-service disable 2FA for logged-in user | Authenticated | `employee_2fa_page.py` L102, `admin_2fa_page.py` L98 |

**Example `POST /api/auth/login` Request & Responses:**
```json
// Request
{ "username": "john.doe", "password": "ExamplePassword!1" }

// Response 200 (2FA not required)
{
  "status": "AUTHENTICATED",
  "user": { "employeeId": "101", "username": "john.doe", "employeeName": "John Doe", "role": "employee", "projectUpdateAccess": false, "allowAddProject": false }
}

// Response 200 (2FA required)
{
  "status": "2FA_REQUIRED",
  "mode": "verify",
  "role": "employee"
}

// Response 423 (Locked after 5 failed attempts)
{ "error": { "code": "ACCOUNT_LOCKED", "message": "Account locked for security. Please try again in 14 min." } }
```

### 11.3 Employee APIs

| API ID | Method | Endpoint | Purpose | Auth / Perms | Source Streamlit Ref |
|---|---|---|---|---|---|
| `API-EMP-01` | `GET` | `/api/employees` | List employees (filters: `search`, `excludeAdmin`, `activeOnly`); **never returns passwords** | Authenticated (Admin gets full directory; Employee gets ID/name list for dropdowns) | `queries.py` L9–35, L99–133, `employees_page.py` L27–78 |
| `API-EMP-02` | `POST` | `/api/employees` | Create employee + user account (`bcrypt` initial password, unique email check) | Admin only | `employees_page.py` L80–103, `queries.py` L1645 |
| `API-EMP-03` | `GET` | `/api/employees/[employeeId]` | Fetch single employee record | Admin only | `queries.py` L135 |
| `API-EMP-04` | `PATCH` | `/api/employees/[employeeId]` | Update employee name, email, slack_id, emp_type, status (`1=Active`, `0=Inactive`); inactive lock enforced unless status changing to `1` | Admin only | `employees_page.py` L105–143, `queries.py` L1679 |
| `API-EMP-05` | `PATCH` | `/api/employees/[employeeId]/2fa` | Admin enable or disable 2FA for non-admin employee | Admin only | `employees_page.py` L188–203, `queries.py` L2590 |
| `API-EMP-06` | `GET` | `/api/employees/2fa/audit-logs` | Retrieve recent `two_factor_audit_logs` | Admin only | `employees_page.py` L205–211, `queries.py` L2436 |

**Example `POST /api/employees` Request & Response:**
```json
// Request
{
  "employeeId": "105",
  "employeeName": "Jane Smith",
  "email": "jane.smith@example.com",
  "slackId": "U98765",
  "empType": "Full-Time Employee",
  "status": 1
}

// Response 201
{ "message": "Employee created successfully", "employee": { "employeeId": "105", "username": "jane smith", "status": 1 } }
```

### 11.4 Project V1, Project Update V2 & Add Project APIs

| API ID | Method | Endpoint | Purpose | Auth / Perms | Source Streamlit Ref |
|---|---|---|---|---|---|
| `API-PROJ-01` | `GET` | `/api/projects` | Fetch master projects (`project` table, decrypted `project_name`, excludes `LEAVE-`, optional `statusFilter` & `search`) | Authenticated | `pages/projects_page.py`, `queries.py` L51–64 |
| `API-PROJ-02` | `GET` | `/api/project-updates` | Fetch `project_reports` joined/filtered by valid `lead_engineer` names, plus `lastModified`, `readOnly` state (lockout + permission + active status) | Authenticated | `pages/project_update_page_v2.py` L589–673, `queries.py` L792 |
| `API-PROJ-03` | `PATCH` | `/api/project-updates` | Batch save edited project rows, running server validation (`start <= end`, no past `end_date` for active statuses, Trello URL, `est_days`, 4 checkboxes, `actual > 1 && Not started`) & setting `<field>_updated = true` | Admin OR (Active Employee with `project_update_access` AND current day unlocked) | `project_update_page_v2.py` L524–559, `ProjectUpdateComponent.jsx` L280–346 |
| `API-PROJ-04` | `GET` | `/api/project-updates/export` | Download `.xlsx` (`scope=all \| updated`, yellow fill on `*_updated=true`, lead engineer mapped to `employee_id`) | Authenticated | `project_update_page_v2.py` L71–273 |
| `API-PROJ-05` | `POST` | `/api/project-updates/reminders` | Send PDF validation reminder emails to selected Lead Engineers & log to `project_update_reminder_logs` | Admin only | `project_update_page_v2.py` L276–448, `email_service.py` L118 |
| `API-PROJ-06` | `GET` | `/api/project-assignments` | Fetch employee-project assignments (`project_employee`) | Admin / Authenticated own | `queries.py` L488–535 |
| `API-PROJ-07` | `POST` / `DELETE` | `/api/project-assignments` | Assign or revoke employee-project mapping | Admin only | `queries.py` L466–486 |
| `API-ADDPROJ-01` | `GET` | `/api/add-projects` | List staged `add_project` rows (`exportFilter=all \| exported \| non-exported`) | Admin OR `allow_add_project=true` | `pages/add_project_page.py`, `queries.py` L808 |
| `API-ADDPROJ-02` | `POST` | `/api/add-projects/batch-save` | Create new (`_isNew`) and update existing staged projects with duplicate `project_code` check & required fields validation | Active Employee with `allow_add_project` OR Admin | `pages/add_project_page.py` L352–420 |
| `API-ADDPROJ-03` | `POST` | `/api/add-projects/bulk-delete` | Hard-delete selected `add_project` IDs | Active Employee with `allow_add_project` OR Admin | `pages/add_project_page.py` L422–434, `queries.py` L1056 |
| `API-ADDPROJ-04` | `PATCH` | `/api/add-projects/export-status` | Mark selected IDs as `exported` (`true`) or `non-exported` (`false`) | Admin only | `pages/add_project_page.py` L466–496, `queries.py` L958–1038 |
| `API-ADDPROJ-05` | `GET` | `/api/add-projects/export` | Download `.xlsx` in `format=fmp \| ts` for filtered IDs | Admin OR `allow_add_project=true` | `pages/add_project_page.py` L108–269 |

### 11.5 Timesheet & Leave APIs

| API ID | Method | Endpoint | Purpose | Auth / Perms | Source Streamlit Ref |
|---|---|---|---|---|---|
| `API-TS-01` | `GET` | `/api/timesheets` | Fetch timesheet entries (`startDate`, `endDate`, `empId`, `projectCode`, `includeHolidays=true`) + dynamically synthesize missing un-excluded holidays | Authenticated (Employee locked to own `employee_id`; Admin any) | `timesheet_page/__init__.py` L174, `queries.py` L274–371 |
| `API-TS-02` | `POST` | `/api/timesheets` | Create work timesheet entry (`hours > 0 && <= 24`, mandatory `comment <= 400`, `date <= end_of_week`, blocks leave dates & active holidays) | Active Employee (own ID) | `dialogs.py` L52–216, `queries.py` L143–182 |
| `API-TS-03` | `PATCH` | `/api/timesheets/[id]` | Edit work or leave entry (`start_of_week..end_of_week` for Employee; unrestricted dates for Admin) | Active Owner (current week) OR Admin | `dialogs.py` L284–468, L523–613, `queries.py` L403–444 |
| `API-TS-04` | `DELETE` | `/api/timesheets/[id]` | Delete work/leave row OR override virtual/physical holiday (`HOLIDAY-*` triggers `exclude_holiday_for_employee`) | Active Owner (current week / holiday) OR Admin | `timesheet_page/__init__.py` L616–640, `queries.py` L373–401 |
| `API-TS-05` | `POST` | `/api/timesheets/[id]/duplicate` | Clone entry (inherits date/project/phase/hours/comment; applies leave/holiday guards) | Active Owner OR Admin | `timesheet_page/__init__.py` L641–667 |
| `API-TS-06` | `POST` | `/api/timesheets/leave` | Create single/multi-day leave (`Casual`, `Sick`, `Earned/Paid`, `Unpaid`, `Holiday`) | Active Employee (own ID) | `dialogs.py` L470–521, `queries.py` L226–272 |
| `API-TS-07` | `GET` | `/api/timesheets/export` | Export filtered timesheets as clean `.xlsx` (excludes `LEAVE-` and `HOLIDAY`) | Authenticated | `timesheet_page/__init__.py` L266–316 |
| `API-TS-08` | `POST` | `/api/timesheets/reminders` | Manually scan Mon–Fri working days (excluding holidays & leaves/entries) and email missing-timesheet reminders | Admin only | `timesheet_page/__init__.py` L40–70, `timesheet_reminder_service.py` |

**Example `POST /api/timesheets` Request & Error/Success Responses:**
```json
// Request
{
  "projectCode": "1061",
  "date": "2026-12-03",
  "hours": 4,
  "phase": "Development",
  "comment": "Implemented API route handlers"
}

// Response 201
{ "id": 8412, "message": "Entry added successfully." }

// Response 409 (Active Holiday conflict)
{
  "error": {
    "code": "HOLIDAY_CONFLICT",
    "message": "This date (2026-12-03) is configured as a Holiday ('Company Day'). If you worked on this day, please remove the holiday entry from your timesheet first."
  }
}
```

### 11.6 Reports, Imports, Settings, Holidays & Cron APIs

| API ID | Method | Endpoint | Purpose | Auth / Perms | Source Streamlit Ref |
|---|---|---|---|---|---|
| `API-RPT-01` | `GET` | `/api/reports/summary` | Compute KPI metrics, pie & bar datasets, and Employee Details Mon–Sun/Mon–Fri attendance matrix | Admin only | `pages/reports_page.py` L130–248, L337–427, L515–680 |
| `API-RPT-02` | `GET` | `/api/reports/export` | Download report (`type=summary-xlsx \| phase-xlsx \| incomplete-json \| pie-pdf \| bar-pdf`) | Admin only | `pages/reports_page.py` L496–509, L786–798, L859–968 |
| `API-RPT-03` | `POST` | `/api/reports/email` | Generate & send report email with Bar Chart PDF attachment using configured or custom dates | Admin only | `pages/reports_page.py` L271–333, `report_email_service.py` L215 |
| `API-IMP-01` | `POST` | `/api/imports/employees` | Parse `.xlsx/.csv`, validate `a__Serial, Name, Slack ID, Email` & unique emails, upsert `employee` + `users` | Admin only | `import_page.py` L35–46, `queries.py` L679 |
| `API-IMP-02` | `POST` | `/api/imports/projects/validate` | Analyze Excel/CSV against `project_reports` `*_updated` flags; return mismatch table & unrecognised columns | Admin only | `import_page.py` L77–175, `project_update_import_validator.py` |
| `API-IMP-03` | `POST` | `/api/imports/projects/commit` | Deduplicate `project_code`, upsert `project`, update/insert deduplicated `project_reports` | Admin only | `import_page.py` L190–203, `queries.py` L1171–1508 |
| `API-IMP-04` | `POST` | `/api/imports/assignments` | Upsert `project_employee` mappings | Admin only | `import_page.py` L49–61, `queries.py` L770 |
| `API-IMP-05` | `POST` / `GET` | `/api/imports/samples/[type]` | Download sample `.xlsx` template (`employees \| projects \| assignments \| holidays`) | Admin only | `import_page.py` L43–244 |
| `API-SET-01` | `GET` / `PUT` | `/api/settings/lockout` | Read/save 7-day `SUN..SAT` weekly lockout booleans (moved from JSON file to `app_settings`) | Authenticated (GET) / Admin (PUT) | `settings_page.py` L27–82, `lockout_helpers.py` |
| `API-SET-02` | `PATCH` | `/api/settings/permissions` | Toggle `project_update_access` and `allow_add_project` for an employee | Admin only | `settings_page.py` L84–186, `queries.py` L1544–1616 |
| `API-SET-03` | `GET` / `PUT` | `/api/settings/reminders` | Read/save timesheet reminder cron enabled, days, time | Admin only | `settings_page.py` L188–307 |
| `API-SET-04` | `GET` / `PUT` | `/api/settings/reports` | Read/save automatic report schedule, date range filter, recipients | Admin only | `report_settings_panel.py` L16–325 |
| `API-SET-05` | `POST` | `/api/settings/reports/test-email` | Send test email to first configured recipient | Admin only | `report_settings_panel.py` L327–336, `email_service.py` L568 |
| `API-HOL-01` | `GET` / `POST` | `/api/holidays` | List active holidays by year; create holiday + physical `HOLIDAY-<id>` timesheet rows for active employees | Authenticated (GET) / Admin (POST) | `settings_page.py` L334–435, `queries.py` L1925–2051 |
| `API-HOL-02` | `PATCH` / `DELETE` | `/api/holidays/[id]` | Update holiday or soft-delete holiday + remove its `HOLIDAY-<id>` rows | Admin only | `queries.py` L2053–2108 |
| `API-HOL-03` | `POST` | `/api/holidays/import` | Bulk-validate (`date`, `holiday name`, <=255 chars, no in-file/DB duplicates) & insert holidays + physical rows | Admin only | `import_page.py` L224–245, `dialogs.py` L685, `queries.py` L2110 |
| `API-CRON-01` | `POST` | `/api/cron/run` | Trigger `weekly-report`, `reminders`, and/or `cleanup` (28-day retention) | `Authorization: Bearer $CRON_SECRET` | `automated_scheduler.py`, `scheduler_service.py` |

---

## 12. Python-to-TypeScript Business Logic Mapping

| Existing Python File | Existing Function | Business Responsibility | Target TypeScript File | Target Function | Migration Notes |
|---|---|---|---|---|---|
| `services/auth_service.py` | `login_user`, `verify_password`, `is_password_strong` | Lockout check (5 fails = 15 min), bcrypt/Fernet verification, 12-char password policy | `src/services/auth.service.ts` | `authenticateUser`, `verifyPassword`, `validatePasswordStrength` | Replace URL `?session=` token with HttpOnly JWE cookie; progressively re-hash Fernet passwords to `bcrypt` |
| `services/two_factor_service.py` | `verify_totp_code`, `verify_and_consume_recovery_code`, `check_2fa_rate_limit` | RFC 6238 TOTP `±1` step + replay block (`candidate_step <= last_used_timestep`), SHA-256 recovery codes, 5-attempt 15-min lock | `src/services/twoFactor.service.ts` | `verifyTotpCode`, `consumeRecoveryCode`, `checkRateLimit` | Replace `pyotp` + `qrcode` with `otplib` + `qrcode`; keep identical Base32 & SHA-256 normalization (`strip().toUpperCase().replace(/[-\s]/g, '')`) |
| `utils/date_helpers.py` | `get_curr_cycle_dates`, `calculate_report_date_range` | 4-week billing cycle math anchored to first Monday of year; `this_week/last_week/current_cycle/previous_cycle/custom` | `src/lib/dates.ts` | `getCurrentCycleDates`, `calculateReportDateRange` | Use UTC-safe date library (`date-fns` or pure UTC `Date`) to prevent server timezone drift on Vercel (UTC) vs IST! |
| `database/queries.py` | `add_timesheet_entry`, `update_timesheet_entry`, `delete_timesheet_entry`, `get_timesheets` | Leave/Holiday conflict guard, phase code map (`1..6`, keep `"Deployement"` label parity if needed or map cleanly), 400-char comment cap, dynamic holiday injection & exclusion | `src/services/timesheet.service.ts`, `src/repositories/timesheet.repo.ts` | `createTimesheetEntry`, `updateTimesheetEntry`, `deleteOrOverrideEntry`, `listTimesheets` | Note: `Phase` column in DB is `"Phase"` (capital P); preserve `1..6` DB codes; use DB `Prisma` transaction |
| `database/queries.py` | `add_leave_entries`, `ensure_leave_projects_exist` | Loop `start_date..end_date`, upsert `LEAVE-*`/`HOLIDAY` rows into `project`, insert `8.0h` entries | `src/services/leave.service.ts` | `createLeaveRange` | Wrap daily loop + FK upsert inside `prisma.$transaction` |
| `database/queries.py` | `import_project_updates` | Deduplicate `project_code` in file, map Lead Engineer ID/name, parse priority/dates/checkboxes/rounded `actual_days`, sync `project` (encrypted) & `project_reports` (plaintext) | `src/services/import.service.ts` | `commitProjectUpdatesImport` | Replace `pandas.read_excel` + `openpyxl` with `exceljs`; run conflict validator (`validateProjectUpdatesImport`) identically |
| `utils/project_update_import_validator.py` | `validate_project_updates_import`, `get_column_mapping` | Alias matching (`Job No`, `Job Priority`, `Search_Project`, etc.), compare normalized incoming values vs `*_updated` DB cells | `src/services/importValidator.service.ts` | `validateProjectUpdatesImport`, `resolveColumnMapping` | Preserve exact 17-field alias map & checkbox encoding (`NULL=Checked, 1=Unchecked`) |
| `components/project_update_react/...` | `calculateEstDays`, `handleSave` | `EST = round((end - start)/86400000)` (>=0); client+server validation (no past `end_date` for 6 active statuses, `actual > 1 && Not started`, 4 checkboxes) | `src/lib/projectValidation.ts`, `src/services/projectUpdate.service.ts` | `calculateEstimatedDays`, `validateAndSaveProjectUpdates` | Run shared Zod/domain validation in **both** UI and `PATCH /api/project-updates` API |
| `utils/chart_helpers.py` | `convert_hours_to_days`, `get_bar_day_segments`, `build_bar_pdf_report`, `build_pie_pdf_report` | `days = hours / 8.0`; split bars > `15.0` days into `15d` segments; gradient green for `In Progress`; top-6 `>=3%` pie labels | `src/lib/reportMetrics.ts`, `src/integrations/pdfReport.ts` | `convertHoursToDays`, `segmentBarDays`, `buildBarReportPdf` | Replace `reportlab` + `kaleido` with `pdfkit` or `@react-pdf/renderer` vector PDFs (no headless browser needed) |
| `utils/xlsx_export.py` | `build_clean_xlsx`, `build_styled_summary_xlsx` | Clean `.xlsx` without stale blank `<c>` elements; yellow (`#FFFF00`) highlights on missing weekdays and `*_updated` cells | `src/integrations/excelExport.ts` | `buildCleanXlsx`, `buildStyledSummaryXlsx`, `buildProjectUpdateXlsx` | Reimplement cleanly with `exceljs` cell fills (`FFFF00`), blue header (`729FCF`), borders, and auto-widths |
| `pages/employees_page.py` + `queries.py` | `add_employee`, `update_employee`, `admin_set_employee_2fa` | Email uniqueness, lowercase collapsed username generation, active/inactive status toggle, admin 2FA controls | `src/services/employee.service.ts` | `createEmployee`, `updateEmployee`, `setEmployee2fa` | Remove plaintext password display from Directory; support admin password reset cleanly if desired |
| `services/timesheet_reminder_service.py` & `scheduler_service.py` | `process_timesheet_reminders`, `_cleanup_job`, `generate_and_send_weekly_report` | Mon–Fri working days scan (excl. holidays & leaves), duplicate check per week (`week_start_date`), 28-day log cleanup, PDF report emails | `src/services/reminder.service.ts`, `src/services/reportEmail.service.ts` | `processTimesheetReminders`, `cleanupOldReminderLogs`, `sendWeeklyReport` | Replace `APScheduler` with Vercel Cron / GitHub Actions invoking `/api/cron/run`; replace `st.secrets` SMTP reads with `process.env` |

### 12.1 Critical Formulas & Edge Cases to Preserve Verbatim
1. **4-Week Billing Cycle (`utils/date_helpers.py` L3–20):**
   - Anchor to the **first Monday** of `target_monday.year` (or `year - 1` if `target_monday < first_monday` of current year).
   - `weeks_since = floor((target_monday - first_monday) / 7 days)`, `cycle_start_week = floor(weeks_since / 4) * 4`, `end_date = start_date + 27 days`.
2. **Working Days & Rounding (`chart_helpers.py` L154, `project_update_page_v2.py` L36–46):**
   - `days = hours / 8.0`.
   - `actual_days` UI/Excel display rounds half-up: `frac >= 0.5 ? Math.ceil(f) : Math.floor(f)`.
   - `estimated_days = max(0, Math.round((UTC(end) - UTC(start)) / 86400000))`.
3. **Checkbox Tri-State Encoding (`database2.sql`, `project_update_react` L900–911, `project_update_page_v2.py` L49–68):**
   - In DB (`project_reports`, `add_project`): **`NULL` (or `0`/empty) = Checked (`true`)**; **`1` = Unchecked (`false`)**! Must be strictly preserved if reusing the existing database without data backfill.
4. **Priority Parsing (`queries.py` L549–566):**
   - Whole floats normalize (`"1.0"` -> `"1"`), non-integer decimals remain exact strings (`"1.1"` -> `"1.1"`).

---

## 13. Proposed Next.js Project Structure

```text
timesheet-app/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── 2fa/
│   │   │       ├── setup/page.tsx
│   │   │       └── verify/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx                   # Persistent Sidebar + Help Banner shell
│   │   │   ├── timesheets/page.tsx
│   │   │   ├── projects/page.tsx            # Project V1 (read-only master list)
│   │   │   ├── project-updates/page.tsx     # Project Update V2 (inline grid)
│   │   │   ├── add-project/page.tsx         # Add Project staging grid
│   │   │   ├── employees/page.tsx           # Admin Employee Directory & 2FA Mgmt
│   │   │   ├── reports/page.tsx             # Admin KPIs, Charts & Exports
│   │   │   ├── import/page.tsx              # Admin Bulk Excel/CSV Imports + Diff UI
│   │   │   ├── settings/page.tsx            # Admin 5-tab Settings & Holidays
│   │   │   ├── security-2fa/page.tsx        # Self-service 2FA Setup / Disable
│   │   │   └── help/page.tsx                # Role-aware Markdown Help Portal
│   │   └── api/
│   │       ├── auth/{login,logout,me,change-password,users}/route.ts
│   │       ├── auth/2fa/{setup,activate,verify,disable}/route.ts
│   │       ├── employees/route.ts & [id]/{route.ts,2fa/route.ts}
│   │       ├── projects/route.ts & assignments/route.ts
│   │       ├── project-updates/{route.ts,export/route.ts,reminders/route.ts}
│   │       ├── add-projects/{route.ts,batch-save/route.ts,bulk-delete/route.ts,export-status/route.ts,export/route.ts}
│   │       ├── timesheets/{route.ts,leave/route.ts,export/route.ts,reminders/route.ts} & [id]/{route.ts,duplicate/route.ts}
│   │       ├── reports/{summary,export,email}/route.ts
│   │       ├── imports/{employees,assignments,holidays}/route.ts & projects/{validate,commit}/route.ts
│   │       ├── settings/{lockout,permissions,reminders,reports}/route.ts
│   │       ├── holidays/{route.ts,import/route.ts} & [id]/{route.ts,exclude/route.ts}
│   │       └── cron/run/route.ts
│   ├── components/
│   │   ├── layout/{Sidebar,HelpBanner,UserProfileMenu}.tsx
│   │   ├── timesheets/{TimesheetTable,TimesheetFilters,EntryModal,LeaveModal}.tsx
│   │   ├── projects/{ProjectGrid,MultiSelectStatus,DeleteConfirmModal}.tsx
│   │   ├── reports/{KpiCards,ProjectPieChart,ProjectBarChart,EmployeeSummaryTable}.tsx
│   │   └── shared/{Modal,Toast,DataTable}.tsx
│   ├── services/                            # Pure business logic (auth, 2fa, timesheet, leave, holiday, projectUpdate, addProject, import, report, reminder)
│   ├── repositories/                        # Prisma DB operations + Fernet field adapters
│   ├── integrations/                        # nodemailer.ts, exceljs.ts, pdfkit.ts
│   ├── validations/                         # Shared Zod schemas
│   ├── lib/                                 # prisma.ts, session.ts, crypto.ts, dates.ts, rbac.ts
│   ├── types/                               # Domain DTOs & API contracts
│   └── config/                              # Constants, phase/status maps
├── prisma/
│   └── schema.prisma                        # Introspected + schema fixes
├── content/help-documentation/              # Existing admin/*.md & employee/*.md
├── tests/                                   # Vitest unit/API/integration + Playwright E2E
├── .env.example
├── next.config.ts
├── package.json
├── tsconfig.json
└── vercel.json                              # Cron schedules & function maxDuration
```

---

## 14. Authentication and Authorization Design

- **Session Architecture:** Replace Streamlit `st.session_state` + `?session=<token>` query string with **stateless encrypted HttpOnly cookies** (`jose` JWE with `SESSION_SECRET`, `HttpOnly`, `Secure`, `SameSite=Lax`, 24h expiry).
- **2FA Gate State:** If `user_2fa.two_fa_enabled` is true on `/api/auth/login`, issue a short-lived (10-min) scoped `pending_2fa` cookie (`2fa_verified: false`). `src/middleware.ts` blocks all `/api/(?!auth/)` and dashboard routes unless `2fa_verified === true`.
- **Password Verification & Upgrade:** Support checking `$2b$` (`bcryptjs`) first and legacy Fernet ciphertext (`FERNET_ENCRYPTION_KEY`) second during login; upon successful legacy match, automatically upgrade the DB row to a `bcrypt` hash (cost `10–12`). Enforce 12-character complexity policy on password change and new user password overrides.
- **RBAC Enforcement Matrix (Server-Side on Every Route Handler):**
  - `admin`: Full access, bypasses weekly lockout and employee week-edit limits.
  - `employee` (`status === 1`): Own timesheet/leave/holiday-override CRUD (current Mon–Sun week only for Edit/Delete), Project V1 read, Project Update V2 read (and write ONLY if `project_update_access === true` AND weekday unlocked in DB), Add Project (only if `allow_add_project === true`), personal 2FA & password management, Employee Help docs.
  - `employee` (`status === 0` Inactive): Login allowed in view-only mode (to match current `is_employee_active` behavior) or blocked at login if business confirms; all mutating APIs return `403`.

---

## 15. Security Recommendations, Existing Weaknesses & OWASP Top 10:2021

### 15.1 Existing Weaknesses Found in Streamlit Codebase
1. **[CRITICAL] Global SSL Verification Bypass (`database/connection.py`, `startup_wrapper.py`):** Disables HTTPS certificate validation (`PYTHONHTTPSVERIFY=0`, `verify=False`), exposing Supabase traffic to MITM.
2. **[HIGH] Plaintext Password Exposure (`pages/employees_page.py` L73):** Admin Employee List decrypts and renders every employee's password in HTML.
3. **[HIGH] Hardcoded Shared Default Password (`services/auth_service.py` L10):** `FIXED_PASSWORD = "NyT@i9Us!Q7kLm2Z"` in source control is assigned to all created/imported employees.
4. **[HIGH] Local Filesystem State (`utils/lockout_helpers.py`):** `config/lockout_settings.json` breaks in stateless/serverless deployments.
5. **[MEDIUM] Hardcoded Sender Email (`services/email_service.py` L510):** Hardcodes `'Timesheet Admin <remotedesktopnyati@gmail.com>'`.
6. **[MEDIUM] Dual 2FA Fallback Store (`queries.py` L2460–2516):** Silent fallback to `app_settings` JSON can cause split-brain 2FA state.

### 15.2 OWASP Top 10:2021 Compliance & Mitigation Matrix

| OWASP Category | Risk in Current App / Target Migration | Concrete Mitigation in Next.js + Vercel Architecture |
|---|---|---|
| **A01:2021 — Broken Access Control** | Employees knowing hidden IDs/endpoints could mutate others' timesheets, bypass weekly lockout, or toggle `is_exported` if UI-only checks are used (`app.py` L98, `project_update_page_v2.py` L527) | **Server-side RBAC middleware + per-route ownership & status checks** (`requireAdmin()`, `requireActiveEmployee()`, `requireProjectUpdateWritable()` checking DB `project_update_access` + `weekly_lockout_schedule`); enforce `emp_id === session.employeeId` for non-admins; return `403` on inactive accounts |
| **A02:2021 — Cryptographic Failures** | Global TLS bypass (`verify=False`); Fernet reversible passwords displayed in Employee Directory; hardcoded `FIXED_PASSWORD` | **Remove all SSL overrides**; migrate all passwords to **one-way `bcrypt` (cost >=10)**; remove password column from Employee APIs/UI; generate CSPRNG 16-char passwords (`crypto.randomBytes`); rotate `SESSION_SECRET` & `FERNET_ENCRYPTION_KEY` via Vercel encrypted env vars |
| **A03:2021 — Injection** | Potential PostgREST filter edge cases, CSV/Excel formula injection (`=CMD\|...`) in exports, and HTML/Markdown XSS in Help Center or email bodies | **Prisma parameterized ORM queries** (zero raw SQL string interpolation); **Zod strict type/length schemas** on every API body/query; escape HTML entities in email HTML templates; sanitize Markdown AST (`rehype-sanitize`) in `/help`; prefix formula characters (`=`, `+`, `-`, `@`) or neutralize cells in Excel exports |
| **A04:2021 — Insecure Design** | Hybrid physical/virtual holiday rows (`queries.py` L356 vs L1994); client-only required field enforcement in React (`add_project_react` vs `create_add_project`); missing `UNIQUE` on `project_reports.project_code` | Unify business validation in shared **`src/services/*` + Zod** so APIs enforce identical rules as UI; add `UNIQUE(project_code)` on `project_reports`; wrap multi-table operations (`createHoliday`, `importProjects`) in `prisma.$transaction` |
| **A05:2021 — Security Misconfiguration** | `DEBUG: Loading queries.py` console prints (`queries.py` L7), traceback errors shown in UI/logs (`connection.py` L72, `email_service.py` L179), missing HTTP security headers | Strip stack traces from HTTP responses (return opaque error codes + structured server logs); add strict security headers in `next.config.ts` (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`); disable `X-Powered-By` |
| **A06:2021 — Vulnerable & Outdated Components** | Unpinned packages in `requirements.txt` (`pandas`, `openpyxl`, `supabase<=2.7.4`, React `18.2.0`/`react-scripts 5.0.1` transitive CVEs) | Pin dependencies via `package-lock.json`; enable **GitHub Dependabot** & run `npm audit --audit-level=high` in CI before Vercel deployments |
| **A07:2021 — Identification & Auth Failures** | URL `?session=<token>` query string leakage in browser history (`auth_service.py` L226); no CSRF token; brute-force risks on login/2FA | Replace URL token with **`HttpOnly; Secure; SameSite=Lax` JWE session cookie**; preserve DB-backed 5-attempt / 15-min lockout on `users` & `user_2fa`; keep RFC 6238 TOTP replay protection (`last_used_timestep`); validate `Origin`/`Host` headers on mutating requests |
| **A08:2021 — Software & Data Integrity Failures** | Unvalidated Excel file uploads (`import_page.py`); cron endpoints callable if unprotected | Validate uploaded MIME/magic bytes (`xlsx`/`csv`), enforce 4.5MB max size & strict column/type schemas in ExcelJS before DB writes; protect `/api/cron/run` with constant-time **`Authorization: Bearer ${CRON_SECRET}`** verification (`crypto.timingSafeEqual`) |
| **A09:2021 — Security Logging & Monitoring Failures** | `print()` statements instead of structured logs; missing audit trails for login failures, password changes, permission flips, and imports | Log all auth, 2FA (`two_factor_audit_logs`), RBAC permission changes, and bulk import commits as structured JSON (stdout -> Vercel Log Drains) without logging secrets, passwords, or TOTP codes |
| **A10:2021 — Server-Side Request Forgery (SSRF)** | User-supplied URLs (`trello_link`, `prototype_link`, `slack_link`) rendered as links | Validate all user-supplied link fields with Zod (`http://` or `https://` protocol whitelist only, blocking `javascript:` / `data:` XSS URLs); ensure Next.js backend never fetches arbitrary user-provided URLs |

---

## 16. Vercel Deployment Strategy

- **Serverless Function Runtime & Timeouts:**
  - Standard CRUD Route Handlers execute well within Vercel Hobby/Pro limits (`10s`–`60s` Node.js runtime).
  - Heavy imports (`import_project_updates` over large sheets) and Report PDF/Email batches should set `export const maxDuration = 60;` in `route.ts` / `vercel.json` and batch Prisma operations using `createMany` / `upsert` / `$transaction` instead of row-by-row HTTP calls (`for rec in to_insert` in `queries.py` L1460!).
- **Database Connection Pooling:** Configure `DATABASE_URL` with Supabase **Transaction Pooler** (`:6543?pgbouncer=true&connection_limit=1`) for Prisma runtime and `DIRECT_URL` (`:5432`) for `prisma migrate` CLI commands.
- **Replacing `APScheduler` Background Threads:**
  - Vercel serverless functions terminate after response return; Python's `BackgroundScheduler` (`scheduler_service.py`) cannot run on Vercel.
  - **Recommended Solution:** Keep/adapt `.github/workflows/automated-emails.yml` OR configure **Vercel Cron Jobs** (`vercel.json` `crons`) calling `POST /api/cron/run` (checking `app_settings` enabled/day/time window) protected by `Authorization: Bearer ${CRON_SECRET}`. *(Note: Vercel Hobby plan limits crons to once daily; for granular hourly/time-of-day matching like `10:00` or `17:00`, either Vercel Pro crons or GitHub Actions schedule / external lightweight cron trigger calling `/api/cron/run` is required.)*
- **File Uploads & Downloads:**
  - Uploads (`import_page.py`): Vercel Serverless request payload body limit is **4.5 MB** (`multipart/form-data`). Current sample `.xlsx` sheets are well under 1 MB, so direct `FormData` upload to `/api/imports/*` works; if >4.5 MB files are ever expected, stream directly to Supabase Storage via signed URL.
  - Downloads (`.xlsx`, `.pdf`, `.json`): Stream `Buffer` directly with `Content-Type` and `Content-Disposition: attachment` headers.
- **Environment Variables on Vercel:** `DATABASE_URL`, `DIRECT_URL`, `SESSION_SECRET`, `FERNET_ENCRYPTION_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_ENCRYPTION`, `CRON_SECRET`.

### 16.1 Performance Optimization Strategy

Current Streamlit performance bottlenecks observed in source code include: full-script top-to-bottom Python reruns on widget interaction, loading entire `project_reports` / `project` tables on every page mount, row-by-row Supabase HTTP inserts inside `import_project_updates()` (`queries.py` L1460) and `send_reminder_email()`, and `30s–120s` stale `@st.cache_data` TTLs (`projects_page.py`, `project_update_page_v2.py`).

#### 1. Frontend & Rendering Optimizations
- **Server Components First:** Render static/initial shells (`Sidebar`, `Project V1`, `Help`, initial metadata) via Next.js Server Components to minimize client JavaScript bundle size.
- **Dynamic Code Splitting (`next/dynamic`):** Lazy-load heavy client modules (`recharts`/`plotly`, PDF previewers, Excel drag-and-drop previewers) only when `/reports` or `/import` routes are visited.
- **Server-Driven Pagination & Virtualization:** Replace loading all rows into React `useState` with server pagination (`page`, `pageSize=30`, `search`, `status` query params) on `Project V1`, `Project Update V2`, `Add Project`, and `Timesheet Entries`.
- **Debounced Search & Optimistic UI:** Debounce text search inputs (`300ms`) and apply optimistic UI updates via TanStack Query / SWR with targeted cache invalidation on mutation (removing the `30s–120s` stale cache lag).

#### 2. API & Backend Query Optimizations
- **Eliminate N+1 Loops:**
  - Replace one-by-one HTTP inserts (`for rec in to_insert: supabase.table('project_reports').insert(rec)`) with batched `prisma.$transaction` + `createMany` / `upsert` chunks (reducing multi-second imports to `<500ms`).
  - Parallelize independent initial data fetches (`get_all_employees`, `get_all_projects`, `get_all_holidays`, `get_timesheets`) using `Promise.all([...])` instead of sequential blocking calls (`reports_page.py` L80–151).
- **Lean Projections:** Use Prisma `select` to return only required columns per view (e.g., `Project V1` selects only 6 fields instead of `SELECT *`).
- **Response Compression & Cache Headers:** Enable Next.js gzip/brotli compression and short-lived `Cache-Control: private, max-age=30` / ETag headers on read-heavy endpoints (`GET /api/projects`, `GET /api/help`), while keeping mutations uncached.

#### 3. Database & Connection Pooling Optimizations
- **PgBouncer Transaction Pooling:** Connect Prisma through Supabase Transaction Pooler (`port 6543`, `?pgbouncer=true&connection_limit=1`) to prevent PostgreSQL connection exhaustion under Vercel serverless concurrency.
- **Composite Indexes Added in QA/Target Schema:**
  - `idx_timesheet_emp_date ON timesheet(emp_id, date DESC)` — accelerates employee timesheet range queries and reminder scans.
  - `idx_project_reports_lead_status ON project_reports(lead_engineer, status)` — accelerates Project Update V2 filtered views and lead validation reminder compilation.
- **Targeted Performance SLAs:**

| Metric | Target | Measurement Tool |
|---|---|---|
| Largest Contentful Paint (LCP) | `< 1.8s` | Lighthouse / Vercel Speed Insights |
| Interaction to Next Paint (INP) | `< 100ms` | Chrome DevTools / Vercel Analytics |
| Cumulative Layout Shift (CLS) | `< 0.05` | Lighthouse |
| Standard CRUD API Latency (p95) | `< 250ms` | Vercel Function Logs / k6 |
| Reports Aggregation & Bulk Import (p95) | `< 3.0s` | Vercel Function Logs |

---

## 17. Testing Strategy

1. **Unit Testing (`Vitest`):** Test pure services & math formulas against known Streamlit outputs: `getCurrentCycleDates`, `calculateEstimatedDays`, `actual_days` half-up rounding, `convertHoursToDays`, checkbox `NULL`/`1` mapping, 12-char password validation, TOTP replay window, and conflict diff detection.
2. **API Integration Testing (`Vitest` + Test DB / Supertest-style Next Route invocations):** Test every Route Handler for Zod `400` validation errors, `401` unauthenticated, `403` role/lockout/inactive guards, `423` lockout, holiday/leave collision rules, and transactional Excel import deduplication.
3. **Database Parity & Regression Testing:** Run identical datasets (sample Employees, Projects, Updates, Holidays, Timesheets) through both Streamlit functions and Next.js Services, asserting identical DB state, Excel cell structure, and KPI/chart numeric totals.
4. **End-to-End Browser Testing (Playwright):** Execute full POM flows (Login -> 2FA -> Add/Edit/Duplicate/Delete Timesheet -> Leave/Holiday Override -> Unified Import -> Project V1/V2 -> Add Project -> Reports -> Settings -> Help) across desktop and mobile viewports.
5. **UAT:** Sign-off checklist executed separately by System Admin and Employee test personas against Vercel Preview deployment.

---

## 18. Migration Roadmap

| Phase | Objectives | Key Tasks | Dependencies | Deliverables | Key Risks / Exit Criteria |
|---|---|---|---|---|---|
| **1. Analysis & Spec Sign-Off** | Lock functional parity & resolve open questions | Confirm Help-doc discrepancies & missing-feature scope with stakeholders | None | Approved `MIGRATION_PLAN.md` | Misaligned expectations if doc vs code rules aren't confirmed |
| **2. Database Prep & Prisma Introspection** | Stabilize schema without breaking Streamlit | Fix `project_reports.project_code` unique key, `employee.project_update_access` DDL, `project_update_reminder_logs.employee_id` type; move lockout JSON to `app_settings` | Phase 1 | Clean SQL patch + `prisma/schema.prisma` | Duplicate rows in `project_reports` block `UNIQUE` index creation -> run dedup check first |
| **3. Next.js Project Scaffold** | Initialize app, Prisma, Tailwind, Zod, Vitest | Scaffold `timesheet-app/`, configure `DATABASE_URL` pooler, layout shell | Phase 2 | Bootable Next.js repo | Prisma serverless bundling misconfiguration |
| **4. Auth, Session & 2FA** | Implement login, lockout, password rotation & TOTP | Migrate `auth_service` + `two_factor_service` + Fernet-to-bcrypt transition | Phase 3 | `/login`, `/2fa/*`, `/api/auth/*`, middleware | Breaking existing Fernet passwords -> must test legacy decryption unit tests |
| **5. Core Admin Entities & Settings** | Employees, Holidays, Lockout, Permissions | Build Employee CRUD, 2FA Mgmt, Settings 5 tabs, Holiday CRUD + physical rows | Phase 4 | `/employees`, `/settings`, `/projects`, APIs | Transaction atomicity on Holiday creation across active employees |
| **6. Timesheet & Leave Engine** | Core daily work & leave workflows | Build Timesheet filters/sort/pagination, Entry & Leave modals, Holiday override, `.xlsx` export | Phase 5 | `/timesheets`, `/api/timesheets/*` | Timezone off-by-one on `Mon-Sun` week boundaries (`UTC` vs `IST`) |
| **7. Project Update V2 & Add Project** | Replace custom React iframes natively | Port `project_update_react` & `add_project_react` to native Tailwind components + Excel exports + validation reminder emails | Phase 5 | `/project-updates`, `/add-project` | Checkbox `NULL`/`1` inversion bugs; `*_updated` flag handling |
| **8. Bulk Imports & Reports/PDF** | Unified ExcelJS import/diff + analytics | Port conflict validator, unified upsert, Plotly/SVG charts, ExcelJS styled summary, PDFKit reports | Phase 6, 7 | `/import`, `/reports`, APIs | Vercel 4.5MB payload limit or PDF font/layout parity issues |
| **9. Help Center & Responsive Polish** | Port Markdown viewer & mobile UX | Render `help-documentation/` safely (`remark`/`rehype` with HTML sanitization) & responsive tables | Phase 3 | `/help`, `HelpBanner` | Outdated Help Markdown content (update alongside cutover) |
| **10. Automated Parity & E2E Testing** | Verify 100% functional parity | Unit tests, API tests, Playwright regression suite vs staging Supabase | Phase 4–9 | Green CI test suite + parity report | Flaky TOTP/lockout tests if not isolated |
| **11. Vercel Staging & Cron Setup** | Deploy preview & external/Vercel crons | Configure env vars, PgBouncer, SMTP TLS, `/api/cron/run` schedule | Phase 10 | Vercel Staging URL + working email crons | Cron timing limits on Vercel Hobby vs Pro |
| **12. Production Cutover** | Zero-downtime switchover | Freeze writes briefly, apply non-breaking SQL fixes, deploy prod, verify smoke suite, retire Streamlit | Phase 11 | Live Next.js Production App | Rollback plan: keep Streamlit read-only/standby for 1 week |

---

## 19. Risk and Gap Analysis

| ID | Risk / Gap Description | Category | Severity | Impact | Mitigation |
|---|---|---|---|---|---|
| `RG-01` | **Missing `UNIQUE` constraint on `project_reports.project_code`** (`database2.sql`) | Data Integrity | High | Duplicate project rows break `UPSERT` and UI rendering | Deduplicate existing rows and add `UNIQUE(project_code)` in Phase 2 |
| `RG-02` | **Mismatched types: `project_update_reminder_logs.employee_id` (`BIGINT`) vs `employee.employee_id` (`VARCHAR(50)`)** (`database.sql`) | Schema Debt | Medium | Non-numeric IDs fallback to `0` (`queries.py` L1711) | Alter column type to `VARCHAR(50)` in Phase 2 |
| `RG-03` | **13 Help-Doc vs Code Discrepancies** (e.g., 8 vs 12 chars, auto-save vs explicit Save, Admin Add button hidden, Approval/Tasks absent) | Requirements Gap | High | Team builds wrong behavior if reading docs instead of code | Confirm every discrepancy with Product Owner in Phase 1 before coding |
| `RG-04` | **Hybrid Holiday Model (Physical `timesheet` rows + Virtual `HOLIDAY-<id>-<emp_id>` synthesis)** (`queries.py` L316–387, L1958–2014) | Business Logic Complexity | High | Deleting a *physical* holiday row deletes `timesheet.id` without inserting `employee_holiday_exclusions`, whereas virtual IDs insert exclusions! | Standardize on virtual synthesis + `employee_holiday_exclusions` (or unify delete handler cleanly) |
| `RG-05` | **Fernet vs Plaintext Password & Project Name Storage** | Security / Data | High | Legacy Fernet keys required unless all data migrated | Keep `FERNET_ENCRYPTION_KEY` in Phase 4 for transparent decrypt + progressive `bcrypt` upgrade |
| `RG-06` | **`config/lockout_settings.json` File Dependency** | Serverless Blocker | Critical | Read-only filesystem on Vercel crashes or loses state | Migrate schedule to `app_settings` table (`weekly_lockout_schedule`) |
| `RG-07` | **`APScheduler` Background Threads Incompatible With Vercel** | Serverless Blocker | Critical | Scheduled reminders, weekly reports & 28-day log cleanup won't run | Replace with `/api/cron/run` triggered by Vercel Cron / GitHub Actions |
| `RG-08` | **2FA Storage Dual Fallback (`user_2fa` table + `app_settings` JSON)** (`queries.py` L2460–2516) | Data Consistency | Medium | Split-brain 2FA state if `user_2fa` query fails silently | Require `database/migrations/001_add_2fa_tables.sql` verified in prod DB; drop `app_settings` 2FA fallback |
| `RG-09` | **Time Zone Semantics (`datetime.date.today()`, `datetime.now()`)** | Serverless / TZ Drift | Medium | Streamlit host local time may differ from Vercel UTC | Explicitly configure company timezone (e.g., `Asia/Kolkata` or `report_email_timezone`) in date helpers |
| `RG-10` | **Typo `"Deployement"` in `constants.py`, `queries.py`, `dialogs.py`** | Tech Debt | Low | UI/DB consistency mismatch (`project_update_page_v2.py` uses `"Deployment"`) | Support both `"Deployement"` and `"Deployment"` on read; standardize display with stakeholder approval |

---

## 20. Open Questions and Assumptions

### Open Questions — Stakeholder Confirmation (Resolved Before Phase 3)

**1. Missing Features**
- **Question:** Should Timesheet Approval/Rejection, Manager Role, Client Management, and Overtime Rules be introduced as new features in Phase 2, or should the migration strictly preserve the functionality currently implemented in the Streamlit application?
- **Decision / Answer:** No additional features are required. The migration must strictly maintain parity with the existing Streamlit application's implemented functionality. Do not introduce new business features or workflows.

**2. Help Documentation Discrepancies**
- **Question:** Should the Next.js application preserve the currently implemented behavior (12-character passwords, explicit Save action for Project Update V2, Admin restrictions on Add Entry/Leave, and 9 project statuses), or should the implementation be modified to match the existing Help Documentation?
- **Decision / Answer:** Preserve the behavior currently implemented in the Streamlit application as the source of truth. Update the Help Documentation to reflect the actual implemented functionality. Do not modify existing business logic simply to match outdated documentation.

**3. Inactive Employee Login**
- **Question:** Should inactive employees (`employee.status = 0`) continue to have read-only login access, as implemented currently, or should their login be blocked as specified in the `admin/02` documentation?
- **Decision / Answer:** Follow the existing implemented behavior in the Streamlit application. Preserve the current login and access behavior for inactive employees without introducing any additional restrictions.

**4. Password Migration**
- **Question:** Is progressive `bcrypt` password re-hashing upon the user's next successful login acceptable? Additionally, should administrators retain a password reset option instead of accessing passwords through the existing plaintext password column?
- **Decision / Answer:** Yes. Implement progressive `bcrypt` password migration upon successful login. Replace the insecure plaintext password storage with secure password hashing. Provide administrators with a password reset option instead of exposing or retrieving users' existing passwords.

**5. Project Update V2 – `lead_engineer` Filter**
- **Question:** The existing `project_update_page_v2.py` implementation (line 644) filters out projects whose `lead_engineer` value does not match an employee record. Is this filtering behavior intentional, or should projects with unassigned or custom lead engineer values remain visible?
- **Decision / Answer:** Preserve the existing filtering behavior implemented in the Streamlit application. Do not change the current project visibility rules during migration.

---

### Confirmed Technical Assumptions

**1. Production Database**
- The existing **Supabase PostgreSQL** instance will continue to be used as the production database.
- The migration must preserve the existing database structure and relationships wherever possible. Any required schema changes must be documented and reviewed before implementation.

**2. Scheduled Jobs, Cron Execution & Manual Fallback**
- The application may use **Vercel Cron Jobs** or **GitHub Actions** for scheduled tasks, depending on deployment capabilities and subscription availability.
- Additionally, a **manual execution option** must be provided for scheduled operations as a fallback in case automated cron execution fails or is unavailable.
- The implementation must include:
  - A clearly documented manual execution procedure.
  - Appropriate authorization for manually triggering scheduled operations.
  - Execution status and error logging.
  - Duplicate execution prevention where necessary.
  - Clear guidelines for configuring and troubleshooting scheduled jobs.

**3. Environment Variables and Secrets Configuration**
- Existing Streamlit configuration values (`SUPABASE_URL`, `encryption_key`, `SMTP_*`, etc.) must be migrated securely to **Vercel Environment Variables** (configured manually by the stakeholder in Vercel project settings).
- Implementation requirements:
  - Provide a complete `.env.example` file containing variable names and descriptions, without actual secret values.
  - Document where each environment variable must be configured in Vercel.
  - Clearly explain the difference between **Development**, **Preview**, and **Production** environment variables.
  - Never hardcode secrets in source code.
  - Never commit actual credentials or secret configuration files to Git.
  - Document the required configuration and deployment steps so the stakeholder can complete the setup manually.

---

### Confirmed Migration Priorities (Sign-Off Baseline)
1. Strict functional parity with the existing Streamlit application.
2. Preservation of existing business logic and database relationships.
3. Secure database hardening and password migration.
4. Complete database schema documentation and separate QA database preparation.
5. Mobile-responsive Next.js implementation.
6. OWASP Top 10 security practices.
7. Performance optimization.
8. Vercel deployment readiness.
9. Manual fallback procedures for scheduled operations.
10. Clear setup and deployment documentation.
11. Do not introduce additional business functionality unless explicitly approved.

---

## 21. Final Recommendations

1. **Reuse Supabase PostgreSQL via Prisma ORM + PgBouncer** instead of rewriting the database layer, while applying the non-breaking schema hardening fixes (`UNIQUE(project_code)` on `project_reports`, `employee.project_update_access` DDL, `project_update_reminder_logs.employee_id` `VARCHAR(50)`).
2. **Migrate State & Cron Out of Process Immediately:** Move `lockout_settings.json` into `app_settings` and replace `APScheduler` with `/api/cron/run` + Vercel Cron / GitHub Actions before UI cutover.
3. **Close Security Gaps During Auth Cutover:** Remove TLS bypass, eliminate plaintext password rendering in Employee List, transition passwords to `bcrypt`, and enforce server-side RBAC on every Route Handler.
4. **Replace Embedded React Component Iframes With Native Next.js Client Components:** Port `project_update_react`, `add_project_react`, and `help_react` directly into App Router pages to eliminate `Streamlit.setFrameHeight()` bugs and 30s–120s stale cache issues.
5. **Validate Parity via Automated Regression:** Keep both apps pointing to a cloned staging Supabase snapshot during Phase 10 and run the unit/API/Playwright parity suite before cutting over production DNS.
