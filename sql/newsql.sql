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

BEGIN;

INSERT INTO public.employee (
    employee_id,
    employee_name,
    slack_id,
    email,
    status,
    emp_type,
    project_update_access,
    allow_add_project
)
VALUES
    ('10', 'Kumaraswamy R', 'U07KC8F7VNG', 'kumaraswamy@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('101', 'John Doe', 'U12345', NULL, 0, 'Intern', FALSE, FALSE),
    ('12', 'Sanket Haval', 'U08QLDW6RE1', 'sanket@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('14', 'Priya Ravindra Chherke', 'U070BU73M7S', 'priya@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('15', 'Manish Pathe', 'U070JMKKACR', 'manish@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('17', 'Ayush Kharpuse', 'U0709293TE0', 'ayushkharpuse@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('19', 'Harshwardhan More', 'U08LH9EBMCL', 'Harshwardhan@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('22', 'Yashraj Talokar', 'U08L88X9LMU', 'yashraj@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('23', 'Prajwal Chaudhari', 'U08N3RJEUQH', 'prajwal.c@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, TRUE),
    ('26', 'Vivek Jadhav', 'U08LHKFMKFV', 'Vivek@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('32', 'Shruti Kokate', 'U08J6J1CJTX', 'shruti@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('38', 'Shubham Dixit', 'U08LJK953PF', 'shubhamd@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('39', 'Kritika Wadhwa', 'U07Q7G6RVNE', 'kritika@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('43', 'Tejas Mahadik', 'U093T58F8F9', 'tejasm@uniqueschools.ie', 0, 'Full-Time Employee', TRUE, FALSE),
    ('46', 'Jayesh Jaiswal', 'U08LNL0FZFV', 'jayesh@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('47', 'Krishna Thite', 'U08MKDDS6VC', 'Krishna@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('51', 'Amatullah Andamanwala', 'U09L90J4EP6', 'amatullah@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('53', 'Yash Ghotekar', '', 'yash@uniqueschools.ie', 0, 'Full-Time Employee', FALSE, FALSE),
    ('54', 'Rohit Deshmukh', '', 'rohit.d@uniqueschools.ie', 0, 'Intern', FALSE, FALSE),
    ('55', 'Parth Jadhav', '', NULL, 0, 'Intern', FALSE, FALSE),
    ('56', 'Ajinkya Shelke', '', NULL, 0, 'Full-Time Employee', FALSE, FALSE),
    ('57', 'Yashodip Undre', '', 'yashodip@uniqueschools.ie', 0, 'Full-Time Employee', FALSE, FALSE),
    ('59', 'Hrishikesh Kali', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('60', 'Himoneesh Sharma', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('61', 'Diya Rane', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('62', 'Sakshi Awasthi', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('63', 'Swayam Kishor Bhosale', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('64', 'Krish Hedaoo', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('65', 'Tanushree Govindappa Dharmavaram', '', NULL, 1, 'Intern', FALSE, FALSE),
    ('7', 'Ravindra Kumar Chherke', 'nan', NULL, 0, 'Full-Time Employee', TRUE, FALSE),
    ('8', 'Sandeep Jain', '', NULL, 0, 'Full-Time Employee', TRUE, FALSE),
    ('9', 'Sonali Shinde Gaikwad', 'U0701K0LL9X', 'sonali@uniqueschools.ie', 1, 'Full-Time Employee', TRUE, FALSE),
    ('admin', 'System Administrator', NULL, 'remotedesktopnyati@gmail.com', 1, 'Full-Time Employee', TRUE, FALSE),
    ('QA101', 'Alice Tester', 'U_QA_101', 'alice.tester@yopmail.com', 1, 'Full-Time Employee', FALSE, FALSE),
    ('QA102', 'Bob Editor', 'U_QA_102', 'bob.editor@yopmail.com', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA103', 'Charlie Intern', 'U_QA_103', 'charlie.intern@yopmail.com', 1, 'Intern', FALSE, FALSE),
    ('QA104', 'Dana Inactive', 'U_QA_104', 'dana.inactive@example.test', 0, 'Full-Time Employee', FALSE, FALSE)
ON CONFLICT (employee_id) DO NOTHING;




INSERT INTO public.users (
    id,
    employee_id,
    username,
    password,
    failed_attempts,
    locked_until
)
VALUES
    (1, 'admin', 'System Administrator', '$2b$10$yRK0EPBr1zp0Iy7wO1YKpeHAry/XN8Cpd2iZ1zgkhYSQQHkt3AcdC', 0, NULL),
    (2, 'QA101', 'alice tester', '$2b$10$yRK0EPBr1zp0Iy7wO1YKpeHAry/XN8Cpd2iZ1zgkhYSQQHkt3AcdC', 0, NULL),
    (3, 'QA102', 'bob editor', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    (4, 'QA103', 'charlie intern', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    (5, 'QA104', 'dana inactive', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    (6, '7', 'ravindra kumar chherke', 'gAAAAABpqTSj53ygJygFHdrfkpnl1MXkuMfrhzmUTeaonnrLGSTntbe3wvJqC6kvo3BZ_242EU8RQQNI1WFu3MygufMwGRHQ2TbWcg1nqbHtIqqcraXC79U=', 0, NULL),
    (7, '8', 'sandeep jain', 'gAAAAABpqTSjta_MUQKAjKipnV4JhZXibvZuF2ozvbGOfLDrA8euYmlWosklbYFuaEH1fttO_Jusa-i2qmcSwegY64FtkKM3e4UtvKC8NPei-67KItixh38=', 0, NULL),
    (8, '9', 'sonali shinde gaikwad', 'gAAAAABpqTSj9dLZK9Z4tqakuuJ7eRHO0Q2gQBXO1XHmNvP2RKSd7zOiVfXue1hnalJ2QPFxDCqpEGMteL_POs66Hql-qCqTgG14wxIGdlv4lZlqyiD3FFs=', 0, NULL),
    (9, '10', 'kumaraswamy r', 'gAAAAABpqTSjVzGbDpq0aaEONOk7k9xsxkf6CWzj-LMFnEnFuGdmX5dUkbQvPiImt0NwDef_El9Pp74NMKE4cCqDIXACSmSvsJdLwGxDL6AVQHrhP8Ko5Fk=', 0, NULL),
    (10, '12', 'sanket haval', 'gAAAAABpqTSj3Zi8QvKlUDJKa8HhU2V3ZIR905pKEybF7eoQ224s6NAiuKg9asngPZAQ31TLJfmXDqHZWEekK6uAtDsESLw4MDfpE-1OVAtwNv0C3T69qk4=', 0, NULL),
    (11, '14', 'priya chherke', 'gAAAAABpqTSj25GFCS7d9TaWWt0WF-zGST4bPlVhMuS_6z8uxr55ZUGkDw1J91eWAy5vODVRWWNU_fcZhxbOqyG5xhLlicqJVgwwhvTZWVOkahGMxn9MXOc=', 0, NULL),
    (12, '15', 'manish pathe', 'gAAAAABprm8Xxxyc6LmjwhdNYDQ2wtU6t5RZbL5coicvSHxujFxyrQ8vkfqgNQFz3nzmghHMSNyynx39kH1uUJh-LyLzm_3Yjw==', 0, NULL),
    (13, '17', 'ayush kharpuse', 'gAAAAABpqTSjq7Y6bYYvfkON0b69A7qBXDMlb65Qi_foH3R_1f3v0iLEXWNQ2vn-XdrDTdT-xBqYmM17rgpFD_ibeWbOE70zVl_Ea0NeHMOOjisjt2HbZlM=', 0, NULL),
    (14, '19', 'harshwardhan more', 'gAAAAABpqTSjbfN7x9Sf4nqk7lv2EfRngJkVyFBcqr4rOns0VJep-OqLS7ImIg_pWc54eaJ16qCx7fA4kyWPrzX7LNHgHCxBOFgkTx22KLX8Ypq3QR7Mtms=', 0, NULL),
    (15, '22', 'yashraj talokar', 'gAAAAABpqTSjRUkucMpOSv4uU18270X8mbwIIT5v11Q0Y3gJvKfZevCmUNyPcuZUBiipTm6HgMVEDJB_REEr1t45vOwAddOPk3WwL2L0dxbzKAq4JPGKlU8=', 0, NULL),
    (16, '23', 'prajwal chaudhari', '$2b$10$m7PZ.GmBnje7b5Z9zDVyje.Hv7dT12wW4m1e4uEDsy6fnXkmwmR3m', 0, NULL),
    (17, '26', 'vivek jadhav', 'gAAAAABpqTSjvytDqk1BY5FVbsvzgsCadfidf0i6hyjDrj15Cy6GEc9_L7dT9IBLUTabz8KggTMU8MI3UH4jDC-lmvsoheqlVTVkQMgTq258j1-nPjcyQ-Y=', 0, NULL),
    (18, '32', 'shruti kokate', '$2b$10$BkOWhFOjXjC6KQ/RXofhTe0Cwp8fusQT6jyRMKKb6VTRD7ol/Wy1a', 0, NULL),
    (19, '38', 'shubham dixit', 'gAAAAABpzLGSXGsEhqeHi5ef99b7EKGQKO5Sz_Z9RBQMfVjh4bP5UWVvevtfbnmtHGi12GADc0PMnTiny9sWxBa0GjxPBco92HmZT75MWz716N9R7ACU0nw=', 0, NULL),
    (20, '39', 'kritika wadhwa', 'gAAAAABpqTSjCpyKL1UYygnYi_vE1p_NazIFgCgqDEEE8KIkLmCUYT8T-Hp-mjDpmlYHOS01ZpEE5wiqfrbIvzUchHl_lMQHkQuoLwZggU5FbmSvjvRzoGA=', 0, NULL),
    (21, '43', 'tejas mahadik', 'gAAAAABpqTSjQLmNMmZKWtXd9TNvvTLCanYFlpdUu5YomPmYhmfNCtzFVdkdFLVTtbpuD9L64BEojJ6z9bhw2myp30FhGpdtnbZtHI4cVmVkhdve9PSUQmA=', 1, NULL),
    (22, '46', 'jayesh jaiswal', 'gAAAAABpqTSjTOll-LNFcGyg8m2Rs9tbN4AOjMJ1qSkpvs2gJEkNu6AmWzc2V8v_y6El-OzY5TMRiPvaMZfQPMaXhO9fnPxBVyHqx7VzyuoMoC3Olx_Br4Q=', 0, NULL),
    (23, '47', 'krishna thite', 'gAAAAABpqTSjesQXu7BAFAwDkqh3DVzvfzWTDWc6H8RT2F0IwhcdbZ2WFmj0SpFOCzW8r7dDcBkhySi7aQnohaCPfVzefAUjBEA2Ktvq1pPc4XBTk_xoepk=', 0, NULL),
    (24, '51', 'amatullah andamanwala', 'gAAAAABpqTSjaOWAmW60w8CnFyMQJkSfnkbxZ4IQakpENeX_2ao2HKDatVYSuvauAvwr7zMdb68DhIE8IqIa_GXvyKlHHsOngBSvZ6kTMLBamDn_HPoTXCg=', 0, NULL),
    (14060, '53', 'yash ghotekar', 'gAAAAABqGSV9A26Odrs4DUq1dEh1-lKjn_3O2vFioPMWcAUUzfr56pja7LTeLGM1oVGKRFcywPVErh3UclLohXnSE79Fi55dNbVgZk-iUEIbwzLT8yQGTEk=', 0, NULL),
    (14061, '54', 'rohit deshmukh', 'gAAAAABqGSWiAEEhUn-XoKFDotIpYnJZJEpt7kEm-URM3MowbLxBTE3km6S7HY-aXYj1jBASeLFce_jrj8pcU1fLOQo93tDer0ZgWgIcoKA3_t3una4fbKg=', 0, NULL),
    (14062, '55', 'parth jadhav', 'gAAAAABqGSW_h2ZMPqZk8tpqGEXnSvfzdmYF3sU0Cn_JnDnM8-By6_uA5nDZ7kj9fRT2zrstZLFRQcyT8D_Z-JQAx5o5TdGz31YoR-9Snx4PIPc5otZMi-U=', 0, NULL),
    (14063, '56', 'ajinkya shelke', 'gAAAAABqGSXckXDS6mjH7xtDXImuN5DAOtu1TGDMub5_nnUOKxInjVOSoDF_vQtclDGz3OjTWbjL73PJzUPIiCDlsTY6I56toydsTNERLcRjFkMrI1FkF0o=', 1, NULL),
    (14064, '57', 'yashodip undre', 'gAAAAABqGSX-ZGg-Mg8ClWpPFZLoN155gfDcAboQJzyRY1MetH96D6K0zaRisCTuOaQYh7RvPNDYfkrx6ESj9QRP_yabyRfpy9nSEwJtvtSA73QqgZGNC20=', 0, NULL),
    (14496, '101', 'john doe', 'gAAAAABqTfk2s_4tfee4BowsnNq0WVbfgbzwoWa0pSSfhAukBoZzrIYgBGlzP6l7zUG5_YK-Msr07r0wgQvmwZMvKQbmHzcWQhxC5Gdl1Vb2Xu6XnOvLTh0=', 0, NULL),
    (14497, '59', 'hrishikesh kali', 'gAAAAABqTfmD1K5J-WBl7BnSTnRmihWgn62yqpxQK612PpLX8XimNR-sQGL62LIQORITOhSXIUe_QIeI4zt2AHJ8_Srhua9Gmozbqiz5y2yZfGI_w19B1Tk=', 0, NULL),
    (14498, '60', 'himoneesh sharma', 'gAAAAABqTfm82uF48tZ1Wr8nVpN3dIeFHdWlqFWmamCSXFwm_EKPksh8CO64nQ2gNTz5RPlmVbk0idcnnu7BWWHzh9wftsw7P8ZYuiQfBLY9VMfbvbl-8rc=', 0, NULL),
    (14499, '61', 'diya rane', 'gAAAAABqTfnSLEMQFO-x0dT6gI328lg6ukadR8ocgQDMru_1Omn02K1Ff2_e_TeprLQquyiQn4KVZL6ofhDXT2zPkdJw4dCIECI2F_bI30Vly5D_I1wBl1A=', 0, NULL),
    (14500, '62', 'sakshi awasthi', 'gAAAAABqTfn6aBJ7QH1-8uoXhdtrZ3dJbu09CstMfMyHvhZMo94b2SdK83hY_ZwzHNa-08aU8ly0G_0jWpc0kis6fbFrXuzKYyut9i8Q0vPQWVoYo2zj9V4=', 0, NULL),
    (14501, '63', 'swayam kishor bhosale', 'gAAAAABqUMVxqW_ynEh9kO5j1lwWc7i5_bcA9-O4gdCeJQ2rRgdVNkoibYU81sSq3adiUZa80_H2B9GyzlE4koC2YBUvzytA-aUA2dxiR_u6If-wv846F0s=', 0, NULL),
    (14502, '64', 'krish hedaoo', 'gAAAAABqTfotA8NS6v8FaY_mZgptlcUoHfhizfA1Fo_iOKFDqk5wrwPi9ql6Nuwz_RM7aYenHpNjnzFck_oraImUkUhc-bfTu0U5CmTSwpxzeI_fiSTzFjc=', 0, NULL),
    (14503, '65', 'tanushree govindappa dharmavaram', 'gAAAAABqTfpvrUoZ2WxMdlIwj5LH5JKCL7OHCLeir3vGeXnghWFVyeRSs_ZAh5fOctUKeKOMd6Rp3BQvEulXmShjHm2_h_rBtRh3atpUQ1stJ-1Rkd5DaVc=', 0, NULL)
    ON CONFLICT (username) DO NOTHING;
   

    -- 3. Leave & Project Master Records
INSERT INTO project (project_code, project_name, status, priority, lead_engineer, trello_link)
VALUES
    ('LEAVE-CL', 'Casual Leave (CL)', 'Leave', NULL, NULL, NULL),
    ('LEAVE-SL', 'Sick Leave (SL)', 'Leave', NULL, NULL, NULL),
    ('LEAVE-PL', 'Earned/Paid Leave (PL)', 'Leave', NULL, NULL, NULL),
    ('LEAVE-UL', 'Unpaid Leave (UL)', 'Leave', NULL, NULL, NULL),
    ('HOLIDAY',  'Holiday', 'Holiday', NULL, NULL, NULL),
ON CONFLICT (project_code) DO NOTHING;

-- 8. Sample Holiday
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
    ('report_email_timezone', 'Asia/Kolkata'),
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

COMMIT;
