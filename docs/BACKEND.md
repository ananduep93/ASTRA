# ASTRA 2027 backend (Supabase, server-only)

Guest registration (no participant accounts) per program, UPI payment checked by an admin.
**The browser never talks to Supabase and never holds a key.** Every read and write goes through
Next.js server code (Route Handlers and Server Actions) that uses server-only environment variables.

```
browser ──► /api/programs, /api/register, /api/register/payment, /api/register/status
        ──► /admin (Server Components + Server Actions, httpOnly session cookies)
                 │  SUPABASE_SECRET_KEY (server only)          SUPABASE_PUBLISHABLE_KEY (server only, admin login)
                 ▼
          Supabase Postgres: RLS ON everywhere, NO policies, all anon/authenticated grants revoked,
          functions executable by service_role only, audit triggers on every change
```

## 1. Files

| Where | What |
|---|---|
| `supabase/migrations/20261204000000_drop_v1.sql` | One-time: drops the first (v1) schema. Refuses if v1 has real registrations. No-op afterwards. |
| `…000001_schema.sql` | Tables and types |
| `…000002_security.sql` | RLS, grants, audit triggers, rate limits, all SQL functions, private storage bucket `payment-proofs`, optional pg_cron job |
| `…000003_seed_programs.sql` | 15 programs, 2026 fees as **drafts** (`fee_confirmed = false`), all closed |
| `supabase/tests/db.local.test.mjs` | 62 checks on local Postgres (PGlite): `npm run test:db` |
| `supabase/tests/live.test.mjs` | Live checks against your project + running site: `npm run test:live` |
| `lib/server/*` | `env` (server env vars), `db` (secret-key client per request), `auth` (admin session + checks), `session` (idle timeout), `validate` (zod), `publicData`, `adminQueries` |
| `app/api/*` | Public route handlers |
| `app/(site)/*` | Public site (its own root layout: GSAP, Lenis, 3D) + `/register`, `/status` |
| `app/(admin)/*` | Admin (its own root layout: none of the public scroll/3D code) |
| `components/Register/*` | Registration sheet, form, status lookup |
| `data/registration-forms.js` | Per-program form fields |
| `proxy.js` | `/admin` session refresh, 30-minute idle sign-out, noindex |

## 2. Schema

- **programs**: `slug` (= `id` in `data/programs.js`), `name`, `fee_paise` (integer, ₹1 = 100), `fee_confirmed`, `is_team`, `min_team`, `max_team`, `capacity` (NULL = unlimited), `registration_open`, `rules`, `date`, `venue`, `prize_first_paise`, `prize_second_paise`, `coordinator_name`, `coordinator_phone`, `data_note`.
  Constraint: a program can only open when the fee is set **and confirmed** and the team size is set.
