// Dashboard: totals, revenue, seats per program, registrations per day, top colleges.
// Computed on the server in SQL (public.admin_dashboard), scoped to the admin's programs.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { rpc } from "@/lib/server/db";
import { Gate, Loading, Notice, fmtMoney } from "@/components/AdminUI";
import { deleteTestRegistrations } from "../actions";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Dashboard" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }) {
  const a = await requireAdmin();
  if (a.state === "anon") return <Gate state="denied" />;
  if (a.state !== "ok") return <Gate state={a.state} />;
  const d = await rpc(a.db(), "admin_dashboard", { p_slugs: a.scope });
  if (!d?.totals) return <Gate state="unavailable" />;
  const t = d.totals;
  const maxDay = Math.max(1, ...d.per_day.map((x) => x.count));

  return (
    <>
      <div className="adm-head">
        <h1 className="adm-h1">Dashboard</h1>
        <p className="adm-sub">{a.scope ? `Your ${a.scope.length} program(s)` : "All programs"}</p>
      </div>
      <Notice sp={await searchParams} />
      <div className="adm-grid">
        {[
          ["Registrations", t.all],
          ["Confirmed", t.confirmed],
          ["Awaiting verification", t.awaiting, "/admin/payments"],
          ["Seat held (unpaid)", t.held],
          ["Rejected", t.rejected],
          ["Expired", t.expired],
          ["Cancelled", t.cancelled],
          ["Checked in", t.checked_in],
        ].map(([label, n, href]) => (
          <div key={label} className="adm-card adm-stat">
            <strong>{n}</strong>
            <span>{href ? <Link href={href}>{label}</Link> : label}</span>
          </div>
        ))}
        <div className="adm-card adm-stat">
          <strong>{fmtMoney(d.revenue.confirmed_paise)}</strong>
          <span>Revenue confirmed</span>
        </div>
        <div className="adm-card adm-stat">
          <strong>{fmtMoney(d.revenue.pending_paise)}</strong>
          <span>Pending verification</span>
        </div>
      </div>

      {d.test_rows > 0 && (
        <section className="adm-card adm-danger-zone" style={{ marginTop: "1rem" }} aria-labelledby="test-h">
          <h2 id="test-h" className="adm-h2" style={{ marginTop: 0 }}>Test data</h2>
          <p className="adm-sub">
            {d.test_rows} test registration(s) (made in TEST MODE). They are NOT counted in the numbers above, the revenue or the normal CSV export.{" "}
            <Link href="/admin/registrations?test=only">See them</Link> · <a href="/admin/export?kind=test">Export test rows (CSV)</a>
          </p>
          {a.profile.role === "super_admin" && (
            <form action={deleteTestRegistrations} className="adm-form" style={{ marginTop: "0.75rem" }}>
              <label className="adm-field">Type DELETE TEST to confirm<input name="confirm" autoComplete="off" required pattern="DELETE TEST" /></label>
              <div className="adm-actions">
                <ConfirmButton className="adm-btn adm-btn--danger" message={`Permanently delete all ${d.test_rows} TEST registrations? Real registrations are not touched. This cannot be undone.`}>
                  Delete all test registrations
                </ConfirmButton>
              </div>
            </form>
          )}
        </section>
      )}

      <h2 className="adm-h2">Seats per program</h2>
      <div className="adm-scroll" style={{ marginTop: "0.5rem" }}>
        <table className="adm-table">
          <thead>
            <tr><th>Program</th><th>Open</th><th>Capacity</th><th>Seats left</th><th>Confirmed</th><th>Awaiting</th><th>Checked in</th></tr>
          </thead>
          <tbody>
            {d.programs.map((p) => (
              <tr key={p.slug}>
                <td><Link href={`/admin/programs?slug=${p.slug}`}>{p.name}</Link></td>
                <td>{p.open ? "Yes" : "No"}</td>
                <td>{p.capacity ?? "Unlimited"}</td>
                <td>{p.seats_left ?? "–"}</td>
                <td>{p.confirmed}</td>
                <td>{p.awaiting}</td>
                <td>{p.checked_in}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="adm-row" style={{ marginTop: "1rem", alignItems: "start" }}>
        <section className="adm-card">
          <h2 className="adm-h2" style={{ marginTop: 0 }}>Registrations per day (30 days)</h2>
          {d.per_day.length ? (
            <div className="adm-bars" style={{ marginTop: "0.5rem" }}>
              {d.per_day.map((x) => (
                <div key={x.day}>
                  <span>{x.day}</span>
                  <i style={{ width: `${(x.count / maxDay) * 100}%` }} aria-hidden="true" />
                  <span>{x.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="adm-sub">No registrations yet.</p>
          )}
        </section>
        <section className="adm-card">
          <h2 className="adm-h2" style={{ marginTop: 0 }}>Top colleges</h2>
          {d.top_colleges.length ? (
            <ol style={{ marginTop: "0.5rem", paddingLeft: "1.25rem" }}>
              {d.top_colleges.map((c) => (
                <li key={c.name}>{c.name} <span className="adm-sub">({c.count})</span></li>
              ))}
            </ol>
          ) : (
            <p className="adm-sub">No registrations yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
