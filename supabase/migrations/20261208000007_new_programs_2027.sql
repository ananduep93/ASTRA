-- ASTRA 2027: three programs added 2026-12-08 (slug = `id` in data/programs.js).
--   reverse-marketing   Reverse Marketing                          (Business)
--   shark-tank          Shark Tank: Business Idea Presentation     (Business)
--   best-social-worker  Best Social Worker                         (Social Work, Department of Social Work)
-- Prizes are the 2027 amounts the organisers gave (rupees, display only; the public sees them from
-- data/programs.js; the database shows its own only once the program is confirmed).
-- Fee, entry type, team size, rules, date, venue, coordinator: NOT known, so NULL ("TBA").
-- Closed (registration_open = false) and fee_confirmed = false: they cannot open until an admin sets
-- the fee, ticks "Fee confirmed" and sets the team size (programs_open_needs_facts).
-- capacity NULL = the table default (unlimited), like every other program.
--
-- Additive and re-runnable: "on conflict do nothing" never touches an existing row (and never
-- overwrites what an admin changed later). No updates, no deletes.

insert into public.programs (slug, name, fee_paise, fee_confirmed, is_team, min_team, max_team, registration_open, prize_first, prize_second, needs_confirmation)
values
  ('reverse-marketing',  'Reverse Marketing',  null, false, null, null, null, false, 2000, 1000,
   'NEW 2027: fee, entry type, team size (individual by default on the form), rules, date, venue TBA.'),
  ('shark-tank',         'Shark Tank',         null, false, null, null, null, false, 2000, 1000,
   'NEW 2027 (Business Idea Presentation): fee, entry type, team size (individual by default on the form), rules, date, venue TBA.'),
  ('best-social-worker', 'Best Social Worker', null, false, null, null, null, false, 2000, null,
   'NEW 2027, hosted by the Department of Social Work. 1st prize only. Fee, entry type, team size (individual by default on the form), rules, date, venue TBA.')
on conflict (slug) do nothing;
