-- ASTRA 2027 registration backend: tables and types.
-- Re-runnable: every statement is "if not exists" / guarded.
-- Money is stored in paise (integer). 100 paise = 1 rupee. Never floats.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- types
do $$ begin
  create type public.registration_status as enum
    ('held', 'pending_payment', 'payment_submitted', 'confirmed', 'rejected', 'expired', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('submitted', 'verified', 'rejected');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- programs
-- One row per program. slug = the `id` in data/programs.js.
-- NULL means "not confirmed yet" and is shown as "To be announced".
create table if not exists public.programs (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  name               text not null check (char_length(name) between 1 and 120),
  squad              text,
  fee_paise          integer check (fee_paise >= 0),
  is_team            boolean,
  min_team           integer check (min_team >= 1),
  max_team           integer check (max_team >= 1),
  capacity           integer check (capacity >= 1),          -- NULL = unlimited
  registration_open  boolean not null default false,
  rules              text,
  prize_first_paise  integer check (prize_first_paise >= 0),
  prize_second_paise integer check (prize_second_paise >= 0),
  needs_confirmation boolean not null default true,           -- true = draft data
  data_note          text,                                    -- where the draft data came from
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint team_range check (min_team is null or max_team is null or min_team <= max_team),
  -- A program can only open once the facts the form needs are confirmed.
  constraint open_needs_facts check (
    not registration_open or (
      fee_paise is not null and is_team is not null
      and min_team is not null and max_team is not null
      and (is_team or (min_team = 1 and max_team = 1))
    )
  )
);

-- ---------------------------------------------------------------- colleges
create table if not exists public.colleges (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 160),
  created_at timestamptz not null default now()
);
create unique index if not exists colleges_name_lower_idx on public.colleges (lower(name));

-- ---------------------------------------------------------------- registrations
create table if not exists public.registrations (
  id               uuid primary key default gen_random_uuid(),
  reference        text not null unique check (reference ~ '^AST27-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'),
  program_id       uuid not null references public.programs (id) on delete restrict,
  college_id       uuid references public.colleges (id) on delete set null,
  college_name     text not null check (char_length(college_name) between 2 and 160),
  contact_name     text not null check (char_length(contact_name) between 2 and 80),
  contact_phone    text not null check (contact_phone ~ '^[6-9][0-9]{9}$'),
  contact_email    text not null check (char_length(contact_email) <= 254),
  team_name        text check (char_length(team_name) <= 80),
  status           public.registration_status not null default 'held',
  amount_paise     integer not null check (amount_paise >= 0),   -- copied from programs.fee_paise at creation
  idempotency_key  uuid not null unique,
  status_reason    text check (char_length(status_reason) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists registrations_program_status_idx on public.registrations (program_id, status);
create index if not exists registrations_phone_idx on public.registrations (contact_phone);
-- Same phone cannot hold two live registrations for the same program.
create unique index if not exists registrations_one_live_per_phone
  on public.registrations (program_id, contact_phone)
  where status not in ('cancelled', 'expired', 'rejected');

-- ---------------------------------------------------------------- team members
create table if not exists public.registration_members (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  position        smallint not null check (position >= 1),
  name            text not null check (char_length(name) between 2 and 80),
  phone           text check (phone ~ '^[6-9][0-9]{9}$'),
  unique (registration_id, position)
);

-- ---------------------------------------------------------------- seat holds
create table if not exists public.registration_holds (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations (id) on delete cascade,
  program_id      uuid not null references public.programs (id) on delete cascade,
  expires_at      timestamptz not null,
  released_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists registration_holds_active_idx
  on public.registration_holds (program_id, expires_at) where released_at is null;

-- ---------------------------------------------------------------- payments
create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  amount_paise    integer not null check (amount_paise >= 0),
  utr             text not null check (utr ~ '^[A-Z0-9]{8,30}$'),
  screenshot_path text check (char_length(screenshot_path) <= 300),
  status          public.payment_status not null default 'submitted',
  reason          text check (char_length(reason) <= 500),
  verified_by     uuid references auth.users (id) on delete set null,
  verified_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists payments_registration_idx on public.payments (registration_id);
-- One UTR can only back one live payment.
create unique index if not exists payments_utr_live_idx on public.payments (utr) where status <> 'rejected';

-- ---------------------------------------------------------------- admins
create table if not exists public.admin_profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'admin' check (role in ('admin', 'viewer')),
  name       text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- audit log (append-only)
create table if not exists public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid,                   -- auth.uid() of the admin, NULL for system jobs
  action     text not null,
  table_name text,
  row_id     uuid,
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- rate limits
-- Fixed-window counters used by the public RPC functions.
create table if not exists public.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (bucket, window_start)
);
