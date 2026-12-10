# ASTRA 2027 database: what each table and column is for

Plain-language guide to the live Supabase project **ASTRA** (`calokrfipiopedzrtxeb`).
Written 2026-12-10 from the live schema and the code that uses it. Money is always in **paise**
(₹1 = 100 paise) and stored as whole numbers.

**Live counts (2026-12-10):** programs 19, registrations 6 (5 of them test rows), audit_log 156,
rate_limits 8, site_settings 1, admins 1. The database has 6 tables. There is no `colleges` table.

Older docs on the `backend-supabase` branch (`docs/BACKEND.md`) describe an earlier UPI design and
are out of date. Use this file.

---

## 1. `programs` — one row per mission (19 rows)

The database copy of each program's facts. The site uses the code file `data/programs.js` for names,
squads and text, and this table for live values. When a column is empty, the site shows the value
from the code (or "TBA").

| Column | Use |
|---|---|
| `slug` | Primary key, e.g. `photography`. Must match `id` in `data/programs.js`. |
| `name` | Display name. |
| `fee_paise` | Fee to charge, in paise (10000 = ₹100). Empty = fee not set. |
| `fee_confirmed` | `true` once the organisers confirmed the fee. Opening needs this. |
| `is_team` | Individual (false) or team (true). |
| `min_team`, `max_team` | Team size range (contact person counts as member 1). |
| `capacity` | Max paid registrations. Empty = unlimited. |
| `registration_open` | This program accepts registrations. A database rule blocks opening until fee, team and fee-confirmed are set. |
| `rules` | Rules text shown on the mission card. |
| `event_date` | Date text shown on the site. Empty for all programs now (the code sets January 12). |
| `venue` | Venue text. Empty for all programs now (the code sets the college). |
| `prize_first`, `prize_second` | Prize amounts in rupees (display only). The site currently reads prizes from the code, not from here. |
| `coordinator_name`, `coordinator_phone` | Contact shown on the mission card. The phone is only shown once confirmed for publishing. |
| `needs_confirmation` | Open questions for the coordinator (admin use). |
| `updated_at` | Last change time. |

## 2. `site_settings` — one row (the master switches)

| Column | Use |
|---|---|
| `id` | Always 1. |
| `registration_open` | **Master switch.** Off = every Register button says "Opens soon". |
| `upi_id`, `upi_payee` | Old UPI payment details. The Razorpay flow does not use them now. |
| `contact_email`, `contact_phone` | Contact details (shown only when filled). |
| `announcement` | Short message shown on the site (max 280 characters). |
| `updated_at` | Last change time. |

## 3. `registrations` — one row per person or team who registered (the important one)

Each row is one registration: the contact person, their program, and their payment.

**Who and what**

| Column | Use |
|---|---|
| `id` | Internal ID (used by the admin links). |
| `reference` | The code the participant keeps, e.g. `AST27-9K6Q7A`. Used with the phone to check status. |
| `program_slug`, `program_name` | Which program. The name is copied at registration time. |
| `student_name`, `phone`, `email` | Contact person. `phone` is 10 digits and must start with 6–9. One active registration per phone per program. |
| `college_name`, `student_id`, `course`, `year` | College details. `student_id` = college ID or roll number. |
| `is_team`, `team_name` | Team flag and team name (team name only for teams). |
| `team_members` | Other team members as a list (name, phone, student ID). The contact is not listed here. |
| `extra` | Free extra fields (for future forms). Shown in the admin detail. |

**Payment (this is what you check)**

| Column | Use |
|---|---|
| `status` | **Main field.** `pending_payment` = **Unpaid**. `confirmed` = **Paid**. Also `rejected`, `cancelled`, `expired`, and older values (`held`, `payment_submitted`). |
| `amount_paise` | Amount due, copied from the program's fee when they registered. |
| `payment_provider` | Which payment path was used: `razorpay` (real), `test` (test mode), or older values. |
| `payment_method` | `gateway` / `test` / `upi_qr` (older). |
| `payment_mode` | How they paid, from Razorpay (e.g. UPI, card). Filled after a real payment. |
| `provider_order_id` | Razorpay order ID (`order_…`) created when they press Pay. |
| `provider_payment_id` | Razorpay payment ID (`pay_…`). Proof of payment: search this in the Razorpay dashboard. |
| `paid_at` | When the payment was confirmed. |

**Older UPI fields (not used by the current flow, kept for old rows)**

| Column | Use |
|---|---|
| `utr`, `payer_upi_id`, `payer_name` | The UPI transaction number and payer typed in the old manual flow. |
| `payment_screenshot_path` | Path of an uploaded payment screenshot. No upload exists now. |
| `held_until` | End of an old 15-minute seat hold. Not created any more. |
| `verified_by`, `verified_at`, `reject_reason` | Who approved or rejected an old manual payment, and why. |

**Admin and check-in**

| Column | Use |
|---|---|
| `admin_notes` | Free notes an admin writes on a registration. |
| `checked_in_at` | Set when the person is checked in on the day. |
| `is_test` | `true` = made in test mode. Hidden from real totals with the "Only test" / "Hide" filter. |

**Timestamps:** `created_at`, `updated_at`.

## 4. `admins` — who can open the admin panel (1 row)

| Column | Use |
|---|---|
| `user_id` | The login account (from Supabase Auth). |
| `full_name` | Name shown in the admin panel and audit log. |
| `role` | `super_admin` (everything), `coordinator` (their programs), `viewer` (read only). |
| `program_slugs` | For coordinators: which programs they see. Empty = all. |
| `is_active` | Off = locked out without deleting the row. |
| `created_at`, `updated_at` | Timestamps. |

## 5. `audit_log` — the history of changes (156 rows, never edited)

Every change made from the admin panel is written here automatically.

| Column | Use |
|---|---|
| `actor`, `actor_email` | Who made the change. |
| `action` | What happened (e.g. status change, check-in). |
| `entity`, `entity_id` | What was changed (table and row). |
| `before`, `after` | The row before and after. |
| `ip` | Where the change came from (best effort). |
| `created_at` | When. |

## 6. `rate_limits` — spam protection counters (8 rows)

`bucket` (which limit, e.g. "register per phone"), `window_start` (10-minute window), `hits` (count).
Only the database functions use it. Safe to ignore; old rows can be deleted.

---

## Things to know

- **Paid vs unpaid, in one line:** `status = 'confirmed'` is paid, `status = 'pending_payment'` is unpaid.
  Real payments set `confirmed` automatically with the Razorpay ID filled in.
- **To confirm a payment by hand** (if Razorpay shows it paid but the site did not update): open the
  registration in `/admin`, check the Razorpay payment ID, then set it to Paid. The change is logged.
- **Test rows** have `is_test = true` and `payment_provider = 'test'`. Delete them before the event
  ("Delete all test registrations" on the admin Dashboard).
- **The admin screens are not the database.** The database has 6 tables; the admin panel shows
  them as Registrations, Payments, Check-in, Programs, Colleges, Users, Settings and Audit.
