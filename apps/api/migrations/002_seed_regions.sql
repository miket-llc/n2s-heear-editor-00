-- 002_seed_regions.sql: Seed region hierarchy

-- Top-level regions
INSERT INTO regions (code, name, display_order) VALUES
  ('US',  'United States',              1),
  ('CA',  'Canada',                     2),
  ('UK',  'United Kingdom',             3),
  ('LAC', 'Latin America & Caribbean',  4);

-- Sub-regions
INSERT INTO regions (code, name, parent_region_code, display_order) VALUES
  ('CA-QC',  'Quebec',             'CA', 1),
  ('CA-ON',  'Ontario',            'CA', 2),
  ('UK-SCO', 'Scotland',           'UK', 1),
  ('UK-WLS', 'Wales',              'UK', 2),
  ('UK-NIR', 'Northern Ireland',   'UK', 3);
