-- =============================================================================
-- FMP Timesheet Application — QA Database Anonymized Seed Data
-- Default Password for all seeded QA users: QaTestPass!123
-- Bcrypt Hash (cost 10): $2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty
-- =============================================================================

BEGIN;

-- 1. Employees (Admin + Standard, Permitted, Intern, Inactive personas)
INSERT INTO employee (employee_id, employee_name, slack_id, email, status, emp_type, project_update_access, allow_add_project)
VALUES
    ('admin', 'System Administrator', NULL, 'qa-admin@example.test', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA101', 'Alice Tester', 'U_QA_101', 'alice.tester@example.test', 1, 'Full-Time Employee', FALSE, FALSE),
    ('QA102', 'Bob Editor', 'U_QA_102', 'bob.editor@example.test', 1, 'Full-Time Employee', TRUE, TRUE),
    ('QA103', 'Charlie Intern', 'U_QA_103', 'charlie.intern@example.test', 1, 'Intern', FALSE, FALSE),
    ('QA104', 'Dana Inactive', 'U_QA_104', 'dana.inactive@example.test', 0, 'Full-Time Employee', FALSE, FALSE)
ON CONFLICT (employee_id) DO NOTHING;

-- 2. Users (All QA passwords set to bcrypt hash of QaTestPass!123)
INSERT INTO users (employee_id, username, password, failed_attempts, locked_until)
VALUES
    ('admin', 'admin', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA101', 'alice tester', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA102', 'bob editor', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA103', 'charlie intern', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL),
    ('QA104', 'dana inactive', '$2b$10$0JE0DzaivXhhEwlsVitpVOZKUWvRS/5burwjO5kL1fnvJK.xJs1ty', 0, NULL)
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
