# ASTRA 2027 admin panel

`/admin`: not linked from the site, not indexed. Works on a phone (coordinators use it at the venue).
Sign-in is email + password; after **30 minutes without activity** you are signed out.
After 5 wrong passwords for one email, that email is locked for 15 minutes.

## Roles

| | Super admin | Coordinator | Viewer |
|---|---|---|---|
| Programs they see | all | assigned ones (or all if none assigned) | assigned ones (or all) |
| Dashboard, registrations, payments, check-in lists | ✓ | ✓ (scope) | ✓ read only |
| Approve / reject payments, confirm / reject / cancel, edit contact, notes, check in | ✓ | ✓ (scope) | ✗ |
| Edit a program | every field | date, venue, rules (scope) | ✗ |
| CSV export | ✓ | ✓ (scope) | ✗ |
| Settings (master switch, UPI, contacts, banner) | ✓ | ✗ | ✗ |
| Merge college spellings | ✓ | ✗ | ✗ |
| Manage admins, read the audit log | ✓ | ✗ | ✗ |

Every page and every button re-checks this **on the server**, each time. Deactivating someone takes effect on their next click.

## Create the FIRST super admin (one time, no sign-up page exists)

1. Supabase → Authentication → Users → **Add user** → *Create new user*: email + a strong password, tick **Auto Confirm User**.
2. Supabase → SQL Editor:
   ```sql
   insert into public.admins (user_id, full_name, role)
   select id, 'Your Name', 'super_admin' from auth.users where email = 'you@example.com';
   ```
3. Sign in at `/admin/login`.

## Add coordinators and viewers

`/admin/users` → **Add an admin**: name, email, a temporary password (12+ characters), role, and the
programs they handle (select none = all). Give them the password privately (in person or a call, not a
group chat) and ask them to change it (Supabase → Authentication → the user → *Send password recovery*,
or you set a new one there). Deactivate with the **Active** tick; nothing is deleted.

## Day-to-day

- **Payments** (main screen): oldest first. Open one, compare the UTR, the payer's UPI ID / name and the amount
  with the college UPI / bank statement, then **Approve** (A) or **Reject** with a reason (R). J / K move through the list.
  Flags: *UTR used before* (same UTR on another registration), *Fee changed since registering*.
- **Registrations**: search by reference, name, college ID, phone, email or college; filter by program, status,
  college, dates; open a row for team members, payments, notes and actions. Export CSV.
- **Check-in** (event day): type the reference or phone → **Check in** (only confirmed registrations).
- **Scan QR** (registration desk, `/admin/scan`): press **Start camera** and point it at a student's pass
  (Chrome on Android; elsewhere use the phone's camera app, the QR is a link to this page, or type the reference).
  - Paid online / free / already paid: "Already saved", the receipt and **Check in**. Nothing is saved twice.
  - Chose cash: "Unpaid · collect ₹X". Take the cash, press **Cash received: save** (tick "Also check them in").
    It becomes Paid (cash), the receipt shows, the student's own page turns into their receipt, and a
    `Paid cash` row goes to the Google Sheets backup. The audit log records which admin saved it.
  - Viewers can look but not save. Coordinators only see their own programs.
  Undo is one tap. Attendance per program at the bottom.
- **Colleges**: colleges chosen from the list are counted on top and never merged. Typed names: spellings that look alike are grouped; tick and merge into one name (a bulk update of
  `registrations.college_name`, one audit entry per registration).
- **Programs**: fees in ₹. Opening needs: fee + *Fee confirmed* + team size (Individual, or Team min/max).
- **Settings**: master registration switch, UPI ID / payee for the payment step, public contacts, banner.
- **Audit log**: every change with who, when, before/after and IP. It cannot be edited or deleted.

## Test data (TEST MODE)

Registrations made while testing locally carry a yellow **TEST** badge. They are left out of the dashboard
numbers, revenue and the normal CSV export. Registrations → Test filter: show / hide / only.
Dashboard → **Test data** card: "Export test rows (CSV)" and, for super admins, **Delete all test
registrations** (type `DELETE TEST`, then confirm). It deletes only test rows; real registrations are never
touched, and every deleted row is kept in the audit log.

## Opening registration (checklist)

1. Coordinator confirms fee, team size, rules, date, venue, prizes → enter them in **Programs**, tick *Fee confirmed*, tick *Registration open*.
2. Upload the real UPI QR as `public/payments/upi-qr.png` (the placeholder was removed for release: until the real file exists, the payment step shows the UPI ID as text) and set the UPI ID in **Settings**.
3. **Settings** → *Registration open* (master switch).
4. In the code: `data/site.js` → `REGISTRATION_OPEN = true`, deploy.

## Two-factor sign-in (recommended for super admins)

Supabase supports TOTP (authenticator app) MFA on every project; it is **not wired into this panel yet**
(no enrol / challenge screens). Until it is: use long unique passwords and keep the number of super admins small.
