-- Run BEFORE `npm run test:live` (Supabase SQL Editor, or the Supabase MCP).
-- Creates two hidden test programs (not in data/programs.js, so the site never shows them)
-- and clears any earlier test registrations. Run live-teardown.sql afterwards.
delete from public.registrations
 where program_id in (select id from public.programs where slug like 'zz-live-%');

insert into public.programs
  (slug, name, fee_paise, is_team, min_team, max_team, capacity, registration_open, needs_confirmation, data_note)
values
  ('zz-live-cap1', 'TEST last seat', 100, false, 1, 1, 1,    true, false, 'automated test, delete with live-teardown.sql'),
  ('zz-live-idem', 'TEST idempotency', 100, false, 1, 1, null, true, false, 'automated test, delete with live-teardown.sql')
on conflict (slug) do update
  set capacity = excluded.capacity, registration_open = true, fee_paise = excluded.fee_paise;
