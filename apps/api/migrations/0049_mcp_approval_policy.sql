-- Existing proposals retain their original approval requirement.
ALTER TABLE mcp_mutation_proposals
  ADD COLUMN requires_app_approval INTEGER NOT NULL DEFAULT 1 CHECK (requires_app_approval IN (0, 1));
