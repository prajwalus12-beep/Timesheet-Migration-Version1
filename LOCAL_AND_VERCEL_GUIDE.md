# Local Setup, QA Database Provisioning & Vercel Deployment Guide

This guide explains how to:
1. Create an isolated **QA PostgreSQL / Supabase database** using the provided `.sql` scripts.
2. Run the **FMP Timesheet Management** Next.js application **locally**.
3. Deploy the application to **Vercel** (including Environment Variables, Supabase PgBouncer pooling, and Cron / Manual Fallback configuration).

---

## 1. QA Database Setup (`.sql` Scripts)

Three SQL scripts are provided in [`sql/`](./sql/):

| File | Purpose |
|---|---|
| [`sql/qa_database_complete.sql`](./sql/qa_database_complete.sql) | **Single-file complete setup** — creates all 15 tables, migration hardening fixes, indexes, triggers, and anonymized QA seed data. |
| [`sql/qa_schema_setup.sql`](./sql/qa_schema_setup.sql) | Schema-only DDL (15 tables + constraints + triggers + indexes). |
| [`sql/qa_seed_data.sql`](./sql/qa_seed_data.sql) | Anonymized QA seed records only (run after `qa_schema_setup.sql`). |

### Option A: Provision QA on Supabase (Recommended)
1. Create a new Supabase project (e.g., `fmp-timesheet-qa`).
2. Open **SQL Editor → New Query** in the Supabase dashboard.
3. Paste the entire contents of [`sql/qa_database_complete.sql`](./sql/qa_database_complete.sql) and click **Run**.
4. Go to **Project Settings → Database → Connection String** and record:
   - **Transaction Pooler (Port `6543`)** for `DATABASE_URL` (append `?pgbouncer=true&connection_limit=1&sslmode=require`).
   - **Direct / Session Connection (Port `5432`)** for `DIRECT_URL` (append `?sslmode=require`).

### Option B: Provision QA Locally with Docker PostgreSQL 15+
```bash
docker run --name timesheet-qa-pg \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=qa_pass \
  -e POSTGRES_DB=timesheet_qa \
  -p 5432:5432 \
  -d postgres:15

# Run the single-file setup script
psql "postgresql://postgres:qa_pass@localhost:5432/timesheet_qa" -f sql/qa_database_complete.sql
```

### Seeded QA Test Accounts
All seeded QA accounts share the test password: **`QaTestPass!123`**

| Employee ID | Username | Role & Permissions |
|---|---|---|
| `admin` | `admin` | System Administrator (full access) |
| `QA101` | `alice tester` | Standard Active Employee |
| `QA102` | `bob editor` | Active Employee with `project_update_access=true` & `allow_add_project=true` |
| `QA103` | `charlie intern` | Active Intern (excluded from Reports attendance headcount) |
| `QA104` | `dana inactive` | Inactive Employee (`status=0`, read-only access) |

---

## 2. Running the Project Locally

### Prerequisites
- **Node.js 20+** (tested with Node `v24.12.0`) and **npm 10+**
- PostgreSQL 15+ (Supabase QA project or local Docker container)

