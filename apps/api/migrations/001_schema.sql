-- 001_schema.sql: Full HEEAR Editor schema
-- All tables, indexes, triggers for the HEEAR hierarchy

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

---------------------------------------------------------------
-- Utility: auto-update updated_at trigger function
---------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

---------------------------------------------------------------
-- Users
---------------------------------------------------------------
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         VARCHAR(320) NOT NULL UNIQUE,
  display_name  VARCHAR(255) NOT NULL,
  role          VARCHAR(20)  NOT NULL DEFAULT 'viewer'
                  CHECK (role IN ('admin', 'editor', 'reviewer', 'viewer')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Regions (hierarchical: top-level + sub-regions)
---------------------------------------------------------------
CREATE TABLE regions (
  code                VARCHAR(10) PRIMARY KEY,
  name                VARCHAR(100) NOT NULL,
  parent_region_code  VARCHAR(10) REFERENCES regions(code) ON DELETE SET NULL,
  display_order       INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_regions_parent ON regions(parent_region_code);

CREATE TRIGGER trg_regions_updated_at
  BEFORE UPDATE ON regions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Controlled Vocabularies: Config Types
---------------------------------------------------------------
CREATE TABLE config_types (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          VARCHAR(50) NOT NULL UNIQUE,
  label         VARCHAR(100) NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_config_types_updated_at
  BEFORE UPDATE ON config_types
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Controlled Vocabularies: BPMN Statuses
---------------------------------------------------------------
CREATE TABLE bpmn_statuses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          VARCHAR(50) NOT NULL UNIQUE,
  label         VARCHAR(100) NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_bpmn_statuses_updated_at
  BEFORE UPDATE ON bpmn_statuses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Controlled Vocabularies: Domain Roles
---------------------------------------------------------------
CREATE TABLE roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        VARCHAR(10) NOT NULL UNIQUE,
  label       VARCHAR(100) NOT NULL,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON roles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Controlled Vocabularies: Products
---------------------------------------------------------------
CREATE TABLE products (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          VARCHAR(50) NOT NULL UNIQUE,
  label         VARCHAR(150) NOT NULL,
  vendor        VARCHAR(100),
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- HIERARCHY LEVEL 1: Value Streams
---------------------------------------------------------------
CREATE TABLE value_streams (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title             VARCHAR(255) NOT NULL,
  description       TEXT,
  mission_statement TEXT,
  display_order     INTEGER NOT NULL DEFAULT 0,
  icon              VARCHAR(100),
  color             VARCHAR(30),
  deleted_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_vs_display_order ON value_streams(display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_value_streams_updated_at
  BEFORE UPDATE ON value_streams
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- HIERARCHY LEVEL 2: Business Capabilities
---------------------------------------------------------------
CREATE TABLE business_capabilities (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  value_stream_id   UUID NOT NULL REFERENCES value_streams(id) ON DELETE CASCADE,
  title             VARCHAR(255) NOT NULL,
  description       TEXT,
  methodology_stage VARCHAR(100),
  display_order     INTEGER NOT NULL DEFAULT 0,
  deleted_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bc_value_stream ON business_capabilities(value_stream_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_bc_display_order ON business_capabilities(value_stream_id, display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_business_capabilities_updated_at
  BEFORE UPDATE ON business_capabilities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- HIERARCHY LEVEL 3: Operational Capabilities (self-nesting)
---------------------------------------------------------------
CREATE TABLE operational_capabilities (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_capability_id  UUID NOT NULL REFERENCES business_capabilities(id) ON DELETE CASCADE,
  parent_oc_id            UUID REFERENCES operational_capabilities(id) ON DELETE CASCADE,
  title                   VARCHAR(255) NOT NULL,
  description             TEXT,
  heear_v2_name           TEXT,
  product_team_name       TEXT,
  educause_name           TEXT,
  quality_score           SMALLINT CHECK (quality_score BETWEEN 0 AND 100),
  sme_review_status       VARCHAR(50) DEFAULT 'pending'
                            CHECK (sme_review_status IN ('pending', 'in_review', 'approved', 'rejected')),
  cpto_crosswalk          TEXT,
  display_order           INTEGER NOT NULL DEFAULT 0,
  deleted_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_oc_business_capability ON operational_capabilities(business_capability_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_oc_parent ON operational_capabilities(parent_oc_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_oc_display_order ON operational_capabilities(business_capability_id, display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_operational_capabilities_updated_at
  BEFORE UPDATE ON operational_capabilities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- HIERARCHY LEVEL 4: Business Processes (direct child of OC)
-- BPG tier eliminated — group_label carries the former BPG name
-- for optional visual grouping in the navigator
---------------------------------------------------------------
CREATE TABLE business_processes (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operational_capability_id   UUID NOT NULL REFERENCES operational_capabilities(id) ON DELETE CASCADE,
  title                       VARCHAR(255) NOT NULL,
  description                 TEXT,
  notes                       TEXT,
  workflow_steps              TEXT,
  screens_objects_summary     TEXT,
  group_label                 TEXT,
  bpmn_source                 TEXT,
  banner_form_codes           VARCHAR(500),
  colleague_form_codes        VARCHAR(500),
  bpmn_status_id              UUID REFERENCES bpmn_statuses(id) ON DELETE SET NULL,
  display_order               INTEGER NOT NULL DEFAULT 0,
  deleted_at                  TIMESTAMPTZ,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bp_oc ON business_processes(operational_capability_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_bp_bpmn_status ON business_processes(bpmn_status_id);
CREATE INDEX idx_bp_display_order ON business_processes(operational_capability_id, display_order)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_bp_group_label ON business_processes(operational_capability_id, group_label)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_business_processes_updated_at
  BEFORE UPDATE ON business_processes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- LEAF: Configuration Items
---------------------------------------------------------------
CREATE TABLE configuration_items (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_process_id   UUID NOT NULL REFERENCES business_processes(id) ON DELETE CASCADE,
  title                 VARCHAR(255) NOT NULL,
  config_type_id        UUID REFERENCES config_types(id) ON DELETE SET NULL,
  configuration_object  TEXT,
  product_id            UUID REFERENCES products(id) ON DELETE SET NULL,
  notes                 TEXT,
  display_order         INTEGER NOT NULL DEFAULT 0,
  deleted_at            TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ci_bp ON configuration_items(business_process_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_ci_config_type ON configuration_items(config_type_id);
CREATE INDEX idx_ci_product ON configuration_items(product_id);
CREATE INDEX idx_ci_display_order ON configuration_items(business_process_id, display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_configuration_items_updated_at
  BEFORE UPDATE ON configuration_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- LEAF: Delivery Readiness Checkpoints
---------------------------------------------------------------
CREATE TABLE delivery_readiness_checkpoints (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_process_id   UUID NOT NULL REFERENCES business_processes(id) ON DELETE CASCADE,
  title                 VARCHAR(255) NOT NULL,
  checkpoint_question   TEXT,
  remediation_hint      TEXT,
  product_scope         TEXT,
  area                  VARCHAR(200),
  display_order         INTEGER NOT NULL DEFAULT 0,
  deleted_at            TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_drc_bp ON delivery_readiness_checkpoints(business_process_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_drc_display_order ON delivery_readiness_checkpoints(business_process_id, display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_delivery_readiness_checkpoints_updated_at
  BEFORE UPDATE ON delivery_readiness_checkpoints
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- LEAF: Screens & Objects
---------------------------------------------------------------
CREATE TABLE screens_objects (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_process_id     UUID NOT NULL REFERENCES business_processes(id) ON DELETE CASCADE,
  screen_name             VARCHAR(255) NOT NULL,
  product_id              UUID REFERENCES products(id) ON DELETE SET NULL,
  primary_user_actions    TEXT[] DEFAULT '{}',
  key_objects_displayed   TEXT[] DEFAULT '{}',
  display_order           INTEGER NOT NULL DEFAULT 0,
  deleted_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_so_bp ON screens_objects(business_process_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_so_product ON screens_objects(product_id);
CREATE INDEX idx_so_display_order ON screens_objects(business_process_id, display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_screens_objects_updated_at
  BEFORE UPDATE ON screens_objects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- LEAF: Integration Points
---------------------------------------------------------------
CREATE TABLE integration_points (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_process_id   UUID NOT NULL REFERENCES business_processes(id) ON DELETE CASCADE,
  title                 VARCHAR(255) NOT NULL,
  source_system         VARCHAR(200),
  target_system         VARCHAR(200),
  direction             VARCHAR(20) CHECK (direction IN ('inbound', 'outbound', 'bidirectional')),
  method                VARCHAR(100),
  display_order         INTEGER NOT NULL DEFAULT 0,
  deleted_at            TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ip_bp ON integration_points(business_process_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_ip_display_order ON integration_points(business_process_id, display_order)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_integration_points_updated_at
  BEFORE UPDATE ON integration_points
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Content Variants (i18n per field per entity per region/locale)
---------------------------------------------------------------
CREATE TABLE content_variants (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type   VARCHAR(50) NOT NULL,
  entity_id     UUID NOT NULL,
  region_code   VARCHAR(10) NOT NULL REFERENCES regions(code) ON DELETE CASCADE,
  locale_code   VARCHAR(10) NOT NULL DEFAULT 'en',
  field_name    VARCHAR(100) NOT NULL,
  value         TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_variant
    UNIQUE (entity_type, entity_id, region_code, locale_code, field_name)
);

CREATE INDEX idx_cv_entity ON content_variants(entity_type, entity_id);
CREATE INDEX idx_cv_region ON content_variants(region_code);

CREATE TRIGGER trg_content_variants_updated_at
  BEFORE UPDATE ON content_variants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Junction: Business Process <-> Domain Roles
---------------------------------------------------------------
CREATE TABLE bp_roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bp_id       UUID NOT NULL REFERENCES business_processes(id) ON DELETE CASCADE,
  role_id     UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  role_type   VARCHAR(20) NOT NULL DEFAULT 'primary'
                CHECK (role_type IN ('primary', 'secondary')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_bp_role UNIQUE (bp_id, role_id, role_type)
);

CREATE INDEX idx_bp_roles_bp ON bp_roles(bp_id);
CREATE INDEX idx_bp_roles_role ON bp_roles(role_id);

---------------------------------------------------------------
-- Junction: Node Region Applicability (polymorphic)
---------------------------------------------------------------
CREATE TABLE node_regions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type   VARCHAR(50) NOT NULL,
  entity_id     UUID NOT NULL,
  region_code   VARCHAR(10) NOT NULL REFERENCES regions(code) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_node_region UNIQUE (entity_type, entity_id, region_code)
);

CREATE INDEX idx_nr_entity ON node_regions(entity_type, entity_id);
CREATE INDEX idx_nr_region ON node_regions(region_code);

---------------------------------------------------------------
-- Junction: Node Product Applicability (polymorphic)
---------------------------------------------------------------
CREATE TABLE node_products (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type   VARCHAR(50) NOT NULL,
  entity_id     UUID NOT NULL,
  product_id    UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_node_product UNIQUE (entity_type, entity_id, product_id)
);

CREATE INDEX idx_np_entity ON node_products(entity_type, entity_id);
CREATE INDEX idx_np_product ON node_products(product_id);

---------------------------------------------------------------
-- ID Registry (human-readable HEEAR IDs)
---------------------------------------------------------------
CREATE TABLE id_registry (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(50) NOT NULL,
  entity_id   UUID NOT NULL,
  heear_id    VARCHAR(50) NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_idr_entity ON id_registry(entity_type, entity_id);

---------------------------------------------------------------
-- Audit Log
---------------------------------------------------------------
CREATE TABLE audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id   UUID NOT NULL,
  operation   VARCHAR(10) NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
  old_values  JSONB,
  new_values  JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_user ON audit_log(user_id);
CREATE INDEX idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX idx_audit_operation ON audit_log(operation);
