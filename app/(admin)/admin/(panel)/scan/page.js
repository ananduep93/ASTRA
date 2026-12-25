// Scan QR (registration desk, phone-first). Scan a student's pass, or type the reference:
//  - Paid (online, free or cash already): "Already saved", the receipt, and Check in.
//  - Unpaid: collect the cash, press "Cash received: save" -> Paid (cash) + the receipt.
// The QR on a pass is a link to this page (?ref=AST27-XXXXXX), so a phone's camera app works too.
import { COLLEGE_JOIN, collegeWithDistrict } from "@/lib/collegeName";
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin, canWrite } from "@/lib/server/auth";
import { collectCash, checkIn } from "../../actions";
import ConfirmButton, { SubmitButton } from "@/components/AdminConfirm";
import AdminScanner from "@/components/AdminScanner";
import { Gate, Loading, Notice, Empty, Badge, TestBadge, fmtDate, fmtMoney, one } from "@/components/AdminUI";

export const metadata = { title: "Scan QR" };

const REF = /AST27-[23456789A-HJ-NP-Z]{6}/;
const FIELDS =
  "id, reference, status, student_name, phone, email, college_name, course, year, program_slug, program_name, is_team, team_name, team_members, amount_paise, payment_method, payment_provider, payment_mode, paid_at, checked_in_at, is_test, " + COLLEGE_JOIN;

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Scan searchParams={searchParams} />
    </Suspense>
  );
}

function paidVia(r) {
  if (r.amount_paise === 0) return "Free program";
  if (r.payment_method === "cash") return "Cash at the desk";
  if (r.payment_provider === "razorpay") return `Online (Razorpay${r.payment_mode ? ` · ${r.payment_mode}` : ""})`;
  if (r.payment_method === "test") return "TEST payment (no money)";
  if (r.payment_method === "upi_qr") return r.status === "confirmed" ? "UPI QR" : "UPI QR (not verified yet)";
  return "—";
}

