// Colleges: the listed colleges people chose, then every name people TYPED, grouped when they look like the same college.
// Super admins can merge spellings into one name (audited; registrations keep everything else).
import { COLLEGE_JOIN, collegeOf } from "@/lib/collegeName";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/server/auth";
import { mergeColleges } from "../../actions";
import { Gate, Loading, Notice, Empty } from "@/components/AdminUI";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Colleges" };

// "Don Bosco College, Mampetta" ~ "don bosco clg mampetta"
const STOP = /\b(college|clg|coll|of|the|and|arts|science|sciences)\b/g;
const keyOf = (name) => name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(STOP, " ").replace(/\s+/g, " ").trim();

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Colleges searchParams={searchParams} />
    </Suspense>
  );
}

async function Colleges({ searchParams }) {
  const a = await requireAdmin();
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  let q = a.db().from("registrations").select(`college_name, ${COLLEGE_JOIN}`).limit(10000);
  if (a.scope) q = q.in("program_slug", a.scope);
  const { data, error } = await q;
  if (error) return <Gate state="unavailable" />;
  const counts = new Map();
  const listed = new Map();
  for (const r of data) {
    if (r.college_id) listed.set(r.college_id, { name: collegeOf(r), district: r.college?.district, n: (listed.get(r.college_id)?.n ?? 0) + 1 });
    else counts.set(collegeOf(r), (counts.get(collegeOf(r)) ?? 0) + 1);
  }
  const chosen = [...listed].sort((x, y) => y[1].n - x[1].n);
  const groups = new Map();
  for (const [name, n] of counts) {
    const k = keyOf(name) || name.toLowerCase();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ name, n });
  }
  const list = [...groups.values()]
    .map((g) => g.sort((x, y) => y.n - x.n))
    .sort((x, y) => (y.length > 1) - (x.length > 1) || y.reduce((s, c) => s + c.n, 0) - x.reduce((s, c) => s + c.n, 0));
  const isSuper = a.profile.role === "super_admin";

  return (
    <>
      <div className="adm-head">
        <h1 className="adm-h1">Colleges</h1>
        <p className="adm-sub">{chosen.length} from the list, {counts.size} typed. Groups with several spellings are listed first.</p>
      </div>
      <Notice sp={await searchParams} />
      {chosen.length > 0 && (
        <section className="adm-card" style={{ marginBottom: "0.75rem" }}>
          <h2 className="adm-h2" style={{ marginTop: 0 }}>Chosen from the list</h2>
          <ul>{chosen.map(([id, c]) => <li key={id}>{c.name}{c.district ? `, ${c.district}` : ""} <span className="adm-sub">({c.n})</span></li>)}</ul>
        </section>
      )}
      {!list.length ? chosen.length > 0 ? null : (
        <Empty>No registrations yet.</Empty>
      ) : (
        <div style={{ display: "grid", gap: "0.75rem" }}>
          {list.map((g) => (
            <form key={g[0].name} action={mergeColleges} className="adm-card adm-form">
              <fieldset style={{ border: 0, padding: 0, display: "grid", gap: "0.25rem" }}>
                <legend className="sr-only">Spellings</legend>
                {g.map((c) => (
                  <label key={c.name} className="adm-check">
                    {isSuper && g.length > 1 && <input type="checkbox" name="from" value={c.name} defaultChecked />}
                    <span>{c.name} <span className="adm-sub">({c.n})</span></span>
                  </label>
                ))}
              </fieldset>
              {isSuper && g.length > 1 && (
                <div className="adm-row">
                  <label className="adm-field">Merge the ticked spellings into<input name="to" defaultValue={g[0].name} required minLength={2} maxLength={160} /></label>
                  <div className="adm-actions">
                    <ConfirmButton className="adm-btn" message="Merge these spellings? Registrations are updated (audited).">Merge</ConfirmButton>
                  </div>
                </div>
              )}
            </form>
          ))}
        </div>
      )}
    </>
  );
}
