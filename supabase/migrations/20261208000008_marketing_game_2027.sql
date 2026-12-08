-- ASTRA 2027: Marketing Game, added 2026-12-08 (slug = `id` in data/programs.js).
--   marketing-game  Marketing Game  (Business, hosted by the Department of Commerce)
-- NOT the same program as Reverse Marketing (migration 007): a different department.
-- Prize: 1st Rs 2,000 only (no 2nd prize). Display only; the public sees it from data/programs.js.
-- Fee, entry type, team size, rules, date, venue, coordinator: NOT known, so NULL ("TBA").
-- Closed (registration_open = false) and fee_confirmed = false: it cannot open until an admin sets
-- the fee, ticks "Fee confirmed" and sets the team size (programs_open_needs_facts).
-- capacity NULL = the table default (unlimited), like every other program.
--
-- Additive and re-runnable: "on conflict do nothing" never touches an existing row.
-- No updates, no deletes.

insert into public.programs (slug, name, fee_paise, fee_confirmed, is_team, min_team, max_team, registration_open, prize_first, prize_second, needs_confirmation)
values
  ('marketing-game', 'Marketing Game', null, false, null, null, null, false, 2000, null,
   'NEW 2027, hosted by the Department of Commerce. 1st prize only. Fee, entry type, team size (individual by default on the form), rules, date, venue TBA.')
on conflict (slug) do nothing;
