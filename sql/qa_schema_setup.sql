-- =============================================================================
-- FMP Timesheet Application — QA Database Complete Schema Setup
-- Compatible with: PostgreSQL 15+ and Supabase PostgreSQL
-- Purpose: Mirrors all 15 production tables + applies Next.js migration fixes:
--   1. Adds missing employee.project_update_access column
--   2. Enforces UNIQUE constraint on project_reports(project_code)
--   3. Aligns project_update_reminder_logs.employee_id to VARCHAR(50)
--   4. Adds composite performance indexes (timesheet, project_reports)
--   5. Supports app_settings key 'weekly_lockout_schedule'
-- =============================================================================

BEGIN;

-- 0. Shared trigger helper function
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
CREATE INDEX IF NOT EXISTS idx_timesheet_emp_date ON timesheet(emp_id, date DESC);

-- 5. PROJECT_EMPLOYEE
CREATE TABLE IF NOT EXISTS project_employee (
    employee_id  VARCHAR(50) REFERENCES employee(employee_id) ON DELETE CASCADE,
    project_code VARCHAR(50) REFERENCES project(project_code) ON DELETE CASCADE,
    PRIMARY KEY (employee_id, project_code)
);

-- 6. PROJECT_REPORTS (Project Update V2)
CREATE TABLE IF NOT EXISTS project_reports (
    id                      SERIAL PRIMARY KEY,
    project_code            VARCHAR(50) NOT NULL UNIQUE,
    project_code_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    project_name            VARCHAR(255) NOT NULL,
    project_name_updated    BOOLEAN NOT NULL DEFAULT FALSE,
    lead_engineer           VARCHAR(255) NOT NULL,
    lead_engineer_updated   BOOLEAN NOT NULL DEFAULT FALSE,
    priority                VARCHAR(50) NOT NULL,
    priority_updated        BOOLEAN NOT NULL DEFAULT FALSE,
    start_date              DATE,
    start_date_updated      BOOLEAN NOT NULL DEFAULT FALSE,
    end_date                DATE,
    end_date_updated        BOOLEAN NOT NULL DEFAULT FALSE,
    status                  VARCHAR(50) NOT NULL,
    status_updated          BOOLEAN NOT NULL DEFAULT FALSE,
    phase                   VARCHAR(100) NOT NULL,
    phase_updated           BOOLEAN NOT NULL DEFAULT FALSE,
    trello_link             TEXT,
    trello_link_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    prototype_link          TEXT,
    prototype_link_updated  BOOLEAN NOT NULL DEFAULT FALSE,
    slack_link              TEXT,
    slack_link_updated      BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_bc             SMALLINT CHECK (checkbox_bc IS NULL OR checkbox_bc = 1),
    checkbox_bc_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_trello         SMALLINT CHECK (checkbox_trello IS NULL OR checkbox_trello = 1),
    checkbox_trello_updated BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_wa             SMALLINT CHECK (checkbox_wa IS NULL OR checkbox_wa = 1),
    checkbox_wa_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    checkbox_ws             SMALLINT CHECK (checkbox_ws IS NULL OR checkbox_ws = 1),
    checkbox_ws_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_days          INTEGER,
    estimated_days_updated  BOOLEAN NOT NULL DEFAULT FALSE,
    actual_days             DOUBLE PRECISION,
    actual_days_updated     BOOLEAN NOT NULL DEFAULT FALSE,
    notes                   TEXT DEFAULT NULL,
    notes_updated           BOOLEAN NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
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

COMMIT;
