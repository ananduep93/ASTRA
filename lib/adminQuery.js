/**
 * Shared by the admin page and the CSV export: read the filters from the URL and
 * build the registrations query. Runs on the server with the admin's own session,
 * so the database's RLS decides what is returned.
 */
import "server-only";

export const STATUSES = ["held", "pending_payment", "payment_submitted", "confirmed", "rejected", "expired", "cancelled"];

const one = (v) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Only safe characters survive (the search goes into a PostgREST filter string). */
export function readFilters(sp) {
  return {
    program: one(sp.program).replace(/[^a-z0-9-]/g, "").slice(0, 60),
    status: STATUSES.includes(one(sp.status)) ? one(sp.status) : "",
    college: one(sp.college).replace(/[^A-Za-z0-9 .&'-]/g, "").trim().slice(0, 80),
    q: one(sp.q).replace(/[^A-Za-z0-9-]/g, "").slice(0, 20),
  };
}

export async function fetchRegistrations(sb, f, limit = 500) {
  let query = sb
    .from("registrations")
    .select(
      "id, reference, status, status_reason, contact_name, contact_phone, contact_email, college_name, team_name, amount_paise, created_at, " +
        "programs!inner(slug, name), payments(id, utr, status, amount_paise, reason, created_at, verified_at), registration_members(position, name, phone)"
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (f.program) query = query.eq("programs.slug", f.program);
  if (f.status) query = query.eq("status", f.status);
  if (f.college) query = query.ilike("college_name", `%${f.college}%`);
  if (f.q) query = query.or(`reference.ilike.%${f.q}%,contact_phone.ilike.%${f.q}%`);
  const { data, error } = await query;
  return { rows: data ?? [], error: Boolean(error) };
}

/** CSV cell: quoted, and never starting with = + - @ (stops spreadsheet formula injection). */
export function csvCell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
