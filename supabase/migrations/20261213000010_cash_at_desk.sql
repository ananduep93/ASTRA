-- ASTRA 2027: PAY CASH AT THE DESK + QR pass (2026-12-13). Re-runnable.
--
-- Two ways to pay for an Unpaid registration (status 'pending_payment'):
--   * Online: Razorpay, unchanged (migration 009).
--   * Cash:   the student picks "Pay cash at the desk" on the site (choose_cash_payment). The row
--             stays Unpaid, marked payment_method 'cash', and the site shows a QR pass.
--             At the desk an admin scans the QR (/admin/scan), takes the cash and presses
--             "Cash received" (admin_collect_cash): the row becomes Paid (status 'confirmed').
--             The audit log records which admin collected it (actor header), like every change.
-- The student's page asks pass_status every few seconds while the QR is on screen, so it turns
-- into the receipt as soon as the desk saves the payment.

-- ------------------------------------------------------------ constraints: 'cash' is a payment way
alter table public.registrations drop constraint if exists registrations_payment_method_check;
alter table public.registrations add constraint registrations_payment_method_check
  check (payment_method in ('test', 'upi_qr', 'gateway', 'cash'));
alter table public.registrations drop constraint if exists registrations_payment_provider_check;
alter table public.registrations add constraint registrations_payment_provider_check
  check (payment_provider in ('test', 'upi_qr', 'gateway', 'razorpay', 'cash'));

-- ------------------------------------------------------------ student: "I'll pay cash at the desk"
-- Needs reference + phone (like the status check). Only for Unpaid rows. Choosing online later
-- (set_gateway_order) switches it back to 'gateway'.
create or replace function public.choose_cash_payment(p_reference text, p_phone text)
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
  if v_reg.status = 'confirmed' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                              'amount_paise', v_reg.amount_paise, 'already', true);
  end if;
  if v_reg.status <> 'pending_payment' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
  if coalesce(v_reg.payment_method, '') <> 'cash' then
    perform set_config('astra.action', 'payment.choose_cash', true);
    update public.registrations set payment_method = 'cash', payment_provider = 'cash' where id = v_reg.id;
  end if;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
                            'amount_paise', v_reg.amount_paise);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ student: is my pass paid yet?
-- Light read for the QR screen's auto-refresh; its own, looser rate limit (one call every ~8 s). The IP limit is loose because a whole venue can share one Wi-Fi IP;
-- reference + phone are both needed, and each reference has its own limit.
create or replace function public.pass_status(p_reference text, p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ref   text := upper(btrim(coalesce(p_reference, '')));
  v_phone text := private.norm_phone(p_phone);
  v_reg   public.registrations%rowtype;
begin
  if not private.rate_ok('pass:ip:' || private.client_ip(), 5000)
     or not private.rate_ok('pass:ref:' || left(v_ref, 20), 150) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  select * into v_reg from public.registrations where reference = v_ref and phone = v_phone;
  if not found or v_phone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status,
    'payment_method', v_reg.payment_method, 'payment_mode', v_reg.payment_mode,
    'amount_paise', v_reg.amount_paise, 'program', v_reg.program_name,
    'paid_at', v_reg.paid_at, 'checked_in', v_reg.checked_in_at is not null);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ admin: cash received at the desk
-- Permission: an active admin who may WRITE this program (coordinator scope / super admin).
-- Already Paid = nothing to save (returns already: true).
create or replace function public.admin_collect_cash(p_registration_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reg public.registrations%rowtype;
begin
  select * into v_reg from public.registrations where id = p_registration_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.admin_can(v_reg.program_slug, true) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if v_reg.status = 'confirmed' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'already', true);
  end if;
  if v_reg.status <> 'pending_payment' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
  if exists (select 1 from public.programs pr where pr.slug = v_reg.program_slug and pr.capacity is not null
               and private.seats_taken(pr.slug) >= pr.capacity) then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;
  perform set_config('astra.action', 'payment.cash', true);
  update public.registrations
     set status = 'confirmed', held_until = null, payment_method = 'cash', payment_provider = 'cash',
         payment_mode = 'cash', paid_at = now(), reject_reason = null
   where id = v_reg.id;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'confirmed');
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ permissions: server only
do $$
declare f text;
begin
  foreach f in array array[
    'public.choose_cash_payment(text, text)', 'public.pass_status(text, text)',
    'public.admin_collect_cash(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
