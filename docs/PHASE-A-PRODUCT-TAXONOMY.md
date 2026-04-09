# Phase A — Product Taxonomy Migration + v25 Parser Fix

> **Audience:** Dev team
> **Priority:** Immediate — blocks all downstream product-related work
> **Depends on:** Nothing (additive migration)
> **Date:** 2026-04-08

---

## Problem

The `products` table is a flat 13-row vocabulary that conflates ERPs, modules, and platform products. The v25 seed parser does a case-insensitive label match against these 13 rows, but the workbook contains 71 unique product strings (compound values like "Banner Student / CRM Advise / DegreeWorks"). Only 7 resolve to an exact match. The other 64 silently become `product_id = NULL`.

Meanwhile the `node_products` junction table exists in the schema but has zero code references — it was designed for multi-product associations but was never wired up.

The result: 90%+ of product associations are lost during seed, and the data model cannot represent the real Ellucian product landscape (three ERPs × five modules + platform products + Ellucian Student offering tiers).

## Goal

After this phase:
- `make seed` populates product associations correctly for all 71 workbook product strings
- A CI like "Banner Student / CRM Advise" produces two rows in `entity_platforms` (one for Banner Student module, one for CRM Advise platform product)
- Existing tests pass unchanged
- The flat `product_id` FK on `configuration_items` and `screens_objects` is replaced by the `entity_platforms` many-to-many

## What NOT to Build

- No SME Kit v16 parser (Phase B)
- No API endpoints for platforms (Phase C)
- No frontend badge changes (Phase C)
- No AI prompt changes (Phase D)

---

## 1. Migration: `008_product_taxonomy.sql`

### 1a. New Tables

```sql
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
  tier_level    INTEGER NOT NULL,  -- 1=Essentials, 2=Select, 3=Advanced (superset)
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
    CHECK (platform_module_id IS NOT NULL OR platform_product_id IS NOT NULL),
  CONSTRAINT uq_entity_platform
    UNIQUE (entity_type, entity_id, COALESCE(platform_module_id, '00000000-0000-0000-0000-000000000000'), COALESCE(platform_product_id, '00000000-0000-0000-0000-000000000000'))
);

CREATE INDEX idx_ep_entity ON entity_platforms(entity_type, entity_id);
CREATE INDEX idx_ep_module ON entity_platforms(platform_module_id);
CREATE INDEX idx_ep_product ON entity_platforms(platform_product_id);
```

**Note on the unique constraint:** The COALESCE trick handles nullable columns in the unique index. An alternative is a partial unique index — implementer's choice as long as duplicate associations are prevented.

### 1b. Seed Reference Data

```sql
-- Platforms
INSERT INTO platforms (code, label, vendor, is_legacy, display_order) VALUES
  ('banner',           'Banner',           'Ellucian', true,  1),
  ('colleague',        'Colleague',        'Ellucian', true,  2),
  ('ellucian_student', 'Ellucian Student', 'Ellucian', false, 3);

-- Platform Modules: Banner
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

-- Platform Modules: Colleague
INSERT INTO platform_modules (platform_id, code, label, display_order)
SELECT p.id, m.code, m.label, m.ord
FROM platforms p,
(VALUES
  ('student',       'Student',       1),
  ('finance',       'Finance',       2),
  ('hr',            'HR',            3)
) AS m(code, label, ord)
WHERE p.code = 'colleague';

-- Platform Modules: Ellucian Student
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

-- Offering Tiers (Ellucian Student only)
INSERT INTO offering_tiers (platform_id, code, label, tier_level, display_order)
SELECT p.id, t.code, t.label, t.tier_level, t.ord
FROM platforms p,
(VALUES
  ('essentials', 'Essentials', 1, 1),
  ('select',     'Select',     2, 2),
  ('advanced',   'Advanced',   3, 3)
) AS t(code, label, tier_level, ord)
WHERE p.code = 'ellucian_student';
```

### 1c. Seed Platform Products (Missing From Current DB)

Add rows to `products` for the 13 platform products found in the v25 workbook that don't exist today:

