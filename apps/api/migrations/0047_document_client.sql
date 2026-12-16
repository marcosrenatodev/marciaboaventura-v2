-- Keep the original document and signature keys intact. SQLite cannot add a
-- composite foreign key via ALTER COLUMN. Enforce the tenant pair on write.
ALTER TABLE documents ADD COLUMN client_id TEXT
  CHECK (client_id IS NULL OR (matter_id IS NULL AND case_id IS NULL));

CREATE INDEX documents_by_client ON documents (tenant_id, client_id, created_at DESC)
  WHERE client_id IS NOT NULL;

CREATE TRIGGER document_client_insert BEFORE INSERT ON documents
WHEN NEW.client_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM clients WHERE tenant_id=NEW.tenant_id AND client_id=NEW.client_id AND status='active'
)
BEGIN SELECT RAISE(ABORT, 'invalid_document_client'); END;

CREATE TRIGGER document_client_update BEFORE UPDATE OF tenant_id, client_id ON documents
WHEN NEW.client_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM clients WHERE tenant_id=NEW.tenant_id AND client_id=NEW.client_id AND status='active'
)
BEGIN SELECT RAISE(ABORT, 'invalid_document_client'); END;

CREATE TRIGGER document_client_delete BEFORE DELETE ON clients
WHEN EXISTS (SELECT 1 FROM documents WHERE tenant_id=OLD.tenant_id AND client_id=OLD.client_id)
BEGIN SELECT RAISE(ABORT, 'client_has_documents'); END;

CREATE TRIGGER document_client_move BEFORE UPDATE OF tenant_id, client_id ON clients
WHEN (OLD.tenant_id<>NEW.tenant_id OR OLD.client_id<>NEW.client_id)
  AND EXISTS (SELECT 1 FROM documents WHERE tenant_id=OLD.tenant_id AND client_id=OLD.client_id)
BEGIN SELECT RAISE(ABORT, 'client_has_documents'); END;
