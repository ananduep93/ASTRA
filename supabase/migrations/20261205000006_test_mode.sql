-- ASTRA 2027: TEST MODE support. Re-runnable.
--
-- Test registrations go through the SAME create_registration (validation, capacity lock, holds,
-- idempotency, duplicate phone) and are stored for real, marked is_test = true.
-- Only the Next.js server can ask for a test registration (these functions are service_role
-- only), and the server does so only when ASTRA_TEST_MODE is on in a NON-production run
-- (lib/server/testMode.js). In test mode the open / fee-confirmed switches are bypassed for that
-- one call; the real registration_open / fee_confirmed values are never changed.

alter table public.registrations add column if not exists is_test boolean not null default false;
create index if not exists registrations_is_test_idx on public.registrations (is_test) where is_test;

-- payment_method / payment_provider: 'test' joins 'upi_qr' and 'gateway'.
alter table public.registrations drop constraint if exists registrations_payment_method_check;
alter table public.registrations add constraint registrations_payment_method_check
  check (payment_method in ('test', 'upi_qr', 'gateway'));
alter table public.registrations drop constraint if exists registrations_payment_provider_check;
alter table public.registrations add constraint registrations_payment_provider_check
  check (payment_provider in ('test', 'upi_qr', 'gateway'));
-- A test payment's fake UTR looks like TEST-XXXXXXXX, and only test rows may carry one / use 'test'.
alter table public.registrations drop constraint if exists registrations_utr_check;
alter table public.registrations add constraint registrations_utr_check
  check (utr ~ '^[A-Z0-9]{8,30}$' or (is_test and utr ~ '^TEST-[A-Z0-9]{8,20}$'));
alter table public.registrations drop constraint if exists registrations_test_payment_only_on_test_rows;
alter table public.registrations add constraint registrations_test_payment_only_on_test_rows
  check (is_test or (coalesce(payment_method, '') <> 'test' and coalesce(payment_provider, '') <> 'test'));

