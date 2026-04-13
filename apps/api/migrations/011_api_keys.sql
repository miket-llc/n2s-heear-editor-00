-- Migration 011: API keys for the downstream read API (W4-04)
-- 2026-04-13
--
-- Storage for hashed API keys that authenticate v1 namespace callers
-- (primary consumer: Active Playbook). Plaintext keys are never stored
-- — the plugin hashes X-API-Key with SHA-256 and looks up key_hash.
-- Per-key rate limits let us tune aggressive consumers without
-- redeploying.

CREATE TABLE api_keys (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash        TEXT NOT NULL UNIQUE,
  label           TEXT NOT NULL,
  rate_limit_rpm  INTEGER NOT NULL DEFAULT 120 CHECK (rate_limit_rpm > 0),
  last_used_at    TIMESTAMPTZ,
  disabled_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_api_keys_hash ON api_keys(key_hash) WHERE disabled_at IS NULL;
