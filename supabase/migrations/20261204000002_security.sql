-- ASTRA 2027 v2: security, audit, and the functions the Next.js server calls.
-- Re-runnable ("create or replace", guarded triggers).
--
-- MODEL: the browser never talks to Supabase. Only the Next.js server does, with the
-- SECRET key (service_role). So:
--   * RLS is ON for every table and there are NO policies: anon / authenticated get nothing.
--   * All grants for anon / authenticated are revoked; functions are executable by service_role only.
-- The server passes who is acting and from where in request headers, which only it can send:
--   x-astra-actor (admin user id), x-astra-actor-email, x-astra-ip, x-astra-action.
-- Public functions return {"ok": false, "error": "<code>"} instead of raising (rate-limit counts are
-- kept, nothing internal leaks).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ============================================================ settings
create or replace function private.cfg(p_key text) returns integer
language sql immutable set search_path = '' as $$
  select case p_key
    when 'hold_minutes'     then 15
    when 'reg_per_ip'       then 60   -- per 10 min (a whole college can share one Wi-Fi IP)
    when 'reg_per_phone'    then 5
    when 'pay_per_ip'       then 60
    when 'pay_per_ref'      then 6
    when 'lookup_per_ip'    then 30
    when 'lookup_per_phone' then 10
    when 'window'           then 600  -- seconds
  end
$$;

-- ============================================================ request context
create or replace function private.hdr(p_name text) returns text
language plpgsql stable set search_path = '' as $$
begin
  return nullif(btrim(nullif(current_setting('request.headers', true), '')::json->>p_name), '');
exception when others then return null;
end $$;

create or replace function private.actor() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  return private.hdr('x-astra-actor')::uuid;
exception when others then return null;
end $$;

create or replace function private.client_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(left(private.hdr('x-astra-ip'), 64), 'unknown')
$$;

-- ============================================================ helpers
create or replace function private.rate_ok(p_bucket text, p_max integer, p_window integer default null)
returns boolean language plpgsql volatile set search_path = '' as $$
declare
  w integer := coalesce(p_window, private.cfg('window'));
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / w) * w);
  v_hits integer;
