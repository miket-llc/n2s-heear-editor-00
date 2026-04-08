-- 007_references.sql
-- Structured external references attached to any hierarchy node.

CREATE TABLE IF NOT EXISTS entity_references (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type     TEXT NOT NULL,
  entity_id       UUID NOT NULL,
  title           TEXT NOT NULL,
  url             TEXT,
  source_type     TEXT NOT NULL
                    CHECK (source_type IN (
                      'EDUCAUSE', 'CAUDIT', 'HERM', 'ELLUCIAN',
                      'REGULATORY', 'STANDARD', 'OTHER'
                    )),
  description     TEXT,
  display_order   INTEGER NOT NULL DEFAULT 0,
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_entity_references_lookup
  ON entity_references (entity_type, entity_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_entity_references_updated_at
  BEFORE UPDATE ON entity_references
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
