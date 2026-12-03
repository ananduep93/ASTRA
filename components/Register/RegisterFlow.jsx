"use client";

/**
 * Registration: program -> details (+ team) -> college -> pay by UPI -> UTR -> done.
 *
 * The browser never decides price, seats or status: it calls the database functions
 * register / submit_payment / lookup_registration (supabase/migrations), which check
 * everything again and return only this participant's own reference.
 *
 * A started registration is kept in sessionStorage, so a reload on the payment step
 * resumes it (same reference, same seat hold).
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { REGISTRATION_OPEN } from "@/data/site";
import { SQUADS } from "@/data/programs";
import { useLivePrograms, reloadLivePrograms, rupees } from "@/lib/livePrograms";
import { callRpc, messageFor } from "@/lib/supabase/client";
import { registerCopy as COPY, statusLabel } from "@/data/register";

const STORE = "astra27-registration";
const UPI_ID = process.env.NEXT_PUBLIC_UPI_ID ?? "";
const UPI_PAYEE = process.env.NEXT_PUBLIC_UPI_PAYEE ?? "";
const QR_SRC = "/payments/upi-qr.png";
// Valid under the browser's "v" regex flag (a bare "-" inside [...] is not).
const PHONE_PATTERN = String.raw`(\+?91|0)?[\s\-]*[6-9]([\s\-]*[0-9]){9}\s*`;
const STEPS = ["program", "details", "college", "pay", "done"];

const emptyForm = () => ({ name: "", phone: "", email: "", college: "", teamName: "", members: [], website: "" });

function readStored() {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) || "null");
  } catch {
    return null;
  }
}

const noSubscribe = () => () => {};

/** Rendered only in the browser (it reads sessionStorage and the URL), so server HTML never mismatches. */
export default function RegisterFlow() {
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!onClient) {
    return (
      <div className="reg">
        <p className="reg-note">{COPY.loading}</p>
      </div>
    );
  }
  return <Flow />;
}

