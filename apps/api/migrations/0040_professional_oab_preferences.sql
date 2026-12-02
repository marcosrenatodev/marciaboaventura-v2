CREATE TABLE professional_oab_preferences (
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  oab_number TEXT NOT NULL CHECK (length(oab_number) BETWEEN 1 AND 12
    AND oab_number NOT GLOB '*[^0-9]*' AND oab_number GLOB '*[1-9]*'),
  oab_state TEXT NOT NULL CHECK (oab_state GLOB '[A-Z][A-Z]'),
  PRIMARY KEY (tenant_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_memberships (tenant_id, user_id) ON DELETE CASCADE
);
