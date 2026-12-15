-- =============================================================================
-- FMP Timesheet Application — Supabase PostgreSQL Performance Indexes
-- Target: Supabase Free Tier (Nano Compute, ap-south-1 Mumbai, 500 MB quota)
-- Safe & Idempotent: Run in Supabase SQL Editor. Avoids redundant indexes.
-- =============================================================================

-- 1. Composite index for Admin Timesheet listing (ORDER BY date DESC, id DESC)
CREATE INDEX IF NOT EXISTS idx_timesheet_date_id_desc
    ON timesheet(date DESC, id DESC);

-- 2. Partial composite index for active non-deleted holidays lookup
CREATE INDEX IF NOT EXISTS idx_holidays_active_date_lookup
    ON holidays(holiday_date)
    WHERE is_active = TRUE AND deleted_at IS NULL;

-- 3. Composite index for active non-intern employee report queries
CREATE INDEX IF NOT EXISTS idx_employee_active_emp_type
    ON employee(status, emp_type)
    WHERE status = 1;

-- =============================================================================
-- Optional EXPLAIN ANALYZE Checks (run manually in Supabase SQL Editor)
-- =============================================================================
-- EXPLAIN ANALYZE
-- SELECT id, emp_id, emp_name, project_code, project_name, date, hours, "Phase", project_status, comment
-- FROM timesheet
-- WHERE date >= '2026-01-01' AND date <= '2026-12-31'
-- ORDER BY date DESC, id DESC;