```sql
INSERT INTO products (code, label, vendor, display_order) VALUES
  ('crm_advise',              'CRM Advise',              'Ellucian',    14),
  ('crm_recruit',             'CRM Recruit',             'Ellucian',    15),
  ('crm_advance',             'CRM Advance',             'Ellucian',    16),
  ('degreeworks',             'DegreeWorks',             'Ellucian',    17),
  ('smartplan',               'SmartPlan',               'Ellucian',    18),
  ('ellucian_experience',     'Ellucian Experience',     'Ellucian',    19),
  ('ellucian_ethos',          'Ellucian Ethos',          'Ellucian',    20),
  ('ellucian_ilp',            'Ellucian ILP',            'Ellucian',    21),
  ('ellucian_apply',          'Ellucian Apply',          'Ellucian',    22),
  ('handshake',               'Handshake',               'Handshake',   23),
  ('maxient',                 'Maxient',                 'Maxient',     24),
  ('symplicity_advocate',     'Symplicity Advocate',     'Symplicity',  25),
  ('symplicity_accommodate',  'Symplicity Accommodate',  'Symplicity',  26)
ON CONFLICT (code) DO NOTHING;
```

### 1d. Rename `products` Role

The `products` table now represents **platform products** (cross-ERP tools sold separately). The ERP-module rows (banner_student, colleague_finance, etc.) remain in `products` for backward compatibility during this phase but will no longer be the primary lookup path. Add a `shared_across_platforms` column:

```sql
ALTER TABLE products ADD COLUMN shared_across_platforms BOOLEAN NOT NULL DEFAULT false;

-- Mark platform products as shared
UPDATE products SET shared_across_platforms = true
WHERE code IN (
  'crm_advise', 'crm_recruit', 'crm_advance', 'degreeworks', 'smartplan',
  'ellucian_experience', 'ellucian_ethos', 'ellucian_ilp', 'ellucian_apply',
  'handshake', 'maxient', 'symplicity_advocate', 'symplicity_accommodate'
);
```

### 1e. Migrate Existing `product_id` Data

```sql
-- Migrate configuration_items.product_id → entity_platforms
INSERT INTO entity_platforms (entity_type, entity_id, platform_module_id)
SELECT 'configuration_item', ci.id, pm.id
FROM configuration_items ci
JOIN products p ON ci.product_id = p.id
JOIN platforms pl ON pl.code = split_part(p.code, '_', 1)
JOIN platform_modules pm ON pm.platform_id = pl.id
  AND pm.code = substring(p.code FROM position('_' in p.code) + 1)
WHERE ci.product_id IS NOT NULL
  AND ci.deleted_at IS NULL
  AND p.code NOT IN ('powercamp', 'peoplesoft_cs', 'workday_student', 'workday_finance', 'workday_hcm')
ON CONFLICT DO NOTHING;

-- Same for screens_objects
INSERT INTO entity_platforms (entity_type, entity_id, platform_module_id)
SELECT 'screen_object', so.id, pm.id
FROM screens_objects so
JOIN products p ON so.product_id = p.id
JOIN platforms pl ON pl.code = split_part(p.code, '_', 1)
JOIN platform_modules pm ON pm.platform_id = pl.id
  AND pm.code = substring(p.code FROM position('_' in p.code) + 1)
WHERE so.product_id IS NOT NULL
  AND so.deleted_at IS NULL
  AND p.code NOT IN ('powercamp', 'peoplesoft_cs', 'workday_student', 'workday_finance', 'workday_hcm')
ON CONFLICT DO NOTHING;
```

**Note:** The `split_part` logic works because existing product codes follow the pattern `{platform}_{module}` (e.g., `banner_student`, `colleague_hr`). Non-Ellucian products (PowerCampus, PeopleSoft, Workday) are excluded — they should be handled separately if needed.

### 1f. Drop Legacy FK Columns

```sql
-- Remove product_id FK from leaf tables (replaced by entity_platforms)
ALTER TABLE configuration_items DROP COLUMN product_id;
ALTER TABLE screens_objects DROP COLUMN product_id;

-- Drop unused node_products table (zero code references, replaced by entity_platforms)
DROP TABLE node_products;
```

