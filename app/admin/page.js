// Admin dashboard. Every request is checked on the server: signed in AND listed in
// admin_profiles. The data itself is also protected by RLS in the database.
import { Suspense } from "react";
import { getAdmin } from "@/lib/supabase/server";
import { readFilters, fetchRegistrations, STATUSES } from "@/lib/adminQuery";
import { AdminLogin, SignOut, ReviewPayment } from "@/components/Admin/AdminClient";
import { rupeesText } from "@/lib/money";

export default function AdminPage({ searchParams }) {
  return (
    <Suspense fallback={<p className="reg-note">Loading…</p>}>
      <Admin searchParams={searchParams} />
    </Suspense>
  );
}

async function Admin({ searchParams }) {
  const { sb, admin, user } = await getAdmin();
  if (!sb) return <p className="reg-error">Supabase is not configured (see .env.example).</p>;
  if (!admin) {
    return (
      <section className="adm-login">
        <h1 className="reg-title">Admin</h1>
        {user ? (
          <>
            <p className="reg-error">This account ({user.email}) is not an admin.</p>
            <SignOut />
          </>
        ) : (
          <AdminLogin />
        )}
      </section>
    );
  }

  const f = readFilters(await searchParams);
  const [{ rows, error }, { data: programs }, { data: counts }] = await Promise.all([
    fetchRegistrations(sb, f),
    sb.rpc("get_programs"),
    sb.from("registrations").select("status, programs!inner(slug)").limit(10000),
  ]);

  const tally = {};
  for (const r of counts ?? []) {
    const t = (tally[r.programs.slug] ??= {});
    t[r.status] = (t[r.status] ?? 0) + 1;
  }
  const exportQs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const canReview = admin.role === "admin";

  return (
    <>
      <header className="adm-head">
        <h1 className="reg-title">Admin</h1>
        <p className="reg-note">
          {admin.user.email} · {admin.role}
        </p>
        <SignOut />
      </header>

      <section aria-labelledby="adm-seats">
        <h2 id="adm-seats" className="reg-h reg-h--small">Programs and seats</h2>
        <div className="adm-scroll">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Program</th><th>Open</th><th>Fee</th><th>Capacity</th><th>Seats left</th>
                <th>Held</th><th>Awaiting</th><th>Confirmed</th><th>Draft data</th>
              </tr>
            </thead>
            <tbody>
              {(programs ?? []).map((p) => (
                <tr key={p.slug}>
                  <td>{p.name}</td>
                  <td>{p.registration_open ? "Yes" : "No"}</td>
                  <td>{p.fee_paise == null ? "TBA" : rupeesText(p.fee_paise)}</td>
                  <td>{p.capacity ?? "Unlimited"}</td>
                  <td>{p.seats_left ?? "–"}</td>
                  <td>{tally[p.slug]?.held ?? 0}</td>
                  <td>{tally[p.slug]?.payment_submitted ?? 0}</td>
                  <td>{tally[p.slug]?.confirmed ?? 0}</td>
                  <td>{p.needs_confirmation ? "Needs confirmation" : "Confirmed"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="adm-regs">
        <h2 id="adm-regs" className="reg-h reg-h--small">Registrations</h2>
        <form className="adm-filters" method="get">
          <label>
            Program
            <select name="program" defaultValue={f.program}>
              <option value="">All</option>
              {(programs ?? []).map((p) => (
                <option key={p.slug} value={p.slug}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={f.status}>
              <option value="">All</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s.replace("_", " ")}</option>
              ))}
            </select>
          </label>
          <label>
            College
            <input name="college" defaultValue={f.college} maxLength={80} />
          </label>
          <label>
            Reference or phone
            <input name="q" defaultValue={f.q} maxLength={20} />
          </label>
          <div className="reg-actions">
            <button type="submit" className="reg-btn">Filter</button>
            <a className="reg-btn reg-btn--ghost" href={`/admin/export${exportQs ? `?${exportQs}` : ""}`}>Export CSV</a>
          </div>
        </form>

        {error && <p className="reg-error">Could not load registrations.</p>}
        <p className="reg-note">{rows.length} shown (newest first, max 500)</p>

        <ul className="adm-list">
          {rows.map((r) => {
            const pay = [...(r.payments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
            return (
              <li key={r.id} className="adm-row" data-status={r.status}>
                <div className="adm-row-top">
                  <strong className="reg-mono">{r.reference}</strong>
                  <span className="adm-status">{r.status.replace("_", " ")}</span>
                </div>
                <p>
                  {r.programs.name} · {rupeesText(r.amount_paise)} · {new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                </p>
                <p>
                  {r.contact_name} · <a href={`tel:+91${r.contact_phone}`}>{r.contact_phone}</a> · {r.contact_email}
                </p>
                <p>{r.college_name}{r.team_name ? ` · Team: ${r.team_name}` : ""}</p>
                {r.registration_members?.length > 0 && (
                  <p className="reg-note">
                    Members:{" "}
                    {[...r.registration_members]
                      .sort((a, b) => a.position - b.position)
                      .map((m) => `${m.name}${m.phone ? ` (${m.phone})` : ""}`)
                      .join(", ")}
                  </p>
                )}
                {pay && (
                  <p className="reg-note">
                    UTR <span className="reg-mono">{pay.utr}</span> · {pay.status}
                    {pay.reason ? ` · ${pay.reason}` : ""}
                  </p>
                )}
                {r.status_reason && <p className="reg-note">Note: {r.status_reason}</p>}
                {canReview && pay?.status === "submitted" && <ReviewPayment paymentId={pay.id} />}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
