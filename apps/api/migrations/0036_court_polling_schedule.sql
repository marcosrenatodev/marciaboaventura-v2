-- Existing opt-ins need an explicit schedule before the job can run.
ALTER TABLE court_polling_settings ADD COLUMN weekdays_mask INTEGER NOT NULL DEFAULT 0
  CHECK (weekdays_mask BETWEEN 0 AND 127);
ALTER TABLE court_polling_settings ADD COLUMN start_time TEXT NOT NULL DEFAULT '08:00';
ALTER TABLE court_polling_settings ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';
ALTER TABLE court_polling_settings ADD COLUMN last_run_at TEXT;
ALTER TABLE court_polling_settings ADD COLUMN last_outcome TEXT
  CHECK (last_outcome IN ('items_returned', 'empty_unconfirmed', 'rate_limited', 'source_error', 'skipped'));
