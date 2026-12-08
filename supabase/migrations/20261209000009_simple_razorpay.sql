-- ASTRA 2027: SIMPLE registration + Razorpay (2026-12-09). Re-runnable.
--
-- What changes (the user asked for a "normal" registration):
--   * No seat hold, no timer. A new registration is UNPAID (status 'pending_payment');
--     a successful Razorpay payment makes it PAID (status 'confirmed'). Fee 0 => Paid at once.
--   * Submitting the form again for the same phone + program while it is still Unpaid UPDATES that
--     registration (fix a typo, retry the payment) instead of failing as a duplicate.
--     Once it is Paid it cannot be changed from the site (duplicate).
--   * Seats (capacity, when set) count PAID registrations only, so abandoned payments block nobody.
--   * Razorpay: the server creates an order (amount = registrations.amount_paise, from the database)
--     and stores its id here (set_gateway_order). The payment is accepted only by
--     confirm_gateway_payment, called by the server after it checked Razorpay's signature
--     (checkout callback) or the webhook signature. The paid amount must equal amount_paise.
--     Idempotent: the same payment id twice = "already paid".
--   * Old statuses stay valid in the table (held / payment_submitted rows made before this change
--     keep working in /admin), they are simply not created any more.
--   * UPI QR + UTR is no longer used by the site (the function stays for old rows / tests).

-- ------------------------------------------------------------ columns / constraints
alter table public.registrations add column if not exists payment_mode text;   -- e.g. 'upi', 'card' (from Razorpay)
alter table public.registrations drop constraint if exists registrations_payment_mode_check;
alter table public.registrations add constraint registrations_payment_mode_check
  check (payment_mode is null or payment_mode ~ '^[a-z_]{1,30}$');
alter table public.registrations drop constraint if exists registrations_payment_provider_check;
alter table public.registrations add constraint registrations_payment_provider_check
  check (payment_provider in ('test', 'upi_qr', 'gateway', 'razorpay'));
alter table public.registrations drop constraint if exists registrations_provider_ids_format;
alter table public.registrations add constraint registrations_provider_ids_format
  check ((provider_order_id is null or provider_order_id ~ '^order_[A-Za-z0-9]{6,40}$')
     and (provider_payment_id is null or provider_payment_id ~ '^pay_[A-Za-z0-9]{6,40}$'));
-- One Razorpay payment backs one registration; one order belongs to one registration.
create unique index if not exists registrations_provider_payment_uniq
  on public.registrations (provider_payment_id) where provider_payment_id is not null;
create unique index if not exists registrations_provider_order_uniq
  on public.registrations (provider_order_id) where provider_order_id is not null;

-- ------------------------------------------------------------ seats: paid only
create or replace function private.seats_taken(p_slug text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.registrations
   where program_slug = p_slug and status in ('payment_submitted', 'confirmed')
$$;

-- ------------------------------------------------------------ create_registration (simple)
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

  -- The same submission again (double click, network retry): the same registration.
  select * into v_reg from public.registrations where idempotency_key = v_key;
  if found then
    if v_reg.phone <> v_phone then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'is_test', v_reg.is_test);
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
  if (v_prog.min_team is not null and v_size < v_prog.min_team) or (v_prog.max_team is not null and v_size > v_prog.max_team) then
    return jsonb_build_object('ok', false, 'error', 'invalid_team');
  end if;
  v_is_team := coalesce(v_prog.is_team, jsonb_array_length(v_clean) > 0 or v_team is not null);

  -- Old-style holds that ran out (made before this change) free their phone + program.
  perform private.expire_holds(v_prog.slug);

  -- Same phone + program already here?
  select * into v_reg from public.registrations
   where program_slug = v_prog.slug and phone = v_phone
     and status in ('held', 'pending_payment', 'payment_submitted', 'confirmed')
   for update;
  if found then
    if v_reg.status in ('payment_submitted', 'confirmed') or v_reg.is_test <> v_test then
      return jsonb_build_object('ok', false, 'error', 'duplicate');
    end if;
    -- Still unpaid: take the new details (and the current fee), keep the reference.
    perform set_config('astra.action', 'registration.resubmit', true);
    update public.registrations
       set idempotency_key = v_key, status = case when v_prog.fee_paise = 0 then 'confirmed' else 'pending_payment' end,
           held_until = null, student_name = v_name, email = v_email, college_name = v_college,
           student_id = v_sid, course = v_course, year = v_year, is_team = v_is_team,
           team_name = case when v_is_team then v_team end,
           team_members = case when v_is_team then v_clean else '[]'::jsonb end,
           amount_paise = v_prog.fee_paise, extra = v_extra,
           paid_at = case when v_prog.fee_paise = 0 then now() else paid_at end
     where id = v_reg.id
    returning * into v_reg;
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'is_test', v_reg.is_test, 'resubmitted', true);
  end if;

  if v_prog.capacity is not null and private.seats_taken(v_prog.slug) >= v_prog.capacity then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;

  begin
    insert into public.registrations
      (reference, program_slug, program_name, status, held_until, idempotency_key,
       student_name, phone, email, college_name, student_id, course, year,
       is_team, team_name, team_members, amount_paise, extra, is_test, paid_at)
    values
      (private.new_reference(), v_prog.slug, v_prog.name,
       case when v_prog.fee_paise = 0 then 'confirmed' else 'pending_payment' end, null,
       v_key, v_name, v_phone, v_email, v_college, v_sid, v_course, v_year,
       v_is_team, case when v_is_team then v_team end,
       case when v_is_team then v_clean else '[]'::jsonb end,
       v_prog.fee_paise, v_extra, v_test,
       case when v_prog.fee_paise = 0 then now() end)
    returning * into v_reg;
  exception when unique_violation then
    select * into v_reg from public.registrations where idempotency_key = v_key;
    if found and v_reg.phone = v_phone then
      return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                                'amount_paise', v_reg.amount_paise, 'is_test', v_reg.is_test);
    end if;
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end;

  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                            'amount_paise', v_reg.amount_paise, 'is_test', v_reg.is_test);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ Razorpay: remember the order
