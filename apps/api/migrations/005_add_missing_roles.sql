-- 005_add_missing_roles.sql
-- Adds roles found in the HEEAR v25.7 workbook that were not in the initial seed.

INSERT INTO roles (code, label, description) VALUES
  ('TA',  'Technical Analyst',       'Technical analysis, configuration validation, and testing support'),
  ('CSM', 'Customer Success Manager', 'Client relationship management and adoption oversight'),
  ('CE',  'Customer Engineer',        'Customer-facing technical support and environment management'),
  ('AE',  'Account Executive',        'Sales and account management, executive stakeholder liaison'),
  ('EA',  'Enterprise Architect',     'Enterprise architecture alignment and integration strategy')
ON CONFLICT (code) DO NOTHING;
