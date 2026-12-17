-- ASTRA 2027: online gateways are gone; payment is the college UPI QR + a UTR an admin verifies,
-- or cash at the desk (2026-12-14). Re-runnable. Run after 20261213000010_cash_at_desk.sql.
--
-- The student's way (status stays 'pending_payment' until they send the UTR):
--   1. They register (Unpaid). On the pay step they scan the QR with any UPI app and pay the fee.
--   2. They enter the UTR (the bank's transaction id), the UPI id and the name they paid from, and
--      optionally a screenshot  -> submit_upi_payment  -> status 'payment_submitted' (Awaiting verification).
--   3. An admin checks it against the bank statement in /admin/payments  -> admin_review_payment
--      -> 'confirmed' (Paid) or 'rejected' (with a reason).
-- Seats count PAID registrations only (private.seats_taken), so a submitted payment does not hold a seat;
-- approving one is refused with 'sold_out' when the program is already full (refund it by hand).
--
-- What is removed: the Razorpay / gateway functions (set_gateway_order, get_payable_registration,
-- confirm_gateway_payment). Rows paid through Razorpay before keep their ids and payment_provider
-- 'razorpay', and still show in /admin. Columns and constraints stay as they are.

drop function if exists public.set_gateway_order(text, text, text, integer);
drop function if exists public.get_payable_registration(text, text);
drop function if exists public.confirm_gateway_payment(text, text, text, integer, text);

-- ------------------------------------------------------------ student: send the UTR
-- Needs reference + phone (like the status check). Only for Unpaid (pending_payment) rows; sending
-- the same details again is harmless. The server uploads an optional screenshot afterwards
-- (set_payment_screenshot). A UTR can back one registration only (unique index).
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
  if v_reg.status = 'confirmed' then return jsonb_build_object('ok', false, 'error', 'already_paid'); end if;
  if v_reg.is_test then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
  if v_reg.status = 'payment_submitted' then
    return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', v_reg.status, 'id', v_reg.id);
  end if;
  if v_reg.status <> 'pending_payment' then return jsonb_build_object('ok', false, 'error', 'wrong_status', 'status', v_reg.status); end if;

  perform set_config('astra.action', 'payment.submit', true);
  begin
    update public.registrations
       set status = 'payment_submitted', held_until = null, payment_method = 'upi_qr', payment_provider = 'upi_qr',
           payment_mode = 'upi', utr = v_utr, payer_upi_id = v_upi, payer_name = v_payer, paid_at = now()
     where id = v_reg.id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'utr_used');
  end;
  return jsonb_build_object('ok', true, 'reference', v_reg.reference, 'status', 'payment_submitted', 'id', v_reg.id);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'server');
end $$;

-- ------------------------------------------------------------ admin: approve / reject a submitted UTR
-- Same as before, plus: approving is refused with 'sold_out' when the program has no seat left
-- (seats = paid registrations), so an approval can never oversell a program.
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
  if p_approve and exists (select 1 from public.programs pr where pr.slug = v_reg.program_slug and pr.capacity is not null
                             and private.seats_taken(pr.slug) >= pr.capacity) then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;
  perform set_config('astra.action', case when p_approve then 'payment.approve' else 'payment.reject' end, true);
  update public.registrations
     set status = case when p_approve then 'confirmed' else 'rejected' end,
         reject_reason = case when p_approve then null else v_reason end,
         verified_by = private.actor(), verified_at = now()
   where id = v_reg.id;
  return jsonb_build_object('ok', true);
end $$;
