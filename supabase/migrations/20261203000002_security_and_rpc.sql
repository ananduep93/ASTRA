-- ASTRA 2027: Row Level Security, grants, and the only functions the public may call.
-- Re-runnable: functions use "create or replace", policies are dropped then re-created.
--
-- Public (anon) can:   read programs + colleges, call get_programs / register /
--                      submit_payment / lookup_registration.
-- Public can NOT:      read or change registrations, members, payments, holds,
--                      admin tables, audit logs or rate limits.
-- Admins (rows in admin_profiles, signed in) can read everything and review payments.
--
-- Every public function returns {"ok": false, "error": "<code>"} instead of raising,
-- so rate-limit counters are kept (an exception would roll them back) and no
-- internal detail or stack trace leaks to the browser.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ============================================================ settings
-- Hold length and rate limits in one place.
create or replace function private.cfg(p_key text) returns integer
language sql immutable set search_path = '' as $$
  select case p_key
    when 'hold_minutes'        then 15
    when 'reg_per_ip'          then 60   -- per 10 min; generous because college Wi-Fi shares one IP
    when 'reg_per_phone'       then 5    -- per 10 min
    when 'pay_per_ip'          then 60
    when 'pay_per_ref'         then 6
    when 'lookup_per_ip'       then 30
    when 'lookup_per_phone'    then 10
    when 'window_seconds'      then 600
  end
$$;

-- ============================================================ helpers (private)
create or replace function private.client_ip() returns text
language plpgsql stable set search_path = '' as $$
declare h json; v text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then h := null;
  end;
  v := coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(h->>'x-forwarded-for', ',', 1));
  v := nullif(btrim(v), '');
  return coalesce(left(v, 64), 'unknown');
end $$;

-- Fixed-window counter. Returns true while under the limit.
create or replace function private.rate_ok(p_bucket text, p_max integer) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  w integer := private.cfg('window_seconds');
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / w) * w);
  v_hits integer;
