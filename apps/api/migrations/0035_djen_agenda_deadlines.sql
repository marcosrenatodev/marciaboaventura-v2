-- A date cited by the source remains separate from dates entered by the office.
ALTER TABLE court_publications ADD COLUMN mentioned_deadline_start_on TEXT;
ALTER TABLE court_publications ADD COLUMN mentioned_deadline_early_read INTEGER NOT NULL DEFAULT 0
  CHECK (mentioned_deadline_early_read IN (0, 1));

ALTER TABLE court_publications ADD COLUMN deadline_source_inactive INTEGER NOT NULL DEFAULT 0
  CHECK (deadline_source_inactive IN (0, 1));

ALTER TABLE tasks ADD COLUMN deadline_case_id TEXT;
ALTER TABLE tasks ADD COLUMN deadline_publication_hash TEXT;
ALTER TABLE tasks ADD COLUMN deadline_base_on TEXT;
ALTER TABLE tasks ADD COLUMN deadline_confirmed_at TEXT;
ALTER TABLE tasks ADD COLUMN deadline_confirmed_by_user_id TEXT;

CREATE UNIQUE INDEX tasks_one_deadline_per_publication
  ON tasks (tenant_id, deadline_case_id, deadline_publication_hash)
  WHERE deadline_publication_hash IS NOT NULL AND deleted_at IS NULL;
