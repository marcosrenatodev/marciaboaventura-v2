-- Cache tenant-scoped movements from public DataJud responses and serialize all court queries.
CREATE TABLE court_query_rate_limits (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  next_allowed_at TEXT NOT NULL
);

CREATE TABLE court_movements (
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  source_hash TEXT NOT NULL CHECK (length(source_hash) BETWEEN 20 AND 64),
  source TEXT NOT NULL CHECK (source = 'DataJud/CNJ'),
  movement_code TEXT CHECK (movement_code IS NULL OR length(movement_code) <= 64),
  movement_name TEXT NOT NULL CHECK (length(trim(movement_name)) BETWEEN 1 AND 500),
  source_date TEXT NOT NULL,
  grade TEXT CHECK (grade IS NULL OR length(grade) <= 40),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, case_id, source_hash),
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT
);
CREATE INDEX court_movements_by_case_date ON court_movements (tenant_id, case_id, source_date DESC, source_hash DESC);

CREATE TABLE court_movement_syncs (
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('items_returned', 'empty_unconfirmed', 'rate_limited', 'source_error', 'provider_disabled', 'unsupported_tribunal', 'process_number_required')),
  tribunal_code TEXT CHECK (tribunal_code IS NULL OR length(tribunal_code) <= 12),
  checked_at TEXT,
  source_updated_at TEXT,
  returned_count INTEGER NOT NULL DEFAULT 0 CHECK (returned_count BETWEEN 0 AND 100),
  warning_code TEXT CHECK (warning_code IS NULL OR warning_code IN ('coverage_unverified', 'empty_unconfirmed', 'rate_limited', 'source_unavailable', 'invalid_response', 'process_number_required', 'unsupported_tribunal')),
  checked_by_user_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, case_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, checked_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE court_movement_sync_audit_events (
  tenant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('items_returned', 'empty_unconfirmed', 'rate_limited', 'source_error', 'provider_disabled', 'unsupported_tribunal', 'process_number_required')),
  returned_count INTEGER NOT NULL DEFAULT 0 CHECK (returned_count BETWEEN 0 AND 100),
  created_at TEXT NOT NULL,
  request_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, event_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX court_movement_sync_audit_by_tenant_time ON court_movement_sync_audit_events (tenant_id, created_at DESC);
