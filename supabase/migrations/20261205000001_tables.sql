-- ASTRA 2027 registration database (simple schema): a few wide tables, easy to read in the
-- Supabase Table Editor and to export. Re-runnable ("if not exists").
-- Money is integer paise (100 paise = 1 rupee), never floats.
-- Nobody but the Next.js server (secret key) can touch these tables: see ..._security.sql.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- programs
-- slug = the `id` in data/programs.js. NULL = not known yet ("TBA" on the site).
create table if not exists public.programs (
  slug               text primary key check (slug ~ '^[a-z0-9-]{1,60}$'),
  name               text not null check (char_length(name) between 1 and 120),
  fee_paise          integer check (fee_paise >= 0),
  fee_confirmed      boolean not null default false,          -- false = draft: shown as TBA, cannot open
  is_team            boolean,
  min_team           integer check (min_team between 1 and 20),
  max_team           integer check (max_team between 1 and 20),
  capacity           integer check (capacity >= 1),           -- NULL = unlimited
  registration_open  boolean not null default false,
  rules              text check (char_length(rules) <= 4000),
  event_date         text check (char_length(event_date) <= 120),
  venue              text check (char_length(venue) <= 160),
  prize_first        integer check (prize_first >= 0),        -- rupees, display only
  prize_second       integer check (prize_second >= 0),       -- rupees, display only
  coordinator_name   text check (char_length(coordinator_name) <= 80),
  coordinator_phone  text check (coordinator_phone ~ '^[6-9][0-9]{9}$'),
  needs_confirmation text,                                    -- open questions for the coordinator
  updated_at         timestamptz not null default now(),
  constraint programs_team_range check (min_team is null or max_team is null or min_team <= max_team),
  -- A program can only open once everything the form needs is confirmed.
  constraint programs_open_needs_facts check (
    not registration_open or (
      fee_paise is not null and fee_confirmed and is_team is not null
      and min_team is not null and max_team is not null
      and (is_team or (min_team = 1 and max_team = 1))
    )
  )
);

-- ---------------------------------------------------------------- site settings (exactly one row)
create table if not exists public.site_settings (
  id                int primary key default 1 check (id = 1),
  registration_open boolean not null default false,   -- MASTER switch
  upi_id            text check (char_length(upi_id) <= 80),
  upi_payee         text check (char_length(upi_payee) <= 80),
  contact_email     text check (char_length(contact_email) <= 254),
  contact_phone     text check (char_length(contact_phone) <= 20),
  announcement      text check (char_length(announcement) <= 280),
  updated_at        timestamptz not null default now()
);
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------- registrations: ONE ROW PER REGISTRATION
create table if not exists public.registrations (
  id                      uuid primary key default gen_random_uuid(),
  reference               text not null unique check (reference ~ '^AST27-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'),
  program_slug            text not null references public.programs (slug) on update cascade on delete restrict,
  program_name            text not null,                       -- copy at registration time (easy exports)
  status                  text not null default 'held' check (status in
                            ('held', 'pending_payment', 'payment_submitted', 'confirmed', 'rejected', 'expired', 'cancelled')),
  held_until              timestamptz,                         -- seat hold end while status = 'held'
  idempotency_key         uuid not null unique,

  student_name            text not null check (char_length(student_name) between 2 and 80),
  phone                   text not null check (phone ~ '^[6-9][0-9]{9}$'),
  email                   text not null check (char_length(email) between 5 and 254),
  college_name            text not null check (char_length(college_name) between 2 and 160),
  student_id              text not null check (char_length(student_id) between 1 and 40),   -- college ID / roll number
  course                  text not null check (char_length(course) between 1 and 60),
  year                    text not null check (char_length(year) between 1 and 20),

  is_team                 boolean not null default false,
  team_name               text check (char_length(team_name) <= 80),
  team_members            jsonb not null default '[]'::jsonb   -- [{name, phone, student_id}], members 2..n
                            check (jsonb_typeof(team_members) = 'array' and jsonb_array_length(team_members) <= 19
                                   and octet_length(team_members::text) <= 8000),

  amount_paise            integer not null check (amount_paise >= 0),   -- copied from programs.fee_paise by the server
  payment_method          text check (payment_method in ('upi_qr', 'gateway')),
  utr                     text check (utr ~ '^[A-Z0-9]{8,30}$'),
  payer_upi_id            text check (char_length(payer_upi_id) <= 80),
  payer_name              text check (char_length(payer_name) <= 80),
  payment_screenshot_path text check (char_length(payment_screenshot_path) <= 300),   -- private bucket "payment-proofs"
  payment_provider        text check (char_length(payment_provider) <= 40),    -- reserved: future gateway
  provider_order_id       text check (char_length(provider_order_id) <= 120),  -- reserved
  provider_payment_id     text check (char_length(provider_payment_id) <= 120),-- reserved
  paid_at                 timestamptz,
  verified_by             uuid,
  verified_at             timestamptz,
  reject_reason           text check (char_length(reject_reason) <= 500),

  extra                   jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object' and octet_length(extra::text) <= 4000),
  admin_notes             text check (char_length(admin_notes) <= 2000),
  checked_in_at           timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint registrations_team_name_only_for_teams check (is_team or (team_name is null and team_members = '[]'::jsonb))
);

-- The same phone cannot hold two active registrations for one program.
create unique index if not exists registrations_one_active_per_phone
  on public.registrations (phone, program_slug)
  where status in ('held', 'pending_payment', 'payment_submitted', 'confirmed');
-- One UTR backs one live payment.
create unique index if not exists registrations_utr_live
  on public.registrations (utr)
  where utr is not null and status in ('payment_submitted', 'confirmed');
-- Search / filters / capacity counting.
create index if not exists registrations_phone_idx   on public.registrations (phone);
create index if not exists registrations_email_idx   on public.registrations (lower(email));
create index if not exists registrations_program_status_idx on public.registrations (program_slug, status);
create index if not exists registrations_status_created_idx on public.registrations (status, created_at);
create index if not exists registrations_college_idx on public.registrations (lower(college_name));
create index if not exists registrations_created_idx on public.registrations (created_at desc);

-- ---------------------------------------------------------------- admins
create table if not exists public.admins (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null check (char_length(full_name) between 2 and 80),
  role          text not null default 'viewer' check (role in ('super_admin', 'coordinator', 'viewer')),
  program_slugs text[],                       -- NULL = all programs
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- audit log (append-only)
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  actor       uuid,
  actor_email text,
  action      text not null,
  entity      text,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  ip          text,
  created_at  timestamptz not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_entity_idx on public.audit_log (entity, entity_id);

-- ---------------------------------------------------------------- rate limits (fixed windows)
create table if not exists public.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (bucket, window_start)
);