### 1g. Add Comment

```sql
COMMENT ON TABLE entity_platforms IS
  'Many-to-many: entities → platform modules or platform products. Replaces the former product_id FK on CIs/S&Os and the unused node_products table.';
```

---

## 2. Parser Fix: `heear-model.ts`

The v25 parser currently does a single label lookup against `products` and writes a scalar `product_id`. After migration 008, it must split compound product strings and write to `entity_platforms`.

### 2a. Product Resolution Map

Build a two-tier resolution map at parser startup:

```typescript
// Canonical product name → { type: 'module', id: uuid } | { type: 'product', id: uuid }
type ProductRef = { type: 'module'; id: string } | { type: 'product'; id: string };
const productMap = new Map<string, ProductRef>();
```

Populate from DB:

```sql
-- Platform modules with label like "Banner Student"
SELECT pm.id, CONCAT(p.label, ' ', pm.label) AS full_label
FROM platform_modules pm
JOIN platforms p ON pm.platform_id = p.id;

-- Platform products
SELECT id, label FROM products WHERE shared_across_platforms = true;
```

### 2b. Compound Value Splitter

The 71 workbook strings use three delimiters: ` / `, `, `, and `; `. After splitting, strip parenthetical qualifiers and trailing clauses (` — ...`).

```typescript
function splitProductString(raw: string): string[] {
  // Remove trailing clause ("Colleague Finance — both SIS and...")
  const cleaned = raw.split(/\s*—\s*/)[0]!;
  // Split on / , ;
  return cleaned.split(/\s*[/,;]\s*/)
    .map(s => s.replace(/\s*\(.*?\)\s*/g, '').trim())
    .filter(s => s.length > 2);
}
```

### 2c. Special-Case Aliases

Some workbook strings need normalization before lookup:

| Workbook String | Resolves To |
|----------------|-------------|
| `Banner Student Self-Service` | `Banner Student` (module) |
| `Colleague Self-Service Student Finance` | `Colleague Finance` (module) |
| `Banner Finance or Colleague Finance` | `Banner Finance` + `Colleague Finance` (split) |
| `Colleague` (bare) | `Colleague Student` (module, default when no module specified) |
| `CRM Advance` | `CRM Advance` (product — note: distinct from CRM Advise, not a typo) |

Implement as a static alias map applied before lookup.

### 2d. Upsert Pattern Change

**Before (current):**
```typescript
const prodId = ci.product ? (prodByLabel.get(ci.product.toLowerCase()) ?? null) : null;
// ... INSERT ... product_id = ${prodId}
```

**After:**
```typescript
// Insert CI without product_id (column removed)
const [inserted] = await sql`INSERT INTO configuration_items (...) VALUES (...) RETURNING id`;

// Resolve compound product string → multiple entity_platforms rows
if (ci.product) {
  const atoms = splitProductString(ci.product);
  for (const atom of atoms) {
    const ref = resolveProduct(atom); // uses productMap + aliases
    if (ref) {
      await sql`
        INSERT INTO entity_platforms (entity_type, entity_id, platform_module_id, platform_product_id)
        VALUES (
          'configuration_item', ${inserted.id},
          ${ref.type === 'module' ? ref.id : null},
          ${ref.type === 'product' ? ref.id : null}
        ) ON CONFLICT DO NOTHING`;
    }
  }
}
```

Same pattern for screens_objects and DRCs (via `product_scope` text field).

### 2e. Unresolved Product Logging

Any product atom that doesn't match the map should be logged to `orphans.log` with entity context, so we can identify gaps in the vocabulary:

```
PRODUCT: CI 'ci-ban-cas-047' references unresolved product 'Symplicity Foo'
```

---

## 3. Repository/Service Changes

### 3a. `hierarchy.repository.ts` — `getCisByOc()`

Currently LEFT JOINs `products` for `product_label`. Must change to join `entity_platforms` → `platform_modules` + `platforms` and `products`:

