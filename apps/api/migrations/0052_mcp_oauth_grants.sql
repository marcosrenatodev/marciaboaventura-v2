-- Persistent application authorization; the provider retains the token secrets.
CREATE TABLE mcp_oauth_grants (
  grant_id TEXT PRIMARY KEY,
  provider_grant_id TEXT UNIQUE,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  scopes_json TEXT NOT NULL CHECK (json_valid(scopes_json) AND json_type(scopes_json) = 'array'),
  authorized_at TEXT NOT NULL,
  last_used_at TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revocation_reason TEXT
);
CREATE INDEX mcp_oauth_grants_by_user ON mcp_oauth_grants (user_id, tenant_id);

-- Historical proposal bindings are retained but cannot authorize a new execution.
ALTER TABLE mcp_mutation_proposals RENAME COLUMN session_id TO grant_id;

CREATE TRIGGER mcp_grant_membership_removed AFTER DELETE ON tenant_memberships
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'membership_removed'
    WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id AND revoked_at IS NULL;
END;
CREATE TRIGGER mcp_grant_user_deleted BEFORE DELETE ON user
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'account_deleted'
    WHERE user_id = OLD.id AND revoked_at IS NULL;
END;
CREATE TRIGGER mcp_grant_password_changed AFTER UPDATE OF password ON account
WHEN OLD.password IS NOT NEW.password
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'password_changed'
    WHERE user_id = OLD.userId AND revoked_at IS NULL;
END;
CREATE TRIGGER mcp_grant_mfa_changed AFTER UPDATE OF twoFactorEnabled ON user
WHEN OLD.twoFactorEnabled IS NOT NEW.twoFactorEnabled
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'mfa_changed'
    WHERE user_id = OLD.id AND revoked_at IS NULL;
END;

ALTER TABLE mcp_oauth_grants ADD COLUMN last_exchange_at TEXT;
-- Account disabling is a persistent security event; enabling it does not restore grants.
ALTER TABLE user ADD COLUMN disabledAt TEXT;
CREATE TRIGGER mcp_grant_user_disabled AFTER UPDATE OF disabledAt ON user
WHEN NEW.disabledAt IS NOT NULL
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'account_disabled'
    WHERE user_id = NEW.id AND revoked_at IS NULL;
  DELETE FROM session WHERE userId = NEW.id;
END;
CREATE TRIGGER disabled_account_session_guard BEFORE INSERT ON session
WHEN EXISTS (SELECT 1 FROM user WHERE id = NEW.userId AND disabledAt IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'account_disabled');
END;
CREATE TRIGGER mcp_grant_account_removed AFTER DELETE ON account
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'credential_removed'
    WHERE user_id = OLD.userId AND revoked_at IS NULL;
END;

-- Serialize refreshes before the provider reads its grant record.
ALTER TABLE mcp_oauth_grants ADD COLUMN exchange_lock_id TEXT;
ALTER TABLE mcp_oauth_grants ADD COLUMN exchange_lock_until TEXT;

CREATE TRIGGER mcp_grant_membership_reassigned AFTER UPDATE OF tenant_id, user_id ON tenant_memberships
WHEN OLD.tenant_id IS NOT NEW.tenant_id OR OLD.user_id IS NOT NEW.user_id
BEGIN
  UPDATE mcp_oauth_grants SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revocation_reason = 'membership_removed'
    WHERE tenant_id = OLD.tenant_id AND user_id = OLD.user_id AND revoked_at IS NULL;
END;
-- Provider 1.4.2 stores encrypted props, wrapped keys and token hashes in these
-- records. D1 makes grant and access-token visibility consistent across Workers.
-- Client metadata and ephemeral consent handles remain in Cloudflare KV.
CREATE TABLE mcp_oauth_provider_records (
  record_key TEXT PRIMARY KEY,
  provider_user_id TEXT NOT NULL,
  provider_grant_id TEXT NOT NULL,
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  metadata_json TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  expires_at INTEGER
);
CREATE INDEX mcp_provider_records_by_grant ON mcp_oauth_provider_records (provider_user_id, provider_grant_id);
CREATE INDEX mcp_provider_records_by_expiry ON mcp_oauth_provider_records (expires_at);

CREATE TRIGGER mcp_grant_redact_pending AFTER UPDATE OF revoked_at ON mcp_oauth_grants
WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
BEGIN
  UPDATE mcp_mutation_proposals SET payload_json = '{}', preview_json = '{}'
    WHERE grant_id = NEW.grant_id AND tenant_id = NEW.tenant_id AND user_id = NEW.user_id AND used_at IS NULL AND denied_at IS NULL;
  DELETE FROM mcp_oauth_provider_records WHERE provider_user_id = NEW.user_id AND provider_grant_id = NEW.provider_grant_id;
END;
