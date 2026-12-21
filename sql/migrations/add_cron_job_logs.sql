-- Migration: Add cron_job_logs table for Automated Timesheet Entries Deletion Cron Job
-- PostgreSQL / Supabase equivalent of the requested MySQL column types:
--   BIGINT UNSIGNED   -> BIGSERIAL (BIGINT)
--   VARCHAR(50)       -> VARCHAR(50)
--   TINYINT UNSIGNED  -> SMALLINT (1 = SUCCESS, 0 = FAILED)
--   INT UNSIGNED      -> INTEGER
--   DATE              -> DATE
--   DATETIME          -> TIMESTAMP
--   TEXT              -> TEXT

CREATE TABLE IF NOT EXISTS cron_job_logs (
  id            BIGSERIAL    PRIMARY KEY,
  job_name      VARCHAR(50)  NOT NULL,
  status        SMALLINT     NOT NULL CHECK (status IN (0, 1)),
  deleted_count INTEGER      NOT NULL DEFAULT 0 CHECK (deleted_count >= 0),
  cutoff_date   DATE         NOT NULL,
  started_at    TIMESTAMP    NOT NULL,
  completed_at  TIMESTAMP    NOT NULL,
  error_message TEXT,
  created_at    TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cron_job_logs_job_started
  ON cron_job_logs (job_name, started_at DESC, id DESC);

-- Ensure index on timesheet date exists for fast retention deletion
CREATE INDEX IF NOT EXISTS idx_timesheet_date
  ON timesheet (date);