-- ------------------------------------------------------------ create_registration (+ test flag)
-- Same as before, plus: p->>'test' = 'true' (set ONLY by the server in test mode) skips the
-- open / fee-confirmed checks and marks the row is_test. Unknown team sizes (NULL) are not enforced.
create or replace function public.create_registration(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_test    boolean := coalesce(p->>'test', '') = 'true';
  v_ip      text := private.client_ip();
  v_key     uuid;
  v_phone   text := private.norm_phone(p->>'phone');
  v_name    text := private.clean_text(p->>'student_name', 2, 80);
  v_email   text := lower(btrim(coalesce(p->>'email', '')));
  v_college text := private.clean_text(p->>'college_name', 2, 160);
  v_sid     text := private.clean_text(p->>'student_id', 1, 40);
  v_course  text := private.clean_text(p->>'course', 1, 60);
  v_year    text := private.clean_text(p->>'year', 1, 20);
  v_team    text := nullif(private.clean_text(p->>'team_name', 0, 80), '');
  v_members jsonb := coalesce(p->'team_members', '[]'::jsonb);
  v_clean   jsonb := '[]'::jsonb;
  v_extra   jsonb := coalesce(p->'extra', '{}'::jsonb);
  v_prog    public.programs%rowtype;
  v_reg     public.registrations%rowtype;
  v_m       jsonb;
  v_size    integer;
  v_master  boolean;
  v_is_team boolean;
begin
  if coalesce(p->>'website', '') <> '' then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if not private.rate_ok('reg:ip:' || v_ip, private.cfg('reg_per_ip')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_phone is null then return jsonb_build_object('ok', false, 'error', 'invalid_phone'); end if;
  if not private.rate_ok('reg:phone:' || v_phone, private.cfg('reg_per_phone')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if coalesce(p->>'idempotency_key', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  v_key := (p->>'idempotency_key')::uuid;

  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    if v_reg.phone <> v_phone then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until, 'is_test', v_reg.is_test);
  end if;

  if v_name is null then return jsonb_build_object('ok', false, 'error', 'invalid_name'); end if;
  if char_length(v_email) > 254 or v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_email');
  end if;
  if v_college is null then return jsonb_build_object('ok', false, 'error', 'invalid_college'); end if;
  if v_sid is null then return jsonb_build_object('ok', false, 'error', 'invalid_student_id'); end if;
  if v_course is null or v_year is null then return jsonb_build_object('ok', false, 'error', 'invalid_course'); end if;
  if jsonb_typeof(v_extra) <> 'object' or octet_length(v_extra::text) > 4000 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if jsonb_typeof(v_members) <> 'array' or jsonb_array_length(v_members) > 19 then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;
  for v_m in select * from jsonb_array_elements(v_members) loop
    if jsonb_typeof(v_m) <> 'object' or private.clean_text(v_m->>'name', 2, 80) is null
       or (coalesce(v_m->>'phone', '') <> '' and private.norm_phone(v_m->>'phone') is null)
       or (coalesce(v_m->>'student_id', '') <> '' and private.clean_text(v_m->>'student_id', 1, 40) is null) then
      return jsonb_build_object('ok', false, 'error', 'invalid_team');
    end if;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object(
      'name', private.clean_text(v_m->>'name', 2, 80),
      'phone', private.norm_phone(v_m->>'phone'),
      'student_id', nullif(private.clean_text(v_m->>'student_id', 0, 40), '')));
  end loop;

  select * into v_prog from public.programs where slug = p->>'program_slug' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select registration_open into v_master from public.site_settings where id = 1;
  if v_prog.fee_paise is null then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if not v_test and (not v_prog.registration_open or not coalesce(v_master, false) or not v_prog.fee_confirmed) then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  v_size := 1 + jsonb_array_length(v_clean);
  -- NULL bounds (team size not confirmed yet) are not enforced; a real program cannot open without them.
  if (v_prog.min_team is not null and v_size < v_prog.min_team) or (v_prog.max_team is not null and v_size > v_prog.max_team) then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;
  v_is_team := coalesce(v_prog.is_team, jsonb_array_length(v_clean) > 0 or v_team is not null);

  perform private.expire_holds(v_prog.slug);

  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until, 'is_test', v_reg.is_test);
  end if;
  if exists (select 1 from public.registrations where program_slug = v_prog.slug and phone = v_phone
               and status in ('held', 'pending_payment', 'payment_submitted', 'confirmed')) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;
  if v_prog.capacity is not null and private.seats_taken(v_prog.slug) >= v_prog.capacity then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;

  begin
    insert into public.registrations
      (reference, program_slug, program_name, status, held_until, idempotency_key,
       student_name, phone, email, college_name, student_id, course, year,
       is_team, team_name, team_members, amount_paise, extra, is_test)
    values
      (private.new_reference(), v_prog.slug, v_prog.name,
       case when v_prog.fee_paise = 0 then 'confirmed' else 'held' end,
       case when v_prog.fee_paise = 0 then null else now() + make_interval(mins => private.cfg('hold_minutes')) end,
       v_key, v_name, v_phone, v_email, v_college, v_sid, v_course, v_year,
       v_is_team, case when v_is_team then v_team end,
       case when v_is_team then v_clean else '[]'::jsonb end,
       v_prog.fee_paise, v_extra, v_test)
    returning * into v_reg;
  exception when unique_violation then
    select * into v_reg from public.registrations where idempotency_key = v_key;
    if found and v_reg.phone = v_phone then
      return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                                'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until, 'is_test', v_reg.is_test);
    end if;
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end;

  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                            'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until, 'is_test', v_reg.is_test);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- UPI QR payments now also record payment_provider = 'upi_qr', and refuse test rows.
create or replace function public.submit_upi_payment(p_reference text, p_phone text, p_utr text,
                                                     p_payer_upi_id text, p_payer_name text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip    text := private.client_ip();
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_utr   text := upper(regexp_replace(coalesce(p_utr, ''), '\s', '', 'g'));
  v_upi   text := lower(btrim(coalesce(p_payer_upi_id, '')));
  v_payer text := private.clean_text(p_payer_name, 2, 80);
  v_reg   public.registrations%rowtype;
begin
  if not private.rate_ok('pay:ip:' || v_ip, private.cfg('pay_per_ip'))
     or not private.rate_ok('pay:ref:' || left(v_ref, 20), private.cfg('pay_per_ref')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_utr !~ '^[A-Z0-9]{8,30}$' then return jsonb_build_object('ok', false, 'error', 'invalid_utr'); end if;
  if v_upi !~ '^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,30}$' then return jsonb_build_object('ok', false, 'error', 'invalid_upi'); end if;
  if v_payer is null then return jsonb_build_object('ok', false, 'error', 'invalid_payer'); end if;

  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone for update;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_reg.status = 'payment_submitted' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'id', v_reg.id);
  end if;
  if v_reg.status <> 'held' then return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status); end if;
  if v_reg.held_until is null or v_reg.held_until <= now() then
    perform set_config('astra.action', 'hold.expire', true);
    update public.registrations set status = 'expired', held_until = null,
           reject_reason = 'Seat hold expired before payment was submitted' where id = v_reg.id;
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  perform set_config('astra.action', 'payment.submit', true);
  begin
    update public.registrations
       set status = 'payment_submitted', held_until = null, payment_method = 'upi_qr', payment_provider = 'upi_qr',
           utr = v_utr, payer_upi_id = v_upi, payer_name = v_payer, paid_at = now()
     where id = v_reg.id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'utr_used');
  end;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'payment_submitted', 'id', v_reg.id);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- TEST payment: only for is_test rows. Success = a fake TEST-XXXXXXXX UTR from payer test@upi,