### Step-by-Step Local Startup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env.local` from `.env.example`:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your QA database and secret keys in `.env.local`:
   - `DATABASE_URL` and `DIRECT_URL`:
     - For local Docker PostgreSQL:
       ```env
       DATABASE_URL="postgresql://postgres:qa_pass@localhost:5432/timesheet_qa"
       DIRECT_URL="postgresql://postgres:qa_pass@localhost:5432/timesheet_qa"
       ```
     - For Supabase QA:
       ```env
       DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&sslmode=require"
       DIRECT_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
       ```
   - `SESSION_SECRET`: Generate with:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
     ```
   - `FERNET_ENCRYPTION_KEY`:
     - If connecting to an existing Streamlit database, use your existing `postgres.encryption_key` so legacy encrypted project names and 2FA secrets decrypt cleanly.
     - For a fresh QA database, generate a dedicated QA key:
       ```bash
       node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
       ```
   - `CRON_SECRET`: Any long random string (`node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`).
   - `SMTP_*`: Configure SMTP credentials (or leave unset if not testing email delivery locally).

3. **Generate the Prisma Client:**
   ```bash
   npx prisma generate
   ```

4. **Start the local development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser and sign in with `admin` / `QaTestPass!123`.

5. **Run verification checks (TypeScript, Unit Tests, Production Build):**
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

---

## 3. Deploying to Vercel

### Step 1: Push Repository to GitHub / GitLab / Bitbucket
Ensure `.env.local` and any secrets are **never** committed (`.gitignore` already excludes `.env*`).

### Step 2: Import Project in Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import your repository.
2. **Framework Preset:** `Next.js` (auto-detected).
3. **Root Directory:** `.` (repository root).
4. **Build Command:** `npm run build` (runs `prisma generate && next build`).

### Step 3: Configure Vercel Environment Variables
Navigate to **Vercel Project → Settings → Environment Variables** and configure the variables below.

#### Environment Scopes Explained
- **Production:** Live production traffic (`main` branch). **Must** point to the Production Supabase PostgreSQL database and Production `FERNET_ENCRYPTION_KEY`.
- **Preview:** Pull-request / staging preview deployments. Point to your **QA / Staging Supabase database** and dedicated QA `FERNET_ENCRYPTION_KEY` so previews never touch production records.
- **Development:** Pulled locally when using `vercel env pull` (never store production credentials here).

| Variable | Description | Scope |
|---|---|---|
| `DATABASE_URL` | Supabase **Transaction Pooler** URI (`:6543?pgbouncer=true&connection_limit=1&sslmode=require`) | Production / Preview |
| `DIRECT_URL` | Supabase **Direct** URI (`:5432?sslmode=require`) | Production / Preview |
| `SESSION_SECRET` | 32+ char random secret for `HttpOnly` JWE cookies (distinct per environment) | Production / Preview |
| `FERNET_ENCRYPTION_KEY` | 44-char URL-safe base64 Fernet key (matches production Streamlit key in Prod; dedicated QA key in Preview) | Production / Preview |
| `APP_TIMEZONE` | `Asia/Kolkata` (controls Mon–Sun week locks and weekly lockout weekday evaluation) | All |
| `SMTP_HOST` | SMTP server hostname (e.g. `smtp.gmail.com`) | Production / Preview |
| `SMTP_PORT` | `587` (`starttls`) or `465` (`ssl`) | Production / Preview |
| `SMTP_USER` | SMTP username | Production / Preview |
| `SMTP_PASS` | SMTP password / App Password | Production / Preview |
| `SMTP_FROM` | Sender display header (e.g. `Timesheet Admin <no-reply@example.com>`) | Production / Preview |
| `SMTP_ENCRYPTION` | `starttls` or `ssl` | Production / Preview |
| `CRON_SECRET` | Bearer secret used by Vercel Cron & GitHub Actions to invoke `/api/cron/run` | Production / Preview |

### Step 4: Scheduled Cron & Manual Fallback Options

1. **Vercel Cron (`vercel.json`):**
   `vercel.json` configures a daily cron hitting `/api/cron/run?job=all` at `0 12 * * *` (UTC). Vercel automatically passes `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured in Environment Variables.
2. **GitHub Actions Cron (`.github/workflows/automated-emails.yml`):**
   If you are on Vercel Hobby (1 daily cron limit) and want Weekday-only or custom schedules, add two GitHub Repository Secrets:
   - `APP_URL` = `https://your-vercel-app.vercel.app`
   - `CRON_SECRET` = exact same `CRON_SECRET` configured in Vercel
3. **Manual Fallback Execution (Admin UI & CLI):**
   - **UI:** Sign in as `admin` → **Settings → Reminder Cron & Logs** or **Settings → Automatic Reports**, and click **Manual Fallback: Run Reminders Now**, **Run 28-Day Cleanup**, or **Manual Fallback: Send Weekly Report**.
   - **HTTP API (curl):**
     ```bash
     curl -X POST \
       -H "Authorization: Bearer YOUR_CRON_SECRET" \
       "https://your-vercel-app.vercel.app/api/cron/run?job=all&force=true"
     ```
   - Duplicate prevention: Automated reminder runs check `timesheet_reminder_logs` (`week_start_date`, `status = 1`), and automated weekly report runs check `app_settings.report_email_last_sent`.

### Step 5: Deploy & Smoke Test
1. Click **Deploy** in Vercel.
2. Visit `https://your-vercel-app.vercel.app/login` and sign in.
3. Verify `/timesheets`, `/projects`, `/project-updates`, `/reports`, `/settings`, and `/api/cron/history`.

test user login password
QaTestPass!123

Admin	admin	admin	System Administrator	Full Admin access (status = 1)
Standard Employee	QA101	alice tester	Alice Tester	Active employee (status = 1, project_update_access = false, allow_add_project = false)
Permitted Employee	QA102	bob editor	Bob Editor	Active employee with project_update_access = true & allow_add_project = true
Intern	QA103	charlie intern	Charlie Intern	Active Intern (emp_type = 'Intern', excluded from Reports headcount)
Inactive Employee	QA104	dana inactive	Dana Inactive	Inactive (status = 0, read-only login access)


vercel live link
https://usnewtimesheet.vercel.app/login