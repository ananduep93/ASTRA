# ASTRA 2027 registration backend (Supabase)

Guest registration (no participant accounts), UPI payment checked by hand by an admin.
Everything that matters (price, seats, status) is decided **in the database**, never in the browser.

## 1. Pieces

| Where | What |
|---|---|
| `supabase/migrations/20261203000001_schema.sql` | Tables and types |
| `supabase/migrations/20261203000002_security_and_rpc.sql` | Row Level Security, grants, the database functions, rate limits, audit log, optional pg_cron job |
| `supabase/migrations/20261203000003_seed_programs.sql` | The 15 programs (draft fees, all closed) |
| `supabase/tests/db.local.test.mjs` | 55 checks on a local Postgres (PGlite): `npm run test:db` |
| `supabase/tests/live.test.mjs` (+ `live-setup.sql`, `live-teardown.sql`) | Same rules against the real project, incl. 20 parallel requests: `npm run test:live` |
| `lib/supabase/client.js` | Browser client + error messages |
| `lib/supabase/server.js`, `proxy.js` | Server client for `/admin` (login cookies) |
| `lib/livePrograms.js` | Live fee / open / seats merged onto `data/programs.js`, static fallback if Supabase is down |
| `app/register`, `components/Register` | The registration page |
| `app/admin`, `components/Admin`, `lib/adminQuery.js` | The admin page and CSV export |

`data/programs.js` is never edited. Its `id` is the `slug` in the database.

## 2. Schema (short)

- **programs**: `slug` (unique), `name`, `squad`, `fee_paise` (integer, 100 paise = ₹1), `is_team`, `min_team`, `max_team`, `capacity` (NULL = unlimited), `registration_open`, `rules`, `prize_first_paise`, `prize_second_paise`, `needs_confirmation` (true = draft data, shown to the public as "TBA"), `data_note`.
  A check constraint stops a program from opening until `fee_paise`, `is_team`, `min_team`, `max_team` are set.
- **colleges**: optional list of known colleges; a registration links to one when the typed name matches.
- **registrations**: `reference` (`AST27-XXXXXX`, 6 random characters from 32, no 0/O/1/I), program, college, contact name / phone / email, `team_name`, `status`, `amount_paise` (copied from the program at that moment), `idempotency_key` (unique), `status_reason`.
  One live registration per phone per program (unique index; `cancelled`, `expired` and `rejected` do not count).
- **registration_members**: the other team members (the contact person is member 1).
- **registration_holds**: a seat hold per registration, `expires_at` = now + 15 minutes.
- **payments**: the UTR the participant typed, `amount_paise`, `status` (`submitted` / `verified` / `rejected`), `reason`, `verified_by`, `verified_at`, optional `screenshot_path` (not used yet, no upload UI). A UTR can back only one live payment.
- **admin_profiles**: `user_id` → `auth.users`, `role` = `admin` (can review) or `viewer` (read only).
- **audit_logs**: append-only. Every update/delete on registrations, payments and programs is logged automatically; verify / reject also writes a named entry (`payment.verify`, `payment.reject`).
- **rate_limits**: counters used by the public functions.

### Status flow

```
register()          submit_payment()              admin_review_payment()
   │                     │                                 │
 held ──(15 min)──► payment_submitted ──── verify ───► confirmed
   │                                  └─── reject ───► rejected (reason shown to participant)
   └── hold runs out ──► expired (seat freed)
cancelled: set by an admin in the dashboard. pending_payment: in the enum, not used by the current flow.
A program with fee 0 goes straight to confirmed.
```

## 3. The public functions (what the browser may call)

