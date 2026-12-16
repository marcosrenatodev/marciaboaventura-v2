-- Short-lived MCP proposals keep an exact private mutation separately from the
-- human-readable preview. Decisions are recorded once; terminal payloads are redacted.
CREATE TABLE mcp_mutation_proposals (
  tenant_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  proposal_kind TEXT NOT NULL CHECK (proposal_kind IN ('office', 'deadline')),
  operation TEXT NOT NULL CHECK (length(operation) BETWEEN 1 AND 64),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json) AND json_type(payload_json) = 'object'),
  preview_json TEXT NOT NULL CHECK (json_valid(preview_json) AND json_type(preview_json) = 'object'),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  approved_by_user_id TEXT,
  approved_session_id TEXT,
  denied_at TEXT,
  denied_by_user_id TEXT,
  denied_session_id TEXT,
  used_at TEXT,
  execution_result_json TEXT CHECK (
    execution_result_json IS NULL OR
    (json_valid(execution_result_json) AND json_type(execution_result_json) = 'object')
  ),
  PRIMARY KEY (tenant_id, proposal_id),
  CHECK (
    (approved_at IS NULL AND approved_by_user_id IS NULL AND approved_session_id IS NULL)
    OR (approved_at IS NOT NULL AND approved_by_user_id IS NOT NULL AND approved_session_id IS NOT NULL)
  ),
  CHECK (
    (denied_at IS NULL AND denied_by_user_id IS NULL AND denied_session_id IS NULL)
    OR (denied_at IS NOT NULL AND denied_by_user_id IS NOT NULL AND denied_session_id IS NOT NULL)
  )
);

CREATE INDEX mcp_mutation_proposals_by_expiration
  ON mcp_mutation_proposals (expires_at);
CREATE INDEX mcp_mutation_proposals_by_user_status
  ON mcp_mutation_proposals (user_id, expires_at, used_at, denied_at);

-- MCP writes reuse the proposal id as their request id. These indexes allow a
-- confirmation retry to prove a committed write without running it again.
CREATE INDEX audit_events_by_request_id
  ON audit_events (tenant_id, request_id, actor_user_id);
CREATE INDEX client_audit_events_by_request_id
  ON client_audit_events (tenant_id, request_id, actor_user_id);

-- Bind the consent form's displayed scopes and tenant choices to a one-use server-side
-- transaction. The OAuth Provider handle remains browser-bound; this table prevents a
-- modified form from granting supported permissions that were not shown to the user.
CREATE TABLE mcp_authorization_consents (
  handle_hash TEXT PRIMARY KEY CHECK (length(handle_hash) = 64),
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  allowed_tenant_ids_json TEXT NOT NULL CHECK (json_valid(allowed_tenant_ids_json) AND json_type(allowed_tenant_ids_json) = 'array'),
  displayed_scopes_json TEXT NOT NULL CHECK (json_valid(displayed_scopes_json) AND json_type(displayed_scopes_json) = 'array'),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  FOREIGN KEY (user_id) REFERENCES user (id) ON DELETE CASCADE,
  FOREIGN KEY (session_id) REFERENCES session (id) ON DELETE CASCADE
);

CREATE INDEX mcp_authorization_consents_by_expiration
  ON mcp_authorization_consents (expires_at);
