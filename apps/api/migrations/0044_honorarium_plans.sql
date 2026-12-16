-- Honorarium plans are tenant-scoped and materialize each installment as an income entry.
-- Rebuild the entry table so the optional client link has a true composite tenant FK.
CREATE TABLE honorarium_plans (
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  case_id TEXT,
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 160),
  total_cents INTEGER NOT NULL CHECK (total_cents BETWEEN 1 AND 9007199254740991),
  installment_count INTEGER NOT NULL CHECK (installment_count BETWEEN 1 AND 36),
  first_due_on TEXT NOT NULL CHECK (length(first_due_on) = 10 AND date(first_due_on) IS NOT NULL),
  idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 160),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, plan_id),
  UNIQUE (tenant_id, idempotency_key),
  UNIQUE (tenant_id, plan_id, client_id, installment_count),
  FOREIGN KEY (tenant_id) REFERENCES organizations (tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, client_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX honorarium_plans_by_tenant_client_created
  ON honorarium_plans (tenant_id, client_id, created_at DESC);
CREATE INDEX honorarium_plans_by_tenant_case_created
  ON honorarium_plans (tenant_id, case_id, created_at DESC);

CREATE TRIGGER honorarium_plans_validate_case_client_insert
BEFORE INSERT ON honorarium_plans
WHEN NEW.case_id IS NOT NULL AND NOT EXISTS (
  SELECT 1
  FROM court_cases c
  LEFT JOIN court_case_clients direct_client
    ON direct_client.tenant_id = c.tenant_id AND direct_client.case_id = c.case_id
  LEFT JOIN matter_clients matter_client
    ON matter_client.tenant_id = c.tenant_id AND matter_client.matter_id = c.matter_id
  WHERE c.tenant_id = NEW.tenant_id
    AND c.case_id = NEW.case_id
    AND COALESCE(direct_client.client_id, matter_client.client_id) = NEW.client_id
)
BEGIN
  SELECT RAISE(ABORT, 'honorarium_case_client_mismatch');
END;

CREATE TABLE financial_entries_0044 (
  tenant_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  matter_id TEXT,
  case_id TEXT,
  client_id TEXT,
  plan_id TEXT,
  installment_no INTEGER,
  installment_count INTEGER,
  owner_only INTEGER NOT NULL DEFAULT 0 CHECK (owner_only IN (0, 1)),
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 160),
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 9007199254740991),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'paid', 'cancelled')),
  due_on TEXT CHECK (due_on IS NULL OR (length(due_on) = 10 AND date(due_on) IS NOT NULL)),
  occurred_at TEXT,
  timezone TEXT CHECK (timezone IS NULL OR length(timezone) <= 64),
  category TEXT CHECK (category IS NULL OR length(category) <= 80),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  created_by_user_id TEXT NOT NULL,
  updated_by_user_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, entry_id),
  CHECK (
    (plan_id IS NULL AND installment_no IS NULL AND installment_count IS NULL)
    OR (plan_id IS NOT NULL AND client_id IS NOT NULL AND kind = 'income'
      AND owner_only = 1 AND installment_count IS NOT NULL AND installment_count BETWEEN 1 AND 36
      AND installment_no IS NOT NULL AND installment_no BETWEEN 1 AND installment_count)
  ),
  FOREIGN KEY (tenant_id) REFERENCES organizations (tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, matter_id) REFERENCES matters (tenant_id, matter_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, case_id) REFERENCES court_cases (tenant_id, case_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, client_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, plan_id, client_id, installment_count)
    REFERENCES honorarium_plans (tenant_id, plan_id, client_id, installment_count) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);

INSERT INTO financial_entries_0044 (
  tenant_id, entry_id, matter_id, case_id, client_id, plan_id, installment_no, installment_count, owner_only,
  kind, description, amount_cents, currency, status, due_on, occurred_at, timezone, category,
  created_at, updated_at, deleted_at, created_by_user_id, updated_by_user_id
)
SELECT
  tenant_id, entry_id, matter_id, case_id, NULL, NULL, NULL, NULL, 0,
  kind, description, amount_cents, currency, status, due_on, occurred_at, timezone, category,
  created_at, updated_at, deleted_at, created_by_user_id, updated_by_user_id
FROM financial_entries;

DROP TABLE financial_entries;
ALTER TABLE financial_entries_0044 RENAME TO financial_entries;

CREATE INDEX financial_entries_by_tenant_kind_status_due
  ON financial_entries (tenant_id, kind, status, due_on);
CREATE INDEX financial_entries_by_tenant_occurred
  ON financial_entries (tenant_id, occurred_at);
CREATE INDEX financial_entries_by_tenant_client_due
  ON financial_entries (tenant_id, client_id, due_on);
CREATE INDEX financial_entries_by_tenant_case_due
  ON financial_entries (tenant_id, case_id, due_on);
CREATE INDEX financial_entries_by_tenant_plan_status_due
  ON financial_entries (tenant_id, plan_id, status, due_on);
CREATE UNIQUE INDEX financial_entries_by_tenant_plan_installment
  ON financial_entries (tenant_id, plan_id, installment_no)
  WHERE plan_id IS NOT NULL;

CREATE TRIGGER financial_entries_validate_plan_case_insert
BEFORE INSERT ON financial_entries
WHEN NEW.plan_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM honorarium_plans p
  WHERE p.tenant_id = NEW.tenant_id
    AND p.plan_id = NEW.plan_id
    AND p.client_id = NEW.client_id
    AND p.installment_count = NEW.installment_count
    AND ((p.case_id IS NULL AND NEW.case_id IS NULL) OR p.case_id = NEW.case_id)
)
BEGIN
  SELECT RAISE(ABORT, 'honorarium_installment_scope_mismatch');
END;

CREATE TRIGGER financial_entries_validate_plan_case_update
BEFORE UPDATE OF plan_id, client_id, case_id, installment_count, installment_no ON financial_entries
WHEN NEW.plan_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM honorarium_plans p
  WHERE p.tenant_id = NEW.tenant_id
    AND p.plan_id = NEW.plan_id
    AND p.client_id = NEW.client_id
    AND p.installment_count = NEW.installment_count
    AND ((p.case_id IS NULL AND NEW.case_id IS NULL) OR p.case_id = NEW.case_id)
)
BEGIN
  SELECT RAISE(ABORT, 'honorarium_installment_scope_mismatch');
END;

CREATE TABLE honorarium_plan_audit_events (
  tenant_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  entry_id TEXT,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'installment_updated', 'status_changed')),
  created_at TEXT NOT NULL,
  request_id TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  PRIMARY KEY (tenant_id, event_id),
  CHECK (action = 'created' OR entry_id IS NOT NULL),
  FOREIGN KEY (tenant_id, plan_id) REFERENCES honorarium_plans (tenant_id, plan_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, entry_id) REFERENCES financial_entries (tenant_id, entry_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX honorarium_plan_audit_by_plan_created
  ON honorarium_plan_audit_events (tenant_id, plan_id, created_at DESC);

CREATE TRIGGER honorarium_plan_audit_events_immutable_update
BEFORE UPDATE ON honorarium_plan_audit_events
BEGIN
  SELECT RAISE(ABORT, 'honorarium_plan_audit_immutable');
END;
CREATE TRIGGER honorarium_plan_audit_events_immutable_delete
BEFORE DELETE ON honorarium_plan_audit_events
BEGIN
  SELECT RAISE(ABORT, 'honorarium_plan_audit_immutable');
END;
