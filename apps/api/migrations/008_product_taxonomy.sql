-- 008_product_taxonomy.sql: Product taxonomy restructure
-- Adds platforms, platform_modules, offering_tiers, entity_platforms.
-- Migrates existing product_id data, then drops legacy columns.

---------------------------------------------------------------
-- Platforms (ERPs)
---------------------------------------------------------------
CREATE TABLE platforms (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code          VARCHAR(50) NOT NULL UNIQUE,
  label         VARCHAR(150) NOT NULL,
  vendor        VARCHAR(100) NOT NULL,
  is_legacy     BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_platforms_updated_at
  BEFORE UPDATE ON platforms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Platform Modules (functional areas within an ERP)
---------------------------------------------------------------
CREATE TABLE platform_modules (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id   UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
  code          VARCHAR(50) NOT NULL,
  label         VARCHAR(150) NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_platform_module UNIQUE (platform_id, code)
);

CREATE INDEX idx_pm_platform ON platform_modules(platform_id);

CREATE TRIGGER trg_platform_modules_updated_at
  BEFORE UPDATE ON platform_modules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Offering Tiers (Ellucian Student only)
---------------------------------------------------------------
CREATE TABLE offering_tiers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_id   UUID NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
  code          VARCHAR(50) NOT NULL UNIQUE,
  label         VARCHAR(150) NOT NULL,
  tier_level    INTEGER NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_offering_tiers_updated_at
  BEFORE UPDATE ON offering_tiers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

---------------------------------------------------------------
-- Entity Platform Associations (replaces product_id FK + node_products)
---------------------------------------------------------------
CREATE TABLE entity_platforms (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type         VARCHAR(50) NOT NULL,
  entity_id           UUID NOT NULL,
  platform_module_id  UUID REFERENCES platform_modules(id) ON DELETE CASCADE,
  platform_product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  offering_tier_id    UUID REFERENCES offering_tiers(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_ep_has_association
    CHECK (platform_module_id IS NOT NULL OR platform_product_id IS NOT NULL)
);

CREATE INDEX idx_ep_entity ON entity_platforms(entity_type, entity_id);
CREATE INDEX idx_ep_module ON entity_platforms(platform_module_id);
CREATE INDEX idx_ep_product ON entity_platforms(platform_product_id);

-- Prevent duplicate associations using a partial unique index approach
CREATE UNIQUE INDEX uq_ep_module
  ON entity_platforms(entity_type, entity_id, platform_module_id)
  WHERE platform_module_id IS NOT NULL;

CREATE UNIQUE INDEX uq_ep_product
  ON entity_platforms(entity_type, entity_id, platform_product_id)
  WHERE platform_product_id IS NOT NULL;

---------------------------------------------------------------
-- Seed: Platforms
---------------------------------------------------------------
INSERT INTO platforms (code, label, vendor, is_legacy, display_order) VALUES
  ('banner',           'Banner',           'Ellucian', true,  1),
  ('colleague',        'Colleague',        'Ellucian', true,  2),
  ('ellucian_student', 'Ellucian Student', 'Ellucian', false, 3);

---------------------------------------------------------------
-- Seed: Platform Modules
---------------------------------------------------------------

-- Banner modules
INSERT INTO platform_modules (platform_id, code, label, display_order)
SELECT p.id, m.code, m.label, m.ord
FROM platforms p,
(VALUES
  ('student',       'Student',       1),
  ('finance',       'Finance',       2),
  ('hr',            'HR',            3),
  ('advancement',   'Advancement',   4),
  ('financial_aid', 'Financial Aid', 5),
  ('general',       'General',       6)
) AS m(code, label, ord)
WHERE p.code = 'banner';

-- Colleague modules
INSERT INTO platform_modules (platform_id, code, label, display_order)
SELECT p.id, m.code, m.label, m.ord
FROM platforms p,
(VALUES
  ('student',       'Student',       1),
  ('finance',       'Finance',       2),
  ('hr',            'HR',            3)
) AS m(code, label, ord)
WHERE p.code = 'colleague';

-- Ellucian Student modules
INSERT INTO platform_modules (platform_id, code, label, display_order)
SELECT p.id, m.code, m.label, m.ord
FROM platforms p,
(VALUES
  ('student',       'Student',       1),
  ('finance',       'Finance',       2),
  ('hr',            'HR',            3),
  ('advancement',   'Advancement',   4),
  ('financial_aid', 'Financial Aid', 5)
) AS m(code, label, ord)
WHERE p.code = 'ellucian_student';

---------------------------------------------------------------
-- Seed: Offering Tiers (Ellucian Student only)
---------------------------------------------------------------
INSERT INTO offering_tiers (platform_id, code, label, tier_level, display_order)
SELECT p.id, t.code, t.label, t.tier_level, t.ord
FROM platforms p,
(VALUES
  ('essentials', 'Essentials', 1, 1),
  ('signature',  'Signature',  2, 2),
  ('advantage',  'Advantage',  3, 3)
) AS t(code, label, tier_level, ord)
WHERE p.code = 'ellucian_student';

---------------------------------------------------------------
-- Seed: Platform Products (new rows in products table)
---------------------------------------------------------------
ALTER TABLE products ADD COLUMN shared_across_platforms BOOLEAN NOT NULL DEFAULT false;

INSERT INTO products (code, label, vendor, display_order, shared_across_platforms) VALUES
  ('crm_advise',              'CRM Advise',              'Ellucian',    14, true),
  ('crm_recruit',             'CRM Recruit',             'Ellucian',    15, true),
  ('crm_advance',             'CRM Advance',             'Ellucian',    16, true),
  ('degreeworks',             'DegreeWorks',             'Ellucian',    17, true),
  ('smartplan',               'SmartPlan',               'Ellucian',    18, true),
  ('ellucian_experience',     'Ellucian Experience',     'Ellucian',    19, true),
  ('ellucian_ethos',          'Ellucian Ethos',          'Ellucian',    20, true),
  ('ellucian_ilp',            'Ellucian ILP',            'Ellucian',    21, true),
  ('ellucian_apply',          'Ellucian Apply',          'Ellucian',    22, true),
  ('handshake',               'Handshake',               'Handshake',   23, true),
  ('maxient',                 'Maxient',                 'Maxient',     24, true),
  ('symplicity_advocate',     'Symplicity Advocate',     'Symplicity',  25, true),
  ('symplicity_accommodate',  'Symplicity Accommodate',  'Symplicity',  26, true)
ON CONFLICT (code) DO NOTHING;

---------------------------------------------------------------
-- Migrate existing product_id data → entity_platforms
-- Uses explicit mapping table since product codes don't all follow
-- a simple split pattern (e.g., banner_fin_aid ≠ banner + financial_aid)
---------------------------------------------------------------
INSERT INTO entity_platforms (entity_type, entity_id, platform_module_id)
SELECT 'configuration_item', ci.id, pm.id
FROM configuration_items ci
JOIN products p ON ci.product_id = p.id
JOIN (VALUES
  ('banner_student',     'banner',    'student'),
  ('banner_finance',     'banner',    'finance'),
  ('banner_hr',          'banner',    'hr'),
  ('banner_advancement', 'banner',    'advancement'),
  ('banner_fin_aid',     'banner',    'financial_aid'),
  ('colleague_student',  'colleague', 'student'),
  ('colleague_finance',  'colleague', 'finance'),
  ('colleague_hr',       'colleague', 'hr')
) AS pmap(product_code, platform_code, module_code) ON pmap.product_code = p.code
JOIN platforms pl ON pl.code = pmap.platform_code
JOIN platform_modules pm ON pm.platform_id = pl.id AND pm.code = pmap.module_code
WHERE ci.product_id IS NOT NULL
  AND ci.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Same for screens_objects
INSERT INTO entity_platforms (entity_type, entity_id, platform_module_id)
SELECT 'screen_object', so.id, pm.id
FROM screens_objects so
JOIN products p ON so.product_id = p.id
JOIN (VALUES
  ('banner_student',     'banner',    'student'),
  ('banner_finance',     'banner',    'finance'),
  ('banner_hr',          'banner',    'hr'),
  ('banner_advancement', 'banner',    'advancement'),
  ('banner_fin_aid',     'banner',    'financial_aid'),
  ('colleague_student',  'colleague', 'student'),
  ('colleague_finance',  'colleague', 'finance'),
  ('colleague_hr',       'colleague', 'hr')
) AS pmap(product_code, platform_code, module_code) ON pmap.product_code = p.code
JOIN platforms pl ON pl.code = pmap.platform_code
JOIN platform_modules pm ON pm.platform_id = pl.id AND pm.code = pmap.module_code
WHERE so.product_id IS NOT NULL
  AND so.deleted_at IS NULL
ON CONFLICT DO NOTHING;

---------------------------------------------------------------
-- Drop legacy columns and table
---------------------------------------------------------------

-- Remove product_id FK from leaf tables
ALTER TABLE configuration_items DROP COLUMN product_id;
ALTER TABLE screens_objects DROP COLUMN product_id;

-- Drop unused node_products table (zero code references)
DROP TABLE node_products;

---------------------------------------------------------------
-- Documentation
---------------------------------------------------------------
COMMENT ON TABLE platforms IS
  'ERP platforms: Banner, Colleague, Ellucian Student.';

COMMENT ON TABLE platform_modules IS
  'Functional modules within an ERP (Student, Finance, HR, etc).';

COMMENT ON TABLE offering_tiers IS
  'Offering tiers for Ellucian Student: Essentials, Select, Advanced.';

COMMENT ON TABLE entity_platforms IS
  'Many-to-many: entities → platform modules or platform products. Replaces the former product_id FK on CIs/S&Os and the unused node_products table.';
