-- ASTRA 2027: the list of colleges behind the searchable College field (2026-12-25). Re-runnable.
-- Run after 20261222000014_resubmit_reference_only.sql.
--
-- ORDER: apply this, import the list (npm run import:colleges), and only THEN deploy the site.
-- The site before this change keeps working: create_registration still accepts its college_name text.
-- Nothing is deleted; existing registrations keep their college_name and get two empty columns.

-- ---------------------------------------------------------------- colleges
-- aishe_code is the identity of a college (NULL = added by hand). Names are NOT unique: 7 names are
-- shared by two colleges in different districts.
create table if not exists public.colleges (
  id           bigint generated always as identity primary key,
  aishe_code   text unique check (aishe_code ~ '^[A-Z]-[0-9]{1,10}$'),
  name         text not null check (char_length(name) between 2 and 160 and name !~ '[[:cntrl:]<>]'),
  district     text check (char_length(district) <= 80),
  university   text check (char_length(university) <= 200),
  college_type text check (char_length(college_type) <= 80),
  aliases      text[] not null default '{}',      -- other spellings / short names; the import never overwrites them
  is_active    boolean not null default true,      -- false = hidden from the form (never delete a used college)
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
drop trigger if exists colleges_touch on public.colleges;
create trigger colleges_touch before update on public.colleges for each row execute function private.touch_updated_at();

-- Public data: anyone may READ active rows, nobody but the server may write.
alter table public.colleges enable row level security;
revoke all on table public.colleges from public, anon, authenticated;
grant select on table public.colleges to anon, authenticated;
grant select, insert, update on table public.colleges to service_role;
drop policy if exists colleges_public_read on public.colleges;
create policy colleges_public_read on public.colleges for select to anon, authenticated using (is_active);

-- ---------------------------------------------------------------- registrations: which college
alter table public.registrations add column if not exists college_id bigint references public.colleges (id) on delete restrict;
alter table public.registrations add column if not exists college_other text;
alter table public.registrations drop constraint if exists registrations_college_other_len;
alter table public.registrations add constraint registrations_college_other_len check (char_length(college_other) between 3 and 120);
-- Never both. Neither = a registration from before this change (college_name only).
alter table public.registrations drop constraint if exists registrations_one_college;
alter table public.registrations add constraint registrations_one_college check (college_id is null or college_other is null);
create index if not exists registrations_college_id_idx on public.registrations (college_id);

-- ---------------------------------------------------------------- register (014 + the college lookup)
create or replace function public.create_registration(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_test    boolean := coalesce(p->>'test', '') = 'true';
  v_ip      text := private.client_ip();
  v_key     uuid;
  v_phone   text := private.norm_phone(p->>'phone');
  v_name    text := private.clean_text(p->>'student_name', 2, 80);
  v_email   text := lower(btrim(coalesce(p->>'email', '')));
  v_college text;    -- the name kept in college_name (a copy: search, sort, old exports)
  v_college_id bigint;
  v_other   text;
  v_raw_id  text := btrim(coalesce(p->>'college_id', ''));
  v_raw_other text := btrim(coalesce(p->>'college_other', ''));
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
  -- College: exactly one of college_id (an active college; its name is read HERE, never taken from
  -- the request) or college_other (typed). Neither = a site from before migration 015 (the other
  -- live link, until it is updated): its college_name text is accepted as before.
  if v_raw_id <> '' and v_raw_other <> '' then return jsonb_build_object('ok', false, 'error', 'invalid_college'); end if;
  if v_raw_id <> '' then
    if v_raw_id !~ '^[1-9][0-9]{0,17}$' then return jsonb_build_object('ok', false, 'error', 'invalid_college'); end if;
    select c.id, c.name into v_college_id, v_college from public.colleges c where c.id = v_raw_id::bigint and c.is_active;
  elsif v_raw_other <> '' then
    v_other := private.clean_text(v_raw_other, 3, 120);
    v_college := v_other;
  else
    v_college := private.clean_text(p->>'college_name', 2, 160);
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
    -- Changing a saved registration needs its reference code: the site sends it on Back from the pay
    -- step, and asks for it otherwise. Phone and email are known to others, so they are not proof.
    if v_prior is distinct from v_reg.reference then
      return jsonb_build_object('ok', false, 'error', 'duplicate');
    end if;
    -- Still unpaid: take the new details (and the current fee), keep the reference.
    perform set_config('astra.action', 'registration.resubmit', true);
    update public.registrations
       set idempotency_key = v_key, status = case when v_prog.fee_paise = 0 then 'confirmed' else 'pending_payment' end,
           held_until = null, student_name = v_name, email = v_email, college_name = v_college,
           college_id = v_college_id, college_other = v_other,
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
       student_name, phone, email, college_name, college_id, college_other, student_id, course, year,
       is_team, team_name, team_members, amount_paise, extra, is_test, paid_at)
    values
      (private.new_reference(), v_prog.slug, v_prog.name,
       case when v_prog.fee_paise = 0 then 'confirmed' else 'pending_payment' end, null,
       v_key, v_name, v_phone, v_email, v_college, v_college_id, v_other, v_sid, v_course, v_year,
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

-- ---------------------------------------------------------------- admin: merge TYPED names only
-- A registration linked to a college in the list is never renamed by a merge.
create or replace function public.admin_merge_colleges(p_from text[], p_to text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_to text := private.clean_text(p_to, 2, 160);
  n integer;
begin
  if not private.is_super_admin() then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if v_to is null or coalesce(array_length(p_from, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  perform set_config('astra.action', 'college.merge', true);
  update public.registrations
     set college_name = v_to,
         college_other = case when college_other is not null and char_length(v_to) between 3 and 120 then v_to end
   where college_id is null
     and lower(coalesce(college_other, college_name)) = any (select lower(x) from unnest(p_from) x)
     and coalesce(college_other, college_name) <> v_to;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'count', n);
end $$;

-- ---------------------------------------------------------------- admin dashboard (009, top colleges by college)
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
    'top_colleges', (select coalesce(jsonb_agg(jsonb_build_object('id', i, 'name', n, 'district', dist, 'count', c) order by c desc, n), '[]'::jsonb) from (
        select r.college_id i, coalesce(co.name, r.college_other, r.college_name) n, co.district dist, count(*) c
          from r left join public.colleges co on co.id = r.college_id
         where r.status not in ('expired', 'cancelled')
         group by 1, 2, 3 order by 4 desc, 2 limit 10) s)
  )
$$;

do $$
declare f text;
begin
  foreach f in array array['public.admin_merge_colleges(text[], text)', 'public.admin_dashboard(text[], boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