-- status payment_submitted (an admin still approves, like a real one). Failure = nothing is
-- recorded, the seat hold keeps running so the participant can try again.
create or replace function public.submit_test_payment(p_reference text, p_phone text, p_success boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
  v_utr   text;
begin
  if not private.rate_ok('pay:ip:' || private.client_ip(), private.cfg('pay_per_ip'))
     or not private.rate_ok('pay:ref:' || left(v_ref, 20), private.cfg('pay_per_ref')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone for update;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not v_reg.is_test then return jsonb_build_object('ok', false, 'error', 'not_found'); end if; -- never on real rows
  if v_reg.status = 'payment_submitted' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'utr', v_reg.utr);
  end if;
  if v_reg.status <> 'held' then return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status); end if;
  if v_reg.held_until is null or v_reg.held_until <= now() then
    perform set_config('astra.action', 'hold.expire', true);
    update public.registrations set status = 'expired', held_until = null,
           reject_reason = 'Seat hold expired before payment was submitted' where id = v_reg.id;
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;
  if not p_success then
    return jsonb_build_object('ok', false, 'error', 'payment_failed', 'held_until', v_reg.held_until);
  end if;
  v_utr := 'TEST-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
  perform set_config('astra.action', 'payment.test', true);
  update public.registrations
     set status = 'payment_submitted', held_until = null, payment_method = 'test', payment_provider = 'test',
         utr = v_utr, payer_upi_id = 'test@upi', payer_name = v_reg.student_name, paid_at = now()
   where id = v_reg.id;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'payment_submitted', 'utr', v_utr);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ admin: real numbers exclude test rows
drop function if exists public.admin_dashboard(text[]);
create or replace function public.admin_dashboard(p_slugs text[] default null, p_include_test boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (select * from public.registrations
              where (p_slugs is null or program_slug = any (p_slugs)) and (p_include_test or not is_test))
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
        'all', count(*),
        'confirmed', count(*) filter (where status = 'confirmed'),
        'awaiting', count(*) filter (where status = 'payment_submitted'),
        'held', count(*) filter (where status = 'held' and held_until > now()),
        'rejected', count(*) filter (where status = 'rejected'),
        'expired', count(*) filter (where status = 'expired' or (status = 'held' and held_until <= now())),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'checked_in', count(*) filter (where checked_in_at is not null)) from r),
    'revenue', (select jsonb_build_object(
        'confirmed_paise', coalesce(sum(amount_paise) filter (where status = 'confirmed'), 0),
        'pending_paise', coalesce(sum(amount_paise) filter (where status = 'payment_submitted'), 0)) from r),
    'test_rows', (select count(*) from public.registrations t
                   where t.is_test and (p_slugs is null or t.program_slug = any (p_slugs))),
    'programs', (select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('slug', p.slug, 'name', p.name, 'capacity', p.capacity, 'open', p.registration_open,
          'seats_left', case when p.capacity is null then null else greatest(p.capacity - private.seats_taken(p.slug), 0) end,
          'confirmed', (select count(*) from r where r.program_slug = p.slug and r.status = 'confirmed'),
          'awaiting', (select count(*) from r where r.program_slug = p.slug and r.status = 'payment_submitted'),
          'checked_in', (select count(*) from r where r.program_slug = p.slug and r.checked_in_at is not null)) x
          from public.programs p where p_slugs is null or p.slug = any (p_slugs)) s),
    'per_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', c) order by d), '[]'::jsonb) from (
        select (created_at at time zone 'Asia/Kolkata')::date d, count(*) c from r
         where created_at > now() - interval '30 days' group by 1) s),
    'top_colleges', (select coalesce(jsonb_agg(jsonb_build_object('name', n, 'count', c) order by c desc), '[]'::jsonb) from (
        select college_name n, count(*) c from r where status not in ('expired', 'cancelled')
         group by 1 order by 2 desc limit 10) s)
  )
$$;

-- Super admin only: delete EVERY test registration and nothing else. Each deleted row is written
-- to the audit log by the delete trigger (before = the full row), plus one summary entry.
create or replace function public.admin_delete_test_registrations()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if not private.is_super_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  perform set_config('astra.action', 'test.delete', true);
  delete from public.registrations where is_test;
  get diagnostics n = row_count;
  insert into public.audit_log (actor, actor_email, action, entity, after, ip)
  values (private.actor(), private.hdr('x-astra-actor-email'), 'test.delete_all', 'registrations',
          jsonb_build_object('deleted', n), private.client_ip());
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- ------------------------------------------------------------ permissions: server only
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_registration(jsonb)', 'public.submit_upi_payment(text, text, text, text, text)',
    'public.submit_test_payment(text, text, boolean)', 'public.admin_dashboard(text[], boolean)',
    'public.admin_delete_test_registrations()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