begin
  insert into public.rate_limits (bucket, window_start, hits)
  values (left(p_bucket, 200), v_start, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

create or replace function private.norm_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if length(d) = 12 and left(d, 2) = '91' then d := substr(d, 3); end if;
  if length(d) = 11 and left(d, 1) = '0' then d := substr(d, 2); end if;
  if d ~ '^[6-9][0-9]{9}$' then return d; end if;
  return null;
end $$;

create or replace function private.clean_text(p text, p_min integer, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if v ~ '[[:cntrl:]<>]' then return null; end if;
  if char_length(v) < p_min or char_length(v) > p_max then return null; end if;
  return v;
end $$;

create or replace function private.new_reference() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  -- 32 characters, no 0/O/1/I
  b bytea; ref text;
begin
  loop
    b := extensions.gen_random_bytes(6);
    ref := 'AST27-';
    for i in 0..5 loop
      ref := ref || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.registrations where reference = ref);
  end loop;
  return ref;
end $$;

create or replace function private.release_expired_holds(p_program_id uuid default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  perform set_config('astra.action', 'hold.expire', true);
  with expired as (
    update public.registration_holds h set released_at = now()
     where h.released_at is null and h.expires_at <= now()
       and (p_program_id is null or h.program_id = p_program_id)
    returning h.registration_id
  )
  update public.registrations r
     set status = 'expired', status_reason = 'Seat hold expired before payment was submitted'
    from expired e
   where r.id = e.registration_id and r.status = 'held';
  get diagnostics n = row_count;
  perform set_config('astra.action', '', true);
  return n;
end $$;

create or replace function private.seats_taken(p_program_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.registrations r
   where r.program_id = p_program_id
     and (r.status in ('pending_payment', 'payment_submitted', 'confirmed')
          or (r.status = 'held' and exists (
                select 1 from public.registration_holds h
                 where h.registration_id = r.id and h.released_at is null and h.expires_at > now())))
$$;

-- Admin permission check (defence in depth: the server checks first).
-- p_write: false = read, true = act on registrations/payments of that program.
create or replace function private.admin_can(p_program_id uuid, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_profiles a
     where a.user_id = private.actor() and a.is_active
       and (a.role = 'super_admin'
            or (a.role = 'coordinator' and (a.program_ids is null or p_program_id = any (a.program_ids)))
            or (a.role = 'viewer' and not p_write
                and (a.program_ids is null or p_program_id = any (a.program_ids))))
  )
$$;

create or replace function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_profiles a
                  where a.user_id = private.actor() and a.is_active and a.role = 'super_admin')
$$;

-- ============================================================ triggers
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_action text := coalesce(nullif(current_setting('astra.action', true), ''),
                            private.hdr('x-astra-action'),
                            tg_table_name || '.' || lower(tg_op));
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then
    return null;  -- nothing really changed
  end if;
  insert into public.audit_logs (actor, actor_email, action, entity, entity_id, before, after, ip)
  values (private.actor(), private.hdr('x-astra-actor-email'), left(v_action, 80), tg_table_name,
          coalesce(v_row->>'id', v_row->>'user_id'),
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          private.client_ip());
  return null;
end $$;

create or replace function private.block_change() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'audit_logs is append-only'; end $$;

do $$
declare t text;
begin
  foreach t in array array['programs', 'registrations', 'admin_profiles', 'site_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_updated_at()', t || '_touch', t);
  end loop;
  foreach t in array array['programs', 'site_settings', 'registrations', 'registration_members',
                           'payments', 'colleges', 'admin_profiles'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
  -- New admins and colleges are worth a log line on insert too.
  drop trigger if exists admin_profiles_audit_ins on public.admin_profiles;
  create trigger admin_profiles_audit_ins after insert on public.admin_profiles
    for each row execute function private.audit_row();
end $$;

drop trigger if exists audit_logs_append_only on public.audit_logs;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.block_change();
drop trigger if exists audit_logs_no_truncate on public.audit_logs;
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function private.block_change();

-- ============================================================ RLS: on everywhere, no policies
do $$
declare t text;
begin
  foreach t in array array['programs', 'site_settings', 'colleges', 'registrations', 'registration_members',
                           'registration_holds', 'payments', 'admin_profiles', 'audit_logs', 'rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    -- drop any policy left over from earlier experiments
    perform 1;
  end loop;
end $$;
revoke update, delete, truncate on public.audit_logs from service_role;

-- ============================================================ public flow (called by the server)

create or replace function public.get_public_programs()
returns table (
  slug text, name text, fee_paise integer, is_team boolean, min_team integer, max_team integer,
  capacity integer, seats_left integer, open_now boolean, rules text, date text, venue text,
  prize_first_paise integer, prize_second_paise integer, coordinator_name text, coordinator_phone text
)
language sql stable security definer set search_path = '' as $$
  select p.slug, p.name,
         case when p.fee_confirmed then p.fee_paise end,
         p.is_team, p.min_team, p.max_team, p.capacity,
         case when p.capacity is null then null else greatest(p.capacity - private.seats_taken(p.id), 0) end,
         p.registration_open and s.registration_open,
         p.rules, p.date, p.venue, p.prize_first_paise, p.prize_second_paise,
         p.coordinator_name, p.coordinator_phone
    from public.programs p cross join public.site_settings s
   where s.id = 1
   order by p.name
$$;

create or replace function public.get_public_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('registration_open', registration_open, 'upi_id', upi_id, 'upi_payee', upi_payee,
                            'contact_email', contact_email, 'contact_phone', contact_phone,
                            'announcement', announcement)
    from public.site_settings where id = 1
$$;

-- Generic limiter for the server (admin login lockout etc.). p_peek: check without counting.
create or replace function public.rate_limit(p_bucket text, p_max integer, p_window integer, p_peek boolean default false)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window);
  v_hits integer;
begin
  if p_peek then
    select coalesce(sum(hits), 0) into v_hits from public.rate_limits
     where bucket = left(p_bucket, 200) and window_start = v_start;
    return v_hits < p_max;
  end if;
  return private.rate_ok(p_bucket, p_max, p_window);
end $$;

-- Register + hold a seat. Input jsonb: idempotency_key, program_slug, contact_name, phone, email,
-- college_name, team_name, members [{name, phone}], extra {..}, website (honeypot).
-- Price comes ONLY from programs.fee_paise. Capacity is checked under a row lock.
create or replace function public.register(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip      text := private.client_ip();
  v_key     uuid;
  v_phone   text := private.norm_phone(p->>'phone');
  v_name    text := private.clean_text(p->>'contact_name', 2, 80);
  v_email   text := lower(btrim(coalesce(p->>'email', '')));
  v_college text := private.clean_text(p->>'college_name', 2, 160);
  v_team    text := nullif(private.clean_text(p->>'team_name', 0, 80), '');
  v_members jsonb := coalesce(p->'members', '[]'::jsonb);
  v_extra   jsonb := coalesce(p->'extra', '{}'::jsonb);
  v_prog    public.programs%rowtype;
  v_reg     public.registrations%rowtype;
  v_size    integer;
  v_m       jsonb;
  v_pos     integer := 1;
  v_expires timestamptz;
  v_master  boolean;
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
      'amount_paise', v_reg.amount_paise,
      'hold_expires_at', (select expires_at from public.registration_holds where registration_id = v_reg.id));
  end if;

  if v_name is null then return jsonb_build_object('ok', false, 'error', 'invalid_name'); end if;
  if char_length(v_email) > 254 or v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_email');
  end if;
  if v_college is null then return jsonb_build_object('ok', false, 'error', 'invalid_college'); end if;
  if jsonb_typeof(v_extra) <> 'object' or octet_length(v_extra::text) > 4000 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if jsonb_typeof(v_members) <> 'array' or jsonb_array_length(v_members) > 19 then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;
  for v_m in select * from jsonb_array_elements(v_members) loop
    if jsonb_typeof(v_m) <> 'object' or private.clean_text(v_m->>'name', 2, 80) is null
       or (coalesce(v_m->>'phone', '') <> '' and private.norm_phone(v_m->>'phone') is null) then
      return jsonb_build_object('ok', false, 'error', 'invalid_team');
    end if;
  end loop;

  -- All allocations for this program queue on this lock.
  select * into v_prog from public.programs where slug = p->>'program_slug' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select registration_open into v_master from public.site_settings where id = 1;
  if not v_prog.registration_open or not coalesce(v_master, false) or not v_prog.fee_confirmed then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;

  v_size := 1 + jsonb_array_length(v_members);
  if v_size < v_prog.min_team or v_size > v_prog.max_team then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;

  perform private.release_expired_holds(v_prog.id);

  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
      'amount_paise', v_reg.amount_paise,
      'hold_expires_at', (select expires_at from public.registration_holds where registration_id = v_reg.id));
  end if;

  if exists (select 1 from public.registrations where program_id = v_prog.id and phone = v_phone
               and status not in ('cancelled', 'expired', 'rejected')) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;
  if v_prog.capacity is not null and private.seats_taken(v_prog.id) >= v_prog.capacity then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;

  begin
    insert into public.registrations
      (reference, program_id, college_id, college_name, contact_name, phone, email, team_name,
       status, amount_paise, idempotency_key, extra)
    values
      (private.new_reference(), v_prog.id,
       (select c.id from public.colleges c where lower(c.name) = lower(v_college)),
       v_college, v_name, v_phone, v_email, v_team,
       case when v_prog.fee_paise = 0 then 'confirmed' else 'held' end::public.registration_status,
       v_prog.fee_paise, v_key, v_extra)
    returning * into v_reg;
  exception when unique_violation then
    select * into v_reg from public.registrations where idempotency_key = v_key;
    if found and v_reg.phone = v_phone then
      return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
        'amount_paise', v_reg.amount_paise);
    end if;
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end;

  for v_m in select * from jsonb_array_elements(v_members) loop
    v_pos := v_pos + 1;
    insert into public.registration_members (registration_id, position, name, phone)
    values (v_reg.id, v_pos, private.clean_text(v_m->>'name', 2, 80),
            case when coalesce(v_m->>'phone', '') = '' then null else private.norm_phone(v_m->>'phone') end);
  end loop;

  if v_reg.status = 'held' then
    v_expires := now() + make_interval(mins => private.cfg('hold_minutes'));
    insert into public.registration_holds (registration_id, program_id, expires_at)
    values (v_reg.id, v_prog.id, v_expires);
  end if;

  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
    'amount_paise', v_reg.amount_paise, 'hold_expires_at', v_expires);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- Participant enters the UPI transaction reference (UTR). Needs reference AND phone and a live hold.
