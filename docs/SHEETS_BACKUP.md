# Google Sheets backup (add-only)

Every registration event is also written to a Google Sheet, as a second copy next to Supabase.
The website can only ADD rows there: it cannot edit, move or delete anything.

Sheet: **ASTRA 2027 Registrations Backup** in the organiser's Google Drive
(https://docs.google.com/spreadsheets/d/1tEt0uflJvGeqQz_tTCTU_6dlihxsj1T8RBsjVMK-nO4/edit).
Tabs: **Registrations** (real) and **Test rows** (local TEST MODE). Both tabs warn before a manual edit.

## What a row holds

Time (IST) · Event · Reference · Student name · Phone · Program · Paid / Unpaid · Payment · Amount (₹) ·
College · Class (course) · Year · Team name · Team members. No email, notes or payment IDs.

Rows are never updated, so one student can have several rows, oldest first:
`Registered` (Unpaid) → `Chose cash at desk` → `Paid cash`, or `Registered` → `Paid online`.
**The newest row for a reference is its current state.** Supabase (/admin) stays the source of truth.

## Why it is add-only

The website does not hold a Google account key. It sends each row to a small Google Apps Script that
lives inside the sheet (`scripts/google-sheets-backup.gs`). That script has one action: `appendRow`.
There is no code in it to change or delete rows, so even someone who stole the website's secret could
only add junk rows, never remove or alter real ones. Values starting with `=`, `+`, `-` or `@` are stored
as plain text (they can't run as formulas).

## One-time setup (5 minutes)

1. Open the sheet → **Extensions → Apps Script**.
2. Delete what is in `Code.gs`, paste the whole of `scripts/google-sheets-backup.gs`, press **Save**.
3. **Project Settings** (gear icon) → **Script properties** → **Add script property**:
   name `ASTRA_SECRET`, value = the `GOOGLE_SHEETS_BACKUP_SECRET` line from `.env.local`
   (64 characters; copy it from the file, don't retype it). Save.
4. **Deploy → New deployment** → type **Web app**:
   - Description: `ASTRA backup`
   - Execute as: **Me**
   - Who has access: **Anyone** (the secret is what keeps others out; Google requires "Anyone" for a server to call it)
   - **Deploy** → allow the permissions Google asks for (it is your own script) → copy the **Web app URL**
     (`https://script.google.com/macros/s/…/exec`).
5. Put that URL in `.env.local` as `GOOGLE_SHEETS_BACKUP_URL=…`, and add BOTH lines
   (`GOOGLE_SHEETS_BACKUP_URL`, `GOOGLE_SHEETS_BACKUP_SECRET`) in Vercel → Settings → Environment Variables.
6. Restart `npm run dev` (or redeploy). Register once in TEST MODE: a row appears in **Test rows**.

Until both values are set, the backup is simply off (registrations work exactly as before).

## If you change the script later

Deploy → **Manage deployments** → edit → Version: **New version**. The URL stays the same.

## Safety notes

- Don't share the sheet with edit access. View access is fine.
- If the secret ever leaks: make a new one (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`),
  update the Script property and both env files. Rows already in the sheet cannot be touched by it anyway.
- A backup row is sent after the student already got their answer, so a slow Google never slows a
  registration. If Google is down at that moment, that one row is missing from the backup (it is still in
  Supabase, and in the /admin CSV export). The server log says `[sheets] backup failed` when that happens.
