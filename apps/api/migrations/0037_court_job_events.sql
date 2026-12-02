CREATE TABLE court_job_events (
  tenant_id TEXT NOT NULL REFERENCES organizations (tenant_id) ON DELETE RESTRICT,
  event_id TEXT NOT NULL,
  job TEXT NOT NULL CHECK (job IN ('datajud_movements', 'djen_publications', 'djen_oab')),
  started_at TEXT NOT NULL,
  event_json TEXT NOT NULL CHECK (json_valid(event_json)),
  PRIMARY KEY (tenant_id, event_id)
);
CREATE INDEX court_job_events_recent ON court_job_events (tenant_id, started_at DESC, event_id DESC);
