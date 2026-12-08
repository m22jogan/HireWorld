-- Akron, OH employers. Coordinates are approximate (set lat/lng to null to
-- have the sync job geocode the address instead). Companies left as 'manual'
-- are auto-connected by /api/sync if their careers page links to a Workday,
-- Greenhouse, Lever or Ashby board.
insert into public.companies (id, name, industry, address, lat, lng, website, ats_provider, ats_slug, location_filter) values
  ('goodyear',        'Goodyear Tire & Rubber',         'Manufacturing', '200 Innovation Way, Akron, OH 44316', 41.0447, -81.4870, 'https://jobs.goodyear.com',                                    'workday', 'goodyear.wd1/GoodyearCareers', 'Akron'),
  ('firstenergy',     'FirstEnergy',                    'Utilities',     '76 S Main St, Akron, OH 44308',       41.0828, -81.5185, 'https://firstenergycorp.com/careers.html',                    'manual',  null, 'Akron'),
  ('signet',          'Signet Jewelers',                'Retail',        '375 Ghent Rd, Akron, OH 44333',       41.1307, -81.6185, 'https://www.signetjewelers.com/careers/',                     'manual',  null, 'Akron'),
  ('gojo',            'GOJO Industries',                'Manufacturing', '1 GOJO Plaza, Akron, OH 44311',       41.0705, -81.5197, 'https://gojo.com/en/Top-Level-Pages/Careers/working-at-gojo', 'manual',  null, null),
  ('summa',           'Summa Health',                   'Healthcare',    '141 N Forge St, Akron, OH 44304',     41.0810, -81.5080, 'https://www.summahealth.org/careers/jobs-at-summa',           'manual',  null, null),
  ('akron-childrens', 'Akron Children''s Hospital',     'Healthcare',    '1 Perkins Square, Akron, OH 44308',   41.0800, -81.5260, 'https://www.akronchildrens.org/careers',                      'manual',  null, null),
  ('akron-general',   'Cleveland Clinic Akron General', 'Healthcare',    '1 Akron General Ave, Akron, OH 44307',41.0745, -81.5370, 'https://jobs.clevelandclinic.org',                            'manual',  null, 'Akron'),
  ('uakron',          'The University of Akron',        'Education',     '302 E Buchtel Ave, Akron, OH 44325',  41.0760, -81.5110, 'https://www.uakron.edu/hr/job-openings/',                     'manual',  null, null),
  ('babcock',         'Babcock & Wilcox',               'Energy',        '1200 E Market St, Akron, OH 44305',   41.0742, -81.4935, 'https://www.babcock.com/careers',                             'manual',  null, 'Akron'),
  ('eaton',           'Eaton',                          'Manufacturing', '1000 Eaton Blvd, Cleveland, OH 44122', 41.4602, -81.4906, 'https://www.eaton.com/us/en-us/company/careers.html',       'eightfold', 'eaton?location=Cleveland%2C+Ohio%2C+US&filter_distance=80&filter_include_remote=1', null),
  ('myers',           'Myers Industries',               'Manufacturing', '1293 S Main St, Akron, OH 44301',     41.0560, -81.5240, 'https://myersindustries.com/careers/',                        'manual',  null, 'Akron')
on conflict (id) do nothing;