function Flow() {
  const { programs, status: liveStatus } = useLivePrograms();
  // Resume a started registration, or pre-select ?program=<id>.
  const [start] = useState(() => {
    const saved = readStored();
    if (saved?.reference) return { pending: saved, step: saved.done ? "done" : "pay", slug: null };
    return { pending: null, step: "program", slug: new URLSearchParams(window.location.search).get("program") };
  });
  const [step, setStep] = useState(start.step);
  const [slug, setSlug] = useState(start.slug);
  const [form, setForm] = useState(emptyForm);
  const [pending, setPending] = useState(start.pending); // { reference, phone, amount_paise, hold_expires_at, program }
  const [utr, setUtr] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const idemKey = useRef(null);
  const heading = useRef(null);

  const program = programs.find((p) => p.id === slug) ?? null;
  const openPrograms = programs.filter((p) => p.open);

  const go = useCallback((next) => {
    setError(null);
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Team size: the contact person + extra members, within the program's min..max.
  const minExtra = program?.isTeam ? Math.max(0, (program.minTeam ?? 1) - 1) : 0;
  const maxExtra = program?.isTeam ? Math.max(0, (program.maxTeam ?? 1) - 1) : 0;

  function chooseProgram(e) {
    e.preventDefault();
    if (!program?.open) return setError(messageFor("closed"));
    if (program.seatsLeft === 0) return setError(messageFor("sold_out"));
    idemKey.current = crypto.randomUUID(); // one key per attempt: retries return the same registration
    setForm((f) => ({ ...f, members: Array.from({ length: minExtra }, (_, i) => f.members[i] ?? { name: "", phone: "" }) }));
    go("details");
  }

  async function submitRegistration(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await callRpc("register", {
      p: {
        idempotency_key: idemKey.current,
        program_slug: program.id,
        contact_name: form.name,
        contact_phone: form.phone,
        contact_email: form.email,
        college_name: form.college,
        team_name: form.teamName,
        members: form.members,
        website: form.website,
      },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error === "sold_out" || res.error === "closed") {
        reloadLivePrograms();
        setError(messageFor(res.error));
        setStep("program");
        return;
      }
      setError(messageFor(res.error));
      return;
    }
    const saved = {
      reference: res.reference,
      phone: form.phone,
      amount_paise: res.amount_paise,
      hold_expires_at: res.hold_expires_at,
      program: program.name,
      done: res.status !== "held",
      status: res.status,
    };
    sessionStorage.setItem(STORE, JSON.stringify(saved));
    setPending(saved);
    go(saved.done ? "done" : "pay");
  }

  async function submitUtr(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await callRpc("submit_payment", { p_reference: pending.reference, p_phone: pending.phone, p_utr: utr });
    setBusy(false);
    if (!res.ok) {
      if (res.error === "expired") {
        sessionStorage.removeItem(STORE);
        setPending((p) => ({ ...p, expired: true }));
      }
      setError(messageFor(res.error));
      return;
    }
    const saved = { ...pending, done: true, status: res.status };
    sessionStorage.setItem(STORE, JSON.stringify(saved));
    setPending(saved);
    go("done");
  }

  function startOver() {
    sessionStorage.removeItem(STORE);
    setPending(null);
    setUtr("");
    setForm(emptyForm());
    setSlug(null);
    reloadLivePrograms();
    go("program");
  }

  const stepIndex = STEPS.indexOf(step);

  return (
    <div className="reg">
      {!REGISTRATION_OPEN ? (
        <section className="reg-card" aria-labelledby="reg-closed">
          <h2 id="reg-closed" className="reg-h">{COPY.closedTitle}</h2>
          <p className="reg-note">{COPY.closedNote}</p>
        </section>
      ) : (
        <section className="reg-card" aria-labelledby="reg-step-h">
          <ol className="reg-steps" aria-label={COPY.progress}>
            {COPY.steps.map((s, i) => (
              <li key={s} data-state={i < stepIndex ? "done" : i === stepIndex ? "now" : "next"} aria-current={i === stepIndex ? "step" : undefined}>
                <span>{String(i + 1).padStart(2, "0")}</span> {s}
              </li>
            ))}
          </ol>

          <h2 id="reg-step-h" className="reg-h" tabIndex={-1} ref={heading}>
            {COPY.titles[step]}
          </h2>

          {error && (
            <p className="reg-error" role="alert">
              {error}
            </p>
          )}

          {step === "program" && (
            <form onSubmit={chooseProgram} className="reg-form" key="program">
              {liveStatus === "loading" && <p className="reg-note" aria-live="polite">{COPY.loading}</p>}
              {liveStatus === "failed" && <p className="reg-note" role="alert">{COPY.offline}</p>}
              {liveStatus === "ready" && openPrograms.length === 0 && <p className="reg-note">{COPY.noneOpen}</p>}
              <fieldset className="reg-programs">
                <legend className="sr-only">{COPY.titles.program}</legend>
                {SQUADS.map((squad) => {
                  const list = programs.filter((p) => p.squad === squad);
                  return (
                    <div key={squad} className="reg-squad" style={{ "--squad": `var(--squad-${squad})` }}>
                      <p className="reg-squad-name">{squad} squad</p>
                      {list.map((p) => {
                        const full = p.seatsLeft === 0;
                        const disabled = !p.open || full;
                        return (
                          <label key={p.id} className="reg-option" data-disabled={disabled || undefined}>
                            <input type="radio" name="program" value={p.id} checked={slug === p.id} disabled={disabled} onChange={() => setSlug(p.id)} />
                            <span className="reg-option-name">{p.name}</span>
                            <span className="reg-option-meta">
                              {!p.open ? COPY.opensSoon : full ? COPY.soldOut : p.fee}
                              {p.open && !full && p.seatsLeft != null && ` · ${COPY.seatsLeft(p.seatsLeft)}`}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </fieldset>
              {program?.open && (
                <dl className="reg-facts">
                  <div><dt>{COPY.fee}</dt><dd>{program.fee}</dd></div>
                  <div><dt>{COPY.prizes}</dt><dd>{program.prizeFirst} / {program.prizeSecond}</dd></div>
                  <div><dt>{COPY.team}</dt><dd>{program.isTeam ? COPY.teamOf(program.minTeam, program.maxTeam) : COPY.individual}</dd></div>
                  <div><dt>{COPY.rules}</dt><dd>{program.rules}</dd></div>
                </dl>
              )}
              <div className="reg-actions">
                <button type="submit" className="reg-btn" disabled={!program?.open}>{COPY.next}</button>
              </div>
            </form>
          )}

          {step === "details" && program && (
            <form onSubmit={(e) => { e.preventDefault(); go("college"); }} className="reg-form" key="details">
              <p className="reg-note">{program.name} · {program.fee}</p>
              <Field label={COPY.name} value={form.name} onChange={set("name")} autoComplete="name" required minLength={2} maxLength={80} />
              <Field label={COPY.phone} value={form.phone} onChange={set("phone")} type="tel" inputMode="tel" autoComplete="tel-national" required pattern={PHONE_PATTERN} hint={COPY.phoneHint} />
              <Field label={COPY.email} value={form.email} onChange={set("email")} type="email" autoComplete="email" required maxLength={254} />
              {program.isTeam && (
                <fieldset className="reg-team">
                  <legend>{COPY.teamOf(program.minTeam, program.maxTeam)} · {COPY.youAreFirst}</legend>
                  <Field label={COPY.teamName} value={form.teamName} onChange={set("teamName")} maxLength={80} />
                  {form.members.map((m, i) => (
                    <div className="reg-member" key={i}>
                      <Field
                        label={COPY.memberName(i + 2)}
                        value={m.name}
                        required
                        minLength={2}
                        maxLength={80}
                        onChange={(e) => setForm((f) => ({ ...f, members: f.members.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))}
                      />
                      <Field
                        label={COPY.memberPhone(i + 2)}
                        value={m.phone}
                        type="tel"
                        inputMode="tel"
                        pattern={PHONE_PATTERN}
                        onChange={(e) => setForm((f) => ({ ...f, members: f.members.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) }))}
                      />
                      {form.members.length > minExtra && (
                        <button type="button" className="reg-link" onClick={() => setForm((f) => ({ ...f, members: f.members.filter((_, j) => j !== i) }))}>
                          {COPY.removeMember(i + 2)}
                        </button>
                      )}
                    </div>
                  ))}
                  {form.members.length < maxExtra && (
                    <button type="button" className="reg-link" onClick={() => setForm((f) => ({ ...f, members: [...f.members, { name: "", phone: "" }] }))}>
                      {COPY.addMember}
                    </button>
                  )}
                </fieldset>
              )}
              <div className="reg-actions">
                <button type="button" className="reg-btn reg-btn--ghost" onClick={() => go("program")}>{COPY.back}</button>
                <button type="submit" className="reg-btn">{COPY.next}</button>
              </div>
            </form>
          )}

          {step === "college" && program && (
            <form onSubmit={submitRegistration} className="reg-form" key="college" aria-busy={busy}>
              <Field label={COPY.college} value={form.college} onChange={set("college")} autoComplete="organization" required minLength={2} maxLength={160} />
              {/* Honeypot: hidden from people, bots fill it in. */}
              <div className="reg-hp" aria-hidden="true">
                <label>
                  Website
                  <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
                </label>
              </div>
              <p className="reg-note">{COPY.holdNote}</p>
              <div className="reg-actions">
                <button type="button" className="reg-btn reg-btn--ghost" onClick={() => go("details")} disabled={busy}>{COPY.back}</button>
                <button type="submit" className="reg-btn" disabled={busy}>{busy ? COPY.working : COPY.holdSeat}</button>
              </div>
            </form>
          )}

          {step === "pay" && pending && (
            <PayStep pending={pending} utr={utr} setUtr={setUtr} busy={busy} onSubmit={submitUtr} onRestart={startOver} />
          )}

          {step === "done" && pending && (
            <div className="reg-form">
              <p className="reg-note">{COPY.yourReference}</p>
              <p className="reg-ref">{pending.reference}</p>
              <dl className="reg-facts">
                <div><dt>{COPY.programLabel}</dt><dd>{pending.program}</dd></div>
                <div><dt>{COPY.amount}</dt><dd>{rupees(pending.amount_paise)}</dd></div>
                <div><dt>{COPY.statusLabel}</dt><dd>{statusLabel[pending.status] ?? statusLabel.payment_submitted}</dd></div>
              </dl>
              <p className="reg-note">{COPY.doneNote}</p>
              <div className="reg-actions">
                <button type="button" className="reg-btn reg-btn--ghost" onClick={startOver}>{COPY.another}</button>
              </div>
            </div>
          )}
        </section>
      )}

      <StatusLookup />
    </div>
  );
}

function PayStep({ pending, utr, setUtr, busy, onSubmit, onRestart }) {
  const [left, setLeft] = useState(null);
  const [qrMissing, setQrMissing] = useState(false);
  useEffect(() => {
    if (!pending.hold_expires_at) return;
    const end = new Date(pending.hold_expires_at).getTime();
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [pending.hold_expires_at]);

  const expired = pending.expired || left === 0;
  const amount = (pending.amount_paise / 100).toFixed(2);
  const upiLink = UPI_ID
    ? `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(UPI_PAYEE)}&am=${amount}&cu=INR&tn=${encodeURIComponent(pending.reference)}`
    : null;

  if (expired) {
    return (
      <div className="reg-form">
        <p className="reg-error" role="alert">{messageFor("expired")}</p>
        <div className="reg-actions">
          <button type="button" className="reg-btn" onClick={onRestart}>{COPY.startAgain}</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="reg-form" aria-busy={busy}>
      <dl className="reg-facts">
        <div><dt>{COPY.reference}</dt><dd className="reg-mono">{pending.reference}</dd></div>
        <div><dt>{COPY.amount}</dt><dd>{rupees(pending.amount_paise)}</dd></div>
        <div><dt>{COPY.upiId}</dt><dd className="reg-mono">{UPI_ID || "TBA"}</dd></div>
        <div>
          <dt>{COPY.holdLeft}</dt>
          <dd aria-live="off" className="reg-mono">
            {left == null ? "--:--" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`}
          </dd>
        </div>
      </dl>
      <div className="reg-qr">
        {qrMissing ? (
          <p className="reg-note">{COPY.qrMissing}</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a plain uploaded file, no resizing needed
          <img src={QR_SRC} alt={COPY.qrAlt} width={220} height={220} onError={() => setQrMissing(true)} />
        )}
      </div>
      {upiLink && (
        <a className="reg-btn reg-btn--ghost" href={upiLink}>{COPY.openUpi}</a>
      )}
      <p className="reg-note">{COPY.payNote(pending.reference)}</p>
      <Field
        label={COPY.utr}
        value={utr}
        onChange={(e) => setUtr(e.target.value)}
        required
        inputMode="text"
        autoComplete="off"
        pattern="[A-Za-z0-9\s]{8,40}"
        hint={COPY.utrHint}
      />
      <div className="reg-actions">
        <button type="submit" className="reg-btn" disabled={busy}>{busy ? COPY.working : COPY.submitUtr}</button>
      </div>
    </form>
  );
}

function StatusLookup() {
  const [ref, setRef] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function lookup(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(await callRpc("lookup_registration", { p_reference: ref, p_phone: phone }));
    setBusy(false);
  }

  return (
    <section className="reg-card reg-card--quiet" aria-labelledby="reg-lookup-h">
      <h2 id="reg-lookup-h" className="reg-h reg-h--small">{COPY.lookupTitle}</h2>
      <form onSubmit={lookup} className="reg-form reg-form--row" aria-busy={busy}>
        <Field label={COPY.reference} value={ref} onChange={(e) => setRef(e.target.value)} required autoComplete="off" placeholder="AST27-XXXXXX" maxLength={20} />
        <Field label={COPY.phone} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" required />
        <div className="reg-actions">
          <button type="submit" className="reg-btn reg-btn--ghost" disabled={busy}>{busy ? COPY.working : COPY.check}</button>
        </div>
      </form>
      <div aria-live="polite">
        {result && !result.ok && <p className="reg-error">{messageFor(result.error)}</p>}
        {result?.ok && (
          <dl className="reg-facts">
            <div><dt>{COPY.programLabel}</dt><dd>{result.program}</dd></div>
            <div><dt>{COPY.statusLabel}</dt><dd>{statusLabel[result.status] ?? result.status}</dd></div>
            {result.reason && <div><dt>{COPY.reason}</dt><dd>{result.reason}</dd></div>}
          </dl>
        )}
      </div>
    </section>
  );
}

function Field({ label, hint, ...input }) {
  const id = useId();
  return (
    <div className="reg-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="reg-hint">
          {hint}
        </p>
      )}
    </div>
  );
}
