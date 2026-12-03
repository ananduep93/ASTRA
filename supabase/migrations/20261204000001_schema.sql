-- ASTRA 2027 registration backend v2: tables and types. Re-runnable (if not exists / guarded).
-- Money is integer paise (100 paise = 1 rupee). Never floats.
-- Nobody but the server (secret key) can touch these tables: see ..._security.sql.

create extension if not exists pgcrypto with schema extensions;

do $$ begin
  create type public.registration_status as enum
    ('held', 'pending_payment', 'payment_submitted', 'confirmed', 'rejected', 'expired', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('submitted', 'verified', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.admin_role as enum ('super_admin', 'coordinator', 'viewer');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- programs
-- slug = the `id` in data/programs.js. NULL = not known yet ("TBA" on the site).
create table if not exists public.programs (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  name               text not null check (char_length(name) between 1 and 120),
  fee_paise          integer check (fee_paise >= 0),
  fee_confirmed      boolean not null default false,       -- false = draft, shown as TBA
  is_team            boolean,
  min_team           integer check (min_team >= 1),
  max_team           integer check (max_team >= 1 and max_team <= 20),
  capacity           integer check (capacity >= 1),        -- NULL = unlimited
  registration_open  boolean not null default false,
  rules              text check (char_length(rules) <= 4000),
  date               text check (char_length(date) <= 120),
  venue              text check (char_length(venue) <= 160),
  prize_first_paise  integer check (prize_first_paise >= 0),
  prize_second_paise integer check (prize_second_paise >= 0),
  coordinator_name   text check (char_length(coordinator_name) <= 80),
  coordinator_phone  text check (coordinator_phone ~ '^[6-9][0-9]{9}$'),
  data_note          text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint team_range check (min_team is null or max_team is null or min_team <= max_team),
  -- A program can only open once the facts the form needs are confirmed.
  constraint open_needs_facts check (
    not registration_open or (
      fee_paise is not null and fee_confirmed and is_team is not null
      and min_team is not null and max_team is not null
      and (is_team or (min_team = 1 and max_team = 1))
    )
  )
);

-- ---------------------------------------------------------------- site settings (one row)
create table if not exists public.site_settings (
  id                int primary key default 1 check (id = 1),
  registration_open boolean not null default false,   -- MASTER switch (and each program's own switch)
  upi_id            text check (char_length(upi_id) <= 80),
  upi_payee         text check (char_length(upi_payee) <= 80),
  contact_email     text check (char_length(contact_email) <= 254),
  contact_phone     text check (char_length(contact_phone) <= 20),
  announcement      text check (char_length(announcement) <= 280),
  updated_at        timestamptz not null default now()
);
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------- colleges
create table if not exists public.colleges (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 160),
  created_at timestamptz not null default now()
);
create unique index if not exists colleges_name_lower_idx on public.colleges (lower(name));

-- ---------------------------------------------------------------- registrations
create table if not exists public.registrations (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique check (reference ~ '^AST27-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'),
  program_id      uuid not null references public.programs (id) on delete restrict,
  college_id      uuid references public.colleges (id) on delete set null,
  college_name    text not null check (char_length(college_name) between 2 and 160),
  contact_name    text not null check (char_length(contact_name) between 2 and 80),
  phone           text not null check (phone ~ '^[6-9][0-9]{9}$'),
  email           text not null check (char_length(email) <= 254),
  team_name       text check (char_length(team_name) <= 80),
  status          public.registration_status not null default 'held',
  amount_paise    integer not null check (amount_paise >= 0),   -- the fee at the moment of registering
  idempotency_key uuid not null unique,
  extra           jsonb not null default '{}'::jsonb check (octet_length(extra::text) <= 4000),
  status_reason   text check (char_length(status_reason) <= 500),
  admin_notes     text check (char_length(admin_notes) <= 2000),
  checked_in_at   timestamptz,
  checked_in_by   uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists registrations_program_status_idx on public.registrations (program_id, status);
create index if not exists registrations_phone_idx on public.registrations (phone);
create index if not exists registrations_created_idx on public.registrations (created_at desc);
-- Same phone cannot hold two live registrations for one program.
create unique index if not exists registrations_one_live_per_phone
  on public.registrations (program_id, phone)
  where status not in ('cancelled', 'expired', 'rejected');

create table if not exists public.registration_members (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  position        smallint not null check (position >= 2),       -- the contact person is member 1
  name            text not null check (char_length(name) between 2 and 80),
  phone           text check (phone ~ '^[6-9][0-9]{9}$'),
  unique (registration_id, position)
);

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
  registration_id uuid not null references public.registrations (id) on delete restrict,
  amount_paise    integer not null check (amount_paise >= 0),   -- copied server-side, never from the request
  utr             text not null check (utr ~ '^[A-Z0-9]{8,30}$'),
  screenshot_path text check (char_length(screenshot_path) <= 300),  -- private bucket "payment-proofs"
  status          public.payment_status not null default 'submitted',
  reject_reason   text check (char_length(reject_reason) <= 500),
  verified_by     uuid,
  verified_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists payments_registration_idx on public.payments (registration_id);
create index if not exists payments_status_idx on public.payments (status, created_at);
create unique index if not exists payments_utr_live_idx on public.payments (utr) where status <> 'rejected';

-- ---------------------------------------------------------------- admins
create table if not exists public.admin_profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 2 and 80),
  role        public.admin_role not null default 'viewer',
  program_ids uuid[],                      -- NULL = all programs
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- audit log (append-only)
create table if not exists public.audit_logs (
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
create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity, entity_id);

-- ---------------------------------------------------------------- rate limits
create table if not exists public.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (bucket, window_start)
);
