-- A process can be directly associated with one client without creating a matter.
-- When a matter already has a client, both links must point to the same record.
CREATE TABLE court_case_clients (
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, case_id),
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, client_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX court_case_clients_by_tenant_client ON court_case_clients (tenant_id, client_id);

CREATE TRIGGER court_case_clients_validate_insert
BEFORE INSERT ON court_case_clients
WHEN EXISTS (
  SELECT 1 FROM court_cases cc
  JOIN matter_clients mc ON mc.tenant_id = cc.tenant_id AND mc.matter_id = cc.matter_id
  WHERE cc.tenant_id = NEW.tenant_id AND cc.case_id = NEW.case_id AND mc.client_id <> NEW.client_id
)
BEGIN
  SELECT RAISE(ABORT, 'court_case_client_mismatch');
END;

CREATE TRIGGER court_case_clients_validate_update
BEFORE UPDATE OF client_id ON court_case_clients
WHEN EXISTS (
  SELECT 1 FROM court_cases cc
  JOIN matter_clients mc ON mc.tenant_id = cc.tenant_id AND mc.matter_id = cc.matter_id
  WHERE cc.tenant_id = NEW.tenant_id AND cc.case_id = NEW.case_id AND mc.client_id <> NEW.client_id
)
BEGIN
  SELECT RAISE(ABORT, 'court_case_client_mismatch');
END;

CREATE TRIGGER court_cases_validate_matter_client
BEFORE UPDATE OF matter_id ON court_cases
WHEN NEW.matter_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM court_case_clients cc
  JOIN matter_clients mc ON mc.tenant_id = cc.tenant_id AND mc.matter_id = NEW.matter_id
  WHERE cc.tenant_id = NEW.tenant_id AND cc.case_id = NEW.case_id AND mc.client_id <> cc.client_id
)
BEGIN
  SELECT RAISE(ABORT, 'court_case_client_mismatch');
END;

CREATE TRIGGER matter_clients_validate_case_client_insert
BEFORE INSERT ON matter_clients
WHEN EXISTS (
  SELECT 1 FROM court_case_clients cc
  JOIN court_cases c ON c.tenant_id = cc.tenant_id AND c.case_id = cc.case_id
  WHERE c.tenant_id = NEW.tenant_id AND c.matter_id = NEW.matter_id AND cc.client_id <> NEW.client_id
)
BEGIN
  SELECT RAISE(ABORT, 'court_case_client_mismatch');
END;

CREATE TRIGGER matter_clients_validate_case_client_update
BEFORE UPDATE OF client_id ON matter_clients
WHEN EXISTS (
  SELECT 1 FROM court_case_clients cc
  JOIN court_cases c ON c.tenant_id = cc.tenant_id AND c.case_id = cc.case_id
  WHERE c.tenant_id = NEW.tenant_id AND c.matter_id = NEW.matter_id AND cc.client_id <> NEW.client_id
)
BEGIN
  SELECT RAISE(ABORT, 'court_case_client_mismatch');
END;
