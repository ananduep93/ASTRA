# ASTRA 2027 backend (Supabase, server-only)

Supabase project: **ASTRA**, ref `calokrfipiopedzrtxeb` (`https://calokrfipiopedzrtxeb.supabase.co`).
Guest registration (no participant accounts), one registration per program, UPI payment verified by an admin.
**The browser never talks to Supabase and never holds a key.** Every read and write goes through Next.js
server code (Route Handlers and Server Actions) using server-only environment variables.

```
browser ──► /api/programs, /api/register, /api/register/payment, /api/register/status
        ──► /admin (Server Components + Server Actions, httpOnly session cookies)
                 │  SUPABASE_SECRET_KEY (data)      SUPABASE_PUBLISHABLE_KEY (admin login only)
                 ▼
          Postgres: RLS ON on every table, NO policies, anon/authenticated privileges revoked,
          functions executable by service_role only, audit triggers on every change
```

## 1. Tables (few and wide, easy to read in the Table Editor and to export)

| Table | What |
|---|---|
| **registrations** | **One row per registration, everything as columns** (below) |
| **programs** | One row per program; `slug` = `id` in `data/programs.js` |
| **site_settings** | One row: master `registration_open`, UPI ID / payee, public contacts, announcement |
| **admins** | `user_id` (auth.users), `full_name`, `role` (`super_admin` / `coordinator` / `viewer`), `program_slugs` (NULL = all), `is_active` |
| **audit_log** | Append-only: `actor`, `actor_email`, `action`, `entity`, `entity_id`, `before`, `after`, `ip`, `created_at` |
| **rate_limits** | Counters for the limiter |

**registrations** columns: `id`, `reference` (`AST27-XXXXXX`, unique, 6 random characters from 32, no 0/O/1/I),
`program_slug`, `program_name` (copied), `status` (`held` · `pending_payment` · `payment_submitted` · `confirmed` · `rejected` · `expired` · `cancelled`),
`held_until`, `idempotency_key` (unique) · `student_name`, `phone`, `email`, `college_name`, `student_id` (college ID / roll no.), `course`, `year` ·
`is_team`, `team_name`, `team_members` (jsonb `[{name, phone, student_id}]`, max 19, server-validated) ·
`amount_paise` (copied from `programs.fee_paise` by the database), `payment_method` (`upi_qr` | `gateway`), `utr`, `payer_upi_id`, `payer_name`,
`payment_screenshot_path` (private bucket), `payment_provider` / `provider_order_id` / `provider_payment_id` (reserved for a future gateway),
`paid_at`, `verified_by`, `verified_at`, `reject_reason` · `extra` (jsonb: per-program answers), `admin_notes`, `checked_in_at`, `created_at`, `updated_at`.

Constraints: unique `reference`, unique `idempotency_key`; **unique (phone, program_slug) for active statuses**
(held, pending_payment, payment_submitted, confirmed); unique live UTR; check constraints on status, amounts,
lengths and formats; indexes on phone, email, program+status, status+created, college, created.

**programs**: `slug`, `name`, `fee_paise`, `fee_confirmed`, `is_team`, `min_team`, `max_team`, `capacity` (NULL = unlimited),
`registration_open`, `rules`, `event_date`, `venue`, `prize_first` / `prize_second` (₹), `coordinator_name`, `coordinator_phone`,
`needs_confirmation` (open questions). A program cannot open until fee **and** `fee_confirmed` **and** team size are set.
Seeded with the 2026 fees as **drafts** (all `fee_confirmed = false`, all closed). E-Sports carries the open question
"BGMI and E-Football: one event or two?".

### Status flow
```
create_registration ─► held (held_until = now + 15 min) ──UTR──► payment_submitted ──approve──► confirmed ──► checked in
                         │                                                       └─reject──► rejected (reason shown)
                         └─ held_until passes ─► expired (seat is free again)
admin: confirm (e.g. paid at the desk), reject, cancel. No hard deletes. Fee 0 ⇒ confirmed at once.
pending_payment is allowed by the schema but unused by the UPI flow (reserved for a gateway).
```

## 2. Functions (server only)

