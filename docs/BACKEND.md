# ASTRA 2027 backend (Supabase, server-only)

Supabase project: **ASTRA**, ref `calokrfipiopedzrtxeb` (`https://calokrfipiopedzrtxeb.supabase.co`).
Guest registration (no participant accounts), one registration per phone per program, paid online with Razorpay
(since migration 009: Unpaid → Paid, no seat holds, no admin approval).
**The browser never talks to Supabase and never holds a key.** Every read and write goes through Next.js
server code (Route Handlers and Server Actions) using server-only environment variables.

```
browser ──► /api/programs, /api/register, /api/register/payment, /api/register/status
Razorpay ─► /api/payments/razorpay (webhook, signed)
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

### Status flow (migration 009, the simple flow)
```
create_registration ─► pending_payment ("Unpaid") ──Razorpay payment, checked on the server──► confirmed ("Paid") ──► checked in
   fee 0 ⇒ confirmed at once.   Payment failed / window closed ⇒ stays Unpaid, "Pay now" again any time.
   Same phone + program while Unpaid ⇒ the details are updated, the SAME reference is kept.
admin: confirm (e.g. paid at the desk), cancel. No hard deletes.
Old rows may still be held / payment_submitted / rejected / expired (the earlier UPI flow); /admin shows them.
```

## 2. Functions (server only)

| Function | Does |
|---|---|
| `create_registration(p jsonb)` | Rate limit → validate → **lock the program row** → idempotency → same phone+program: Unpaid ⇒ update details, Paid ⇒ `duplicate` → capacity (paid only) → insert as `pending_payment` with the fee from `programs` |
| `get_payable_registration(ref, phone)` | What the Razorpay order needs (amount from the database) |
| `set_gateway_order(ref, phone, order_id, amount)` | Stores the Razorpay order id; refuses if paid, full, or the amount differs from the fee |
| `confirm_gateway_payment(order_id, receipt, payment_id, amount, mode)` | Marks Paid; idempotent by payment id; amount must equal the fee (else noted in `admin_notes`, not confirmed); a second payment for a paid row is noted for refund |
| `submit_test_payment(ref, phone, success)` | TEST MODE only (test rows): success ⇒ Paid, failure ⇒ stays Unpaid |
| `lookup_registration(ref, phone)` | Status check, rate limited per IP and phone |
| `get_public_programs()`, `get_public_settings()` | Safe public fields only (draft fees come back NULL) |
| `rate_limit(bucket, max, window, peek)` | Admin login lockout |
| `admin_review_payment`, `admin_set_status`, `admin_check_in`, `admin_merge_colleges`, `admin_dashboard` | Check the acting admin again (role, `is_active`, `program_slugs`) from the `x-astra-actor` header only the server sends |

Capacity counts **paid** registrations (and old `payment_submitted` ones). Unpaid ones do not take a seat; when the
last seat is paid, the others are refused with `sold_out` before Razorpay is opened (`set_gateway_order`). A payment
that still arrives for a full program is recorded as Paid (money taken) and shows in /admin.

## 3. Payments (`lib/server/payments`)

The SERVER picks the provider (`paymentProvider()`): `test` in TEST MODE, otherwise `razorpay`.

| Provider | How it works |
|---|---|
| `test` | Local dev only. "Simulate payment success" ⇒ Paid, "Simulate payment failure" ⇒ stays Unpaid. The database refuses it on non-test rows. |
| `razorpay` | Razorpay Checkout (UPI, cards, net banking on Razorpay's own window). |

### Razorpay flow (`lib/server/payments/razorpay.js`)
1. `POST /api/register` saves the row (Unpaid) and creates a Razorpay **order** on the server: amount =
   `registrations.amount_paise` from the database, receipt = our reference, `payment_capture` on. The order id is
   stored (`provider_order_id`). If Razorpay is down the registration is still saved; "Pay now" retries
   (`POST /api/register/payment {action:"order", reference, phone}`).
2. The browser opens Razorpay Checkout with that order id. On success it sends
   `{action:"verify", orderId, paymentId, signature}`; the server checks HMAC-SHA256(`order_id|payment_id`, key secret)
   in constant time, reads the payment back from Razorpay (order id, status `captured`, amount) and calls
   `confirm_gateway_payment`.
3. **Webhook** `POST /api/payments/razorpay` (events `payment.captured`, `order.paid`): HMAC-SHA256 of the raw
   body with `RAZORPAY_WEBHOOK_SECRET`. Covers a student who closes the tab mid-payment. Repeats are harmless.
   500 only on our own errors (Razorpay retries), 200 otherwise.
4. Stored on the row: `payment_method = 'gateway'`, `payment_provider = 'razorpay'`, `provider_order_id`,
   `provider_payment_id` (unique), `payment_mode` (upi / card / netbanking …), `paid_at`.

Refunds are done by hand in the Razorpay dashboard (the row's `admin_notes` says when one is needed).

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
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay API keys (Dashboard → Account & Settings → API Keys). Use the **Test** keys (`rzp_test_…`) until everything is checked |
| `RAZORPAY_WEBHOOK_SECRET` | The secret you type when adding the webhook (Dashboard → Webhooks → URL `https://<site>/api/payments/razorpay`, events `payment.captured` + `order.paid`) |
| `ASTRA_TEST_MODE` | `.env.local` ONLY, `true` turns on TEST MODE in `npm run dev`. Never in Vercel (ignored there anyway) |
| `ALLOW_TEST_PROGRAMS` | Only when running `npm run test:live`: lets the API accept the hidden `zz-live-*` programs |

Set them in `.env.local` and in Vercel → Project → Settings → Environment Variables (Production + Preview).

## 6. Migrations

`supabase/migrations/` (apply in filename order; all re-runnable):
`20261205000001_tables.sql`, `…002_functions.sql`, `…003_security.sql`, `…004_seed_programs.sql`,
`…005_program_details_2026.sql` (2026 fees/prizes/team sizes as drafts), `…006_test_mode.sql` (`is_test`, test payments),
`20261208000007_new_programs_2027.sql` (Reverse Marketing, Shark Tank, Best Social Worker: insert only, closed, fee/team TBA),
`20261208000008_marketing_game_2027.sql` (Marketing Game, Department of Commerce: insert only, closed, fee/team TBA),
`20261209000009_simple_razorpay.sql` (the simple Unpaid → Paid flow with Razorpay).
010 (`cash_at_desk`: pay cash at the desk + QR pass) applied 2026-12-13 via the Supabase MCP.
001-009 are applied to `calokrfipiopedzrtxeb` (via the Supabase MCP, `apply_migration`; 007 on 2026-12-08, 008 and 009 on 2026-12-08).
For a new project: SQL Editor (paste each in order) or `npx supabase db push`.

Tests: `npm run test:unit` (test-mode guard, admin filters), `npm run test:db` (101 checks on local Postgres), `npm run test:live` (needs the three env vars and a running site:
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
