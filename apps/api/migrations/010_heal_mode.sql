-- Migration 010: Heal Mode — Orphan tracking, health snapshots, fuzzy matching
-- 2026-04-09

-- Enable trigram similarity for fuzzy matching
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ─── Import Orphans ──────────────────────────────────────────────────────────
-- Persistent tracking of entities that couldn't be resolved during import.
-- Each row is one orphaned entity; clusters are grouped by source_slug.
CREATE TABLE import_orphans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_slug TEXT NOT NULL,                     -- the unresolved slug from import
  entity_type VARCHAR(50) NOT NULL,              -- 'screen_object', 'integration_point', 'user_story', etc.
  entity_external_id TEXT,                       -- the external_id of the orphaned entity (if known)
  entity_data JSONB,                             -- raw data for the orphaned entity (for display)
  source_file TEXT,                              -- which import file created this orphan
  source_import_id UUID,                         -- link to audit_log import entry (if available)

  -- Fuzzy match candidates (computed)
  candidate_oc_id UUID REFERENCES operational_capabilities(id) ON DELETE SET NULL,
  candidate_match_score REAL DEFAULT 0,          -- 0.0 to 1.0 similarity score
  candidate_match_label TEXT,                    -- display label for the matched OC

  -- Resolution
  resolution VARCHAR(30) CHECK (resolution IN ('matched', 'new_oc', 'deprecated', 'split', 'manual')),
  resolved_to_id UUID,                           -- target OC (or BP) the orphan was assigned to
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orphans_source_slug ON import_orphans (source_slug);
CREATE INDEX idx_orphans_resolution ON import_orphans (resolution) WHERE resolution IS NULL;
CREATE INDEX idx_orphans_candidate_score ON import_orphans (candidate_match_score DESC) WHERE resolution IS NULL;

-- ─── Health Snapshots ────────────────────────────────────────────────────────
-- Daily snapshots for sparkline trend data. One row per day.
CREATE TABLE health_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_date DATE NOT NULL UNIQUE,
  health_pct REAL NOT NULL,                      -- composite health 0–100
  total_entities INT NOT NULL DEFAULT 0,
  blessed_ocs INT NOT NULL DEFAULT 0,
  orphan_count INT NOT NULL DEFAULT 0,
  gap_count INT NOT NULL DEFAULT 0,
  conflict_count INT NOT NULL DEFAULT 0,
  review_confirmed INT NOT NULL DEFAULT 0,
  review_total INT NOT NULL DEFAULT 0,
  details JSONB,                                 -- full breakdown for drill-down
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_health_snapshots_date ON health_snapshots (snapshot_date DESC);

-- ─── Trigram indexes for fuzzy matching ──────────────────────────────────────
CREATE INDEX idx_oc_title_trgm ON operational_capabilities USING gin (title gin_trgm_ops);
CREATE INDEX idx_oc_external_id_trgm ON operational_capabilities USING gin (external_id gin_trgm_ops);
CREATE INDEX idx_bp_title_trgm ON business_processes USING gin (title gin_trgm_ops);
CREATE INDEX idx_bc_title_trgm ON business_capabilities USING gin (title gin_trgm_ops);