-- Called by the server right after it created a Razorpay order for this registration.
-- Needs reference + phone (like the status check). Only for Unpaid, non-test rows.
create or replace function public.set_gateway_order(p_reference text, p_phone text, p_order_id text, p_amount integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
begin
  if not private.rate_ok('pay:ip:' || private.client_ip(), private.cfg('pay_per_ip'))
     or not private.rate_ok('pay:ref:' || left(v_ref, 20), private.cfg('pay_per_ref')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if coalesce(p_order_id, '') !~ '^order_[A-Za-z0-9]{6,40}$' then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone for update;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_reg.status = 'confirmed' then return jsonb_build_object('ok', false, 'error', 'already_paid'); end if;
  if v_reg.status <> 'pending_payment' or v_reg.is_test then
    return jsonb_build_object('ok', false, 'error', 'wrong_status');
  end if;
  if p_amount is distinct from v_reg.amount_paise then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  -- A full program takes no more payments (seats = paid registrations).
  if exists (select 1 from public.programs pr where pr.slug = v_reg.program_slug and pr.capacity is not null
               and private.seats_taken(pr.slug) >= pr.capacity) then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;
  perform set_config('astra.action', 'payment.order', true);
  update public.registrations
     set payment_method = 'gateway', payment_provider = 'razorpay', provider_order_id = p_order_id
   where id = v_reg.id;
  return jsonb_build_object('ok', true);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'invalid');
when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- What the server needs to (re)create an order: amount and contact for the checkout prefill.
create or replace function public.get_payable_registration(p_reference text, p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
begin
  if not private.rate_ok('pay:ip:' || private.client_ip(), private.cfg('pay_per_ip')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
    'amount_paise', v_reg.amount_paise, 'program', v_reg.program_name, 'name', v_reg.student_name,
    'email', v_reg.email, 'phone', v_reg.phone, 'is_test', v_reg.is_test);
end $$;

-- ------------------------------------------------------------ Razorpay: accept a payment
-- Called ONLY after the server verified Razorpay's signature (checkout callback or webhook).
-- Finds the registration by the order id (or the receipt = our reference, for an older order of
-- the same registration), checks the amount, then marks it Paid. Repeats are harmless.
create or replace function public.confirm_gateway_payment(p_order_id text, p_receipt text, p_payment_id text,
                                                          p_amount integer, p_mode text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reg  public.registrations%rowtype;
  v_mode text := nullif(lower(regexp_replace(coalesce(p_mode, ''), '[^a-zA-Z_]', '', 'g')), '');
begin
  if coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]{6,40}$' or coalesce(p_order_id, '') !~ '^order_[A-Za-z0-9]{6,40}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  -- Already recorded (webhook + callback both arrive): done.
  select * into v_reg from public.registrations where provider_payment_id = p_payment_id;
  if found then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'already', true);
  end if;
  select * into v_reg from public.registrations where provider_order_id = p_order_id for update;
  if not found then
    select * into v_reg from public.registrations
     where reference = upper(btrim(coalesce(p_receipt, ''))) and payment_provider = 'razorpay' for update;
  end if;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_reg.is_test then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_reg.status = 'confirmed' then
    -- Paid twice (e.g. two tabs): keep the first, note the second for a refund.
    perform set_config('astra.action', 'payment.duplicate', true);
    update public.registrations
       set admin_notes = left(coalesce(admin_notes || E'\n', '') || 'Second Razorpay payment ' || p_payment_id
                              || ' received after this was already paid: refund it in the Razorpay dashboard.', 2000)
     where id = v_reg.id;
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'already', true);
  end if;
  if p_amount is distinct from v_reg.amount_paise then
    perform set_config('astra.action', 'payment.amount_mismatch', true);
    update public.registrations
       set admin_notes = left(coalesce(admin_notes || E'\n', '') || 'Razorpay payment ' || p_payment_id || ' of '
                              || coalesce(p_amount::text, '?') || ' paise does not match the fee ' || v_reg.amount_paise
                              || ' paise: NOT marked paid. Check it in the Razorpay dashboard.', 2000)
     where id = v_reg.id;
    return jsonb_build_object('ok', false, 'error', 'amount_mismatch');
  end if;
  perform set_config('astra.action', 'payment.razorpay', true);
  update public.registrations
     set status = 'confirmed', held_until = null, payment_method = 'gateway', payment_provider = 'razorpay',
         provider_order_id = p_order_id, provider_payment_id = p_payment_id, payment_mode = v_mode,
         paid_at = now(), reject_reason = null
   where id = v_reg.id;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'confirmed');
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'invalid');
when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ TEST payment (test mode only)
-- Success = Paid at once (like a real Razorpay payment); failure = stays Unpaid.
create or replace function public.submit_test_payment(p_reference text, p_phone text, p_success boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
begin
  if not private.rate_ok('pay:ip:' || private.client_ip(), private.cfg('pay_per_ip'))
     or not private.rate_ok('pay:ref:' || left(v_ref, 20), private.cfg('pay_per_ref')) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone for update;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not v_reg.is_test then return jsonb_build_object('ok', false, 'error', 'not_found'); end if; -- never on real rows
  if v_reg.status = 'confirmed' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status);
  end if;
  if v_reg.status not in ('pending_payment', 'held') then
    return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status);
  end if;
  if not p_success then return jsonb_build_object('ok', false, 'error', 'payment_failed'); end if;
  perform set_config('astra.action', 'payment.test', true);
  update public.registrations
     set status = 'confirmed', held_until = null, payment_method = 'test', payment_provider = 'test',
         payment_mode = 'test', paid_at = now()
   where id = v_reg.id;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'confirmed');
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ status check: no hold fields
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
    'program_slug', v_reg.program_slug, 'amount_paise', v_reg.amount_paise, 'created_at', v_reg.created_at,
    'checked_in', v_reg.checked_in_at is not null, 'is_test', v_reg.is_test,
    'reason', case when v_reg.status in ('rejected', 'cancelled', 'expired') then v_reg.reject_reason end);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ admin dashboard: Paid / Unpaid
