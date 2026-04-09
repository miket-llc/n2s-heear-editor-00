-- Migration 009: Phase 2B tables
-- Adds: node_documents, node_diagrams, bp_test_cases, user_stories

-- ============================================================
-- 1. Node Documents — rich content at every hierarchy tier
-- ============================================================
CREATE TABLE IF NOT EXISTS node_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  doc_type TEXT NOT NULL
    CHECK (doc_type IN (
      'description', 'notes', 'pro_tips', 'gotchas',
      'risks', 'migration_notes', 'implementation_guidance',
      'testing_guidance', 'archimate_context'
    )),
  content TEXT NOT NULL DEFAULT '',
  content_format TEXT NOT NULL DEFAULT 'markdown'
    CHECK (content_format IN ('markdown', 'html', 'plaintext')),
  last_edited_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id, doc_type)
);

CREATE INDEX idx_node_documents_entity
  ON node_documents(entity_type, entity_id);

-- Seed empty description documents for all existing hierarchy entities
INSERT INTO node_documents (entity_type, entity_id, doc_type, content, content_format)
SELECT 'value_stream', id, 'description', COALESCE(description, ''), 'markdown'
FROM value_streams WHERE deleted_at IS NULL
ON CONFLICT (entity_type, entity_id, doc_type) DO NOTHING;

INSERT INTO node_documents (entity_type, entity_id, doc_type, content, content_format)
SELECT 'business_capability', id, 'description', COALESCE(description, ''), 'markdown'
FROM business_capabilities WHERE deleted_at IS NULL
ON CONFLICT (entity_type, entity_id, doc_type) DO NOTHING;

INSERT INTO node_documents (entity_type, entity_id, doc_type, content, content_format)
SELECT 'operational_capability', id, 'description', COALESCE(description, ''), 'markdown'
FROM operational_capabilities WHERE deleted_at IS NULL
ON CONFLICT (entity_type, entity_id, doc_type) DO NOTHING;

INSERT INTO node_documents (entity_type, entity_id, doc_type, content, content_format)
SELECT 'business_process', id, 'description', COALESCE(description, ''), 'markdown'
FROM business_processes WHERE deleted_at IS NULL
ON CONFLICT (entity_type, entity_id, doc_type) DO NOTHING;

-- ============================================================
-- 2. Node Diagrams — SVG/BPMN storage per ArchiMate mapping
-- ============================================================
CREATE TABLE IF NOT EXISTS node_diagrams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  diagram_type TEXT NOT NULL
    CHECK (diagram_type IN (
      'capability_map',
      'function_cooperation',
      'process_cooperation',
      'bpmn_process',
      'custom'
    )),
  title TEXT NOT NULL DEFAULT 'Primary Diagram',
  svg_content TEXT,
  bpmn_xml TEXT,
  source_tool TEXT,
  archimate_viewpoint TEXT,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_node_diagrams_entity
  ON node_diagrams(entity_type, entity_id);

-- ============================================================
-- 3. BP Test Cases — AI-generated or SME-authored
-- ============================================================
CREATE TABLE IF NOT EXISTS bp_test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bp_id UUID NOT NULL REFERENCES business_processes(id),
  test_case_id TEXT NOT NULL,
  title TEXT NOT NULL,
  preconditions TEXT,
  steps JSONB NOT NULL DEFAULT '[]',
  expected_result TEXT,
  ci_refs JSONB DEFAULT '[]',
  drc_refs JSONB DEFAULT '[]',
  priority TEXT DEFAULT 'P2'
    CHECK (priority IN ('P1', 'P2', 'P3')),
  test_type TEXT DEFAULT 'functional'
    CHECK (test_type IN ('functional', 'regression', 'smoke', 'integration', 'uat')),
  source TEXT DEFAULT 'ai_generated'
    CHECK (source IN ('ai_generated', 'sme_authored', 'imported')),
  review_state TEXT DEFAULT 'unreviewed'
    CHECK (review_state IN ('unreviewed', 'confirmed', 'flagged', 'rejected')),
  generated_by TEXT,
  reviewed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bp_test_cases_bp ON bp_test_cases(bp_id);

-- ============================================================
-- 4. User Stories — linked to OCs and BPs
-- ============================================================
CREATE TABLE IF NOT EXISTS user_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  module TEXT,
  persona TEXT,
  application TEXT,
  tier TEXT,
  triage_action TEXT,
  oc_id UUID REFERENCES operational_capabilities(id),
  bp_id UUID REFERENCES business_processes(id),
  source TEXT DEFAULT 'imported',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_stories_oc ON user_stories(oc_id);
CREATE INDEX idx_user_stories_bp ON user_stories(bp_id);
CREATE INDEX idx_user_stories_module ON user_stories(module);
