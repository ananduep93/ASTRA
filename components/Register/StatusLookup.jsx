"use client";

/** Status check: reference code + mobile number together (rate limited on the server). */
import "./register.css";
import { useState } from "react";
import { post, messageFor } from "@/lib/messages";
import { registerCopy as COPY, statusLabel } from "@/data/register";
import { Field, PHONE_PATTERN } from "./RegisterForm";
import PassQR from "./PassQR";

/** collapsible: on /register it is a quiet "Already registered?" row that opens (a <details>). */
export default function StatusLookup({ collapsible = false }) {
  const [ref, setRef] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function lookup(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(await post("/api/register/status", { reference: ref, phone }));
    setBusy(false);
  }

  const content = (
    <>
      <form onSubmit={lookup} className="reg-form reg-form--row" aria-busy={busy}>
        <Field label={COPY.reference} value={ref} onChange={(e) => setRef(e.target.value)} required autoComplete="off" placeholder="AST27-XXXXXX" maxLength={20} />
        <Field label="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" required pattern={PHONE_PATTERN} maxLength={20} />
        <div className="reg-actions">
          <button type="submit" className="reg-btn reg-btn--ghost" disabled={busy}>{busy ? COPY.working : COPY.check}</button>
        </div>
      </form>
      <div aria-live="polite">
        {result && !result.ok && <p className="reg-error" role="alert">{messageFor(result.error)}</p>}
        {result?.ok && (
          <dl className="reg-facts">
            <div><dt>{COPY.reference}</dt><dd className="reg-mono">{result.reference}</dd></div>
            <div><dt>{COPY.programLabel}</dt><dd>{result.program}</dd></div>
            <div><dt>{COPY.statusLabel}</dt><dd>{statusLabel[result.status] ?? result.status}</dd></div>
            {result.reason && <div><dt>{COPY.reason}</dt><dd>{result.reason}</dd></div>}
          </dl>
        )}
        {/* The desk scans this QR (Paid: check-in; Unpaid: pay cash at the desk). */}
        {result?.ok && ["confirmed", "pending_payment"].includes(result.status) && <PassQR reference={result.reference} label={COPY.qrLabel} />}
      </div>
    </>
  );

  if (collapsible) {
    return (
      <details className="reg-lookup">
        <summary>
          <span className="reg-lookup-q">{COPY.lookupAsk}</span>
          <span className="reg-lookup-a">{COPY.lookupTitle}</span>
          <span className="reg-lookup-plus" aria-hidden="true" />
        </summary>
        {content}
      </details>
    );
  }
  return (
    <section className="reg-card reg-card--quiet" aria-labelledby="reg-lookup-h">
      <h2 id="reg-lookup-h" className="reg-h reg-h--small">{COPY.lookupTitle}</h2>
      {content}
    </section>
  );
}
