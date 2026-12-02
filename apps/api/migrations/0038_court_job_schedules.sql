CREATE TABLE court_job_schedules (
  tenant_id TEXT NOT NULL REFERENCES organizations (tenant_id) ON DELETE RESTRICT,
  job TEXT NOT NULL CHECK (job IN ('datajud_movements', 'djen_publications')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  weekdays_mask INTEGER NOT NULL DEFAULT 0 CHECK (weekdays_mask BETWEEN 0 AND 127),
  start_time TEXT NOT NULL DEFAULT '08:00',
  time_zone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  updated_at TEXT NOT NULL,
  updated_by_user_id TEXT NOT NULL,
  last_run_at TEXT,
  last_outcome TEXT CHECK (last_outcome IN ('items_returned', 'empty_unconfirmed', 'rate_limited', 'source_error', 'skipped')),
  PRIMARY KEY (tenant_id, job),
  FOREIGN KEY (tenant_id, updated_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);
INSERT INTO court_job_schedules
  (tenant_id, job, enabled, weekdays_mask, start_time, time_zone, updated_at, updated_by_user_id, last_run_at, last_outcome)
SELECT tenant_id, 'datajud_movements', enabled, weekdays_mask, start_time, time_zone, updated_at, updated_by_user_id, last_run_at, last_outcome
FROM court_polling_settings;
