-- ASTRA 2027: the 15 programs (slug = `id` in data/programs.js).
-- Fees are the 2026 values from astrafest.live/work, stored as DRAFTS: fee_confirmed = false
-- (the site shows "TBA") and registration_open = false for every program.
-- Rules, team sizes, capacity, dates, venues, coordinators: not published, so NULL.
-- Prizes are not seeded either (nothing marks them confirmed); the 2026 values, for the admin to
-- enter once confirmed (₹ 1st/2nd): esports 2000/1000, scavenger hunt 7000/5000, rj hunt 3000/2000,
-- best manager 2000/1000, business quiz 2000/1000, corporate walk 5000/2000, face painting 2000/1000,
-- fashion show group 5000/3000, fashion show single 2000/1000, photography 2000/1000,
-- mini militia 3000/(not stated), coding competition 3000/1500, theme dance 4000/3000,
-- reel making 3000/1000, logo design 2000/1000.
-- Re-runnable: "on conflict do nothing" never overwrites what an admin changed.

insert into public.programs (slug, name, fee_paise, fee_confirmed, is_team, needs_confirmation)
values
  ('photography',         'Photography',                 10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('face-painting',       'Face Painting',               10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('theme-dance',         'Theme Dance',                 60000, false, null,  'fee (2026 draft), team size, rules, date, venue'),
  ('fashion-show-group',  'Fashion Show Group',          60000, false, true,  'fee (2026 draft), team size, rules, date, venue'),
  ('fashion-show-single', 'Fashion Show Single',         10000, false, false, 'fee (2026 draft), rules, date, venue'),
  ('reel-making',         'Reel Making',                 20000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('rj-hunt',             'RJ Hunt',                     10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('logo-design',         'Logo Design',                 10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('coding-competition',  'Coding Competition',          10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('e-sports',            'E-Sports (BGMI, E-Football)', 20000, false, null,  'OPEN QUESTION: BGMI and E-Football one event (one fee) or two? Team size for BGMI? 2026 had one "Esports" entry at ₹200'),
  ('mini-militia',        'Mini Militia',                20000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('best-manager',        'Best Manager',                10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('business-quiz',       'Business Quiz',               10000, false, null,  'fee (2026 draft), entry type, rules, date, venue'),
  ('corporate-walk',      'Corporate Walk',              70000, false, null,  'fee (2026 draft), team size, rules, date, venue'),
  ('scavenger-hunt',      'Scavenger Hunt',              60000, false, null,  'fee (2026 draft), team size, rules, date, venue')
on conflict (slug) do nothing;
