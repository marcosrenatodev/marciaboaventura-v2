-- Preserve legacy appointments that already have both a case and a matter.
ALTER TABLE appointments ADD COLUMN client_id TEXT
  CHECK (client_id IS NULL OR (matter_id IS NULL AND case_id IS NULL));

CREATE INDEX appointments_recent ON appointments(tenant_id, created_at DESC) WHERE deleted_at IS NULL;
