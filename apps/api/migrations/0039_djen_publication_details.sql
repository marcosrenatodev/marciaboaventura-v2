ALTER TABLE court_publications ADD COLUMN details_json TEXT
  CHECK (details_json IS NULL OR (json_valid(details_json) AND json_type(details_json) = 'object'));
