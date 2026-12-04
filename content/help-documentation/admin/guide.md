# Administrator Guide — FMP Timesheet

## 1. Employee & 2FA Management
- **Directory:** View employee profiles, active/inactive status, and 2FA state. Passwords are stored as one-way `bcrypt` hashes and never displayed in plaintext.
- **Add Employee:** Generates a one-time 16-character temporary password displayed once upon creation.
- **Edit Employee:** Inactive employees (`status = 0`) cannot be edited until reactivated (`status = 1`). Administrators can reset an employee's password (12+ complex chars).
- **2FA Controls:** Administrators can enable or disable 2FA for non-admin employees and inspect `two_factor_audit_logs`.

## 2. Timesheets, Reports & Bulk Imports
- **Timesheets:** Administrators can filter, edit, duplicate, delete across any week, export clean `.xlsx`, and trigger manual missing-timesheet reminders (`Force resend` optional). Note: `Add Entry` / `Add Leave` buttons are employee-only.
- **Reports:** View KPIs (`Total Employees`, `Completed`, `Uncompleted`, `Total Hours Mon–Fri`), Project Share Donut Chart, Top-30 15-day segmented Horizontal Bar Chart, and export Summary `.xlsx`, By Phase `.xlsx`, Incomplete `.json`, Pie PDF, Bar PDF, or send Report Emails.
- **Bulk Import:** Upload `.xlsx`/`.csv` files for Employees, Unified Projects & Updates (with red Conflict Preview against `*_updated` flags), Assignments, and Holidays.

## 3. System Settings & Scheduled Jobs
- **Weekly Lockout:** Toggle `SUN..SAT` days in PostgreSQL `app_settings` to lock non-admin Project Update V2 edits.
- **Permissions:** Grant `Project Update V2 Edit` and `Add Project Staging` access per employee.
- **Cron & Manual Fallback:** Automated weekly reports, reminders, and 28-day log cleanup run via `/api/cron/run` (`Authorization: Bearer $CRON_SECRET`), with one-click manual fallback triggers in **Settings → Reminder Cron / Automatic Reports**.