create or replace function public.admin_dashboard(p_slugs text[] default null, p_include_test boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (select * from public.registrations
              where (p_slugs is null or program_slug = any (p_slugs)) and (p_include_test or not is_test))
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
        'all', count(*),
        'confirmed', count(*) filter (where status = 'confirmed'),
        'unpaid', count(*) filter (where status = 'pending_payment'),
        'awaiting', count(*) filter (where status = 'payment_submitted'),
        'held', count(*) filter (where status = 'held' and held_until > now()),
        'rejected', count(*) filter (where status = 'rejected'),
        'expired', count(*) filter (where status = 'expired' or (status = 'held' and held_until <= now())),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'checked_in', count(*) filter (where checked_in_at is not null)) from r),
    'revenue', (select jsonb_build_object(
        'confirmed_paise', coalesce(sum(amount_paise) filter (where status = 'confirmed'), 0),
        'unpaid_paise', coalesce(sum(amount_paise) filter (where status = 'pending_payment'), 0),
        'pending_paise', coalesce(sum(amount_paise) filter (where status = 'payment_submitted'), 0)) from r),
    'test_rows', (select count(*) from public.registrations t
                   where t.is_test and (p_slugs is null or t.program_slug = any (p_slugs))),
    'programs', (select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
        select jsonb_build_object('slug', p.slug, 'name', p.name, 'capacity', p.capacity, 'open', p.registration_open,
          'seats_left', case when p.capacity is null then null else greatest(p.capacity - private.seats_taken(p.slug), 0) end,
          'confirmed', (select count(*) from r where r.program_slug = p.slug and r.status = 'confirmed'),
          'unpaid', (select count(*) from r where r.program_slug = p.slug and r.status = 'pending_payment'),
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

-- ------------------------------------------------------------ permissions: server only
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_registration(jsonb)', 'public.set_gateway_order(text, text, text, integer)',
    'public.get_payable_registration(text, text)',
    'public.confirm_gateway_payment(text, text, text, integer, text)',
    'public.submit_test_payment(text, text, boolean)', 'public.lookup_registration(text, text)',
    'public.admin_dashboard(text[], boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke all on all functions in schema private from public, anon, authenticated;
