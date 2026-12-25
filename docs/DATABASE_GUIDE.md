# ASTRA 2027: what the database holds (short version)

The live database has 6 tables. Almost everything an admin needs is in **`registrations`**: one row per person or team who registered.

## `registrations`: the columns the admin table shows

**What the participant typed on the website**

| Column | Meaning |
|---|---|
| `reference` | Code they keep, e.g. `AST27-9K6Q7A` |
| `student_name` | Name |
| `phone` | Phone (10 digits) |
| `email` | Email |
| `college_id` | The college picked from the list (`colleges` table) |
| `college_other` | The college typed by hand, when it is not in the list |
| `college_name` | College name as it was when they registered |
| `student_id` | College ID or roll number |
| `course` | Course |
| `year` | Year of study |
| `program_name` | Program they registered for |
| `is_team`, `team_name`, `team_members` | Team details (team members are listed in the admin detail panel) |

**Payment and check-in (filled by the system and admins)**

| Column | Meaning |
|---|---|
| `status` | `pending_payment` = **Unpaid**; `confirmed` = **Paid** |
| `amount_paise` | Amount due, in paise (10000 = ₹100) |
| `provider_payment_id` | Razorpay payment ID (`pay_…`), proof of payment |
| `paid_at` | When the payment was confirmed |
| `created_at` | When they registered |
| `checked_in_at` | When they were checked in on the day |
| `is_test` | `true` = test-mode registration (hidden with the "Hide" filter) |

**Hidden from the admin table** (kept in the database, shown only in the detail panel): `id`, `program_slug`, `payment_provider`, `payment_method`, `payment_mode`, `provider_order_id`, `admin_notes`, `extra`, and the old UPI fields (`utr`, `payer_upi_id`, `payer_name`, `payment_screenshot_path`, `held_until`, `verified_by`, `verified_at`, `reject_reason`). New registrations never fill the UPI fields.

## The other tables

| Table | What it is for |
|---|---|
| `programs` | The 19 programs: fee, team size, capacity, open or closed |
| `site_settings` | One row: the master "registration open" switch, contact details, announcement |
| `admins` | Who can log in to the admin panel, and their role |
| `audit_log` | History of every admin change (never edited) |
| `rate_limits` | Spam counters for registration. Nothing to check here |

## To confirm a payment by hand

Open the registration in the admin panel, check the `provider_payment_id` in the Razorpay dashboard, then mark it Paid. The change is logged in `audit_log`.
