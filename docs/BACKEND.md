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

```
PaymentProvider {
  id                                    -> stored in registrations.payment_provider ('test' | 'upi_qr' | later 'gateway')
  createPayment(registration, ctx)      -> what the payment step shows (no secrets)
  readProof(file)                       -> optional upload check before anything is recorded
  confirmPayment(client, input, proof)  -> records the payment through a SECURITY DEFINER SQL function
}
```

The SERVER picks the provider (`paymentProvider()`): `test` in TEST MODE, otherwise `upi_qr`.

| Provider | Status | How it works |
|---|---|---|
| `test` | implemented, local dev only | "Simulate payment success" → fake UTR `TEST-XXXXXXXXXX`, payer `test@upi`, status `payment_submitted` (an admin still approves). "Simulate payment failure" → nothing recorded, hold keeps running. The database refuses it on non-test rows. |
| `upi_qr` | implemented | Participant pays the college UPI ID / QR, then reports UTR + payer UPI ID + payer name (self-reported); optional screenshot in the private bucket. Admin verifies against the bank statement. |
| `gateway` | **not built** (payment method not decided) | see below |

### Adding a payment gateway later (what it needs)
1. **Server-created order:** `createPayment(registration)` calls the gateway's API from the server with
   `registration.amount_paise` read from the database (never from the browser) and the reference as the
   receipt id; store `payment_provider = 'gateway'` and `provider_order_id` on the row. The browser only
   gets the order id / checkout token.
2. **Webhook route** (e.g. `app/api/payments/webhook/route.js`): verify the provider's **signature** with a
   server-only secret (new env var, never `NEXT_PUBLIC_`), reject anything unsigned or stale.
3. **Re-check on the server:** the paid amount and currency must equal `registrations.amount_paise` for that
   `provider_order_id`; otherwise flag it, do not confirm.
4. **Idempotent:** webhooks are retried; a SECURITY DEFINER SQL function should confirm only rows still in
   `held` / `pending_payment`, key on `provider_payment_id` (make it unique when used) and return "already done"
   on repeats.
5. Then `status = 'confirmed'` (or `payment_submitted` for manual review), `payment_method = 'gateway'`,
   `provider_payment_id`, `paid_at`; audit happens through the existing trigger.
Columns that already exist for this: `payment_method`, `payment_provider`, `provider_order_id`,
`provider_payment_id`, `paid_at`, `amount_paise`, `status`. No gateway library is installed.

## 3b. TEST MODE (local testing on the main project)

Turn on: add `ASTRA_TEST_MODE=true` to `.env.local` and run **`npm run dev`** (it is ignored by `npm start`,
any production build and Vercel production: `lib/server/testMode.js`, tested in `npm run test:unit`).
**Never add it to Vercel.** If it ever reaches a production run it is ignored and one warning is logged.

What changes (only in that local dev run):
- All programs act as registration-open, showing their DRAFT fee marked "· TEST". The real
  `registration_open` / `fee_confirmed` values in the database are NOT changed.
- A "TEST MODE" ribbon on the registration sheet; the payment step is the `test` provider.
- Registrations go through the same route, validation, capacity lock, holds, idempotency and duplicate-phone
  rule, and are saved for real with **`is_test = true`**.
- Team sizes that are not confirmed yet (NULL) are not enforced in test mode (a real program cannot open
  without them).

Admin: TEST badge everywhere, a Test filter (show / hide / only) on Registrations, test rows are excluded from
the dashboard totals, revenue and the normal CSV export; "Export test rows" gives them separately; the super
admin can **Delete all test registrations** (dashboard, type `DELETE TEST`): removes only `is_test = true`
rows, each deletion audited.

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
| `ASTRA_TEST_MODE` | `.env.local` ONLY, `true` turns on TEST MODE in `npm run dev`. Never in Vercel (ignored there anyway) |
| `ALLOW_TEST_PROGRAMS` | Only when running `npm run test:live`: lets the API accept the hidden `zz-live-*` programs |

Set them in `.env.local` and in Vercel → Project → Settings → Environment Variables (Production + Preview).

## 6. Migrations

`supabase/migrations/` (apply in filename order; all re-runnable):
`20261205000001_tables.sql`, `…002_functions.sql`, `…003_security.sql`, `…004_seed_programs.sql`,
`…005_program_details_2026.sql` (2026 fees/prizes/team sizes as drafts), `…006_test_mode.sql` (`is_test`, test payments),
`20261208000007_new_programs_2027.sql` (Reverse Marketing, Shark Tank, Best Social Worker: insert only, closed, fee/team TBA),
`20261208000008_marketing_game_2027.sql` (Marketing Game, Department of Commerce: insert only, closed, fee/team TBA).
001-007 are applied to `calokrfipiopedzrtxeb` (via the Supabase MCP, `apply_migration`; 007 on 2026-12-08). **008 is NOT applied yet.**
For a new project: SQL Editor (paste each in order) or `npx supabase db push`.

Tests: `npm run test:unit` (test-mode guard, admin filters), `npm run test:db` (78 checks on local Postgres), `npm run test:live` (needs the three env vars and a running site:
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