async function Scan({ searchParams }) {
  const sp = await searchParams;
  const a = await requireAdmin();
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const ref = one(sp.ref).toUpperCase().match(REF)?.[0] ?? "";
  const typed = one(sp.ref).trim().slice(0, 120);
  let r = null;
  let outOfScope = false;
  if (ref) {
    const { data, error } = await a.db().from("registrations").select(FIELDS).eq("reference", ref).maybeSingle();
    if (error) return <Gate state="unavailable" />;
    if (data && a.scope && !a.scope.includes(data.program_slug)) outOfScope = true;
    else r = data;
  }
  const here = `/admin/scan${ref ? `?ref=${ref}` : ""}`;
  const write = canWrite(a);
  const members = Array.isArray(r?.team_members) ? r.team_members : [];
  const paid = r?.status === "confirmed";

  return (
    <>
      <div className="adm-head"><h1 className="adm-h1">Scan QR</h1></div>
      <Notice sp={sp} />
      {!ref && <AdminScanner />}
      <form method="get" role="search" className="adm-card adm-form" style={{ marginTop: "0.75rem" }}>
        <label className="adm-field">Reference<input name="ref" defaultValue={ref || typed} inputMode="text" autoCapitalize="characters" autoComplete="off" maxLength={120} placeholder="AST27-…" /></label>
        <div className="adm-actions">
          <button className="adm-btn" type="submit">Open</button>
          {ref && <Link className="adm-btn adm-btn--ghost" href="/admin/scan">Scan next</Link>}
        </div>
      </form>

      {typed && !ref && <Empty>That is not an ASTRA reference (it looks like AST27-ABC234).</Empty>}
      {ref && outOfScope && <Empty>{ref} belongs to a program outside your access.</Empty>}
      {ref && !r && !outOfScope && <Empty>No registration found for {ref}.</Empty>}

      {r && (
        <section className="adm-card adm-scan-result" style={{ marginTop: "0.75rem" }} data-paid={paid ? "" : undefined}>
          <div className="adm-head" style={{ marginBottom: "0.5rem" }}>
            <strong className="adm-mono">{r.reference}<TestBadge on={r.is_test} /></strong>
            <Badge status={r.status} />
          </div>

          {paid ? (
            <p className="adm-scan-banner" data-kind="ok">Already saved · Paid ({paidVia(r)}). No need to save again.</p>
          ) : r.status === "pending_payment" ? (
            <p className="adm-scan-banner" data-kind="due">Unpaid · collect {fmtMoney(r.amount_paise)} in cash</p>
          ) : (
            <p className="adm-scan-banner" data-kind="err" role="alert">This registration is {r.status}: it cannot be paid or checked in here.</p>
          )}

          <dl className="adm-dl">
            <dt>Name</dt><dd><strong>{r.student_name}</strong></dd>
            <dt>Phone</dt><dd><a href={`tel:${r.phone}`}>{r.phone}</a></dd>
            <dt>Program</dt><dd>{r.program_name}</dd>
            <dt>College</dt><dd>{collegeWithDistrict(r)}</dd>
            <dt>Class</dt><dd>{r.course}</dd>
            <dt>Year</dt><dd>{r.year}</dd>
            <dt>Amount</dt><dd>{fmtMoney(r.amount_paise)}</dd>
            {r.is_team && (<><dt>Team</dt><dd>{r.team_name || "—"}</dd></>)}
          </dl>
          {r.is_team && members.length > 0 && (
            <ol style={{ paddingLeft: "1.25rem", marginTop: "0.5rem", fontSize: 14 }}>
              <li>{r.student_name} (contact)</li>
              {members.map((m, i) => <li key={i}>{m.name}{m.phone ? ` · ${m.phone}` : ""}</li>)}
            </ol>
          )}

          {write && r.status === "pending_payment" && (
            <form action={collectCash} className="adm-form" style={{ marginTop: "1rem" }}>
              <input type="hidden" name="registration_id" value={r.id} />
              <input type="hidden" name="next" value={here} />
              <label className="adm-check"><input type="checkbox" name="also_check_in" defaultChecked /> Also check them in now</label>
              <div className="adm-actions">
                <ConfirmButton
                  className="adm-btn adm-btn--big"
                  message={`Confirm: you received ${fmtMoney(r.amount_paise)} in cash from ${r.student_name} for ${r.program_name}?`}
                  pendingText="Saving…"
                >
                  Cash received {fmtMoney(r.amount_paise)}: save
                </ConfirmButton>
              </div>
            </form>
          )}
          {!write && r.status === "pending_payment" && <p className="adm-sub">Your role is view-only: ask a coordinator to save the cash payment.</p>}

          {paid && (
            <div className="adm-receipt" aria-label="Receipt">
              <p className="adm-receipt-h">ASTRA 2027 · Receipt</p>
              <dl className="adm-dl">
                <dt>Reference</dt><dd className="adm-mono">{r.reference}</dd>
                <dt>Name</dt><dd>{r.student_name}</dd>
                <dt>Program</dt><dd>{r.program_name}</dd>
                <dt>Amount</dt><dd>{fmtMoney(r.amount_paise)}</dd>
                <dt>Paid by</dt><dd>{paidVia(r)}</dd>
                <dt>Paid at</dt><dd>{fmtDate(r.paid_at)}</dd>
                <dt>Check-in</dt><dd>{r.checked_in_at ? `Checked in ${fmtDate(r.checked_in_at)}` : "Not checked in"}</dd>
              </dl>
              {write && !r.checked_in_at && (
                <form action={checkIn} className="adm-actions" style={{ marginTop: "0.75rem" }}>
                  <input type="hidden" name="registration_id" value={r.id} />
                  <input type="hidden" name="next" value={here} />
                  <SubmitButton className="adm-btn" pendingText="Checking in…">Check in</SubmitButton>
                </form>
              )}
            </div>
          )}
          <p className="adm-sub" style={{ marginTop: "0.75rem" }}><Link href={`/admin/registrations?q=${r.reference}`}>Open the full registration</Link></p>
        </section>
      )}
    </>
  );
}
