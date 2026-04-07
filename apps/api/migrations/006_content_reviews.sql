-- 006_content_reviews.sql
-- Field-level review state for SME workflow.
-- Every reviewable content block carries: state, reviewer, flag note.

CREATE TABLE IF NOT EXISTS content_reviews (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type     VARCHAR(50) NOT NULL,
  entity_id       UUID NOT NULL,
  field_name      VARCHAR(100) NOT NULL,
  state           VARCHAR(20) NOT NULL DEFAULT 'unreviewed'
                    CHECK (state IN ('unreviewed', 'confirmed', 'flagged')),
  reviewer_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  flag_note       TEXT,
  resolved_at     TIMESTAMPTZ,
  resolved_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_content_review UNIQUE (entity_type, entity_id, field_name)
);

CREATE INDEX IF NOT EXISTS idx_cr_entity ON content_reviews(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_cr_state ON content_reviews(state) WHERE state != 'unreviewed';
CREATE INDEX IF NOT EXISTS idx_cr_reviewer ON content_reviews(reviewer_id) WHERE reviewer_id IS NOT NULL;

CREATE TRIGGER trg_content_reviews_updated_at
  BEFORE UPDATE ON content_reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- SME review assignments: which OCs are assigned to which reviewer
CREATE TABLE IF NOT EXISTS review_assignments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  oc_id           UUID NOT NULL REFERENCES operational_capabilities(id) ON DELETE CASCADE,
  reviewer_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status          VARCHAR(20) NOT NULL DEFAULT 'not_started'
                    CHECK (status IN ('not_started', 'in_progress', 'complete')),
  assigned_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_review_assignment UNIQUE (oc_id, reviewer_id)
);

CREATE INDEX IF NOT EXISTS idx_ra_reviewer ON review_assignments(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_ra_status ON review_assignments(status);

CREATE TRIGGER trg_review_assignments_updated_at
  BEFORE UPDATE ON review_assignments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
