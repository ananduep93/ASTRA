-- ASTRA 2027: functions and triggers. Re-runnable ("create or replace").
--
-- Only the Next.js server calls these (secret key = service_role); see ..._security.sql.
-- The server says who is acting and from where in request headers that only it can send:
--   x-astra-ip, x-astra-actor (admin user id), x-astra-actor-email, x-astra-action.
-- Public functions return {"ok": false, "error": "<code>"} instead of raising, so rate-limit counts
-- are kept and nothing internal leaks.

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
returns boolean language plpgsql volatile security definer set search_path = '' as $$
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

-- Trim + collapse spaces; NULL if too short / long or has control characters or < >.
create or replace function private.clean_text(p text, p_min integer, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if v ~ '[[:cntrl:]<>]' then return null; end if;
  if char_length(v) < p_min or char_length(v) > p_max then return null; end if;
  return v;
end $$;

create or replace function private.new_reference() returns text
language plpgsql volatile security definer set search_path = '' as $$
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

-- Holds whose time ran out become 'expired' (one program, or all when NULL). Returns how many.
create or replace function private.expire_holds(p_slug text default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  perform set_config('astra.action', 'hold.expire', true);
  update public.registrations
     set status = 'expired', held_until = null, reject_reason = 'Seat hold expired before payment was submitted'
   where status = 'held' and held_until <= now() and (p_slug is null or program_slug = p_slug);
  get diagnostics n = row_count;
  perform set_config('astra.action', '', true);
  return n;
end $$;

-- Seats in use: confirmed + awaiting payment + holds that have not run out.
create or replace function private.seats_taken(p_slug text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.registrations
   where program_slug = p_slug
     and (status in ('pending_payment', 'payment_submitted', 'confirmed')
          or (status = 'held' and held_until > now()))
$$;

-- Admin permission (defence in depth: the server checks first). p_write = act, not just read.
create or replace function private.admin_can(p_slug text, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a
     where a.user_id = private.actor() and a.is_active
       and (a.role = 'super_admin'
            or ((a.role = 'coordinator' or (a.role = 'viewer' and not p_write))
                and (a.program_slugs is null or p_slug = any (a.program_slugs))))
  )
$$;

create or replace function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = private.actor() and a.is_active and a.role = 'super_admin')
$$;

-- ============================================================ triggers
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_action text := coalesce(nullif(current_setting('astra.action', true), ''), private.hdr('x-astra-action'),
                            tg_table_name || '.' || lower(tg_op));
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then
    return null;  -- nothing really changed
  end if;
  insert into public.audit_log (actor, actor_email, action, entity, entity_id, before, after, ip)
  values (private.actor(), private.hdr('x-astra-actor-email'), left(v_action, 80), tg_table_name,
          coalesce(v_row->>'id', v_row->>'slug', v_row->>'user_id'),
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          private.client_ip());
  return null;
end $$;

create or replace function private.block_change() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'audit_log is append-only'; end $$;

do $$
declare t text;
begin
  foreach t in array array['programs', 'registrations', 'admins', 'site_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_updated_at()', t || '_touch', t);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
  drop trigger if exists admins_audit_ins on public.admins;
  create trigger admins_audit_ins after insert on public.admins for each row execute function private.audit_row();
end $$;

drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function private.block_change();
drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.block_change();

-- ============================================================ public flow (server only)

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
         p.rules, p.event_date, p.venue, p.prize_first, p.prize_second, p.coordinator_name, p.coordinator_phone
    from public.programs p cross join public.site_settings s
   where s.id = 1
   order by p.name
$$;

create or replace function public.get_public_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('registration_open', registration_open, 'upi_id', upi_id, 'upi_payee', upi_payee,
                            'contact_email', contact_email, 'contact_phone', contact_phone, 'announcement', announcement)
    from public.site_settings where id = 1
$$;

-- Generic limiter for the server (admin login lockout). p_peek: check without counting.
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

-- Create a registration and hold a seat. Input jsonb:
--   idempotency_key, program_slug, student_name, phone, email, college_name, student_id, course, year,
--   team_name, team_members [{name, phone, student_id}], extra {..}, website (honeypot)
-- Price ONLY from programs.fee_paise. Capacity checked under a row lock on the program.
create or replace function public.create_registration(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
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

  -- Same key = same answer (a retry, a double click).
  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    if v_reg.phone <> v_phone then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until);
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

  -- All allocations for this program queue on this lock.
  select * into v_prog from public.programs where slug = p->>'program_slug' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select registration_open into v_master from public.site_settings where id = 1;
  if not v_prog.registration_open or not coalesce(v_master, false) or not v_prog.fee_confirmed then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  v_size := 1 + jsonb_array_length(v_clean);
  if v_size < v_prog.min_team or v_size > v_prog.max_team then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;

  perform private.expire_holds(v_prog.slug);   -- run-out holds are free capacity

  -- A parallel twin with the same key may have won the lock first.
  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until);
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
       is_team, team_name, team_members, amount_paise, extra)
    values
      (private.new_reference(), v_prog.slug, v_prog.name,
       case when v_prog.fee_paise = 0 then 'confirmed' else 'held' end,
       case when v_prog.fee_paise = 0 then null else now() + make_interval(mins => private.cfg('hold_minutes')) end,
       v_key, v_name, v_phone, v_email, v_college, v_sid, v_course, v_year,
       v_prog.is_team, case when v_prog.is_team then v_team end,
       case when v_prog.is_team then v_clean else '[]'::jsonb end,
       v_prog.fee_paise, v_extra)
    returning * into v_reg;
  exception when unique_violation then
    select * into v_reg from public.registrations where idempotency_key = v_key;
    if found and v_reg.phone = v_phone then
      return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                                'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until);
    end if;
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end;

  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                            'amount_paise', v_reg.amount_paise, 'held_until', v_reg.held_until);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- UPI QR payment: the participant reports UTR, their UPI ID and name (self-reported; admin verifies).