All are `SECURITY DEFINER` (they run with the owner's rights, so the browser never needs table access), set an empty `search_path`, validate everything again, and return `{"ok": false, "error": "<code>"}` instead of an exception (no stack traces; rate-limit counts are kept).

| Function | Does |
|---|---|
| `get_programs()` | Public program fields + `seats_left` |
| `register(p jsonb)` | Honeypot → rate limit (IP, phone) → idempotency key → validate name / phone / email / college / members → **lock the program row** (`SELECT … FOR UPDATE`) → expire old holds → duplicate check → capacity check → insert registration + members + 15-min hold. Amount = `programs.fee_paise`. |
| `submit_payment(reference, phone, utr)` | Needs reference **and** phone, a live hold, an unused UTR. Rate limited per IP and per reference. |
| `lookup_registration(reference, phone)` | Status for reference **and** phone only. Rate limited per IP and per phone. |
| `admin_review_payment(payment_id, approve, reason)` | Admins (role `admin`) only. Reject needs a reason. |

**No overbooking:** every allocation for a program waits for the same row lock, so two requests can never both see "1 seat left". Expired holds are released inside `register()` (and every minute by pg_cron if the project has it), so a seat never stays stuck.

**Idempotency:** the page makes one random key per attempt. Sending it again (double click, retry, flaky network) returns the same registration.

**Rate limits** (per 10 minutes, in `private.cfg`): register 60 per IP / 5 per phone; payment 60 per IP / 6 per reference; lookup 30 per IP / 10 per phone. The IP comes from the request headers Supabase passes to the database (best effort); the phone and reference limits are the reliable ones. The IP limit is generous because a whole college can share one Wi-Fi IP.

**Bots:** a hidden `website` field (honeypot). A Cloudflare Turnstile check can be added later in an Edge Function; not done.

## 4. Security (Row Level Security is ON for every table)

- Anonymous visitors: may read `programs` and `colleges` (all columns are public facts) and call the four public functions. Every other table: no grant, no policy → nothing.
- Signed-in users who are **not** in `admin_profiles`: see nothing.
- Admins: read everything; `admin` role may update registration / payment status (audited).
- No `service_role` / secret key exists anywhere in this repo or the browser bundle.

## 5. Environment variables

| Name | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` / host | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `.env.local` / host | The **publishable** key (`sb_publishable_…`). Safe in the browser. |
| `NEXT_PUBLIC_UPI_ID` | `.env.local` / host | e.g. `college@bank`. Empty → "TBA" on the pay step. |
| `NEXT_PUBLIC_UPI_PAYEE` | `.env.local` / host | Name shown in the UPI app |

`.env.local` is git-ignored. `.env.example` has placeholders only.

## 6. Deploy the migrations

Pick one:

1. **Supabase dashboard** → SQL Editor → paste each file in `supabase/migrations/` **in order** (001, 002, 003) → Run.
2. **Supabase CLI**: `npx supabase login`, `npx supabase link --project-ref hfpysllpncjqyqdtsrvs` (asks for the database password; you type it), then `npx supabase db push`.
3. **Supabase MCP** in Claude Code (after `/mcp` sign-in): "apply the migrations in supabase/migrations".

All three files are safe to run again (they never drop data and never overwrite edited fees).

Then run the live test:

1. SQL Editor: run `supabase/tests/live-setup.sql`
2. `npm run test:live`
3. SQL Editor: run `supabase/tests/live-teardown.sql` (shows the counts: expect 1 and 1, then cleans up)

## 7. Add an admin

1. Dashboard → Authentication → Users → **Add user** → email + password (tick "auto confirm").
2. SQL Editor:
   ```sql
   insert into public.admin_profiles (user_id, role, name)
   select id, 'admin', 'Your Name' from auth.users where email = 'person@example.com';
   ```
   Use `'viewer'` for read-only helpers. Remove with `delete from public.admin_profiles where user_id = …`.
3. Sign in at `/admin` (not linked anywhere on the site, `noindex`).

## 8. Change fees, open a program

Fees are in **paise** (₹100 = `10000`). In the SQL Editor:

```sql
update public.programs
   set fee_paise = 10000, is_team = false, min_team = 1, max_team = 1,
       capacity = 50,                  -- or null for unlimited
       rules = 'Rules text from the coordinator',
       prize_first_paise = 200000, prize_second_paise = 100000,
       needs_confirmation = false,     -- only once the coordinator confirmed these
       registration_open = true
 where slug = 'photography';
```

Team program: `is_team = true, min_team = 2, max_team = 4` (sizes include the contact person).
Then flip the master switch: `REGISTRATION_OPEN = true` in `data/site.js` and deploy.
Closing: `registration_open = false` (one program) or `REGISTRATION_OPEN = false` (everything).

## 9. Manual payment check (admin routine)

`/admin` → filter Status = "payment submitted" → compare the UTR and amount with the college's UPI/bank statement → **Verify**, or **Reject** with a reason (the participant sees the reason in the status check). Export CSV for the coordinators.
