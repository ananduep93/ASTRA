-- ASTRA 2027: seed the 15 programs from data/programs.js.
--
-- DRAFT DATA. Fees and prizes are the 2026 values from astrafest.live/work and are
-- NOT confirmed for 2027 (needs_confirmation = true). Rules, team sizes, capacity,
-- dates and venues were never published, so they stay NULL ("To be announced").
-- E-Sports is blank: 2027 lists BGMI + E-Football, 2026 listed one "Esports" entry.
-- Every program starts CLOSED. A program cannot open until fee, is_team, min_team
-- and max_team are set (enforced by the open_needs_facts check).
--
-- Re-runnable: "on conflict do nothing" never overwrites values an organiser changed.

insert into public.programs
  (slug, name, squad, fee_paise, is_team, prize_first_paise, prize_second_paise, needs_confirmation, data_note)
values
  ('photography',         'Photography',                 'Arts',     10000, null,  200000, 100000, true, '2026 site'),
  ('face-painting',       'Face Painting',               'Arts',     10000, null,  200000, 100000, true, '2026 site'),
  ('theme-dance',         'Theme Dance',                 'Arts',     60000, null,  400000, 300000, true, '2026 site'),
  ('fashion-show-group',  'Fashion Show Group',          'Arts',     60000, true,  500000, 300000, true, '2026 site; group, size not stated'),
  ('fashion-show-single', 'Fashion Show Single',         'Arts',     10000, false, 200000, 100000, true, '2026 site; individual'),
  ('reel-making',         'Reel Making',                 'Arts',     20000, null,  300000, 100000, true, '2026 site'),
  ('rj-hunt',             'RJ Hunt',                     'Fun',      10000, null,  300000, 200000, true, '2026 site'),
  ('logo-design',         'Logo Design',                 'Tech',     10000, null,  200000, 100000, true, '2026 site'),
  ('coding-competition',  'Coding Competition',          'Tech',     10000, null,  300000, 150000, true, '2026 site'),
  ('e-sports',            'E-Sports (BGMI, E-Football)', 'Gaming',   null,  null,  null,   null,   true, 'needs confirmation: 2026 had one "Esports" entry (fee 200, prizes 2000/1000)'),
  ('mini-militia',        'Mini Militia',                'Gaming',   20000, null,  300000, null,   true, '2026 site; second prize not stated'),
  ('best-manager',        'Best Manager',                'Business', 10000, null,  200000, 100000, true, '2026 site'),
  ('business-quiz',       'Business Quiz',               'Business', 10000, null,  200000, 100000, true, '2026 site'),
  ('corporate-walk',      'Corporate Walk',              'Business', 70000, null,  500000, 200000, true, '2026 site'),
  ('scavenger-hunt',      'Scavenger Hunt',              'Fun',      60000, null,  700000, 500000, true, '2026 site')
on conflict (slug) do nothing;
