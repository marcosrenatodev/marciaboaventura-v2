-- Work context and provenance are independent of confirmed deadlines.
ALTER TABLE tasks ADD COLUMN case_id TEXT;
ALTER TABLE tasks ADD COLUMN client_id TEXT CHECK (
  (client_id IS NOT NULL) + (case_id IS NOT NULL) + (matter_id IS NOT NULL) <= 1
);
ALTER TABLE tasks ADD COLUMN origin_case_id TEXT;
ALTER TABLE tasks ADD COLUMN origin_hash TEXT CHECK ((origin_hash IS NULL) = (origin_case_id IS NULL));
ALTER TABLE tasks ADD COLUMN task_time TEXT CHECK (task_time IS NULL OR scheduled_on IS NOT NULL);
CREATE INDEX tasks_recent ON tasks(tenant_id, created_at DESC) WHERE deleted_at IS NULL;
