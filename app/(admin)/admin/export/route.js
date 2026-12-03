// GET /admin/export: CSV of the registrations matching the current filters.
// Super admins and coordinators only (coordinators: their programs). Cells starting with
// = + - @ are neutralised (spreadsheet formula injection). The export itself is audited.
import { getAdmin } from "@/lib/server/auth";
import { readFilters, registrationsQuery, csvCell } from "@/lib/server/adminQueries";

export async function GET(request) {
  const a = await getAdmin();
  if (a.state !== "ok" || !["super_admin", "coordinator"].includes(a.profile.role)) {
    return new Response("Not authorised", { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const c = a.db();
  const f = readFilters(Object.fromEntries(new URL(request.url).searchParams));
  let pq = c.from("programs").select("id, slug");
  if (a.scope) pq = pq.in("id", a.scope);
  const { data: programs } = await pq;
  const { data: rows, error } = await registrationsQuery(c, a, f, programs ?? [], {
    paged: false,
    select:
      "reference, status, status_reason, contact_name, phone, email, college_name, team_name, amount_paise, extra, created_at, checked_in_at, admin_notes, programs(name), registration_members(position, name, phone), payments(utr, status, created_at)",
  }).limit(10000);
  if (error) return new Response("Could not load registrations", { status: 500, headers: { "Cache-Control": "no-store" } });

  const head = ["reference", "program", "status", "status_reason", "amount_rupees", "contact_name", "phone", "email", "college",
    "course_year", "extra", "team_name", "members", "utr", "payment_status", "created_at_ist", "checked_in_at_ist", "admin_notes"];
  const ist = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "");
  const lines = rows.map((r) => {
    const pay = [...(r.payments ?? [])].sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
    const { course_year, ...rest } = r.extra ?? {};
    return [
      r.reference, r.programs?.name, r.status, r.status_reason, (r.amount_paise / 100).toFixed(2), r.contact_name, r.phone, r.email,
      r.college_name, course_year, Object.entries(rest).map(([k, v]) => `${k}: ${v}`).join("; "), r.team_name,
      [...(r.registration_members ?? [])].sort((x, y) => x.position - y.position).map((m) => `${m.name}${m.phone ? ` (${m.phone})` : ""}`).join("; "),
      pay?.utr, pay?.status, ist(r.created_at), ist(r.checked_in_at), r.admin_notes,
    ].map(csvCell).join(",");
  });

  await c.from("audit_logs").insert({
    actor: a.user.id, actor_email: a.user.email, action: "registrations.export", entity: "registrations",
    after: { filters: f, rows: rows.length }, ip: a.ip,
  });

  return new Response("﻿" + [head.join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="astra27-registrations.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
