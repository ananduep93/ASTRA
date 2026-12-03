-- One-time upgrade: removes the first (v1) registration schema so v2 can be created cleanly.
-- Decision 2026-12-04: drop and rebuild (v1 held only the 15 seed programs).
--
-- Safe to re-run: it does nothing once v1 is gone (v1 is recognised by programs.needs_confirmation).
-- Refuses to run if v1 holds any real registration (test programs "zz-live-%" excluded).

do $$
declare n integer := 0;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'programs' and column_name = 'needs_confirmation'
  ) then
    raise notice 'v1 schema not found: nothing to drop';
    return;
  end if;

  if to_regclass('public.registrations') is not null then
    execute $q$select count(*) from public.registrations r
                 join public.programs p on p.id = r.program_id
                where p.slug not like 'zz-live-%'$q$ into n;
  end if;
  if n > 0 then
    raise exception 'v1 has % real registration(s). Not dropping. Export them first.', n;
  end if;

  begin
    perform cron.unschedule('astra-release-holds');
  exception when others then null;   -- no pg_cron, or no such job
  end;

  drop table if exists
    public.audit_logs, public.rate_limits, public.payments, public.registration_holds,
    public.registration_members, public.registrations, public.admin_profiles,
    public.colleges, public.programs
  cascade;
  drop function if exists public.register(jsonb);
  drop function if exists public.submit_payment(text, text, text);
  drop function if exists public.lookup_registration(text, text);
  drop function if exists public.admin_review_payment(uuid, boolean, text);
  drop function if exists public.get_programs();
  drop function if exists public.is_admin(text);
  drop schema if exists private cascade;
  drop type if exists public.registration_status;
  drop type if exists public.payment_status;
  raise notice 'v1 schema dropped';
end $$;