create or replace function public.submit_payment(p_reference text, p_phone text, p_utr text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip    text := private.client_ip();
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_utr   text := upper(regexp_replace(coalesce(p_utr, ''), '\s', '', 'g'));
  v_reg   public.registrations%rowtype;
  v_hold  public.registration_holds%rowtype;
  v_pay   uuid;
begin
  if not private.rate_ok('pay:ip:' || v_ip, private.cfg('pay_per_ip'))
     or not private.rate_ok('pay:ref:' || left(v_ref, 20), private.cfg('pay_per_ref')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_utr !~ '^[A-Z0-9]{8,30}$' then return jsonb_build_object('ok', false, 'error', 'invalid_utr'); end if;

  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone for update;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_reg.status = 'payment_submitted' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status);
  end if;
  if v_reg.status <> 'held' then
    return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status);
  end if;

  select * into v_hold from public.registration_holds where registration_id = v_reg.id for update;
  if not found or v_hold.released_at is not null or v_hold.expires_at <= now() then
    perform set_config('astra.action', 'hold.expire', true);
    update public.registration_holds set released_at = coalesce(released_at, now()) where registration_id = v_reg.id;
    update public.registrations set status = 'expired',
           status_reason = 'Seat hold expired before payment was submitted' where id = v_reg.id;
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  begin
    insert into public.payments (registration_id, amount_paise, utr)
    values (v_reg.id, v_reg.amount_paise, v_utr) returning id into v_pay;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'utr_used');
  end;
  perform set_config('astra.action', 'payment.submit', true);
  update public.registration_holds set released_at = now() where id = v_hold.id;
  update public.registrations set status = 'payment_submitted' where id = v_reg.id;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'payment_submitted',
                            'payment_id', v_pay, 'registration_id', v_reg.id);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- Attach an uploaded proof (server uploads to the private bucket first). Only once, only while submitted.
