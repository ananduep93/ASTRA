/**
 * Google Sheets backup (ADD-ONLY). Server-only.
 *
 * After each registration event (registered, paid online, paid cash) the server reads the row from
 * Supabase and sends the important columns to a Google Apps Script web app inside the backup sheet
 * (scripts/google-sheets-backup.gs). That script can only append a row: no edit, no delete.
 * Rows are never updated, so a student who registers and then pays appears twice (Unpaid, then Paid):
 * the newest row for a reference is the current state.
 *
 * It runs AFTER the response is sent (next/server `after`), so a slow or broken Google never slows
 * or breaks a registration. Supabase stays the source of truth; a failed backup is logged (no data).
 */
import "server-only";
import { after } from "next/server";
import { db } from "./db.js";
import { env, hasSheetsBackup } from "./env.js";
import { rowFor } from "./sheetsRow.js";
import { COLLEGE_JOIN } from "../collegeName.js";

const FIELDS = "reference, student_name, phone, program_name, status, payment_method, payment_provider, payment_mode, amount_paise, college_name, course, year, team_name, team_members, is_test, " + COLLEGE_JOIN;

async function send(reference, event) {
  const client = db({ ip: "sheets-backup" });
  if (!client) return;
  const { data: r, error } = await client.from("registrations").select(FIELDS).eq("reference", reference).maybeSingle();
  if (error || !r) return console.error("[sheets] row not found for backup");
  try {
    const res = await fetch(env.sheetsBackupUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: env.sheetsBackupSecret, test: r.is_test, row: rowFor(r, event) }),
      redirect: "follow", // Apps Script answers from a redirect URL
      signal: AbortSignal.timeout(15000),
    });
    const out = await res.json().catch(() => null);
    if (!out?.ok) console.error(`[sheets] backup refused: ${out?.error ?? res.status}`);
  } catch {
    console.error("[sheets] backup failed (network)"); // no details: they can include row data
  }
}

/**
 * Queue a backup row for this reference, sent after the response. Never throws.
 * event: "Registered" | "Paid online" | "Paid cash" | "Chose cash" ...
 */
export function backupLater(reference, event) {
  if (!hasSheetsBackup() || !reference) return;
  try {
    after(() => send(reference, event));
  } catch {
    // Outside a request (should not happen): send now, without waiting.
    send(reference, event).catch(() => {});
  }
}
