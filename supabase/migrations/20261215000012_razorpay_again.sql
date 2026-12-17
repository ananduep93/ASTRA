-- ASTRA 2027: Razorpay Checkout comes back NEXT TO the UPI QR and cash at the desk (2026-12-17).
-- Re-runnable. Run after 20261214000011_upi_qr.sql.
--
-- Migration 011 dropped the three gateway functions; this restores them exactly as migration 009
-- had them (the columns, unique indexes and constraints were never removed):
--   set_gateway_order        the server stores the Razorpay order id it created (fee from THIS table)
--   get_payable_registration what the server needs to create an order (amount, contact for prefill)
--   confirm_gateway_payment  called ONLY after the server checked Razorpay's signature (checkout
--                            callback or webhook): checks the amount, marks the registration Paid.
-- The site shows "Pay online (Razorpay)" only when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are set.
-- One change from 009: if a Razorpay payment lands on a registration that has meanwhile sent a UPI UTR
-- (status payment_submitted), it is still marked Paid, and admin_notes says to refund the UPI one.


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
         paid_at = now(), reject_reason = null,
         -- They also sent a UPI UTR (opened Razorpay first, then paid the QR too): flag the UPI one.
         admin_notes = case when v_reg.status = 'payment_submitted' then
           left(coalesce(admin_notes || E'\n', '') || 'Paid online by Razorpay ' || p_payment_id || ' AFTER sending UPI UTR '
                || coalesce(v_reg.utr, '?') || ': if that UPI payment also arrived, refund it.', 2000)
           else admin_notes end
   where id = v_reg.id;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'confirmed');
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'invalid');
when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ TEST payment (test mode only)

-- ------------------------------------------------------------ permissions: server only
do $$
declare f text;
begin
  foreach f in array array[
    'public.set_gateway_order(text, text, text, integer)',
    'public.get_payable_registration(text, text)',
    'public.confirm_gateway_payment(text, text, text, integer, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