begin
  insert into public.rate_limits (bucket, window_start, hits)
  values (left(p_bucket, 200), v_start, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- Indian mobile: keep digits, drop +91 / 0 prefix, must be 10 digits starting 6-9.
create or replace function private.norm_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if length(d) = 12 and left(d, 2) = '91' then d := substr(d, 3); end if;
  if length(d) = 11 and left(d, 1) = '0' then d := substr(d, 2); end if;
  if d ~ '^[6-9][0-9]{9}$' then return d; end if;
  return null;
end $$;

-- Trim + collapse spaces; NULL if empty, too short/long, or has control characters.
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
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  -- 32 chars, no 0/O/1/I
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

-- Expire holds whose time ran out (for one program, or all when NULL).
create or replace function private.release_expired_holds(p_program_id uuid default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  with expired as (
    update public.registration_holds h
       set released_at = now()
     where h.released_at is null
       and h.expires_at <= now()
       and (p_program_id is null or h.program_id = p_program_id)
    returning h.registration_id
  )
  update public.registrations r
     set status = 'expired', status_reason = 'Seat hold expired before payment was submitted'
    from expired e
   where r.id = e.registration_id and r.status = 'held';
  get diagnostics n = row_count;
  return n;
end $$;

-- Seats in use: live holds + anything past the hold stage that is not dead.
create or replace function private.seats_taken(p_program_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
    from public.registrations r
   where r.program_id = p_program_id
     and (
       r.status in ('pending_payment', 'payment_submitted', 'confirmed')
       or (r.status = 'held' and exists (
             select 1 from public.registration_holds h
              where h.registration_id = r.id and h.released_at is null and h.expires_at > now()))
     )
$$;

-- ============================================================ admin check (used by policies)
create or replace function public.is_admin(p_role text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_profiles a
     where a.user_id = (select auth.uid())
       and (p_role is null or a.role = p_role)
  )
$$;

-- ============================================================ triggers
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists programs_touch on public.programs;
create trigger programs_touch before update on public.programs
  for each row execute function private.touch_updated_at();
drop trigger if exists registrations_touch on public.registrations;
create trigger registrations_touch before update on public.registrations
  for each row execute function private.touch_updated_at();

-- Every change to registrations / payments / programs is written to audit_logs.
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, table_name, row_id, old_data, new_data)
  values (
    (select auth.uid()),
    lower(tg_op),
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return null;
end $$;

drop trigger if exists registrations_audit on public.registrations;
create trigger registrations_audit after update or delete on public.registrations
  for each row execute function private.audit_row();
drop trigger if exists payments_audit on public.payments;
create trigger payments_audit after update or delete on public.payments
  for each row execute function private.audit_row();
drop trigger if exists programs_audit on public.programs;
create trigger programs_audit after insert or update or delete on public.programs
  for each row execute function private.audit_row();

-- audit_logs is append-only, even for admins.
create or replace function private.block_change() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'audit_logs is append-only'; end $$;

drop trigger if exists audit_logs_append_only on public.audit_logs;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.block_change();

-- ============================================================ RLS + grants
alter table public.programs             enable row level security;
alter table public.colleges             enable row level security;
alter table public.registrations        enable row level security;
alter table public.registration_members enable row level security;
alter table public.registration_holds   enable row level security;
alter table public.payments             enable row level security;
alter table public.admin_profiles       enable row level security;
alter table public.audit_logs           enable row level security;
alter table public.rate_limits          enable row level security;

-- Start from nothing, then grant only what is needed.
revoke all on public.programs, public.colleges, public.registrations, public.registration_members,
              public.registration_holds, public.payments, public.admin_profiles, public.audit_logs,
              public.rate_limits
  from anon, authenticated;

grant select on public.programs, public.colleges to anon, authenticated;
grant select on public.registrations, public.registration_members, public.registration_holds,
                public.payments, public.admin_profiles, public.audit_logs to authenticated;
grant update (status, status_reason) on public.registrations to authenticated;
grant update (status, reason, verified_by, verified_at) on public.payments to authenticated;

-- programs / colleges: public read
drop policy if exists programs_public_read on public.programs;
create policy programs_public_read on public.programs for select to anon, authenticated using (true);
drop policy if exists colleges_public_read on public.colleges;
create policy colleges_public_read on public.colleges for select to anon, authenticated using (true);

-- registrations: admins only
drop policy if exists registrations_admin_read on public.registrations;
create policy registrations_admin_read on public.registrations for select to authenticated
  using ((select public.is_admin()));
drop policy if exists registrations_admin_update on public.registrations;
create policy registrations_admin_update on public.registrations for update to authenticated
  using ((select public.is_admin('admin'))) with check ((select public.is_admin('admin')));

drop policy if exists members_admin_read on public.registration_members;
create policy members_admin_read on public.registration_members for select to authenticated
  using ((select public.is_admin()));

drop policy if exists holds_admin_read on public.registration_holds;
create policy holds_admin_read on public.registration_holds for select to authenticated
  using ((select public.is_admin()));

drop policy if exists payments_admin_read on public.payments;
create policy payments_admin_read on public.payments for select to authenticated
  using ((select public.is_admin()));
drop policy if exists payments_admin_update on public.payments;
create policy payments_admin_update on public.payments for update to authenticated
  using ((select public.is_admin('admin'))) with check ((select public.is_admin('admin')));

drop policy if exists admin_profiles_self_read on public.admin_profiles;
create policy admin_profiles_self_read on public.admin_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs for select to authenticated
  using ((select public.is_admin()));
-- rate_limits: RLS on, no policy = nobody but the functions.

-- ============================================================ public functions

-- Programs with live seats left. seats_left NULL = unlimited.
create or replace function public.get_programs()
returns table (
  slug text, name text, squad text, fee_paise integer, is_team boolean,
  min_team integer, max_team integer, capacity integer, seats_left integer,
  registration_open boolean, rules text, prize_first_paise integer,
  prize_second_paise integer, needs_confirmation boolean
)
language sql stable security definer set search_path = '' as $$
  select p.slug, p.name, p.squad, p.fee_paise, p.is_team, p.min_team, p.max_team, p.capacity,
         case when p.capacity is null then null
              else greatest(p.capacity - private.seats_taken(p.id), 0) end,
         p.registration_open, p.rules, p.prize_first_paise, p.prize_second_paise, p.needs_confirmation
    from public.programs p
   order by p.name
$$;

-- Create a registration and hold a seat for hold_minutes.
-- Input (jsonb): idempotency_key, program_slug, contact_name, contact_phone, contact_email,
--                college_name, team_name, members [{name, phone}], website (honeypot, must be empty)
create or replace function public.register(p jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip      text := private.client_ip();
  v_key     uuid;
  v_phone   text := private.norm_phone(p->>'contact_phone');
  v_name    text := private.clean_text(p->>'contact_name', 2, 80);
  v_email   text := lower(btrim(coalesce(p->>'contact_email', '')));
  v_college text := private.clean_text(p->>'college_name', 2, 160);
  v_team    text := nullif(private.clean_text(p->>'team_name', 0, 80), '');
  v_members jsonb := coalesce(p->'members', '[]'::jsonb);
  v_prog    public.programs%rowtype;
  v_reg     public.registrations%rowtype;
  v_size    integer;
  v_m       jsonb;
  v_mname   text;
  v_mphone  text;
  v_pos     integer := 0;
  v_expires timestamptz;
begin
  -- 1. cheap checks first
  if coalesce(p->>'website', '') <> '' then
    return jsonb_build_object('ok', false, 'error', 'invalid');      -- honeypot filled = bot
  end if;
  if not private.rate_ok('reg:ip:' || v_ip, private.cfg('reg_per_ip')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_phone is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_phone');
  end if;
  if not private.rate_ok('reg:phone:' || v_phone, private.cfg('reg_per_phone')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if coalesce(p->>'idempotency_key', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  v_key := (p->>'idempotency_key')::uuid;

  -- 2. same idempotency key = same answer
  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    if v_reg.contact_phone <> v_phone then
      return jsonb_build_object('ok', false, 'error', 'invalid');
    end if;
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
      'amount_paise', v_reg.amount_paise,
      'hold_expires_at', (select expires_at from public.registration_holds where registration_id = v_reg.id));
  end if;

  -- 3. validate fields
  if v_name is null then return jsonb_build_object('ok', false, 'error', 'invalid_name'); end if;
  if char_length(v_email) > 254 or v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_email');
  end if;
  if v_college is null then return jsonb_build_object('ok', false, 'error', 'invalid_college'); end if;
  if jsonb_typeof(v_members) <> 'array' or jsonb_array_length(v_members) > 20 then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;
  for v_m in select * from jsonb_array_elements(v_members) loop
    if jsonb_typeof(v_m) <> 'object'
       or private.clean_text(v_m->>'name', 2, 80) is null
       or (coalesce(v_m->>'phone', '') <> '' and private.norm_phone(v_m->>'phone') is null) then
      return jsonb_build_object('ok', false, 'error', 'invalid_team');
    end if;
  end loop;

  -- 4. lock the program row: all allocations for this program queue here
  select * into v_prog from public.programs where slug = p->>'program_slug' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not v_prog.registration_open or v_prog.fee_paise is null then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;

  -- team size = contact person + listed members
  v_size := 1 + jsonb_array_length(v_members);
  if v_size < v_prog.min_team or v_size > v_prog.max_team then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;

  -- 5. free expired seats, then re-check key (a parallel twin may have won the lock first)
  perform private.release_expired_holds(v_prog.id);

  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
      'amount_paise', v_reg.amount_paise,
      'hold_expires_at', (select expires_at from public.registration_holds where registration_id = v_reg.id));
  end if;

  if exists (select 1 from public.registrations
              where program_id = v_prog.id and contact_phone = v_phone
                and status not in ('cancelled', 'expired', 'rejected')) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;

  if v_prog.capacity is not null and private.seats_taken(v_prog.id) >= v_prog.capacity then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;

  -- 6. write
  begin
    insert into public.registrations
      (reference, program_id, college_id, college_name, contact_name, contact_phone, contact_email,
       team_name, status, amount_paise, idempotency_key)
    values
      (private.new_reference(), v_prog.id,
       (select c.id from public.colleges c where lower(c.name) = lower(v_college)),
       v_college, v_name, v_phone, v_email, v_team,
       case when v_prog.fee_paise = 0 then 'confirmed' else 'held' end::public.registration_status,
       v_prog.fee_paise, v_key)
    returning * into v_reg;
  exception when unique_violation then
    -- lost a race on idempotency key (different program) or phone; answer like a retry would
    select * into v_reg from public.registrations where idempotency_key = v_key;
    if found and v_reg.contact_phone = v_phone then
      return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
        'amount_paise', v_reg.amount_paise);
    end if;
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end;

  for v_m in select * from jsonb_array_elements(v_members) loop
    v_pos := v_pos + 1;
    v_mname := private.clean_text(v_m->>'name', 2, 80);
    v_mphone := case when coalesce(v_m->>'phone', '') = '' then null else private.norm_phone(v_m->>'phone') end;
    insert into public.registration_members (registration_id, position, name, phone)
    values (v_reg.id, v_pos, v_mname, v_mphone);
  end loop;

  if v_reg.status = 'held' then
    v_expires := now() + make_interval(mins => private.cfg('hold_minutes'));
    insert into public.registration_holds (registration_id, program_id, expires_at)
    values (v_reg.id, v_prog.id, v_expires);
  end if;

  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
    'amount_paise', v_reg.amount_paise, 'hold_expires_at', v_expires);

exception when others then
  -- unexpected failure: everything above is rolled back, nothing internal is returned
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- Participant enters the UPI transaction reference (UTR) for their registration.
create or replace function public.submit_payment(p_reference text, p_phone text, p_utr text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip    text := private.client_ip();
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_utr   text := upper(regexp_replace(coalesce(p_utr, ''), '\s', '', 'g'));
  v_reg   public.registrations%rowtype;
  v_hold  public.registration_holds%rowtype;
begin
  if not private.rate_ok('pay:ip:' || v_ip, private.cfg('pay_per_ip'))
     or not private.rate_ok('pay:ref:' || left(v_ref, 20), private.cfg('pay_per_ref')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_utr !~ '^[A-Z0-9]{8,30}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_utr');
  end if;

  select * into v_reg from public.registrations
   where reference = v_ref and contact_phone = v_phone for update;
  if not found or v_phone is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_reg.status = 'payment_submitted' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status);
  end if;
  if v_reg.status <> 'held' then
    return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status);
  end if;

  select * into v_hold from public.registration_holds where registration_id = v_reg.id for update;
  if not found or v_hold.released_at is not null or v_hold.expires_at <= now() then
    update public.registration_holds set released_at = coalesce(released_at, now())
     where registration_id = v_reg.id;
    update public.registrations
       set status = 'expired', status_reason = 'Seat hold expired before payment was submitted'
     where id = v_reg.id;
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  begin
    insert into public.payments (registration_id, amount_paise, utr)
    values (v_reg.id, v_reg.amount_paise, v_utr);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'utr_used');
  end;

  update public.registration_holds set released_at = now() where id = v_hold.id;
  update public.registrations set status = 'payment_submitted' where id = v_reg.id;

  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'payment_submitted');
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- Status check: needs reference AND phone. Rate limited per IP and per phone.
create or replace function public.lookup_registration(p_reference text, p_phone text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip    text := private.client_ip();
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
  v_prog  text;
  v_exp   timestamptz;
begin
  if not private.rate_ok('lookup:ip:' || v_ip, private.cfg('lookup_per_ip')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_phone is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not private.rate_ok('lookup:phone:' || v_phone, private.cfg('lookup_per_phone')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  select * into v_reg from public.registrations where reference = v_ref and contact_phone = v_phone;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_reg.status = 'held' then
    perform private.release_expired_holds(v_reg.program_id);
    select * into v_reg from public.registrations where id = v_reg.id;
  end if;

  select name into v_prog from public.programs where id = v_reg.program_id;
  select expires_at into v_exp from public.registration_holds
   where registration_id = v_reg.id and released_at is null;

  return jsonb_build_object(
    'ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'program', v_prog,
    'amount_paise', v_reg.amount_paise, 'created_at', v_reg.created_at,
    'hold_expires_at', v_exp,
    'reason', case when v_reg.status in ('rejected', 'cancelled', 'expired') then v_reg.status_reason end);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ============================================================ admin functions
-- Verify or reject a submitted payment. Writes a named audit entry.
create or replace function public.admin_review_payment(p_payment_id uuid, p_approve boolean, p_reason text default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pay    public.payments%rowtype;
  v_reason text := nullif(private.clean_text(p_reason, 0, 500), '');
begin
  if not public.is_admin('admin') then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if not p_approve and v_reason is null then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_pay.status <> 'submitted' then
    return jsonb_build_object('ok', false, 'error', 'already_reviewed');
  end if;

  update public.payments
     set status = case when p_approve then 'verified' else 'rejected' end::public.payment_status,
         reason = v_reason, verified_by = auth.uid(), verified_at = now()
   where id = v_pay.id;

  update public.registrations
     set status = case when p_approve then 'confirmed' else 'rejected' end::public.registration_status,
         status_reason = v_reason
   where id = v_pay.registration_id;

  insert into public.audit_logs (actor_id, action, table_name, row_id, new_data)
  values (auth.uid(), case when p_approve then 'payment.verify' else 'payment.reject' end,
          'payments', v_pay.id,
          jsonb_build_object('registration_id', v_pay.registration_id, 'utr', v_pay.utr,
                             'amount_paise', v_pay.amount_paise, 'reason', v_reason));

  return jsonb_build_object('ok', true);
end $$;

-- ============================================================ function permissions
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.get_programs() from public;
revoke execute on function public.register(jsonb) from public;
revoke execute on function public.submit_payment(text, text, text) from public;
revoke execute on function public.lookup_registration(text, text) from public;
revoke execute on function public.admin_review_payment(uuid, boolean, text) from public, anon;
revoke execute on function public.is_admin(text) from public, anon;

grant execute on function public.get_programs() to anon, authenticated;
grant execute on function public.register(jsonb) to anon, authenticated;
grant execute on function public.submit_payment(text, text, text) to anon, authenticated;
grant execute on function public.lookup_registration(text, text) to anon, authenticated;
grant execute on function public.admin_review_payment(uuid, boolean, text) to authenticated;
grant execute on function public.is_admin(text) to authenticated;

-- ============================================================ scheduled clean-up (optional)
-- Expired holds are also released inside register / lookup, so correctness never depends on this.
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
