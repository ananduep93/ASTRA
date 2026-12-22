-- ASTRA 2027: an Unpaid registration can only be changed by the person who made it (2026-12-22).
-- Re-runnable. Run after 20261215000012_razorpay_again.sql.
--
-- Before: anyone who knew a student's phone number could send the form for the same program and
-- overwrite that student's Unpaid details, and got their reference code back.
-- Now: the change needs the registration's reference code or the same email; otherwise "duplicate".
-- Everything else in create_registration is as migration 009 had it.
-- Safe in either order with the site: an older site sends no prior_reference (same email still works),
-- and an older database ignores it.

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
  v_prior   text := upper(btrim(coalesce(p->>'prior_reference', '')));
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
    -- Changing a saved registration needs proof that it is yours: its reference code (the site sends
    -- it on Back from the pay step) or the email it was saved with. A phone number alone is not proof.
    if v_prior is distinct from v_reg.reference and v_email is distinct from lower(v_reg.email) then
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

revoke all on function public.create_registration(jsonb) from public, anon, authenticated;
grant execute on function public.create_registration(jsonb) to service_role;
