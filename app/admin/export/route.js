// CSV export of the filtered registrations. Same server-side admin check as the page.
import { getAdmin } from "@/lib/supabase/server";
import { readFilters, fetchRegistrations, csvCell } from "@/lib/adminQuery";

export async function GET(request) {
  const { sb, admin } = await getAdmin();
  if (!admin) return new Response("Not authorised", { status: 403 });

  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const { rows, error } = await fetchRegistrations(sb, readFilters(sp), 10000);
  if (error) return new Response("Could not load registrations", { status: 500 });

  const head = ["reference", "program", "status", "amount_rupees", "contact_name", "contact_phone", "contact_email",
    "college", "team_name", "members", "utr", "payment_status", "reason", "created_at"];
  const lines = rows.map((r) => {
    const pay = [...(r.payments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const members = [...(r.registration_members ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((m) => `${m.name}${m.phone ? ` (${m.phone})` : ""}`)
      .join("; ");
    return [r.reference, r.programs.name, r.status, (r.amount_paise / 100).toFixed(2), r.contact_name, r.contact_phone,
      r.contact_email, r.college_name, r.team_name, members, pay?.utr, pay?.status, pay?.reason ?? r.status_reason, r.created_at]
      .map(csvCell)
      .join(",");
  });
  const csv = "﻿" + [head.join(","), ...lines].join("\r\n"); // BOM: Excel opens it as UTF-8

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="astra27-registrations.csv"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
