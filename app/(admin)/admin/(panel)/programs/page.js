// Programs: everything the public sees about a program, and its registration switch.
// Super admin: all fields. Coordinator: rules / date / venue of their own programs. Viewer: read only.
// Changing a fee after people registered needs an explicit tick; they keep the amount they registered with.
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin, inScope } from "@/lib/server/auth";
import { updateProgram } from "../../actions";
import { Gate, Loading, Notice, fmtMoney, one } from "@/components/AdminUI";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Programs" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Programs searchParams={searchParams} />
    </Suspense>
  );
}

const rs = (paise) => (paise == null ? "" : String(paise / 100));

async function Programs({ searchParams }) {
  const sp = await searchParams;
  const a = await requireAdmin();
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const slug = one(sp.slug);
  let q = a.db().from("programs").select("*").order("name");
  if (a.scope) q = q.in("slug", a.scope);
  // The list and the registration count at the same time (each is a round trip).
  const [{ data: programs, error }, countRes] = await Promise.all([
    q,
    slug ? a.db().from("registrations").select("id", { count: "exact", head: true }).eq("program_slug", slug).eq("is_test", false) : Promise.resolve({ count: 0 }),
  ]);
  if (error) return <Gate state="unavailable" />;
  const p = programs.find((x) => x.slug === slug);
  const role = a.profile.role;
  const full = role === "super_admin";
  const canEdit = role !== "viewer" && p && inScope(a, p.slug);
  const regCount = countRes.count ?? 0;
  const here = `/admin/programs?slug=${slug}`;

  return (
    <>
      <div className="adm-head">
        <h1 className="adm-h1">Programs</h1>
        <p className="adm-sub">Pick a program to edit it. A program takes registrations only when it is open here AND the main switch in Settings is on.</p>
      </div>
      <Notice sp={sp} />
      <div className="adm-split">
        <div className="adm-scroll">
          <table className="adm-table">
            <thead><tr><th>Program</th><th>Fee</th><th>Team</th><th>Capacity</th><th>Open</th></tr></thead>
            <tbody>
              {programs.map((x) => (
                <tr key={x.slug} aria-current={x.slug === slug ? "true" : undefined}>
                  <td><Link href={`/admin/programs?slug=${x.slug}`}>{x.name}</Link></td>
                  <td>{fmtMoney(x.fee_paise)} {x.fee_paise != null && !x.fee_confirmed && <span className="adm-flag">draft</span>}</td>
                  <td>{x.is_team == null ? "?" : x.is_team ? `${x.min_team ?? "?"}–${x.max_team ?? "?"}` : "Individual"}</td>
                  <td>{x.capacity ?? "Unlimited"}</td>
                  <td>{x.registration_open ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {p ? (
          <section className="adm-card adm-detail" aria-labelledby="prog-h">
            <h2 id="prog-h" className="adm-h2" style={{ marginTop: 0 }}>{p.name}</h2>
            <p className="adm-sub">{regCount} registration(s)</p>
            {p.needs_confirmation && <p className="adm-notice" data-kind="err">To confirm: {p.needs_confirmation}</p>}
            <form action={updateProgram} className="adm-form" style={{ marginTop: "0.75rem" }}>
              <input type="hidden" name="slug" value={p.slug} />
              <input type="hidden" name="next" value={here} />
              <fieldset className="adm-form" disabled={!canEdit || !full} style={{ border: 0, padding: 0 }}>
                <div className="adm-row">
                  <label className="adm-field">Fee (₹)<input name="fee" inputMode="decimal" defaultValue={rs(p.fee_paise)} /></label>
                  <label className="adm-check"><input type="checkbox" name="fee_confirmed" defaultChecked={p.fee_confirmed} /> Fee confirmed</label>
                </div>
                <div className="adm-row">
                  <label className="adm-field">Entry
                    <select name="is_team" defaultValue={p.is_team == null ? "" : p.is_team ? "team" : "individual"}>
                      <option value="">Not confirmed</option>
                      <option value="individual">Individual</option>
                      <option value="team">Team</option>
                    </select>
                  </label>
                  <label className="adm-field">Team min<input name="min_team" inputMode="numeric" defaultValue={p.min_team ?? ""} /></label>
                  <label className="adm-field">Team max<input name="max_team" inputMode="numeric" defaultValue={p.max_team ?? ""} /></label>
                  <label className="adm-field">Capacity (empty = unlimited)<input name="capacity" inputMode="numeric" defaultValue={p.capacity ?? ""} /></label>
                </div>
                <div className="adm-row">
                  <label className="adm-field">1st prize (₹)<input name="prize_first" inputMode="numeric" defaultValue={p.prize_first ?? ""} /></label>
                  <label className="adm-field">2nd prize (₹)<input name="prize_second" inputMode="numeric" defaultValue={p.prize_second ?? ""} /></label>
                </div>
                <div className="adm-row">
                  <label className="adm-field">Coordinator name<input name="coordinator_name" maxLength={80} defaultValue={p.coordinator_name ?? ""} /></label>
                  <label className="adm-field">Coordinator phone<input name="coordinator_phone" type="tel" maxLength={20} defaultValue={p.coordinator_phone ?? ""} /></label>
                </div>
              </fieldset>
              <fieldset className="adm-form" disabled={!canEdit} style={{ border: 0, padding: 0 }}>
                <div className="adm-row">
                  <label className="adm-field">Date<input name="event_date" maxLength={120} defaultValue={p.event_date ?? ""} placeholder="e.g. 14 Feb 2027, 10:00" /></label>
                  <label className="adm-field">Venue<input name="venue" maxLength={160} defaultValue={p.venue ?? ""} /></label>
                </div>
                <label className="adm-field">Rules<textarea name="rules" maxLength={4000} defaultValue={p.rules ?? ""} /></label>
              </fieldset>
              {full && canEdit && (
                <>
                  <label className="adm-check"><input type="checkbox" name="registration_open" defaultChecked={p.registration_open} /> Registration open for this program</label>
                  {regCount > 0 && (
                    <label className="adm-check"><input type="checkbox" name="confirm_fee" value="yes" /> I understand: if I change the fee, the {regCount} existing registration(s) keep their amount.</label>
                  )}
                </>
              )}
              {canEdit ? (
                <div className="adm-actions">
                  <ConfirmButton className="adm-btn" message={`Save changes to ${p.name}? (audited)`}>Save</ConfirmButton>
                </div>
              ) : (
                <p className="adm-sub">{role === "viewer" ? "Your role is read-only." : "Not one of your programs."}</p>
              )}
              {!full && canEdit && <p className="adm-sub">As a coordinator you can edit date, venue and rules.</p>}
            </form>
          </section>
        ) : (
          <section className="adm-card adm-detail-empty"><p className="adm-sub">Pick a program to edit it.</p></section>
        )}
      </div>
    </>
  );
}
