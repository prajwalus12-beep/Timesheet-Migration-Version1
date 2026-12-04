-- =============================================================================
-- FMP Timesheet Application — Complete Single-File QA Database Setup & Seed
-- Compatible with: PostgreSQL 15+ and Supabase SQL Editor
-- Default Password for all seeded QA users: QaTestPass!123
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS employee (
    employee_id           VARCHAR(50) PRIMARY KEY,
    employee_name         VARCHAR(255) NOT NULL,
    slack_id              VARCHAR(100),
    email                 VARCHAR(255) UNIQUE,
    status                SMALLINT NOT NULL DEFAULT 1,
    emp_type              VARCHAR(50) DEFAULT 'Full-Time Employee',
    project_update_access BOOLEAN NOT NULL DEFAULT FALSE,
    allow_add_project     BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    employee_id     VARCHAR(50) UNIQUE REFERENCES employee(employee_id) ON DELETE CASCADE,
    username        VARCHAR(100) UNIQUE NOT NULL,
    password        TEXT NOT NULL,
    failed_attempts INTEGER DEFAULT 0,
    locked_until    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS project (
    project_code  VARCHAR(50) PRIMARY KEY,
    project_name  VARCHAR(255) NOT NULL,
    status        VARCHAR(50) DEFAULT 'In progress',
    priority      VARCHAR(50),
    lead_engineer VARCHAR(255),
    trello_link   TEXT
);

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

CREATE TABLE IF NOT EXISTS project_employee (
    employee_id  VARCHAR(50) REFERENCES employee(employee_id) ON DELETE CASCADE,
    project_code VARCHAR(50) REFERENCES project(project_code) ON DELETE CASCADE,
    PRIMARY KEY (employee_id, project_code)
);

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

CREATE TABLE IF NOT EXISTS employee_holiday_exclusions (
    id          SERIAL PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL REFERENCES employee(employee_id) ON DELETE CASCADE,
    holiday_id  INT NOT NULL REFERENCES holidays(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  VARCHAR(50) REFERENCES employee(employee_id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_holiday_exclusion ON employee_holiday_exclusions(employee_id, holiday_id);
CREATE INDEX IF NOT EXISTS idx_exclusions_emp_holiday ON employee_holiday_exclusions(employee_id, holiday_id);

CREATE TABLE IF NOT EXISTS app_settings (
    key        VARCHAR(100) PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trigger_app_settings_updated_at ON app_settings;
CREATE TRIGGER trigger_app_settings_updated_at
    BEFORE UPDATE ON app_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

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

-- Seed Data (Password for all users: QaTestPass!123)
INSERT INTO employee (employee_id, employee_name, slack_id, email, status, emp_type, project_update_access, allow_add_project)
VALUES
    ('admin', 'System Administrator', NULL, 'qa-admin@example.test', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA101', 'Alice Tester', 'U_QA_101', 'alice.tester@example.test', 1, 'Full-Time Employee', FALSE, FALSE),
    ('QA102', 'Bob Editor', 'U_QA_102', 'bob.editor@example.test', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA103', 'Charlie Intern', 'U_QA_103', 'charlie.intern@example.test', 1, 'Intern', FALSE, FALSE),
    ('QA104', 'Dana Inactive', 'U_QA_104', 'dana.inactive@example.test', 0, 'Full-Time Employee', FALSE, FALSE)
ON CONFLICT (employee_id) DO NOTHING;

INSERT INTO users (employee_id, username, password, failed_attempts, locked_until)
VALUES
    ('admin', 'admin', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA101', 'alice tester', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA102', 'bob editor', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA103', 'charlie intern', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA104', 'dana inactive', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL)
ON CONFLICT (username) DO NOTHING;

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

INSERT INTO add_project (
    project_code, project_name, priority, status, lead_engineer, phase,
    trello_link, start_date, end_date, estimated_days, created_by_id, created_by_name, fmp_added, is_exported
)
VALUES
    ('STG-9101', 'QA Staged Non-Exported App', '1', 'Not started', 'Bob Editor', 'Analysis',
     'https://trello.com/b/stg9101', CURRENT_DATE, CURRENT_DATE + INTERVAL '10 days', 10, 'QA102', 'Bob Editor', FALSE, FALSE),
    ('STG-9102', 'QA Staged Exported Service', '2', 'In progress', 'Alice Tester', 'Design',
     'https://trello.com/b/stg9102', CURRENT_DATE, CURRENT_DATE + INTERVAL '7 days', 7, 'admin', 'System Administrator', TRUE, TRUE);

INSERT INTO project_employee (employee_id, project_code)
VALUES ('QA101', '9001'), ('QA101', '9002'), ('QA102', '9001')
ON CONFLICT DO NOTHING;

INSERT INTO timesheet (emp_id, emp_name, project_code, project_name, date, hours, "Phase", project_status, comment)
VALUES
    ('QA101', 'Alice Tester', '9001', 'QA Customer Portal Redesign', CURRENT_DATE, 6.0, '3', 'In progress', 'QA seeded work log'),
    ('QA101', 'Alice Tester', 'LEAVE-CL', 'Casual Leave (CL)', CURRENT_DATE - INTERVAL '1 day', 8.0, '1', 'Approved Leave', 'QA seeded casual leave'),
    ('QA102', 'Bob Editor', '9001', 'QA Customer Portal Redesign', CURRENT_DATE, 8.0, '3', 'In progress', 'QA seeded full day');

INSERT INTO holidays (holiday_date, holiday_name, is_active, created_by)
VALUES (CURRENT_DATE + INTERVAL '20 days', 'QA Public Holiday', TRUE, 'admin')
ON CONFLICT DO NOTHING;

INSERT INTO app_settings (key, value)
VALUES
    ('timesheet_reminder_enabled', 'false'),
    ('timesheet_reminder_days', 'thu'),
    ('timesheet_reminder_time', '10:00'),
    ('report_email_enabled', 'false'),
    ('report_email_recipients', '[]'),
    ('report_email_day', 'fri'),
    ('report_email_time', '17:00'),
    ('report_email_timezone', 'Asia/Kolkata'),
    ('report_email_date_range_filter', 'last_week'),
    ('add_project_permissions', '{"QA102": true}'),
    ('weekly_lockout_schedule', '{"SUN":false,"MON":false,"TUE":false,"WED":false,"THU":false,"FRI":false,"SAT":false}')
ON CONFLICT (key) DO NOTHING;

INSERT INTO user_2fa (user_id, username, user_type, two_fa_enabled, setup_verified)
VALUES
    ('admin', 'admin', 'admin', FALSE, FALSE),
    ('QA101', 'alice tester', 'employee', FALSE, FALSE)
ON CONFLICT (username) DO NOTHING;

COMMIT;
