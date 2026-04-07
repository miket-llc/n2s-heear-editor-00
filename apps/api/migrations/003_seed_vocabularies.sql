-- 003_seed_vocabularies.sql: Seed controlled vocabularies

-- Config Types
INSERT INTO config_types (code, label, display_order) VALUES
  ('setting',     'Setting',     1),
  ('rule',        'Rule',        2),
  ('code_table',  'Code Table',  3),
  ('security',    'Security',    4),
  ('template',    'Template',    5),
  ('integration', 'Integration', 6);

-- BPMN Statuses
INSERT INTO bpmn_statuses (code, label, display_order) VALUES
  ('not_started',  'Not Started',  1),
  ('in_progress',  'In Progress',  2),
  ('mapped',       'Mapped',       3),
  ('validated',    'Validated',    4);

-- Domain Roles
INSERT INTO roles (code, label, description) VALUES
  ('FC',    'Functional Consultant',     'Subject matter expert for functional configuration'),
  ('TE',    'Technical Engineer',        'Technical implementation and development'),
  ('SA',    'Solution Architect',        'Architecture and design oversight'),
  ('DC',    'Data Conversion',           'Data migration and conversion specialist'),
  ('IE',    'Integration Engineer',      'Integration design and implementation'),
  ('CTM',   'Change & Training Manager', 'Organizational change management'),
  ('CTM-L', 'CTM Lead',                  'Change & training management lead'),
  ('PM',    'Project Manager',           'Project management and coordination'),
  ('OCM',   'Org Change Management',     'Organizational change management specialist'),
  ('TR',    'Trainer',                   'Training development and delivery'),
  ('DA',    'Data Analyst',              'Data analysis and reporting'),
  ('QA',    'Quality Assurance',         'Quality assurance and testing'),
  ('EXE',   'Executive',                 'Executive sponsor and oversight');

-- Products
INSERT INTO products (code, label, vendor, display_order) VALUES
  ('banner_student',     'Banner Student',       'Ellucian',  1),
  ('banner_finance',     'Banner Finance',       'Ellucian',  2),
  ('banner_hr',          'Banner HR',            'Ellucian',  3),
  ('banner_advancement', 'Banner Advancement',   'Ellucian',  4),
  ('banner_fin_aid',     'Banner Financial Aid',  'Ellucian',  5),
  ('colleague_student',  'Colleague Student',    'Ellucian',  6),
  ('colleague_finance',  'Colleague Finance',    'Ellucian',  7),
  ('colleague_hr',       'Colleague HR',         'Ellucian',  8),
  ('powercamp',          'PowerCampus',          'Anthology', 9),
  ('peoplesoft_cs',      'PeopleSoft Campus',    'Oracle',    10),
  ('workday_student',    'Workday Student',      'Workday',   11),
  ('workday_finance',    'Workday Finance',      'Workday',   12),
  ('workday_hcm',        'Workday HCM',          'Workday',   13);
