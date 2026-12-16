// Audit log (super admin, read-only): who changed what, before / after, from which IP.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { Gate, Loading, Empty, fmtDate, hrefWith, one } from "@/components/AdminUI";

export const metadata = { title: "Audit log" };
const PAGE = 50;

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}

/** Only the fields that changed. */
function diff(before, after) {
  if (!before || !after) return Object.entries(after ?? before ?? {}).filter(([k]) => !["updated_at", "created_at"].includes(k));
  return Object.keys(after).filter((k) => k !== "updated_at" && JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => [k, `${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`]);
}

async function Audit({ searchParams }) {
  const sp = await searchParams;
  const a = await requireAdmin(["super_admin"]);
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const clean = (v) => one(v).replace(/[^\w@.+-]/g, "").slice(0, 80);
  const f = { actor: clean(sp.actor), action: clean(sp.action), entity: clean(sp.entity), from: /^\d{4}-\d{2}-\d{2}$/.test(one(sp.from)) ? one(sp.from) : "", to: /^\d{4}-\d{2}-\d{2}$/.test(one(sp.to)) ? one(sp.to) : "" };
  const page = Math.max(1, parseInt(one(sp.page), 10) || 1);
  let q = a.db().from("audit_log").select("*", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (f.actor) q = q.ilike("actor_email", `%${f.actor}%`);
  if (f.action) q = q.ilike("action", `${f.action}%`);
  if (f.entity) q = q.eq("entity", f.entity);
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to) q = q.lte("created_at", `${f.to}T23:59:59.999+05:30`);
  const { data: rows, count, error } = await q;
  if (error) return <Gate state="unavailable" />;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));

  return (
    <>
      <div className="adm-head"><h1 className="adm-h1">Audit log</h1><p className="adm-sub">{count ?? 0} entries · append-only</p></div>
      <form method="get" className="adm-card adm-form" style={{ marginBottom: "1rem" }}>
        <div className="adm-row">
          <label className="adm-field">Actor email<input name="actor" defaultValue={f.actor} /></label>
          <label className="adm-field">Action starts with<input name="action" defaultValue={f.action} placeholder="payment., registration." /></label>
          <label className="adm-field">Entity
            <select name="entity" defaultValue={f.entity}>
              <option value="">All</option>
              {["registrations", "programs", "site_settings", "admins"].map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
          <label className="adm-field">From<input type="date" name="from" defaultValue={f.from} /></label>
          <label className="adm-field">To<input type="date" name="to" defaultValue={f.to} /></label>
        </div>
        <div className="adm-actions"><button className="adm-btn" type="submit">Filter</button><Link className="adm-btn adm-btn--ghost" href="/admin/audit">Clear</Link></div>
      </form>
      {!rows.length ? (
        <Empty>No entries match.</Empty>
      ) : (
        <div className="adm-scroll">
          <table className="adm-table adm-table--cards">
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Changes</th><th>IP</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="adm-c-key">{fmtDate(r.created_at)}</td>
                  <td data-label="Who">{r.actor_email ?? (r.actor ? r.actor.slice(0, 8) : "participant / system")}</td>
                  <td className="adm-mono" data-label="Action">{r.action}</td>
                  <td className="adm-mono" data-label="Entity">{r.entity}{r.entity_id ? ` ${String(r.entity_id).slice(0, 8)}` : ""}</td>
                  <td className="adm-mono" data-label="Changes" style={{ maxWidth: "28rem", overflowWrap: "anywhere" }}>
                    {diff(r.before, r.after).slice(0, 8).map(([k, v]) => <div key={k}>{k}: {typeof v === "string" ? v : JSON.stringify(v)}</div>)}
                  </td>
                  <td className="adm-mono" data-label="IP">{r.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="adm-pager">
        <span />
        <span className="adm-actions">
          {page > 1 && <Link className="adm-btn adm-btn--ghost" href={hrefWith("/admin/audit", sp, { page: page - 1 })}>← Newer</Link>}
          <span className="adm-sub">Page {page} of {pages}</span>
          {page < pages && <Link className="adm-btn adm-btn--ghost" href={hrefWith("/admin/audit", sp, { page: page + 1 })}>Older →</Link>}
        </span>
      </div>
    </>
  );
}
