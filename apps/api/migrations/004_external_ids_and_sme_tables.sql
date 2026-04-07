-- 004_external_ids_and_sme_tables.sql
-- Adds external_id (stable slug from Excel) to hierarchy tables
-- Creates SME review kit tables for parsed kit data

---------------------------------------------------------------
-- External IDs on hierarchy tables (stable Excel slugs)
---------------------------------------------------------------
ALTER TABLE value_streams
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE business_capabilities
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE operational_capabilities
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE business_processes
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE configuration_items
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE delivery_readiness_checkpoints
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE screens_objects
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

ALTER TABLE integration_points
  ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;

CREATE INDEX IF NOT EXISTS idx_vs_external_id ON value_streams(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bc_external_id ON business_capabilities(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_oc_external_id ON operational_capabilities(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bp_external_id ON business_processes(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ci_external_id ON configuration_items(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_drc_external_id ON delivery_readiness_checkpoints(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_so_external_id ON screens_objects(external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ip_external_id ON integration_points(external_id) WHERE external_id IS NOT NULL;

---------------------------------------------------------------
-- SME Review tracking (one row per OC review)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_reviews (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  oc_id             UUID NOT NULL REFERENCES operational_capabilities(id) ON DELETE CASCADE,
  oc_external_id    TEXT NOT NULL,
  tab_name          TEXT NOT NULL,
  reviewer          TEXT,
  review_date       TEXT,
  overall_status    TEXT,
  section_a_status  TEXT,
  section_b_status  TEXT,
  section_c_status  TEXT,
  section_d_status  TEXT,
  section_e_status  TEXT,
  section_f_status  TEXT,
  section_g_status  TEXT,
  section_h_status  TEXT,
  section_i_status  TEXT,
  section_j_status  TEXT,
  section_k_status  TEXT,
  section_l_status  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_sme_review_oc UNIQUE (oc_id)
);

CREATE TRIGGER trg_sme_reviews_updated_at
  BEFORE UPDATE ON sme_reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Business Processes (Section B corrections/additions)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_business_processes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  bp_external_id    TEXT,
  bp_title          TEXT NOT NULL,
  description       TEXT,
  workflow_steps    TEXT,
  personas          TEXT,
  admin_owner       TEXT,
  failure_points    TEXT,
  notes             TEXT,
  sme_narrative     TEXT,
  sme_bpmn_link     TEXT,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_bp_review ON sme_business_processes(sme_review_id);

CREATE TRIGGER trg_sme_bp_updated_at
  BEFORE UPDATE ON sme_business_processes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Config Corrections (Section C)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_config_corrections (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  seq               INTEGER,
  business_process  TEXT,
  config_object     TEXT,
  config_type       TEXT,
  owner_persona     TEXT,
  tier_condition    TEXT,
  notes             TEXT,
  track             TEXT,
  is_sme_addition   BOOLEAN NOT NULL DEFAULT false,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_cc_review ON sme_config_corrections(sme_review_id);

CREATE TRIGGER trg_sme_cc_updated_at
  BEFORE UPDATE ON sme_config_corrections
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Risks (Section D)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_risks (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  risk_issue        TEXT NOT NULL,
  severity          TEXT,
  failure_indicator TEXT,
  remediation       TEXT,
  is_sme_addition   BOOLEAN NOT NULL DEFAULT false,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_risks_review ON sme_risks(sme_review_id);

CREATE TRIGGER trg_sme_risks_updated_at
  BEFORE UPDATE ON sme_risks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Deliverables / Tools (Section E + G combined)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_deliverables (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  section           TEXT NOT NULL DEFAULT 'E',
  name              TEXT NOT NULL,
  product           TEXT,
  audience          TEXT,
  purpose           TEXT,
  deliverable_type  TEXT,
  notes             TEXT,
  is_sme_addition   BOOLEAN NOT NULL DEFAULT false,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_deliverables_review ON sme_deliverables(sme_review_id);

CREATE TRIGGER trg_sme_deliverables_updated_at
  BEFORE UPDATE ON sme_deliverables
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Migration Steps (Section F)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_migration_steps (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  step_number       INTEGER,
  config_object     TEXT,
  notes             TEXT,
  source_tables     TEXT,
  target_tables     TEXT,
  template_timing   TEXT,
  is_sme_addition   BOOLEAN NOT NULL DEFAULT false,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_migration_review ON sme_migration_steps(sme_review_id);

CREATE TRIGGER trg_sme_migration_updated_at
  BEFORE UPDATE ON sme_migration_steps
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Gotchas (Section H)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_gotchas (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  label             TEXT NOT NULL,
  content           TEXT,
  is_sme_addition   BOOLEAN NOT NULL DEFAULT false,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_gotchas_review ON sme_gotchas(sme_review_id);

CREATE TRIGGER trg_sme_gotchas_updated_at
  BEFORE UPDATE ON sme_gotchas
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- SME Notes (Section I DRC notes + Section J raw + Section L pro tips)
---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sme_notes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_review_id     UUID NOT NULL REFERENCES sme_reviews(id) ON DELETE CASCADE,
  section           TEXT NOT NULL,
  source            TEXT,
  content           TEXT NOT NULL,
  applies_to        TEXT,
  sme_validation    TEXT,
  display_order     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sme_notes_review ON sme_notes(sme_review_id);

CREATE TRIGGER trg_sme_notes_updated_at
  BEFORE UPDATE ON sme_notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
