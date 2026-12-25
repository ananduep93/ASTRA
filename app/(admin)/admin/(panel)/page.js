// Home: what needs doing now, the key numbers, seats per program. Details tucked under "More numbers".
// Numbers come from SQL (public.admin_dashboard), scoped to the admin's programs, test rows excluded.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { rpc } from "@/lib/server/db";
import { Gate, Loading, Notice, fmtMoney } from "@/components/AdminUI";
import { deleteTestRegistrations } from "../actions";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Home" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}

async function Home({ searchParams }) {
  const [a, sp] = await Promise.all([requireAdmin(), searchParams]);
  if (a.state === "anon") return <Gate state="denied" />;
  if (a.state !== "ok") return <Gate state={a.state} />;
  const d = await rpc(a.db(), "admin_dashboard", { p_slugs: a.scope });
  if (!d?.totals) return <Gate state="unavailable" />;
  const t = d.totals;
  const maxDay = Math.max(1, ...d.per_day.map((x) => x.count));

  return (
    <>
      <div className="adm-head">
        <h1 className="adm-h1">Hello, {a.profile.full_name.split(" ")[0]}</h1>
        <p className="adm-sub">{a.scope ? `Your ${a.scope.length} program(s)` : "All programs"}</p>
      </div>
      <Notice sp={sp} />

      <div className="adm-big">
        <Link href="/admin/registrations?status=confirmed" className="adm-card adm-bigcard">
          <strong>{t.confirmed}</strong>
          <span>paid registration{t.confirmed === 1 ? "" : "s"}</span>
          <em>See the list →</em>
        </Link>
        <Link href="/admin/registrations?status=pending_payment" className="adm-card adm-bigcard">
          <strong>{t.unpaid ?? 0}</strong>
          <span>unpaid (registered, not paid yet)</span>
          <em>See the list →</em>
        </Link>
        <div className="adm-card adm-bigcard">
          <strong>{fmtMoney(d.revenue.confirmed_paise)}</strong>
          <span>money received</span>
          <em>{fmtMoney(d.revenue.unpaid_paise ?? 0)} still unpaid</em>
        </div>
      </div>
      {t.awaiting > 0 && (
        <p className="adm-sub" style={{ marginTop: "0.75rem" }}>
          {t.awaiting} UPI payment(s) waiting for verification. <Link href="/admin/payments">Check them →</Link>
        </p>
      )}

      <h2 className="adm-h2">Programs</h2>
      <div className="adm-scroll" style={{ marginTop: "0.5rem" }}>
        <table className="adm-table">
          <thead>
            <tr><th>Program</th><th>Registration</th><th>Paid</th><th>Unpaid</th><th>Seats left</th></tr>
          </thead>
          <tbody>
            {d.programs.map((p) => (
              <tr key={p.slug}>
                <td><Link href={`/admin/programs?slug=${p.slug}`}>{p.name}</Link></td>
                <td>{p.open ? "Open" : "Closed"}</td>
                <td>{p.confirmed}</td>
                <td>{p.unpaid ?? 0}</td>
                <td>{p.seats_left ?? "No limit"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="adm-card adm-details" style={{ marginTop: "1rem" }}>
        <summary>More numbers</summary>
        <div className="adm-grid" style={{ marginTop: "0.75rem" }}>
          {[["All registrations", t.all], ["Rejected", t.rejected], ["Expired", t.expired], ["Cancelled", t.cancelled], ["Checked in", t.checked_in]].map(([label, n]) => (
            <div key={label} className="adm-stat"><strong>{n}</strong><span>{label}</span></div>
          ))}
        </div>
        <div className="adm-row" style={{ marginTop: "1rem", alignItems: "start" }}>
          <section>
            <h3 className="adm-h3">Registrations per day (30 days)</h3>
            {d.per_day.length ? (
              <div className="adm-bars">
                {d.per_day.map((x) => (
                  <div key={x.day}><span>{x.day}</span><i style={{ width: `${(x.count / maxDay) * 100}%` }} aria-hidden="true" /><span>{x.count}</span></div>
                ))}
              </div>
            ) : <p className="adm-sub">None yet.</p>}
          </section>
          <section>
            <h3 className="adm-h3">Top colleges</h3>
            {d.top_colleges.length ? (
              <ol style={{ paddingLeft: "1.25rem" }}>{d.top_colleges.map((c) => <li key={c.id ?? c.name}>{c.name}{c.district ? `, ${c.district}` : ""} <span className="adm-sub">({c.count})</span></li>)}</ol>
            ) : <p className="adm-sub">None yet.</p>}
          </section>
        </div>
      </details>

      {d.test_rows > 0 && (
        <section className="adm-card adm-danger-zone" style={{ marginTop: "1rem" }} aria-labelledby="test-h">
          <h2 id="test-h" className="adm-h2" style={{ marginTop: 0 }}>Test data</h2>
          <p className="adm-sub">
            {d.test_rows} test registration(s) from TEST MODE. Not counted anywhere above.{" "}
            <Link href="/admin/registrations?test=only">See them</Link> · <a href="/admin/export?kind=test">Download (CSV)</a>
          </p>
          {a.profile.role === "super_admin" && (
            <form action={deleteTestRegistrations} className="adm-form" style={{ marginTop: "0.75rem" }}>
              <label className="adm-field">Type DELETE TEST to confirm<input name="confirm" autoComplete="off" required pattern="DELETE TEST" /></label>
              <div className="adm-actions">
                <ConfirmButton className="adm-btn adm-btn--danger" pendingText="Deleting…" message={`Permanently delete all ${d.test_rows} TEST registrations? Real registrations are not touched.`}>
                  Delete all test registrations
                </ConfirmButton>
              </div>
            </form>
          )}
        </section>
      )}
    </>
  );
}
