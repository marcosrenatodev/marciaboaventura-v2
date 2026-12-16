-- Manual lead/collaborator assignments for a court case. No historical rows are inferred.
CREATE TABLE court_case_assignments (
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('lead', 'collaborator')),
  assigned_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, case_id, user_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, assigned_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX court_case_assignments_one_lead
  ON court_case_assignments (tenant_id, case_id)
  WHERE role = 'lead';

CREATE INDEX court_case_assignments_by_member_role_case
  ON court_case_assignments (tenant_id, user_id, role, case_id);

CREATE TABLE court_case_assignment_audit_events (
  tenant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'replaced')),
  created_at TEXT NOT NULL,
  request_id TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}'
    CHECK (
      json_valid(metadata)
      AND json_type(metadata, '$.leadCount') = 'integer'
      AND json_extract(metadata, '$.leadCount') BETWEEN 0 AND 1
      AND json_type(metadata, '$.collaboratorCount') = 'integer'
      AND json_extract(metadata, '$.collaboratorCount') >= 0
      AND json_type(metadata, '$.leadUserId') IN ('text', 'null')
      AND json_type(metadata, '$.collaboratorUserIds') = 'array'
      AND json_array_length(metadata, '$.collaboratorUserIds') = json_extract(metadata, '$.collaboratorCount')
      AND ((json_extract(metadata, '$.leadCount') = 0 AND json_type(metadata, '$.leadUserId') = 'null')
        OR (json_extract(metadata, '$.leadCount') = 1 AND json_type(metadata, '$.leadUserId') = 'text'))
    ),
  PRIMARY KEY (tenant_id, event_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX court_case_assignment_audit_by_tenant_created
  ON court_case_assignment_audit_events (tenant_id, created_at DESC, event_id DESC);

CREATE INDEX court_case_assignment_audit_by_case_created
  ON court_case_assignment_audit_events (tenant_id, case_id, created_at DESC, event_id DESC);

CREATE TRIGGER court_case_assignment_audit_metadata_allowlist
BEFORE INSERT ON court_case_assignment_audit_events
WHEN (SELECT COUNT(*) FROM json_each(NEW.metadata)) <> 4
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.metadata)
    WHERE key NOT IN ('leadCount', 'collaboratorCount', 'leadUserId', 'collaboratorUserIds')
  )
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.metadata, '$.collaboratorUserIds')
    WHERE type <> 'text'
  )
BEGIN
  SELECT RAISE(ABORT, 'court case assignment audit metadata contains unsupported fields');
END;

CREATE TRIGGER court_case_assignment_audit_no_update
BEFORE UPDATE ON court_case_assignment_audit_events
BEGIN
  SELECT RAISE(ABORT, 'court case assignment audit is append-only');
END;

CREATE TRIGGER court_case_assignment_audit_no_delete
BEFORE DELETE ON court_case_assignment_audit_events
BEGIN
  SELECT RAISE(ABORT, 'court case assignment audit is append-only');
END;
