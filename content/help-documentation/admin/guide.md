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

## 4. Automated Cron Jobs (Simple Overview)
The system includes **4 automated background jobs** (cron jobs) that help keep your team updated and your database clean. By default, the scheduler runs **once every day at 5:30 PM IST (12:00 UTC)**.

### 1. Automatic Weekly Report Email
- **What it does:** Automatically sends a summary timesheet report email to the configured recipients.
- **When it runs:** Daily check (only sends when enabled, recipients are added, and it has not already been sent today).
- **Where to manage:** **Settings → Automatic Reports** (turn On/Off, add emails, choose report date range, or click **Manual Fallback: Send Weekly Report** to send right away).

### 2. Timesheet Reminder Emails
- **What it does:** Checks for employees who have missing timesheet entries and sends them a reminder email.
- **When it runs:** Daily check (only sends when enabled in Settings).
- **Where to manage:** **Settings → Reminder Cron & Logs** (turn On/Off, set reminder days/time, view recent reminder logs, or click **Manual Fallback: Run Reminders Now**).

### 3. Reminder Log Cleanup (28 Days)
- **What it does:** Cleans up old reminder email logs that are more than 28 days old so the logs stay neat and easy to manage.
- **When it runs:** Automatically with the daily cron run.
- **Where to manage:** **Settings → Reminder Cron & Logs** (also has a **Run 28-Day Cleanup** button to run it manually).

### 4. Timesheet Entries Deletion (3 Months)
- **What it does:** Automatically removes old timesheet entries that are older than **3 months** from the current date to keep the system fast and clean. Entries within the last 3 months are never deleted.
- **When it runs:** Daily check (only deletes when **Enabled** in Settings; if **Disabled**, nothing is deleted).
- **Where to manage:** **Settings → Cron Job Timesheet Entries Deletion**
  - Use the **Enable/Disable** toggle to turn automatic deletion on or off.
  - Check **Latest Execution Status** to see the most recent result (**SUCCESS** or **FAILED**), execution date & time, number of deleted entries, and any error message.
  - Click **Run Now** if you want to trigger it manually.

> **Tip:** All 4 jobs can also be run manually from their respective tabs in **Settings** whenever you need an immediate run without waiting for the daily schedule.
