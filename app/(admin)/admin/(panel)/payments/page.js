// Payment verification queue: every payment_submitted, oldest first. Open one (?id=) to see the
// details and the proof screenshot (2-minute signed URL from the private bucket), then Approve or
// Reject with a reason. Flags: UTR seen on another payment, amount different from the registration.
// Keys: J / K next / previous, A approve, R reject reason.
import { COLLEGE_JOIN, collegeWithDistrict } from "@/lib/collegeName";
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin, canWrite } from "@/lib/server/auth";
import { reviewPayment } from "../../actions";
import { Gate, Loading, Notice, Empty, Badge, TestBadge, fmtDate, fmtMoney, one } from "@/components/AdminUI";
import QueueKeys from "@/components/AdminQueueKeys";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Payments" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Queue searchParams={searchParams} />
    </Suspense>
  );
}

const waited = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d`;
};

async function Queue({ searchParams }) {
  const sp = await searchParams;
  const a = await requireAdmin();
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const c = a.db();

  // Payments are columns on the registration row: the queue is every registration awaiting verification.
  let q = c
    .from("registrations")
    .select("id, reference, student_name, phone, email, college_name, student_id, program_slug, program_name, status, amount_paise, utr, payer_upi_id, payer_name, paid_at, payment_screenshot_path, is_test, payment_method, " + COLLEGE_JOIN)
    .eq("status", "payment_submitted")
    .order("paid_at", { ascending: true })
    .limit(200);
  if (a.scope) q = q.in("program_slug", a.scope);
  const [{ data: rows, error }, { data: fees }] = await Promise.all([q, c.from("programs").select("slug, fee_paise")]);
  if (error) return <Gate state="unavailable" />;
  const feeOf = new Map((fees ?? []).map((f) => [f.slug, f.fee_paise]));

  // Same UTR on any other registration (any status, any program) = suspicious.
  const utrs = [...new Set(rows.map((r) => r.utr).filter(Boolean))];
  const seen = {};
  if (utrs.length) {
    const { data: same } = await c.from("registrations").select("id, utr").in("utr", utrs);
    for (const s of same ?? []) seen[s.utr] = (seen[s.utr] ?? 0) + 1;
  }
  const flags = (p) => [
    ...(seen[p.utr] > 1 ? ["UTR used before"] : []),
    ...(feeOf.has(p.program_slug) && feeOf.get(p.program_slug) !== p.amount_paise ? ["Fee changed since registering"] : []),
  ];

  const id = one(sp.id);
  let sel = rows.find((r) => r.id === id) ?? null;
  let proof = null;
  if (sel?.payment_screenshot_path) {
    const { data } = await c.storage.from("payment-proofs").createSignedUrl(sel.payment_screenshot_path, 120);
    proof = data?.signedUrl ?? null;
  }
  const idx = sel ? rows.indexOf(sel) : -1;
  const nextId = idx >= 0 ? rows[idx + 1]?.id ?? rows[idx - 1]?.id : null;
  const here = `/admin/payments${id ? `?id=${id}` : ""}`;
  const after = nextId ? `/admin/payments?id=${nextId}` : "/admin/payments";
  const write = canWrite(a);

  return (
    <>
      <div className="adm-head">
        <h1 className="adm-h1">Payment verification</h1>
        <p className="adm-sub">{rows.length} waiting · oldest first · keys: J/K move, A approve, R reject</p>
      </div>
      <Notice sp={sp} />
      {!rows.length ? (
        <Empty>Nothing to verify. New payments appear here as participants submit their UTR.</Empty>
      ) : (
        <div className="adm-split">
          <div className="adm-scroll">
            <table className="adm-table adm-table--cards">
              <thead>
                <tr><th>Reference</th><th>Program</th><th>Amount</th><th>UTR</th><th>Participant</th><th>Waiting</th></tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} aria-current={p.id === id ? "true" : undefined}>
                    <td className="adm-c-key">
                      <Link href={`/admin/payments?id=${p.id}`} data-queue-item className="adm-mono">{p.reference}</Link><TestBadge on={p.is_test} />
                    </td>
                    <td data-label="Program">{p.program_name}</td>
                    <td data-label="Amount">{fmtMoney(p.amount_paise)}</td>
                    <td className="adm-mono" data-label="UTR">
                      {p.utr} {flags(p).map((f) => <span key={f} className="adm-flag">{f}</span>)}
                    </td>
                    <td data-label="Participant">{p.student_name}</td>
                    <td data-label="Waiting">{waited(p.paid_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sel ? (
            <section className="adm-card adm-detail" aria-labelledby="pay-h">
              <h2 id="pay-h" className="adm-h2" style={{ marginTop: 0 }}>{sel.reference}<TestBadge on={sel.is_test} /></h2>
              {flags(sel).length > 0 && <p style={{ margin: "0.5rem 0" }}>{flags(sel).map((f) => <span key={f} className="adm-flag">{f}</span>)}</p>}
              <dl className="adm-dl" style={{ marginTop: "0.5rem" }}>
                <dt>Program</dt><dd>{sel.program_name}</dd>
                <dt>Amount due</dt><dd>{fmtMoney(sel.amount_paise)}</dd>
                <dt>UTR</dt><dd className="adm-mono">{sel.utr}</dd>
                <dt>Paid from</dt><dd className="adm-mono">{sel.payer_upi_id}</dd>
                <dt>Payer name</dt><dd>{sel.payer_name}</dd>
                <dt>Submitted</dt><dd>{fmtDate(sel.paid_at)}</dd>
                <dt>Student</dt><dd>{sel.student_name}</dd>
                <dt>College ID</dt><dd>{sel.student_id}</dd>
                <dt>Phone</dt><dd><a href={`tel:+91${sel.phone}`}>{sel.phone}</a></dd>
                <dt>Email</dt><dd>{sel.email}</dd>
                <dt>College</dt><dd>{collegeWithDistrict(sel)}</dd>
                <dt>Status</dt><dd><Badge status={sel.status} /></dd>
              </dl>
              <p style={{ margin: "0.75rem 0" }}>
                <Link href={`/admin/registrations?id=${sel.id}`}>Open the full registration</Link>
              </p>
              {proof ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket
                <img className="adm-proof" src={proof} alt={`Payment screenshot for ${sel.reference}`} />
              ) : (
                <p className="adm-sub">No screenshot. Check the UTR against the bank / UPI statement.</p>
              )}
              {write ? (
                <div className="adm-form" style={{ marginTop: "1rem" }}>
                  <form action={reviewPayment}>
                    <input type="hidden" name="registration_id" value={sel.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <input type="hidden" name="next" value={here} />
                    <input type="hidden" name="after" value={after} />
                    <ConfirmButton className="adm-btn" message={`Approve ${sel.reference}? The registration becomes confirmed.`} data-key="approve">
                      Approve <kbd>A</kbd>
                    </ConfirmButton>
                  </form>
                  <form action={reviewPayment} className="adm-form">
                    <input type="hidden" name="registration_id" value={sel.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <input type="hidden" name="next" value={here} />
                    <input type="hidden" name="after" value={after} />
                    <label className="adm-field">
                      Reason (shown to the participant)
                      <input name="reason" required minLength={3} maxLength={500} data-key="reason" placeholder="e.g. UTR not found in the statement" />
                    </label>
                    <div className="adm-actions">
                      <ConfirmButton className="adm-btn adm-btn--danger" message={`Reject ${sel.reference}?`}>
                        Reject <kbd>R</kbd>
                      </ConfirmButton>
                    </div>
                  </form>
                </div>
              ) : (
                <p className="adm-sub" style={{ marginTop: "1rem" }}>Your role is read-only.</p>
              )}
            </section>
          ) : (
            <section className="adm-card adm-detail-empty"><p className="adm-sub">Select a payment to review it.</p></section>
          )}
        </div>
      )}
      <QueueKeys />
    </>
  );
}
