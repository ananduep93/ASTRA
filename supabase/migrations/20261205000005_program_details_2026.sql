-- ASTRA 2027: fill programs from the 2026 site (fee, prizes) and the 2026 Google Forms / rules
-- (individual or team, team size). Read 2026-12-04. ALL DRAFT: fee_confirmed stays false (the site
-- shows the fee as "TBA") and registration_open stays false.
--
-- Safe to re-run: it only touches programs whose fee is not confirmed yet, so nothing an admin
-- confirmed in /admin/programs is overwritten.
-- Left NULL on purpose (not stated anywhere, never guessed):
--   face-painting team size, e-sports entry type and team size, scavenger-hunt (2026 form returned 403),
--   mini-militia second prize.

with v (slug, fee_paise, prize_first, prize_second, is_team, min_team, max_team, note) as (values
  ('e-sports',            20000, 2000, 1000, null::boolean, null::int, null::int, 'OPEN: 2026 form had a Team/Solo choice per entry and a BGMI / E-Football choice; team size not stated. One fee for both games?'),
  ('scavenger-hunt',      60000, 7000, 5000, null, null, null, 'OPEN: 2026 form could not be opened (403). Entry type and team size unknown.'),
  ('rj-hunt',             10000, 3000, 2000, false, 1, 1, '2026 form: individual only.'),
  ('best-manager',        10000, 2000, 1000, false, 1, 1, '2026 form: individual.'),
  ('business-quiz',       10000, 2000, 1000, true, 2, 2, '2026 rules: teams of two from the same college. Fee per team or per head?'),
  ('corporate-walk',      70000, 5000, 2000, true, 5, 10, '2026 rules: 5-10 per team.'),
  ('face-painting',       10000, 2000, 1000, true, null, null, 'OPEN: 2026 form asked for a team, size not stated. 2026 QR said "Rs 100 per head".'),
  ('fashion-show-group',  60000, 5000, 3000, true, 4, 6, '2026 rules: 4-6 per team.'),
  ('fashion-show-single', 10000, 2000, 1000, false, 1, 1, '2026 rules: individual.'),
  ('photography',         10000, 2000, 1000, false, 1, 1, '2026 form: individual.'),
  ('mini-militia',        20000, 3000, null, false, 1, 1, '2026 form: one participant (rule 8 mentions "player/team"). Second prize not stated.'),
  ('coding-competition',  10000, 3000, 1500, false, 1, 1, '2026 rules: individual.'),
  ('theme-dance',         60000, 4000, 3000, true, 5, 8, '2026 rules: group of 5-8.'),
  ('reel-making',         20000, 3000, 1000, true, 1, 2, '2026 rules: group of at most 2 (solo allowed).'),
  ('logo-design',         10000, 2000, 1000, false, 1, 1, '2026 rules: individual only.')
)
update public.programs p
   set fee_paise = v.fee_paise,
       prize_first = v.prize_first,
       prize_second = v.prize_second,
       is_team = v.is_team,
       min_team = v.min_team,
       max_team = v.max_team,
       needs_confirmation = 'DRAFT from 2026: fee, prizes' || case when v.is_team is not null then ', entry type, team size' else '' end
                            || '. ' || v.note
  from v
 where p.slug = v.slug
   and not p.fee_confirmed;

-- Prizes are draft too: the public sees them only once the organisers confirm the program
-- (fee_confirmed), same as the fee. Everything else in this function is unchanged.
create or replace function public.get_public_programs()
returns table (
  slug text, name text, fee_paise integer, is_team boolean, min_team integer, max_team integer,
  capacity integer, seats_left integer, open_now boolean, rules text, event_date text, venue text,
  prize_first integer, prize_second integer, coordinator_name text, coordinator_phone text
)
language sql stable security definer set search_path = '' as $$
  select p.slug, p.name,
         case when p.fee_confirmed then p.fee_paise end,
         p.is_team, p.min_team, p.max_team, p.capacity,
         case when p.capacity is null then null else greatest(p.capacity - private.seats_taken(p.slug), 0) end,
         p.registration_open and s.registration_open,
         p.rules, p.event_date, p.venue,
         case when p.fee_confirmed then p.prize_first end,
         case when p.fee_confirmed then p.prize_second end,
         p.coordinator_name, p.coordinator_phone
    from public.programs p cross join public.site_settings s
   where s.id = 1
   order by p.name
$$;
revoke all on function public.get_public_programs() from public, anon, authenticated;
grant execute on function public.get_public_programs() to service_role;
