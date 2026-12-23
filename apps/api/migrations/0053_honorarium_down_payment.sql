ALTER TABLE honorarium_plans
  ADD COLUMN entry_cents INTEGER NOT NULL DEFAULT 0 CHECK (entry_cents >= 0);

ALTER TABLE honorarium_plans
  ADD COLUMN idempotency_details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(idempotency_details));

CREATE TRIGGER honorarium_plans_validate_down_payment_insert
BEFORE INSERT ON honorarium_plans
WHEN NEW.entry_cents >= NEW.total_cents OR NEW.total_cents - NEW.entry_cents < NEW.installment_count
BEGIN
  SELECT RAISE(ABORT, 'honorarium_down_payment_invalid');
END;

CREATE TRIGGER honorarium_plans_validate_down_payment_update
BEFORE UPDATE OF entry_cents, total_cents, installment_count ON honorarium_plans
WHEN NEW.entry_cents >= NEW.total_cents OR NEW.total_cents - NEW.entry_cents < NEW.installment_count
BEGIN
  SELECT RAISE(ABORT, 'honorarium_down_payment_invalid');
END;

CREATE TABLE honorarium_plan_down_payments (
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, plan_id),
  UNIQUE (tenant_id, entry_id),
  FOREIGN KEY (tenant_id, plan_id) REFERENCES honorarium_plans (tenant_id, plan_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, entry_id) REFERENCES financial_entries (tenant_id, entry_id) ON DELETE RESTRICT
);

CREATE TRIGGER honorarium_plan_down_payments_validate_insert
BEFORE INSERT ON honorarium_plan_down_payments
WHEN NOT EXISTS (
  SELECT 1
  FROM honorarium_plans plan
  JOIN financial_entries entry
    ON entry.tenant_id = plan.tenant_id
   AND entry.entry_id = NEW.entry_id
  WHERE plan.tenant_id = NEW.tenant_id
    AND plan.plan_id = NEW.plan_id
    AND plan.entry_cents > 0
    AND entry.plan_id IS NULL
    AND entry.owner_only = 1
    AND entry.kind = 'income'
    AND entry.amount_cents = plan.entry_cents
    AND entry.client_id = plan.client_id
    AND ((entry.case_id IS NULL AND plan.case_id IS NULL) OR entry.case_id = plan.case_id)
)
BEGIN
  SELECT RAISE(ABORT, 'honorarium_down_payment_mismatch');
END;

CREATE TRIGGER honorarium_plan_down_payments_protect_entry
BEFORE UPDATE OF tenant_id, entry_id ON honorarium_plan_down_payments
BEGIN
  SELECT RAISE(ABORT, 'honorarium_down_payment_immutable');
END;

CREATE TRIGGER honorarium_down_payment_entry_protect
BEFORE UPDATE OF tenant_id, kind, amount_cents, owner_only, client_id, case_id, matter_id, plan_id ON financial_entries
WHEN EXISTS (
  SELECT 1 FROM honorarium_plan_down_payments down_payment
  WHERE down_payment.tenant_id = OLD.tenant_id AND down_payment.entry_id = OLD.entry_id
)
BEGIN
  SELECT RAISE(ABORT, 'honorarium_down_payment_immutable');
END;