| Function | Does |
|---|---|
| `create_registration(p jsonb)` | Rate limit → validate → **lock the program row** → expire run-out holds → idempotency → duplicate (phone+program) → capacity → insert with `held_until` and the fee from `programs` |
| `submit_upi_payment(ref, phone, utr, payer_upi_id, payer_name)` | Needs reference **and** phone and a live hold; records the self-reported payment |
| `set_payment_screenshot(id, path)` | Once, while awaiting verification |
| `lookup_registration(ref, phone)` | Status check, rate limited per IP and phone |
| `get_public_programs()`, `get_public_settings()` | Safe public fields only (draft fees come back NULL) |
| `rate_limit(bucket, max, window, peek)` | Admin login lockout |
| `admin_review_payment`, `admin_set_status`, `admin_check_in`, `admin_merge_colleges`, `admin_dashboard` | Check the acting admin again (role, `is_active`, `program_slugs`) from the `x-astra-actor` header only the server sends |

Capacity = confirmed + pending_payment + payment_submitted + holds whose `held_until` is still in the future.
Run-out holds are expired inside `create_registration` / `lookup_registration`, and every 5 minutes by a pg_cron job
(`astra-expire-holds`), which also deletes old rate-limit rows. Correctness never depends on the job.

## 3. Payments: one interface (`lib/server/payments`)

Today the only provider is `upi_qr`: participant pays the college UPI ID / QR, then enters UTR, the UPI ID they paid
from and the account name (self-reported); an admin checks them against the bank statement. A gateway later is one
more provider file + a webhook route that **verifies the signature** with a server-only secret and **re-checks the
amount** against `registrations.amount_paise` (see the comment in `lib/server/payments/index.js`). The reserved
columns already exist.

## 4. Security

- RLS on all six tables, **no policies**; every privilege of `anon` / `authenticated` revoked on tables and functions;
  `audit_log` cannot be updated, deleted or truncated (revoked from the server role too, plus triggers).
- The project's built-in `public.rls_auto_enable()` helper is closed to the API roles as well (advisor 0028/0029).
- Server-side zod validation on every route and action; the database validates again. Price and capacity only from the database.
- Rate limits (per 10 min): register 60/IP, 5/phone · payment 60/IP, 6/reference · status 30/IP, 10/phone ·
  admin login 20 attempts/IP per 15 min, **5 failures per email ⇒ locked 15 min**. Honeypot field on the form.
- Generic error codes only; no stack traces, no internal ids to the browser.
- Headers (`next.config.mjs`): CSP, nosniff, Referrer-Policy, X-Frame-Options DENY / frame-ancestors 'none',
  Permissions-Policy; `/admin` adds X-Robots-Tag noindex + no-store; robots.txt disallows `/admin`, `/api/`, `/status`.
- Advisors (2026-12-03, after migration): **0 warnings**. INFO only: "RLS enabled, no policy" ×6 (intended: deny-all)
  and "unused index" ×8 (empty database).

## 5. Environment variables (server-only, never `NEXT_PUBLIC_`)

| Name | Used for |
|---|---|
| `SUPABASE_URL` | `https://calokrfipiopedzrtxeb.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Admin login sessions (server side only) |
| `SUPABASE_SECRET_KEY` | All data access + the admin idle-cookie signature. Never in the browser, chat, git or screenshots |
| `UPI_ID`, `UPI_PAYEE` | Fallback for the payment step (the admin Settings value wins) |

Set them in `.env.local` and in Vercel → Project → Settings → Environment Variables (Production + Preview).

## 6. Migrations

`supabase/migrations/` (apply in filename order; all re-runnable):
`20261205000001_tables.sql`, `…002_functions.sql`, `…003_security.sql`, `…004_seed_programs.sql`.
They are already applied to `calokrfipiopedzrtxeb` (via the Supabase MCP, `apply_migration`).
For a new project: SQL Editor (paste each in order) or `npx supabase db push`.

Tests: `npm run test:db` (63 checks on local Postgres), `npm run test:live` (needs the three env vars and a running site:
`npm run build && npm start`).

## 7. Change fees / open a program
`/admin/programs` (super admin). Fees in ₹. Opening needs fee + **Fee confirmed** + team size. Registration is open only when
`REGISTRATION_OPEN = true` in `data/site.js` (deployed), the master switch in `/admin/settings`, **and** the program's switch are all on.
Changing a fee after people registered needs the "I understand" tick; their stored amount does not change.

## 8. Rotate keys
Supabase → Project Settings → API Keys: create a new secret key, update `SUPABASE_SECRET_KEY` in Vercel and `.env.local`,
redeploy, then delete the old key. Same for the publishable key. Check `/admin/audit` afterwards.

## 9. Backup / export
`/admin/registrations` → Export CSV (one row per registration, all columns). Full backups: Supabase → Database → Backups,
or `npx supabase db dump --data-only`. Screenshots: Storage → `payment-proofs` (private).
