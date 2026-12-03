-- ASTRA 2027: lock everything down. Re-runnable.
--
-- The browser never talks to Supabase. Only the Next.js server does, with the SECRET key
-- (role service_role). So:
--   * RLS is ON for every table and there are NO policies: anon / authenticated get nothing.
--   * Every privilege of anon / authenticated on these tables and functions is revoked.
--   * Functions are executable by service_role only.

do $$
declare t text;
begin
  foreach t in array array['programs', 'site_settings', 'registrations', 'admins', 'audit_log', 'rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end $$;
-- The audit log only grows, even for the server.
revoke update, delete, truncate on table public.audit_log from service_role;
revoke all on sequence public.audit_log_id_seq from public, anon, authenticated;

-- New tables / functions created later in public must not be opened to the API roles by default.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

-- Functions: nobody but the server.
revoke all on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.get_public_programs()', 'public.get_public_settings()',
    'public.rate_limit(text, integer, integer, boolean)', 'public.create_registration(jsonb)',
    'public.submit_upi_payment(text, text, text, text, text)', 'public.set_payment_screenshot(uuid, text)',
    'public.lookup_registration(text, text)', 'public.admin_review_payment(uuid, boolean, text)',
    'public.admin_set_status(uuid, text, text)', 'public.admin_check_in(uuid[], boolean)',
    'public.admin_merge_colleges(text[], text)', 'public.admin_dashboard(text[])'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- New Supabase projects ship a helper, public.rls_auto_enable() (SECURITY DEFINER), that the API
-- roles could call over /rest/v1/rpc. Nobody needs to call it by hand: close it (advisor 0028/0029).
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- Private bucket for payment screenshots (server uploads, admins see 2-minute signed URLs).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update set public = false, file_size_limit = 3145728,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];
  end if;
end $$;

-- Optional clean-up job. Correctness never depends on it: create_registration and lookup expire
-- holds themselves, and capacity ignores run-out holds.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('astra-expire-holds', '*/5 * * * *',
      $job$select private.expire_holds(null); delete from public.rate_limits where window_start < now() - interval '1 day';$job$);
  end if;
exception when others then
  raise notice 'pg_cron not set up (%). Holds still expire inside the functions.', sqlerrm;
end $$;
