-- Keep audit history after removing the corresponding operational record.

CREATE TABLE client_audit_events_new (
  tenant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated', 'status_changed')),
  created_at TEXT NOT NULL,
  request_id TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (tenant_id, event_id),
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

INSERT INTO client_audit_events_new SELECT * FROM client_audit_events;

DROP TABLE client_audit_events;

ALTER TABLE client_audit_events_new RENAME TO client_audit_events;

CREATE INDEX client_audit_by_tenant_created ON client_audit_events (tenant_id, created_at DESC);

CREATE TABLE court_case_assignment_audit_events_new (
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
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

INSERT INTO court_case_assignment_audit_events_new SELECT * FROM court_case_assignment_audit_events;

DROP TABLE court_case_assignment_audit_events;

ALTER TABLE court_case_assignment_audit_events_new RENAME TO court_case_assignment_audit_events;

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

CREATE INDEX client_audit_events_by_request_id
  ON client_audit_events (tenant_id, request_id, actor_user_id);

CREATE TABLE permanent_deletion_events (
  tenant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('client', 'court_case', 'financial_entry')),
  entity_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  request_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, event_id),
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TRIGGER permanent_deletion_events_no_update BEFORE UPDATE ON permanent_deletion_events
BEGIN SELECT RAISE(ABORT, 'permanent deletion audit is append-only'); END;

CREATE TRIGGER permanent_deletion_events_no_delete BEFORE DELETE ON permanent_deletion_events
BEGIN SELECT RAISE(ABORT, 'permanent deletion audit is append-only'); END;
