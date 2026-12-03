-- Run AFTER `npm run test:live`. First shows the row counts the test produced, then removes them.
-- Expect: zz-live-cap1 -> 1 registration (the one seat), zz-live-idem -> 1 registration
-- (5 parallel requests with the same idempotency key).
select p.slug, count(r.id) as registrations
  from public.programs p left join public.registrations r on r.program_id = p.id
 where p.slug like 'zz-live-%'
 group by p.slug order by p.slug;

delete from public.registrations
 where program_id in (select id from public.programs where slug like 'zz-live-%');
delete from public.programs where slug like 'zz-live-%';
