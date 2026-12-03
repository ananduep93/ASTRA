-- ASTRA 2027 v2: the 15 programs from data/programs.js (slug = its `id`).
--
-- Fees are the 2026 values from astrafest.live/work, stored as DRAFTS:
-- fee_confirmed = false (the site shows "TBA") and registration_open = false for every program.
-- Rules, team sizes, capacity, dates, venues and coordinators were never published: NULL.
-- Exception: Fashion Show Group / Single are a group / individual entry by name.
--
-- Prizes are NOT seeded: there is no "confirmed" flag for them, so a value would show as fact.
-- 2026 prizes (₹, 1st/2nd) for the admin to enter once confirmed:
--   esports 2000/1000, scavenger hunt 7000/5000, rj hunt 3000/2000, best manager 2000/1000,
--   business quiz 2000/1000, corporate walk 5000/2000, face painting 2000/1000,
--   fashion show group 5000/3000, fashion show single 2000/1000, photography 2000/1000,
--   mini militia 3000/(not stated), coding competition 3000/1500, theme dance 4000/3000,
--   reel making 3000/1000, logo design 2000/1000.
--
-- Re-runnable: "on conflict do nothing" never overwrites what an admin changed.

insert into public.programs (slug, name, fee_paise, fee_confirmed, is_team, data_note)
values
  ('photography',         'Photography',                 10000, false, null,  '2026 draft fee'),
  ('face-painting',       'Face Painting',               10000, false, null,  '2026 draft fee'),
  ('theme-dance',         'Theme Dance',                 60000, false, null,  '2026 draft fee'),
  ('fashion-show-group',  'Fashion Show Group',          60000, false, true,  '2026 draft fee; group, size not stated'),
  ('fashion-show-single', 'Fashion Show Single',         10000, false, false, '2026 draft fee; individual'),
  ('reel-making',         'Reel Making',                 20000, false, null,  '2026 draft fee'),
  ('rj-hunt',             'RJ Hunt',                     10000, false, null,  '2026 draft fee'),
  ('logo-design',         'Logo Design',                 10000, false, null,  '2026 draft fee'),
  ('coding-competition',  'Coding Competition',          10000, false, null,  '2026 draft fee'),
  ('e-sports',            'E-Sports (BGMI, E-Football)', 20000, false, null,  '2026 draft fee (one "Esports" entry in 2026; 2027 lists two games)'),
  ('mini-militia',        'Mini Militia',                20000, false, null,  '2026 draft fee'),
  ('best-manager',        'Best Manager',                10000, false, null,  '2026 draft fee'),
  ('business-quiz',       'Business Quiz',               10000, false, null,  '2026 draft fee'),
  ('corporate-walk',      'Corporate Walk',              70000, false, null,  '2026 draft fee'),
  ('scavenger-hunt',      'Scavenger Hunt',              60000, false, null,  '2026 draft fee')
on conflict (slug) do nothing;
