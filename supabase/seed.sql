insert into public.companies (id, name, website, industry, address, lat, lng, ats_provider, ats_slug) values
  ('airbnb',   'Airbnb',   'https://careers.airbnb.com',        'Travel',          '888 Brannan St, San Francisco, CA',             37.7718, -122.4036, 'greenhouse', 'airbnb'),
  ('stripe',   'Stripe',   'https://stripe.com/jobs',           'Fintech',         '354 Oyster Point Blvd, South San Francisco, CA', 37.6640, -122.3900, 'greenhouse', 'stripe'),
  ('figma',    'Figma',    'https://www.figma.com/careers',     'Design Software', '760 Market St, San Francisco, CA',              37.7873, -122.4039, 'greenhouse', 'figma'),
  ('discord',  'Discord',  'https://discord.com/careers',       'Social',          '444 De Haro St, San Francisco, CA',             37.7633, -122.4019, 'greenhouse', 'discord'),
  ('openai',   'OpenAI',   'https://openai.com/careers',        'AI',              '1455 3rd St, San Francisco, CA',                37.7680, -122.3893, 'ashby',      'openai'),
  ('ramp',     'Ramp',     'https://ramp.com/careers',          'Fintech',         '28 W 23rd St, New York, NY',                    40.7420,  -73.9918, 'ashby',      'ramp'),
  ('palantir', 'Palantir', 'https://www.palantir.com/careers',  'Software',        '1200 17th St, Denver, CO',                      39.7516, -104.9985, 'lever',      'palantir')
on conflict (id) do nothing;