-- Needs reference AND phone and a live hold. Amount is never taken from the request.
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
  if v_reg.status <> 'held' then
    return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status);
  end if;
  if v_reg.held_until is null or v_reg.held_until <= now() then
    perform set_config('astra.action', 'hold.expire', true);
    update public.registrations set status = 'expired', held_until = null,
           reject_reason = 'Seat hold expired before payment was submitted' where id = v_reg.id;
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  perform set_config('astra.action', 'payment.submit', true);
  begin
    update public.registrations
       set status = 'payment_submitted', held_until = null, payment_method = 'upi_qr', utr = v_utr,
           payer_upi_id = v_upi, payer_name = v_payer, paid_at = now()
     where id = v_reg.id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'utr_used');
  end;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'payment_submitted', 'id', v_reg.id);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- Attach the uploaded proof (the server uploads to the private bucket first). Once, while submitted.
create or replace function public.set_payment_screenshot(p_registration_id uuid, p_path text)
returns boolean language sql volatile security definer set search_path = '' as $$
  update public.registrations set payment_screenshot_path = left(p_path, 300)
   where id = p_registration_id and payment_screenshot_path is null and status = 'payment_submitted'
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
  if v_reg.status = 'held' and v_reg.held_until <= now() then
    perform private.expire_holds(v_reg.program_slug);
    select * into v_reg from public.registrations where id = v_reg.id;
  end if;
  return jsonb_build_object(
    'ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'program', v_reg.program_name,
    'amount_paise', v_reg.amount_paise, 'created_at', v_reg.created_at, 'held_until', v_reg.held_until,
    'checked_in', v_reg.checked_in_at is not null,
    'reason', case when v_reg.status in ('rejected', 'cancelled', 'expired') then v_reg.reject_reason end);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ============================================================ admin functions (actor from x-astra-actor)

create or replace function public.admin_review_payment(p_registration_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reg    public.registrations%rowtype;
  v_reason text := nullif(private.clean_text(p_reason, 0, 500), '');
begin
  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.admin_can(v_reg.program_slug, true) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not p_approve and v_reason is null then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
  if v_reg.status <> 'payment_submitted' then return jsonb_build_object('ok', false, 'error', 'already_reviewed'); end if;
  perform set_config('astra.action', case when p_approve then 'payment.approve' else 'payment.reject' end, true);
  update public.registrations
     set status = case when p_approve then 'confirmed' else 'rejected' end,
         reject_reason = case when p_approve then null else v_reason end,
         verified_by = private.actor(), verified_at = now()
   where id = v_reg.id;
  return jsonb_build_object('ok', true);
end $$;

-- Manual status change: confirm (e.g. paid at the desk), cancel, reject. No hard deletes.
create or replace function public.admin_set_status(p_registration_id uuid, p_status text, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reg    public.registrations%rowtype;
  v_reason text := nullif(private.clean_text(p_reason, 0, 500), '');
begin
  if p_status not in ('confirmed', 'cancelled', 'rejected') then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.admin_can(v_reg.program_slug, true) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_status <> 'confirmed' and v_reason is null then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
  if v_reg.status in ('cancelled', 'expired') or v_reg.status = p_status then
    return jsonb_build_object('ok', false, 'error', 'wrong_status');
  end if;
  perform set_config('astra.action', 'registration.' || p_status, true);
  begin
    update public.registrations
       set status = p_status, held_until = null,
           reject_reason = case when p_status = 'confirmed' then reject_reason else v_reason end,
           verified_by = case when p_status = 'confirmed' then private.actor() else verified_by end,
           verified_at = case when p_status = 'confirmed' then now() else verified_at end
     where id = v_reg.id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_check_in(p_ids uuid[], p_undo boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if exists (select 1 from public.registrations r where r.id = any (p_ids) and not private.admin_can(r.program_slug, true)) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  perform set_config('astra.action', case when p_undo then 'checkin.undo' else 'checkin' end, true);
  if p_undo then
    update public.registrations set checked_in_at = null where id = any (p_ids) and checked_in_at is not null;
  else
    update public.registrations set checked_in_at = now()
     where id = any (p_ids) and status = 'confirmed' and checked_in_at is null;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- Merge differently typed college names into one (super admin; a bulk UPDATE, audited per row).
create or replace function public.admin_merge_colleges(p_from text[], p_to text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_to text := private.clean_text(p_to, 2, 160);
  n integer;
begin
  if not private.is_super_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if v_to is null or coalesce(array_length(p_from, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  perform set_config('astra.action', 'college.merge', true);
  update public.registrations set college_name = v_to
   where lower(college_name) = any (select lower(x) from unnest(p_from) x) and college_name <> v_to;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- Dashboard numbers, scoped to a list of program slugs (NULL = all).
create or replace function public.admin_dashboard(p_slugs text[] default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (select * from public.registrations where p_slugs is null or program_slug = any (p_slugs))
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
