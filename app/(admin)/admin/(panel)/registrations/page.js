// Registrations: search, filters, sorting, server-side pagination, a detail panel (?id=) with team,
// payment history, notes and actions. Bulk: check in the selected rows; export the current filters.
import { Fragment, Suspense } from "react";
import { COLLEGE_JOIN, collegeOf, collegeWithDistrict } from "@/lib/collegeName";
import Link from "next/link";
import { requireAdmin, canWrite, inScope } from "@/lib/server/auth";
import { readFilters, registrationsQuery, STATUSES, PAGE_SIZE } from "@/lib/server/adminQueries";
import { setStatus, editContact, saveNotes, checkIn } from "../../actions";
import { Gate, Loading, Notice, Empty, Badge, TestBadge, fmtDate, fmtMoney, hrefWith, one, statusText } from "@/components/AdminUI";
import ConfirmButton, { SubmitButton } from "@/components/AdminConfirm";

export const metadata = { title: "Registrations" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <List searchParams={searchParams} />
    </Suspense>
  );
}

async function List({ searchParams }) {
  const sp = await searchParams;
  const a = await requireAdmin();
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const c = a.db();
  const f = readFilters(sp);
  let pq = c.from("programs").select("slug, name").order("name");
  if (a.scope) pq = pq.in("slug", a.scope);
  // Both queries at once (each is a round trip to the database).
  const [{ data: programs }, { data: rows, count, error }] = await Promise.all([pq, registrationsQuery(c, a, f)]);
  if (error || !programs) return <Gate state="unavailable" />;

  const id = one(sp.id);
  const here = hrefWith("/admin/registrations", sp, {});
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const sortLink = (key, label) => (
    <Link href={hrefWith("/admin/registrations", sp, { sort: key, dir: f.sort === key && f.dir === "desc" ? "asc" : "desc", page: 1 })}>
      {label}{f.sort === key ? (f.dir === "desc" ? " ↓" : " ↑") : ""}
    </Link>
  );
  const exportHref = hrefWith("/admin/export", sp, { id: null, page: null });
  const write = canWrite(a);

  return (
    <>
      <div className="adm-head">
        <h1 className="adm-h1">Registrations</h1>
        <p className="adm-sub">{count ?? 0} found</p>
      </div>
      <Notice sp={sp} />
      <form className="adm-card adm-form" method="get" role="search" style={{ marginBottom: "1rem" }}>
        <div className="adm-row">
          <label className="adm-field">Search<input name="q" defaultValue={f.q} placeholder="Name, phone, reference, college…" maxLength={60} /></label>
          <label className="adm-field">Status
            <select name="status" defaultValue={f.status}>
              <option value="">Any</option>
              {STATUSES.map((s) => <option key={s} value={s}>{statusText(s)}</option>)}
            </select>
          </label>
        </div>
        <details className="adm-details" open={Boolean(f.program || f.college || f.from || f.to || f.test) || undefined}>
          <summary>More filters</summary>
          <div className="adm-row" style={{ marginTop: "0.75rem" }}>
            <label className="adm-field">Program
              <select name="program" defaultValue={f.program}>
                <option value="">All</option>
                {programs.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
              </select>
            </label>
            <label className="adm-field">College<input name="college" defaultValue={f.college} maxLength={80} /></label>
            <label className="adm-field">From date<input type="date" name="from" defaultValue={f.from} /></label>
            <label className="adm-field">To date<input type="date" name="to" defaultValue={f.to} /></label>
            <label className="adm-field">Test registrations
              <select name="test" defaultValue={f.test}>
                <option value="">Show (with TEST badge)</option>
                <option value="hide">Hide</option>
                <option value="only">Only test</option>
              </select>
            </label>
          </div>
        </details>
        <div className="adm-actions">
          <button className="adm-btn" type="submit">Search</button>
          <Link className="adm-btn adm-btn--ghost" href="/admin/registrations">Clear</Link>
          {write && <a className="adm-btn adm-btn--ghost" href={exportHref}>Download CSV</a>}
        </div>
      </form>

      {!rows.length ? (
        <Empty>No registrations match. {f.q || f.status || f.program || f.college ? "Try clearing the filters." : "They appear here once people register."}</Empty>
      ) : (
        <div className="adm-split">
          <form action={checkIn}>
            <input type="hidden" name="next" value={here} />
            <div className="adm-scroll">
              <table className="adm-table adm-table--cards">
                <thead>
                  <tr>
                    <th className="adm-c-sel"><span className="sr-only">Select</span></th>
                    <th>{sortLink("reference", "Reference")}</th>
                    <th>{sortLink("name", "Name")}</th>
                    <th>Phone</th>
                    <th className="adm-c-hide">Email</th>
                    <th>{sortLink("college", "College")}</th>
                    <th className="adm-c-hide">Student ID</th>
                    <th className="adm-c-hide">Course</th>
                    <th className="adm-c-hide">Year</th>
                    <th>Program</th>
                    <th>Team</th>
                    <th>Amount</th>
                    <th>{sortLink("status", "Payment")}</th>
                    <th className="adm-c-hide">UTR / payment ID</th>
                    <th className="adm-c-hide">Paid at</th>
                    <th>{sortLink("created", "Registered")}</th>
                    <th>Checked in</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} aria-current={r.id === id ? "true" : undefined}>
                      <td className="adm-c-sel">
                        <input type="checkbox" name="registration_id" value={r.id} aria-label={`Select ${r.reference}`} disabled={!write || r.status !== "confirmed" || !!r.checked_in_at} />
                      </td>
                      <td className="adm-c-key"><Link className="adm-mono" href={hrefWith("/admin/registrations", sp, { id: r.id })}>{r.reference}</Link><TestBadge on={r.is_test} /></td>
                      <td data-label="Name">{r.student_name}</td>
                      <td data-label="Phone">{r.phone}</td>
                      <td className="adm-c-hide">{r.email}</td>
                      <td data-label="College">{collegeOf(r)}</td>
                      <td className="adm-c-hide">{r.student_id}</td>
                      <td className="adm-c-hide">{r.course}</td>
                      <td className="adm-c-hide">{r.year}</td>
                      <td data-label="Program">{r.program_name}</td>
                      <td data-label="Team">{r.is_team ? `${r.team_name || "Team"} (+${Array.isArray(r.team_members) ? r.team_members.length : 0})` : "Solo"}</td>
                      <td data-label="Amount">{fmtMoney(r.amount_paise)}</td>
                      <td className="adm-c-badge"><Badge status={r.status} /></td>
                      <td className="adm-mono adm-c-hide">{r.utr || r.provider_payment_id || "–"}</td>
                      <td className="adm-c-hide">{r.paid_at ? fmtDate(r.paid_at) : "–"}</td>
                      <td data-label="Registered">{fmtDate(r.created_at)}</td>
                      <td data-label="Checked in">{r.checked_in_at ? "✓ Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="adm-pager">
              {write ? <SubmitButton className="adm-btn adm-btn--ghost" pendingText="Checking in…">Check in selected</SubmitButton> : <span />}
              <span className="adm-actions">
                {f.page > 1 && <Link className="adm-btn adm-btn--ghost" href={hrefWith("/admin/registrations", sp, { page: f.page - 1 })}>← Previous</Link>}
                <span className="adm-sub">Page {f.page} of {pages}</span>
                {f.page < pages && <Link className="adm-btn adm-btn--ghost" href={hrefWith("/admin/registrations", sp, { page: f.page + 1 })}>Next →</Link>}
              </span>
            </div>
          </form>
          {id ? <Detail a={a} id={id} here={here} closeHref={hrefWith("/admin/registrations", sp, { id: null })} /> : <section className="adm-card adm-detail-empty"><p className="adm-sub">Open a registration to see everything about it.</p></section>}
        </div>
      )}
    </>
  );
}

async function Detail({ a, id, here, closeHref }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: r } = await a
    .db()
    .from("registrations")
    .select(`*, ${COLLEGE_JOIN}`)
    .eq("id", id)
    .maybeSingle();
  if (!r || !inScope(a, r.program_slug)) return <section className="adm-card adm-detail"><p>Not found, or not one of your programs.</p></section>;
  const write = canWrite(a);
  const extra = Object.entries(r.extra ?? {});
  const members = Array.isArray(r.team_members) ? r.team_members : [];

  return (
    <section className="adm-card adm-detail" aria-labelledby="reg-h">
      <div className="adm-head" style={{ marginBottom: "0.5rem" }}>
        <h2 id="reg-h" className="adm-h2 adm-mono" style={{ marginTop: 0, fontSize: "1.2rem" }}>{r.reference}<TestBadge on={r.is_test} /></h2>
        <Link href={closeHref} aria-label="Close details">Close</Link>
      </div>
      <dl className="adm-dl">
        <dt>Status</dt><dd><Badge status={r.status} />{r.reject_reason ? ` · ${r.reject_reason}` : ""}</dd>
        <dt>Program</dt><dd>{r.program_name}</dd>
        <dt>Student</dt><dd>{r.student_name}</dd>
        <dt>College</dt><dd>{collegeWithDistrict(r)}{r.college_id ? "" : " · typed"}</dd>
        <dt>College ID</dt><dd>{r.student_id}</dd>
        <dt>Course / year</dt><dd>{r.course} · {r.year}</dd>
        <dt>Amount</dt><dd>{fmtMoney(r.amount_paise)}</dd>
        <dt>Created</dt><dd>{fmtDate(r.created_at)}</dd>
        {r.status === "held" && (<><dt>Held until</dt><dd>{fmtDate(r.held_until)}</dd></>)}
        <dt>Checked in</dt><dd>{r.checked_in_at ? fmtDate(r.checked_in_at) : "No"}</dd>
        {r.team_name && (<><dt>Team</dt><dd>{r.team_name}</dd></>)}
        {extra.map(([k, v]) => (<Fragment key={k}><dt>{k.replace(/_/g, " ")}</dt><dd>{String(v)}</dd></Fragment>))}
      </dl>
      {members.length > 0 && (
        <>
          <h3 className="adm-h2">Team members</h3>
          <ol style={{ paddingLeft: "1.25rem" }}>
            <li>{r.student_name} (contact)</li>
            {members.map((m, i) => <li key={i}>{m.name}{m.phone ? ` · ${m.phone}` : ""}{m.student_id ? ` · ID ${m.student_id}` : ""}</li>)}
          </ol>
        </>
      )}
      <h3 className="adm-h2">Payment</h3>
      {r.payment_method === "cash" ? (
        <dl className="adm-dl">
          <dt>Method</dt><dd>{r.status === "confirmed" ? "Cash at the desk" : "Cash at the desk (not paid yet)"}</dd>
          {r.paid_at && (<><dt>Paid</dt><dd>{fmtDate(r.paid_at)} (who collected it: Audit log)</dd></>)}
          {r.status === "pending_payment" && (<><dt /><dd><Link href={`/admin/scan?ref=${r.reference}`}>Take cash payment</Link></dd></>)}
        </dl>
      ) : r.payment_provider === "razorpay" || r.provider_order_id ? (
        <dl className="adm-dl">
          <dt>Method</dt><dd>Razorpay (before Dec 2026){r.payment_mode ? ` · ${r.payment_mode}` : ""}</dd>
          <dt>Order ID</dt><dd className="adm-mono">{r.provider_order_id ?? "—"}</dd>
          <dt>Payment ID</dt><dd className="adm-mono">{r.provider_payment_id ?? "Not paid yet"}</dd>
          {r.paid_at && (<><dt>Paid</dt><dd>{fmtDate(r.paid_at)}</dd></>)}
        </dl>
      ) : r.utr ? (
        <dl className="adm-dl">
          <dt>Method</dt><dd>{r.payment_method === "upi_qr" ? "UPI QR" : r.payment_method === "test" ? "TEST payment (no money)" : r.payment_method}</dd>
          <dt>UTR</dt><dd className="adm-mono">{r.utr}</dd>
          <dt>Paid from</dt><dd className="adm-mono">{r.payer_upi_id}</dd>
          <dt>Payer name</dt><dd>{r.payer_name}</dd>
          <dt>Submitted</dt><dd>{fmtDate(r.paid_at)}</dd>
          {r.verified_at && (<><dt>Verified</dt><dd>{fmtDate(r.verified_at)}</dd></>)}
          {r.status === "payment_submitted" && (<><dt /><dd><Link href={`/admin/payments?id=${r.id}`}>Review this payment</Link></dd></>)}
        </dl>
      ) : r.status === "confirmed" && r.paid_at ? (
        <dl className="adm-dl">
          <dt>Method</dt><dd>{r.payment_method === "test" ? "TEST payment (no money)" : r.amount_paise === 0 ? "Free program" : (r.payment_method ?? "—")}</dd>
          <dt>Paid</dt><dd>{fmtDate(r.paid_at)}</dd>
        </dl>
      ) : (
        <p className="adm-sub">{r.status === "pending_payment" ? "Unpaid: no payment yet." : "No payment."}</p>
      )}

      <h3 className="adm-h2">Contact</h3>
      <form action={editContact} className="adm-form">
        <input type="hidden" name="registration_id" value={r.id} />
        <input type="hidden" name="next" value={here} />
        <label className="adm-field">Student name<input name="student_name" defaultValue={r.student_name} required minLength={2} maxLength={80} disabled={!write} /></label>
        <label className="adm-field">Phone<input name="phone" type="tel" defaultValue={r.phone} required maxLength={20} disabled={!write} /></label>
        <label className="adm-field">Email<input name="email" type="email" defaultValue={r.email} required maxLength={254} disabled={!write} /></label>
        <label className="adm-field">College{r.college_id ? " (changing this text unlinks the listed college)" : ""}<input name="college_name" defaultValue={collegeOf(r)} required minLength={2} maxLength={160} disabled={!write} /></label>
        <label className="adm-field">College ID / roll no.<input name="student_id" defaultValue={r.student_id} required maxLength={40} disabled={!write} /></label>
        <label className="adm-field">Course<input name="course" defaultValue={r.course} required maxLength={60} disabled={!write} /></label>
        <label className="adm-field">Year<input name="year" defaultValue={r.year} required maxLength={20} disabled={!write} /></label>
        {write && <div className="adm-actions"><ConfirmButton className="adm-btn adm-btn--ghost" message="Save the new contact details? (audited)">Save contact</ConfirmButton></div>}
      </form>

      <h3 className="adm-h2">Admin notes</h3>
      <form action={saveNotes} className="adm-form">
        <input type="hidden" name="registration_id" value={r.id} />
        <input type="hidden" name="next" value={here} />
        <label className="adm-field"><span className="sr-only">Notes</span><textarea name="admin_notes" defaultValue={r.admin_notes ?? ""} maxLength={2000} disabled={!write} /></label>
        {write && <div className="adm-actions"><SubmitButton className="adm-btn adm-btn--ghost" pendingText="Saving…">Save notes</SubmitButton></div>}
      </form>

      {write && !["cancelled", "expired"].includes(r.status) && (
        <>
          <h3 className="adm-h2">Actions</h3>
          <form action={setStatus} className="adm-form">
            <input type="hidden" name="registration_id" value={r.id} />
            <input type="hidden" name="next" value={here} />
            <label className="adm-field">Reason (needed for reject / cancel)<input name="reason" maxLength={500} /></label>
            <div className="adm-actions">
              {r.status !== "confirmed" && (
                <ConfirmButton className="adm-btn" name="status" value="confirmed" message="Confirm this registration without a verified payment (e.g. paid at the desk)?">Confirm</ConfirmButton>
              )}
              {r.status !== "rejected" && <ConfirmButton className="adm-btn adm-btn--danger" name="status" value="rejected" message="Reject this registration?">Reject</ConfirmButton>}
              <ConfirmButton className="adm-btn adm-btn--danger" name="status" value="cancelled" message="Cancel this registration? The seat is freed.">Cancel</ConfirmButton>
            </div>
          </form>
          <p className="adm-sub" style={{ marginTop: "0.5rem" }}>Tell the participant their reference: <strong className="adm-mono">{r.reference}</strong> (with their phone they can check /status).</p>
        </>
      )}
    </section>
  );
}
