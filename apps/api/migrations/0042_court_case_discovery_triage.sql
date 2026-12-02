-- Persist only the minimum public metadata needed to resume OAB result triage.
-- The queried OAB, names, communication text, and raw provider payload are never stored.
CREATE TABLE court_case_discoveries (
  tenant_id TEXT NOT NULL,
  discovery_id TEXT NOT NULL,
  case_number TEXT NOT NULL CHECK (length(case_number) = 20 AND case_number NOT GLOB '*[^0-9]*'),
  tribunal_code TEXT NOT NULL CHECK (length(tribunal_code) BETWEEN 2 AND 12),
  available_on TEXT NOT NULL CHECK (length(available_on) = 10 AND date(available_on) IS NOT NULL),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'linked', 'dismissed')),
  linked_case_id TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  updated_by_user_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, discovery_id),
  UNIQUE (tenant_id, case_number),
  FOREIGN KEY (tenant_id) REFERENCES organizations (tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, linked_case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX court_case_discoveries_by_tenant_status_seen
  ON court_case_discoveries (tenant_id, status, last_seen_at DESC);
