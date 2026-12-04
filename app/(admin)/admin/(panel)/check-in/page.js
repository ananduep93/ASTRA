// Check-in (event day, phone-first): search by reference or phone, check in / undo, attendance per program.
import { Suspense } from "react";
import { requireAdmin, canWrite } from "@/lib/server/auth";
import { rpc } from "@/lib/server/db";
import { checkIn } from "../../actions";
import { SubmitButton } from "@/components/AdminConfirm";
import { Gate, Loading, Notice, Empty, Badge, TestBadge, fmtDate, one } from "@/components/AdminUI";

export const metadata = { title: "Check-in" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <CheckIn searchParams={searchParams} />
    </Suspense>
  );
}

async function CheckIn({ searchParams }) {
  const sp = await searchParams;
  const a = await requireAdmin();
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const c = a.db();
  const raw = one(sp.q).trim().slice(0, 20);
  const ref = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  const digits = raw.replace(/\D/g, "").slice(-10);
  let rows = [];
  if (raw) {
    let q = c.from("registrations").select("id, reference, status, student_name, phone, team_name, checked_in_at, program_slug, program_name, is_test").limit(20);
    q = /^AST27-/.test(ref) || /[A-Z]/.test(ref) ? q.ilike("reference", `%${ref}%`) : digits.length >= 6 ? q.ilike("phone", `%${digits}%`) : q.eq("reference", "-");
    if (a.scope) q = q.in("program_slug", a.scope);
    const { data, error } = await q;
    if (error) return <Gate state="unavailable" />;
    rows = data;
  }
  const dash = await rpc(c, "admin_dashboard", { p_slugs: a.scope });
  const here = `/admin/check-in${raw ? `?q=${encodeURIComponent(raw)}` : ""}`;
  const write = canWrite(a);

  return (
    <>
      <div className="adm-head"><h1 className="adm-h1">Check-in</h1></div>
      <Notice sp={sp} />
      <form method="get" role="search" className="adm-card adm-form">
        <label className="adm-field">Reference or phone<input name="q" defaultValue={raw} inputMode="search" autoFocus autoComplete="off" maxLength={20} placeholder="AST27-… or 98765…" /></label>
        <div className="adm-actions"><button className="adm-btn" type="submit">Find</button></div>
      </form>

      {raw && (
        <div style={{ marginTop: "1rem", display: "grid", gap: "0.5rem" }}>
          {!rows.length && <Empty>No registration found for “{raw}”.</Empty>}
          {rows.map((r) => (
            <div key={r.id} className="adm-card">
              <div className="adm-head" style={{ marginBottom: "0.25rem" }}>
                <strong className="adm-mono">{r.reference}<TestBadge on={r.is_test} /></strong>
                <Badge status={r.status} />
              </div>
              <p>{r.student_name}{r.team_name ? ` · ${r.team_name}` : ""} · {r.program_name}</p>
              <p className="adm-sub">{r.checked_in_at ? `Checked in ${fmtDate(r.checked_in_at)}` : r.status === "confirmed" ? "Not checked in" : "Not confirmed: cannot check in"}</p>
              {write && (r.status === "confirmed" || r.checked_in_at) && (
                <form action={checkIn} className="adm-actions" style={{ marginTop: "0.5rem" }}>
                  <input type="hidden" name="registration_id" value={r.id} />
                  <input type="hidden" name="next" value={here} />
                  {r.checked_in_at ? (
                    <SubmitButton className="adm-btn adm-btn--ghost" name="undo" value="1" pendingText="Undoing…">Undo check-in</SubmitButton>
                  ) : (
                    <SubmitButton className="adm-btn" pendingText="Checking in…">Check in</SubmitButton>
                  )}
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      <h2 className="adm-h2">Attendance</h2>
      <div className="adm-scroll" style={{ marginTop: "0.5rem" }}>
        <table className="adm-table">
          <thead><tr><th>Program</th><th>Checked in</th><th>Confirmed</th></tr></thead>
          <tbody>
            {(dash?.programs ?? []).map((p) => (
              <tr key={p.slug}><td>{p.name}</td><td>{p.checked_in}</td><td>{p.confirmed}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
