// GET /admin/export: CSV of the registrations matching the current filters (one row per
// registration, the same columns as the table). Super admins and coordinators only
// (coordinators: their programs). Cells starting with = + - @ are neutralised (spreadsheet
// formula injection). The export itself is audited.
// The normal export NEVER contains test rows. ?kind=test exports ONLY test rows (separate file).
import { getAdmin } from "@/lib/server/auth";
import { COLLEGE_JOIN, collegeOf } from "@/lib/collegeName";
import { readFilters, registrationsQuery, readAllRows, csvCell } from "@/lib/server/adminQueries";

const COLUMNS = [
  "reference", "program_name", "paid", "status", "student_name", "phone", "email", "college_name", "student_id", "course", "year",
  "is_team", "team_name", "team_members", "amount_rupees", "payment_method", "provider_order_id", "provider_payment_id", "payment_mode",
  "utr", "payer_upi_id", "payer_name", "paid_at_ist", "verified_at_ist", "reject_reason", "extra", "admin_notes", "checked_in_at_ist", "created_at_ist",
];

export async function GET(request) {
  const a = await getAdmin();
  if (a.state !== "ok" || !["super_admin", "coordinator"].includes(a.profile.role)) {
    return new Response("Not authorised", { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const c = a.db();
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const testExport = sp.kind === "test";
  const f = { ...readFilters(sp), test: testExport ? "only" : "hide" };
  const { data: rows, error } = await readAllRows(() => registrationsQuery(c, a, f, { paged: false, select: `*, ${COLLEGE_JOIN}` }));
  if (error) return new Response("Could not load registrations", { status: 500, headers: { "Cache-Control": "no-store" } });

  const ist = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "");
  const members = (list) =>
    (Array.isArray(list) ? list : []).map((m) => [m.name, m.phone, m.student_id && `ID ${m.student_id}`].filter(Boolean).join(" / ")).join("; ");
  const lines = rows.map((r) =>
    [
      r.reference, r.program_name, r.status === "confirmed" ? "Paid" : "Unpaid", r.status, r.student_name, r.phone, r.email, collegeOf(r), r.student_id, r.course, r.year,
      r.is_team ? "yes" : "no", r.team_name, members(r.team_members), (r.amount_paise / 100).toFixed(2), r.payment_method,
      r.provider_order_id, r.provider_payment_id, r.payment_mode, r.utr, r.payer_upi_id, r.payer_name, ist(r.paid_at), ist(r.verified_at), r.reject_reason,
      Object.entries(r.extra ?? {}).map(([k, v]) => `${k}: ${v}`).join("; "), r.admin_notes, ist(r.checked_in_at), ist(r.created_at),
    ]
      .map(csvCell)
      .join(",")
  );

  await c.from("audit_log").insert({
    actor: a.user.id, actor_email: a.user.email, action: testExport ? "registrations.export_test" : "registrations.export", entity: "registrations",
    after: { filters: f, rows: rows.length }, ip: a.ip,
  });

  return new Response("﻿" + [COLUMNS.join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${testExport ? "astra27-TEST-registrations.csv" : "astra27-registrations.csv"}"`,
      "Cache-Control": "no-store",
    },
  });
}