- **site_settings** (one row): master `registration_open`, `upi_id`, `upi_payee`, `contact_email`, `contact_phone`, `announcement`.
- **registrations**: `reference` (`AST27-XXXXXX`, 6 random characters from a 32-letter alphabet without 0/O/1/I), `program_id`, `college_id`/`college_name`, `contact_name`, `phone`, `email`, `team_name`, `status` (`held`, `pending_payment`, `payment_submitted`, `confirmed`, `rejected`, `expired`, `cancelled`), `amount_paise` (copied from the program at that moment), `idempotency_key` (unique), `extra` (jsonb: course/year + program questions), `status_reason`, `admin_notes`, `checked_in_at`/`_by`.
  One live registration per phone per program (unique index; cancelled/expired/rejected don't count).
- **registration_members**: team members 2..n (the contact person is member 1).
- **registration_holds**: 15-minute seat holds.
- **payments**: `amount_paise` (server-set), `utr` (one live payment per UTR), `screenshot_path` (private bucket), `status` (`submitted`/`verified`/`rejected`), `reject_reason`, `verified_by`, `verified_at`.
- **admin_profiles**: `user_id` → `auth.users`, `full_name`, `role` (`super_admin`/`coordinator`/`viewer`), `program_ids` (NULL = all), `is_active`.
- **audit_logs**: append-only (`actor`, `actor_email`, `action`, `entity`, `entity_id`, `before`, `after`, `ip`). Update/delete/truncate are blocked by triggers and revoked from every role.
- **rate_limits**: fixed-window counters.

### Status flow

```
register ─► held ──(UTR within 15 min)──► payment_submitted ──approve──► confirmed ──► checked in
              │                                              └─reject──► rejected (reason shown)
              └──(15 min pass)──► expired (seat freed)
admin: confirm (e.g. paid at the desk), reject, cancel. No hard deletes. Fee 0 ⇒ confirmed at once.
pending_payment exists in the enum but the current flow does not use it.
```

## 3. Guarantees and where they live

| Guarantee | How |
|---|---|
| No overbooking | `register()` locks the program row (`SELECT … FOR UPDATE`): allocations for one program run one at a time; expired holds are released inside the same transaction |
| Price never from the client | `amount_paise` = `programs.fee_paise`; zod strips unknown fields; the payment amount is copied from the registration |
| Idempotency | one random key per attempt in the browser; same key ⇒ same registration |
| Duplicates | unique (program, phone) for live registrations; unique live UTR |
| Rate limits | per 10 min: register 60/IP, 5/phone · payment 60/IP, 6/reference · status 30/IP, 10/phone · admin login 20 attempts/IP per 15 min, **5 failures per email ⇒ locked 15 min** |
| Bots | honeypot field `website` (no Turnstile yet) |
| Generic errors | functions return `{ok:false,error:"code"}`; routes never return stack traces or internal ids |
| Admin checks | every page/action: session (verified with Supabase Auth) + `admin_profiles` (active, role, scope); SQL functions check again from the `x-astra-actor` header only the server can send |
| Audit | triggers on programs, settings, registrations, members, payments, colleges, admin_profiles; named actions (`payment.approve`, `registration.cancelled`, `checkin`, `college.merge`, `admin.login`, `registrations.export`…) |
| Headers | CSP, X-Content-Type-Options, Referrer-Policy, X-Frame-Options DENY + frame-ancestors 'none', Permissions-Policy (`next.config.mjs`); `/admin` adds X-Robots-Tag noindex + no-store; robots.txt disallows `/admin`, `/api/`, `/status` |

## 4. Environment variables (server-only; never `NEXT_PUBLIC_`)

| Name | Used for |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Admin login sessions (server side only) |
| `SUPABASE_SECRET_KEY` | All data access (bypasses RLS) and the idle-cookie signature. **Never** in the browser, chat, git or screenshots |
| `UPI_ID`, `UPI_PAYEE` | Fallback for the payment step (the admin Settings value wins) |

Set them in `.env.local` (local) and Vercel → Project → Settings → Environment Variables (Production + Preview). Remove the old `NEXT_PUBLIC_SUPABASE_*` lines from `.env.local`; nothing reads them any more.

## 5. Deploy the migrations

Supabase dashboard → SQL Editor → run each file in `supabase/migrations/` **in filename order**
(`20261204000000` … `000003`). All four are safe to run again. (Or `npx supabase db push` after `supabase link`.)

Then check: `npm run test:db` (local), and with the site running (`npm run build && npm start`): `npm run test:live`.

## 6. Change fees / open a program

Use `/admin/programs` (super admin). Fees are typed in ₹. Opening needs: fee + **Fee confirmed** + team size.
Registration is open only when **all three** are on: `data/site.js` `REGISTRATION_OPEN` (deployed code),
the master switch in `/admin/settings`, and the program's own switch.
Changing a fee after people registered needs the "I understand" tick; existing registrations keep their amount.

## 7. Rotate keys (if one leaks)

1. Supabase → Project Settings → API keys → create a new **secret** key, then revoke the old one.
2. Update `SUPABASE_SECRET_KEY` in Vercel and `.env.local`; redeploy. (All admins are signed out by the idle cookie change: that's expected.)
3. The publishable key can be rotated the same way (`SUPABASE_PUBLISHABLE_KEY`).
4. Check `/admin/audit` for anything unexpected.

## 8. Backup / export

- CSV: `/admin/registrations` → **Export CSV** (current filters; super admin and coordinators).
- Full: Supabase → Database → Backups (daily on paid plans), or `npx supabase db dump --data-only > backup.sql`.
- Payment screenshots: Storage → `payment-proofs` (private).