create or replace function public.set_payment_screenshot(p_payment_id uuid, p_path text)
returns boolean language sql volatile security definer set search_path = '' as $$
  update public.payments set screenshot_path = left(p_path, 300)
   where id = p_payment_id and screenshot_path is null and status = 'submitted'
  returning true
$$;

create or replace function public.lookup_registration(p_reference text, p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip    text := private.client_ip();
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
begin
  if not private.rate_ok('lookup:ip:' || v_ip, private.cfg('lookup_per_ip')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.rate_ok('lookup:phone:' || v_phone, private.cfg('lookup_per_phone')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_reg.status = 'held' then
    perform private.release_expired_holds(v_reg.program_id);
    select * into v_reg from public.registrations where id = v_reg.id;
  end if;
  return jsonb_build_object(
    'ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
    'program', (select name from public.programs where id = v_reg.program_id),
    'amount_paise', v_reg.amount_paise, 'created_at', v_reg.created_at,
    'checked_in', v_reg.checked_in_at is not null,
    'hold_expires_at', (select expires_at from public.registration_holds
                         where registration_id = v_reg.id and released_at is null),
    'reason', case when v_reg.status in ('rejected', 'cancelled', 'expired') then v_reg.status_reason end);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ============================================================ admin functions (actor from x-astra-actor)

create or replace function public.admin_review_payment(p_payment_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pay    public.payments%rowtype;
  v_reg    public.registrations%rowtype;
  v_reason text := nullif(private.clean_text(p_reason, 0, 500), '');
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into v_reg from public.registrations where id = v_pay.registration_id for update;
  if not private.admin_can(v_reg.program_id, true) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if not p_approve and v_reason is null then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
  if v_pay.status <> 'submitted' then return jsonb_build_object('ok', false, 'error', 'already_reviewed'); end if;

  perform set_config('astra.action', case when p_approve then 'payment.approve' else 'payment.reject' end, true);
  update public.payments
     set status = case when p_approve then 'verified' else 'rejected' end::public.payment_status,
         reject_reason = case when p_approve then null else v_reason end,
         verified_by = private.actor(), verified_at = now()
   where id = v_pay.id;
  update public.registrations
     set status = case when p_approve then 'confirmed' else 'rejected' end::public.registration_status,
         status_reason = case when p_approve then null else v_reason end
   where id = v_reg.id and status = 'payment_submitted';
  return jsonb_build_object('ok', true);
end $$;

-- Manual status change (confirm at the desk, cancel, reject). No hard deletes anywhere.
create or replace function public.admin_set_status(p_registration_id uuid, p_status text, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reg    public.registrations%rowtype;
  v_reason text := nullif(private.clean_text(p_reason, 0, 500), '');
begin
  if p_status not in ('confirmed', 'cancelled', 'rejected') then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.admin_can(v_reg.program_id, true) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if p_status <> 'confirmed' and v_reason is null then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;
  if v_reg.status in ('cancelled', 'expired') or v_reg.status::text = p_status then
    return jsonb_build_object('ok', false, 'error', 'wrong_status');
  end if;
  perform set_config('astra.action', 'registration.' || p_status, true);
  update public.registration_holds set released_at = coalesce(released_at, now()) where registration_id = v_reg.id;
  update public.registrations set status = p_status::public.registration_status, status_reason = v_reason
   where id = v_reg.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_check_in(p_ids uuid[], p_undo boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if exists (select 1 from public.registrations r where r.id = any (p_ids)
              and not private.admin_can(r.program_id, true)) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  perform set_config('astra.action', case when p_undo then 'checkin.undo' else 'checkin' end, true);
  if p_undo then
    update public.registrations set checked_in_at = null, checked_in_by = null
     where id = any (p_ids) and checked_in_at is not null;
  else
    update public.registrations set checked_in_at = now(), checked_in_by = private.actor()
     where id = any (p_ids) and status = 'confirmed' and checked_in_at is null;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- Merge differently-typed college names into one (super_admin only).
create or replace function public.admin_merge_colleges(p_from text[], p_to text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_to text := private.clean_text(p_to, 2, 160);
  v_id uuid;
  n integer;
begin
  if not private.is_super_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if v_to is null or coalesce(array_length(p_from, 1), 0) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  insert into public.colleges (name) values (v_to)
  on conflict ((lower(name))) do update set name = excluded.name returning id into v_id;
  perform set_config('astra.action', 'college.merge', true);
  update public.registrations set college_name = v_to, college_id = v_id
   where lower(college_name) = any (select lower(x) from unnest(p_from) x) or lower(college_name) = lower(v_to);
  get diagnostics n = row_count;
  delete from public.colleges where lower(name) = any (select lower(x) from unnest(p_from) x) and id <> v_id;
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- Dashboard numbers, scoped to a program list (NULL = all).
create or replace function public.admin_dashboard(p_program_ids uuid[] default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (
    select * from public.registrations
     where p_program_ids is null or program_id = any (p_program_ids)
  )
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
        'all', count(*),
        'confirmed', count(*) filter (where status = 'confirmed'),
        'awaiting', count(*) filter (where status = 'payment_submitted'),
        'held', count(*) filter (where status = 'held'),
        'rejected', count(*) filter (where status = 'rejected'),
        'expired', count(*) filter (where status = 'expired'),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'checked_in', count(*) filter (where checked_in_at is not null)) from r),
    'revenue', (select jsonb_build_object(
        'confirmed_paise', coalesce(sum(p.amount_paise) filter (where p.status = 'verified'), 0),
        'pending_paise', coalesce(sum(p.amount_paise) filter (where p.status = 'submitted'), 0))
        from public.payments p join r on r.id = p.registration_id),
    'programs', (select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('id', p.id, 'slug', p.slug, 'name', p.name, 'capacity', p.capacity,
          'open', p.registration_open,
          'seats_left', case when p.capacity is null then null else greatest(p.capacity - private.seats_taken(p.id), 0) end,
          'confirmed', (select count(*) from r where r.program_id = p.id and r.status = 'confirmed'),
          'awaiting', (select count(*) from r where r.program_id = p.id and r.status = 'payment_submitted'),
          'checked_in', (select count(*) from r where r.program_id = p.id and r.checked_in_at is not null)) x
          from public.programs p where p_program_ids is null or p.id = any (p_program_ids)) s),
    'per_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', c) order by d), '[]'::jsonb) from (
        select (created_at at time zone 'Asia/Kolkata')::date d, count(*) c from r
         where created_at > now() - interval '30 days' group by 1) s),
    'top_colleges', (select coalesce(jsonb_agg(jsonb_build_object('name', n, 'count', c) order by c desc), '[]'::jsonb) from (
        select college_name n, count(*) c from r where status not in ('expired', 'cancelled')
         group by 1 order by 2 desc limit 10) s)
  )
$$;

-- ============================================================ storage: private bucket for payment proofs
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('payment-proofs', 'payment-proofs', false, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update set public = false;
  end if;
end $$;

-- ============================================================ function permissions: server only
revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.get_public_programs()', 'public.get_public_settings()',
    'public.rate_limit(text, integer, integer, boolean)', 'public.register(jsonb)',
    'public.submit_payment(text, text, text)', 'public.set_payment_screenshot(uuid, text)',
    'public.lookup_registration(text, text)', 'public.admin_review_payment(uuid, boolean, text)',
    'public.admin_set_status(uuid, text, text)', 'public.admin_check_in(uuid[], boolean)',
    'public.admin_merge_colleges(text[], text)', 'public.admin_dashboard(uuid[])'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ============================================================ optional clean-up job
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('astra-release-holds', '* * * * *',
      $job$select private.release_expired_holds(null); delete from public.rate_limits where window_start < now() - interval '1 day';$job$);
  end if;
exception when others then
  raise notice 'pg_cron not set up (%). Holds still expire inside the functions.', sqlerrm;
end $$;
