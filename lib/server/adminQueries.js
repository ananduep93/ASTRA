/**
 * Registrations list query, shared by /admin/registrations and the CSV export. Filters come from the
 * URL and are whitelisted / sanitised here (the search text goes into a PostgREST filter string,
 * so only safe characters survive). Always limited to the admin's program scope.
 */
import "server-only";
import { COLLEGE_JOIN } from "../collegeName.js";

export const STATUSES = ["pending_payment", "confirmed", "cancelled", "rejected", "held", "payment_submitted", "expired"];
const SORTS = { created: "created_at", name: "student_name", status: "status", college: "college_name", reference: "reference" };
export const PAGE_SIZE = 25;
const one = (v) => String((Array.isArray(v) ? v[0] : v) ?? "");

export function readFilters(sp) {
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(one(v)) ? one(v) : "");
  return {
    program: one(sp.program).replace(/[^a-z0-9-]/g, "").slice(0, 60),
    status: STATUSES.includes(one(sp.status)) ? one(sp.status) : "",
    college: one(sp.college).replace(/[^\p{L}\p{N} .&'-]/gu, "").trim().slice(0, 80),
    q: one(sp.q).replace(/[^\p{L}\p{N} @.+-]/gu, "").trim().slice(0, 60),
    from: date(sp.from),
    to: date(sp.to),
    sort: SORTS[one(sp.sort)] ? one(sp.sort) : "created",
    dir: one(sp.dir) === "asc" ? "asc" : "desc",
    page: Math.max(1, Math.min(10000, parseInt(one(sp.page), 10) || 1)),
    test: ["hide", "only"].includes(one(sp.test)) ? one(sp.test) : "", // "" = show test rows too (with a badge)
  };
}

/** Builds the query (scoped to the admin's programs). */
export function registrationsQuery(client, a, f, { select, paged = true } = {}) {
  let q = client
    .from("registrations")
    .select(select ?? "id, reference, status, student_name, phone, email, college_name, student_id, course, year, is_team, team_name, team_members, amount_paise, provider_payment_id, utr, paid_at, created_at, checked_in_at, program_slug, program_name, is_test, " + COLLEGE_JOIN, paged ? { count: "exact" } : undefined);
  if (a.scope) q = q.in("program_slug", a.scope);
  if (f.program) q = q.eq("program_slug", f.program);
  if (f.status) q = q.eq("status", f.status);
  if (f.test === "hide") q = q.eq("is_test", false);
  if (f.test === "only") q = q.eq("is_test", true);
  // Search and sort use college_name: for a linked college it holds the name copied when they registered.
  if (f.college) q = q.ilike("college_name", `%${f.college}%`);
  if (f.q) {
    const s = f.q.replace(/[%,()]/g, "");
    const digits = s.replace(/\D/g, "");
    const parts = [`reference.ilike.%${s}%`, `student_name.ilike.%${s}%`, `student_id.ilike.%${s}%`, `email.ilike.%${s}%`, `college_name.ilike.%${s}%`];
    if (digits.length >= 4) parts.push(`phone.ilike.%${digits.slice(-10)}%`);
    q = q.or(parts.join(","));
  }
  // Dates are India time: from 00:00 IST to the end of the "to" day.
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to) q = q.lte("created_at", `${f.to}T23:59:59.999+05:30`);
  q = q.order(SORTS[f.sort], { ascending: f.dir === "asc" }).order("id");
  if (paged) q = q.range((f.page - 1) * PAGE_SIZE, f.page * PAGE_SIZE - 1);
  return q;
}

const READ_SIZE = 1000; // Supabase normally returns at most 1000 rows per request

/**
 * Every row of a query, read in pages: { data, error }, like a normal Supabase answer.
 * makeQuery builds the query afresh for each page and must have a fixed order (end with a unique
 * column such as id), or rows could repeat or go missing between pages.
 * Moves on by what really came back and stops at an empty page, so a lower server limit works too.
 */
export async function readAllRows(makeQuery) {
  const all = [];
  for (;;) {
    const { data, error } = await makeQuery().range(all.length, all.length + READ_SIZE - 1);
    if (error) return { data: null, error };
    if (!data.length) return { data: all, error: null };
    for (const row of data) all.push(row);
  }
}

/** The college of every registration in the admin's programs (for /admin/colleges). */
export function readCollegeRows(client, a) {
  return readAllRows(() => {
    const q = client.from("registrations").select(`college_name, ${COLLEGE_JOIN}`).order("id");
    return a.scope ? q.in("program_slug", a.scope) : q;
  });
}

/** CSV cell: quoted, and a leading = + - @ (or tab / CR) neutralised so spreadsheets don't run it. */
export function csvCell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