```sql
SELECT ci.*,
  ARRAY_AGG(DISTINCT
    CASE
      WHEN pm.id IS NOT NULL THEN CONCAT(pl.label, ' ', pm.label)
      WHEN pp.id IS NOT NULL THEN pp.label
    END
  ) FILTER (WHERE pm.id IS NOT NULL OR pp.id IS NOT NULL) AS product_labels
FROM configuration_items ci
LEFT JOIN entity_platforms ep ON ep.entity_type = 'configuration_item' AND ep.entity_id = ci.id
LEFT JOIN platform_modules pm ON ep.platform_module_id = pm.id
LEFT JOIN platforms pl ON pm.platform_id = pl.id
LEFT JOIN products pp ON ep.platform_product_id = pp.id
WHERE ci.operational_capability_id = $1 AND ci.deleted_at IS NULL
GROUP BY ci.id
```

This returns `product_labels` as a string array (e.g., `["Banner Student", "CRM Advise"]`) instead of a single `product_label`.

### 3b. Update `export.service.ts`

Same join pattern. Also fix the SQL injection while you're in there — replace string interpolation with parameterized queries.

---

## 4. Shared Package Changes

Update the `ConfigurationItem` Zod schema in `packages/shared`:

```typescript
// Before
product_label: z.string().nullable()

// After
product_labels: z.array(z.string()).nullable()
```

Same for `ScreenObject`.

---

## 5. Verification Checklist

After implementation, before merging:

- [ ] `make migrate` applies 008 without errors
- [ ] `make seed` completes with zero product-related orphans that were previously resolved (new orphans for genuinely unknown products are OK)
- [ ] Spot-check query: `SELECT COUNT(*) FROM entity_platforms` returns > 0 (expect ~3,500+ rows given 3,197 CIs + 1,631 S&Os with product data)
- [ ] Spot-check: a CI with compound product "Banner Student / CRM Advise" has exactly 2 `entity_platforms` rows
- [ ] `make test` — all 80 existing tests pass
- [ ] New tests:
  - `splitProductString()` unit test: compound values, edge cases (trailing clauses, parens)
  - `resolveProduct()` unit test: aliases, case insensitivity, unknown products
  - Integration test: seed → query CI → verify `product_labels` array
- [ ] `node_products` table is gone, no code references it
- [ ] `configuration_items.product_id` column is gone
- [ ] `screens_objects.product_id` column is gone
- [ ] Zero `sql.raw()` or string interpolation in export.service.ts

---

## Appendix: Canonical Product Vocabulary (25 atoms)

### ERP Modules (resolved via `platform_modules`)

| Workbook Label | Platform | Module Code |
|---------------|----------|-------------|
| Banner Student | banner | student |
| Banner Finance | banner | finance |
| Banner HR | banner | hr |
| Banner Advancement | banner | advancement |
| Banner Financial Aid | banner | financial_aid |
| Banner General | banner | general |
| Colleague Student | colleague | student |
| Colleague Finance | colleague | finance |
| Colleague HR | colleague | hr |

### Aliases (normalized before lookup)

| Workbook String | Resolves To |
|----------------|-------------|
| Banner Student Self-Service | Banner Student |
| Colleague Self-Service Student Finance | Colleague Finance |
| Colleague (bare) | Colleague Student |

### Platform Products (resolved via `products`)

| Code | Label | Vendor |
|------|-------|--------|
| crm_advise | CRM Advise | Ellucian |
| crm_recruit | CRM Recruit | Ellucian |
| crm_advance | CRM Advance | Ellucian |
| degreeworks | DegreeWorks | Ellucian |
| smartplan | SmartPlan | Ellucian |
| ellucian_experience | Ellucian Experience | Ellucian |
| ellucian_ethos | Ellucian Ethos | Ellucian |
| ellucian_ilp | Ellucian ILP | Ellucian |
| ellucian_apply | Ellucian Apply | Ellucian |
| handshake | Handshake | Handshake |
| maxient | Maxient | Maxient |
| symplicity_advocate | Symplicity Advocate | Symplicity |
| symplicity_accommodate | Symplicity Accommodate | Symplicity |
