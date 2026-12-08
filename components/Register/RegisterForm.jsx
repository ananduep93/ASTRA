"use client";

/**
 * One program's registration: pick (only when no program was chosen) -> brief -> form -> pay -> done.
 * Used on /register (a full-screen page, components/Register/RegisterScreen.jsx).
 *
 * The browser only talks to our server (/api/register...). Price, seats and status are decided in
 * the database; the server re-checks every field. Draft answers (not phone / email) survive a
 * refresh in sessionStorage; a started payment resumes too (the phone is asked again).
 */
import "./register.css";
import { useEffect, useId, useRef, useState } from "react";
import { useLivePrograms, reloadLivePrograms, rupees } from "@/lib/livePrograms";
import { BASE_FIELDS, formFor } from "@/data/registration-forms";
import { prizeRows } from "@/lib/prizes";
import { messageFor, post } from "@/lib/messages";
import { registerCopy as COPY, statusLabel } from "@/data/register";

const QR_SRC = "/payments/upi-qr.png";
// Valid under the browser's "v" regex flag (a bare "-" inside [...] is not).
export const PHONE_PATTERN = String.raw`(\+?91|0)?[\s\-]*[6-9]([\s\-]*[0-9]){9}\s*`;
const DRAFT = (slug) => `astra27-draft:${slug}`;
const PENDING = "astra27-pending";
const FIELD_OF = { invalid_phone: "phone", invalid_email: "email", invalid_name: "student_name", invalid_college: "college_name", invalid_student_id: "student_id", invalid_course: "course", invalid_team_name: "team_name" };
const DRAFT_KEYS = ["student_name", "college_name", "student_id", "course", "year", "team_name"]; // never phone / email

const read = (k) => {
  try {
    return JSON.parse(sessionStorage.getItem(k) || "null");
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    if (v == null) sessionStorage.removeItem(k);
    else sessionStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked: drafts are a nicety */
  }
};

export default function RegisterForm({ slug, onPick, headingId }) {
  const live = useLivePrograms();
  const program = slug ? live.programs.find((p) => p.id === slug) : null;
  const [pending, setPending] = useState(() => {
    const p = read(PENDING);
    return p && (!slug || p.slug === slug) ? p : null;
  });
  const [step, setStep] = useState(() => (pending ? (pending.done ? "done" : "pay") : slug ? "info" : "pick"));
  const [error, setError] = useState(null);
  const heading = useRef(null);

  const go = (next) => {
    setError(null);
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: false }));
  };

  function finishPending(p) {
    const stored = { ...p };
    delete stored.phone; // the phone stays in memory only
    write(PENDING, stored);
    setPending(p);
    go(p.done ? "done" : "pay");
  }

  function restart() {
    write(PENDING, null);
    setPending(null);
    reloadLivePrograms();
    go(slug ? "info" : "pick");
  }

  const title = COPY.titles[step];
  const stepIndex = { pick: 0, info: 0, form: 1, pay: 2, done: 3 }[step];

  return (
    <div className="reg-flow">
      {live.testMode && (
        <p className="reg-testribbon" role="status">
          <strong>{COPY.testRibbon}</strong> {COPY.testRibbonNote}
        </p>
      )}
      <ol className="reg-steps" aria-label={COPY.progress}>
        {COPY.steps.map((s, i) => (
          <li key={s} data-state={i < stepIndex ? "done" : i === stepIndex ? "now" : "next"} aria-current={i === stepIndex ? "step" : undefined}>
            <span>{String(i + 1).padStart(2, "0")}</span> {s}
          </li>
        ))}
      </ol>
      <h2 id={headingId} className="reg-h" tabIndex={-1} ref={heading}>
        {step === "info" || step === "form" ? program?.name ?? title : title}
      </h2>
      {error && (
        <p className="reg-error" role="alert">
          {error}
        </p>
      )}

      {step === "pick" && <Picker live={live} onPick={(s) => { onPick?.(s); go("info"); }} />}
      {step === "info" && <Brief live={live} program={program} onNext={() => go("form")} onBack={onPick ? () => { onPick(null); go("pick"); } : null} />}
      {step === "form" && program && (
        <DetailsForm
          program={program}
          onBack={() => go("info")}
          onDone={(p) => finishPending(p)}
          onError={(code) => {
            if (code === "sold_out" || code === "closed") {
              reloadLivePrograms();
              go("info");
            }
            setError(messageFor(code));
          }}
        />
      )}
      {step === "pay" && pending && (
        <PayStep pending={pending} onDone={(p) => finishPending(p)} onRestart={restart} setError={setError} />
      )}
      {step === "done" && pending && <Done pending={pending} onAnother={restart} />}
    </div>
  );
}

/* ------------------------------------------------------------ pick */
function Picker({ live, onPick }) {
  if (live.status === "loading") return <p className="reg-note" aria-live="polite">{COPY.loading}</p>;
  if (live.status === "failed") return <p className="reg-note" role="alert">{COPY.offline}</p>;
  if (!live.open) return <p className="reg-note">{COPY.closedNote}</p>;
  return (
    <ul className="reg-picks">
      {live.programs.map((p) => {
        const full = p.seatsLeft === 0;
        const disabled = !p.open || full;
        return (
          <li key={p.id}>
            <button type="button" className="reg-option" disabled={disabled} onClick={() => onPick(p.id)}>
              <span className="reg-option-name">{p.name}</span>
              <span className="reg-option-meta">
                {!p.open ? COPY.opensSoon : full ? COPY.soldOut : p.fee}
                {p.open && !full && p.seatsLeft != null && ` · ${COPY.seatsLeft(p.seatsLeft)}`}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------ brief */
function teamText(p) {
  if (p.isTeam && p.minTeam == null) return "Team (size TBA)";
  if (p.isTeam == null || p.minTeam == null) return "TBA";
  return p.isTeam ? COPY.teamOf(p.minTeam, p.maxTeam) : COPY.individual;
}

/** "1st ₹2,000 · 2nd ₹1,000", "1st ₹2,000" (no 2nd prize) or "Prizes announced soon" (display only). */
const prizeLine = (p) => prizeRows(p).map((r) => `${r.place} ${r.amount}`).join(" · ") || COPY.prizesSoon;

function Brief({ live, program, onNext, onBack }) {
  if (live.status === "loading") return <p className="reg-note" aria-live="polite">{COPY.loading}</p>;
  if (!program) return <p className="reg-note">{COPY.offline}</p>;
  const full = program.seatsLeft === 0;
  return (
    <div className="reg-form">
      {live.status === "failed" && <p className="reg-note" role="alert">{COPY.offline}</p>}
      <dl className="reg-facts">
        <div><dt>{COPY.fee}</dt><dd>{program.fee}</dd></div>
        <div><dt>{COPY.prizes}</dt><dd>{prizeLine(program)}</dd></div>
        <div><dt>{COPY.team}</dt><dd>{teamText(program)}</dd></div>
        <div><dt>{COPY.date}</dt><dd>{program.date}</dd></div>
        <div><dt>{COPY.venue}</dt><dd>{program.venue}</dd></div>
        <div><dt>{COPY.rules}</dt><dd className="reg-pre">{program.rules}</dd></div>
        <div>
          <dt>{COPY.coordinator}</dt>
          <dd>
            {program.coordinatorName || "TBA"}
            {program.coordinatorPhone && (
              <>
                {" · "}
                <a href={`tel:+91${program.coordinatorPhone}`}>{program.coordinatorPhone}</a>
              </>
            )}
          </dd>
        </div>
        {program.open && program.seatsLeft != null && (
          <div><dt>{COPY.seats}</dt><dd>{full ? COPY.soldOut : COPY.seatsLeft(program.seatsLeft)}</dd></div>
        )}
      </dl>
      {!program.open && <p className="reg-note">{COPY.closedTitle}.</p>}
      {program.open && full && <p className="reg-error">{messageFor("sold_out")}</p>}
      <div className="reg-actions">
        {onBack && <button type="button" className="reg-btn reg-btn--ghost" onClick={onBack}>{COPY.back}</button>}
        <button type="button" className="reg-btn" disabled={!program.open || full} onClick={onNext}>
          {program.open ? COPY.next : COPY.opensSoon}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ form */
function DetailsForm({ program, onBack, onDone, onError }) {
  const config = formFor(program.id); // this program's own form (data/registration-forms.js)
  const extra = config.fields ?? [];
  const extraKeys = extra.map((f) => f.key);
  // Team size from the database. Not confirmed yet (NULL, test mode only) = not enforced: 0 to 19 extra members.
  const minExtra = program.isTeam && program.minTeam != null ? Math.max(0, program.minTeam - 1) : 0;
  const maxExtra = program.isTeam ? (program.maxTeam != null ? Math.max(0, program.maxTeam - 1) : 19) : 0;
  const [form, setForm] = useState(() => {
    const d = read(DRAFT(program.id)) ?? {};
    const members = Array.from({ length: Math.max(minExtra, Math.min(maxExtra, d.members?.length ?? 0)) }, (_, i) => ({
      name: d.members?.[i]?.name ?? "",
      phone: "",
      student_id: d.members?.[i]?.student_id ?? "",
    }));
    const base = Object.fromEntries(DRAFT_KEYS.map((k) => [k, d[k] ?? ""]));
    return { ...base, phone: "", email: "", extra: d.extra ?? {}, members, website: "" };
  });
  const [bad, setBad] = useState(null); // field key with a server error
  const [busy, setBusy] = useState(false);
  const [idemKey] = useState(() => crypto.randomUUID()); // one key per attempt: retries return the same registration

  // Non-sensitive answers survive a refresh (never phone / email).
  useEffect(() => {
    write(DRAFT(program.id), {
      ...Object.fromEntries(DRAFT_KEYS.map((k) => [k, form[k]])),
      // never store phone numbers (the alternative phone is type "tel")
      extra: Object.fromEntries((formFor(program.id).fields ?? []).filter((f) => f.type !== "tel").map((f) => [f.key, form.extra[f.key] ?? ""])),
      members: form.members.map((m) => ({ name: m.name, student_id: m.student_id })),
    });
  }, [form, program.id]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setMember = (i, k) => (e) => setForm((f) => ({ ...f, members: f.members.map((m, j) => (j === i ? { ...m, [k]: e.target.value } : m)) }));

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setBad(null);
    const res = await post("/api/register", {
      idempotency_key: idemKey,
      program_slug: program.id,
      student_name: form.student_name,
      phone: form.phone,
      email: form.email,
      college_name: form.college_name,
      student_id: form.student_id,
      course: form.course,
      year: form.year,
      team_name: form.team_name,
      team_members: form.members,
      // Only this program's own questions: the server rejects any other key.
      extra: Object.fromEntries(extraKeys.map((k) => [k, form.extra[k] ?? ""])),
      website: form.website,
    });
    setBusy(false);
    if (!res.ok) {
      setBad(FIELD_OF[res.error] ?? null);
      return onError(res.error);
    }
    write(DRAFT(program.id), null);
    onDone({
      slug: program.id,
      program: program.name,
      reference: res.reference,
      amountPaise: res.amountPaise,
      holdExpiresAt: res.holdExpiresAt,
      upiId: res.upiId,
      upiPayee: res.upiPayee,
      provider: res.payment?.provider ?? "upi_qr", // chosen by the server
      isTest: Boolean(res.isTest),
      phone: form.phone, // memory only: not written to storage below
      done: res.status !== "held",
      status: res.status,
    });
  }

  return (
    <form onSubmit={submit} className="reg-form" aria-busy={busy} noValidate={false}>
      <p className="reg-note">{program.fee} · {teamText(program)}</p>
      {BASE_FIELDS.map((f) => (
        <Field
          key={f.key}
          label={f.label}
          hint={f.hint}
          type={f.type}
          value={form[f.key]}
          onChange={set(f.key)}
          required={f.required}
          minLength={f.min}
          maxLength={f.max ?? (f.type === "tel" ? 20 : undefined)}
          autoComplete={f.autoComplete}
          placeholder={f.placeholder}
          inputMode={f.type === "tel" ? "tel" : undefined}
          pattern={f.type === "tel" ? PHONE_PATTERN : undefined}
          invalid={bad === f.key}
        />
      ))}
      {extra.map((f) =>
        f.type === "select" ? (
          <SelectField
            key={f.key}
            label={f.label}
            options={f.options}
            required={f.required}
            value={form.extra[f.key] ?? ""}
            onChange={(e) => setForm((x) => ({ ...x, extra: { ...x.extra, [f.key]: e.target.value } }))}
          />
        ) : (
          <Field
            key={f.key}
            label={f.label}
            hint={f.hint}
            required={f.required}
            type={f.type === "tel" ? "tel" : "text"}
            inputMode={f.type === "tel" ? "tel" : undefined}
            pattern={f.type === "tel" ? PHONE_PATTERN : undefined}
            maxLength={f.type === "tel" ? 20 : f.max ?? 120}
            value={form.extra[f.key] ?? ""}
            onChange={(e) => setForm((x) => ({ ...x, extra: { ...x.extra, [f.key]: e.target.value } }))}
          />
        )
      )}
      {program.isTeam && (
        <fieldset className="reg-team">
          <legend>{COPY.teamOf(program.minTeam, program.maxTeam)} · {COPY.youAreFirst}</legend>
          <Field
            label={config.teamNameRequired ? config.teamLabel ?? "Team name" : `${config.teamLabel ?? "Team name"} (optional)`}
            value={form.team_name}
            onChange={set("team_name")}
            required={Boolean(config.teamNameRequired)}
            maxLength={80}
            invalid={bad === "team_name"}
          />
          {form.members.map((m, i) => (
            <div className="reg-member" key={i}>
              <Field label={COPY.memberName(i + 2)} value={m.name} onChange={setMember(i, "name")} required minLength={2} maxLength={80} />
              <Field label={COPY.memberPhone(i + 2)} value={m.phone} onChange={setMember(i, "phone")} type="tel" inputMode="tel" pattern={PHONE_PATTERN} maxLength={20} />
              <Field label={COPY.memberId(i + 2)} value={m.student_id} onChange={setMember(i, "student_id")} maxLength={40} autoComplete="off" />
              {form.members.length > minExtra && (
                <button type="button" className="reg-link" onClick={() => setForm((f) => ({ ...f, members: f.members.filter((_, j) => j !== i) }))}>
                  {COPY.removeMember(i + 2)}
                </button>
              )}
            </div>
          ))}
          {form.members.length < maxExtra && (
            <button type="button" className="reg-link" onClick={() => setForm((f) => ({ ...f, members: [...f.members, { name: "", phone: "", student_id: "" }] }))}>
              {COPY.addMember}
            </button>
          )}
        </fieldset>
      )}
      {/* Honeypot: hidden from people, bots fill it in. */}
      <div className="reg-hp" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
        </label>
      </div>
      <p className="reg-note">{COPY.holdNote}</p>
      <div className="reg-actions">
        <button type="button" className="reg-btn reg-btn--ghost" onClick={onBack} disabled={busy}>{COPY.back}</button>
        <button type="submit" className="reg-btn" disabled={busy}>{busy ? COPY.working : COPY.holdSeat}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ pay */
function PayStep({ pending, onDone, onRestart, setError }) {
  const [left, setLeft] = useState(null);
  const [utr, setUtr] = useState("");
  const [payerUpi, setPayerUpi] = useState("");
  const [payerName, setPayerName] = useState("");
  const [phone, setPhone] = useState(pending.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [qrMissing, setQrMissing] = useState(false);
  const file = useRef(null);

  // Keep the pending registration across a refresh, without the phone number.
  useEffect(() => {
    const rest = { ...pending };
    delete rest.phone;
    write(PENDING, rest);
  }, [pending]);

  useEffect(() => {
    if (!pending.holdExpiresAt) return;
    const end = new Date(pending.holdExpiresAt).getTime();
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [pending.holdExpiresAt]);

  if (pending.expired || left === 0) {
    return (
      <div className="reg-form">
        <p className="reg-error" role="alert">{messageFor("expired")}</p>
        <div className="reg-actions">
          <button type="button" className="reg-btn" onClick={onRestart}>{COPY.startAgain}</button>
        </div>
      </div>
    );
  }

  const mm = left == null ? "--:--" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  // TEST MODE: no QR, no UTR. Two buttons; the server records a fake TEST- UTR (or nothing).
  async function simulate(outcome) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("reference", pending.reference);
    fd.set("phone", phone);
    fd.set("simulate", outcome);
    const res = await post("/api/register/payment", fd);
    setBusy(false);
    if (!res.ok) {
      setError(res.error === "payment_failed" ? COPY.testFailed : messageFor(res.error));
      if (res.error === "expired") onDone({ ...pending, expired: true });
      return;
    }
    onDone({ ...pending, done: true, status: res.status, utr: res.utr });
  }

  if (pending.provider === "test") {
    return (
      <div className="reg-form">
        <div className="reg-testpay" role="region" aria-label={COPY.testPayTitle}>
          <p className="reg-testpay-title">{COPY.testPayTitle}</p>
          <p className="reg-note">{COPY.testPayNote}</p>
        </div>
        <dl className="reg-facts">
          <div><dt>{COPY.reference}</dt><dd className="reg-mono">{pending.reference}</dd></div>
          <div><dt>{COPY.amount}</dt><dd>{rupees(pending.amountPaise)} · TEST</dd></div>
          <div><dt>{COPY.holdLeft}</dt><dd className="reg-mono">{mm}</dd></div>
        </dl>
        {!pending.phone && (
          <Field label={COPY.phoneAgain} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" required pattern={PHONE_PATTERN} maxLength={20} />
        )}
        <div className="reg-actions">
          <button type="button" className="reg-btn" disabled={busy || !phone} onClick={() => simulate("success")}>{COPY.testSuccess}</button>
          <button type="button" className="reg-btn reg-btn--ghost" disabled={busy || !phone} onClick={() => simulate("failure")}>{COPY.testFailure}</button>
        </div>
      </div>
    );
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("reference", pending.reference);
    fd.set("phone", phone);
    fd.set("utr", utr);
    fd.set("payer_upi_id", payerUpi);
    fd.set("payer_name", payerName);
    const f = file.current?.files?.[0];
    if (f) fd.set("screenshot", f);
    const res = await post("/api/register/payment", fd);
    setBusy(false);
    if (!res.ok) {
      setError(messageFor(res.error));
      if (res.error === "expired") onDone({ ...pending, expired: true });
      return;
    }
    onDone({ ...pending, done: true, status: res.status });
  }

  const amount = (pending.amountPaise / 100).toFixed(2);
  const upiLink = pending.upiId
    ? `upi://pay?pa=${encodeURIComponent(pending.upiId)}&pn=${encodeURIComponent(pending.upiPayee ?? "")}&am=${amount}&cu=INR&tn=${encodeURIComponent(pending.reference)}`
    : null;

  return (
    <form onSubmit={submit} className="reg-form" aria-busy={busy}>
      <dl className="reg-facts">
        <div><dt>{COPY.reference}</dt><dd className="reg-mono">{pending.reference}</dd></div>
        <div><dt>{COPY.amount}</dt><dd>{rupees(pending.amountPaise)}</dd></div>
        <div><dt>{COPY.upiId}</dt><dd className="reg-mono">{pending.upiId || "TBA"}</dd></div>
        <div><dt>{COPY.holdLeft}</dt><dd className="reg-mono">{mm}</dd></div>
      </dl>
      <div className="reg-qr">
        {qrMissing ? (
          <p className="reg-note">{COPY.upiId}: {pending.upiId || "TBA"}</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a plain uploaded file, no resizing needed
          <img src={QR_SRC} alt={COPY.qrAlt} width={220} height={220} onError={() => setQrMissing(true)} />
        )}
      </div>
      {upiLink && <a className="reg-btn reg-btn--ghost" href={upiLink}>{COPY.openUpi}</a>}
      <p className="reg-note">{COPY.payNote(pending.reference)}</p>
      {!pending.phone && (
        <Field label={COPY.phoneAgain} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" required pattern={PHONE_PATTERN} maxLength={20} />
      )}
      <Field label={COPY.utr} value={utr} onChange={(e) => setUtr(e.target.value)} required autoComplete="off" pattern="[A-Za-z0-9\s]{8,40}" hint={COPY.utrHint} />
      <Field label={COPY.payerUpi} value={payerUpi} onChange={(e) => setPayerUpi(e.target.value)} required autoComplete="off" inputMode="email" maxLength={95} placeholder="name@okaxis" hint={COPY.payerHint} />
      <Field label={COPY.payerName} value={payerName} onChange={(e) => setPayerName(e.target.value)} required minLength={2} maxLength={80} autoComplete="off" />
      <FileField label={COPY.screenshot} hint={COPY.screenshotHint} inputRef={file} />
      <div className="reg-actions">
        <button type="submit" className="reg-btn" disabled={busy}>{busy ? COPY.working : COPY.submitUtr}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ done */
function Done({ pending, onAnother }) {
  return (
    <div className="reg-form">
      <p className="reg-note">{COPY.yourReference}</p>
      <p className="reg-ref">{pending.reference}</p>
      <dl className="reg-facts">
        <div><dt>{COPY.programLabel}</dt><dd>{pending.program}</dd></div>
        <div><dt>{COPY.amount}</dt><dd>{rupees(pending.amountPaise)}</dd></div>
        <div><dt>{COPY.statusLabel}</dt><dd>{statusLabel[pending.status] ?? statusLabel.payment_submitted}</dd></div>
      </dl>
      <p className="reg-note">{COPY.doneNote}</p>
      <div className="reg-actions">
        <a className="reg-btn reg-btn--ghost" href="/status">{COPY.checkStatus}</a>
        <button type="button" className="reg-link" onClick={onAnother}>{COPY.another}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ fields */
export function Field({ label, hint, invalid, ...input }) {
  const id = useId();
  return (
    <div className="reg-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={invalid || undefined} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && <p id={`${id}-hint`} className="reg-hint">{hint}</p>}
    </div>
  );
}

function SelectField({ label, options, ...select }) {
  const id = useId();
  return (
    <div className="reg-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...select}>
        <option value="">{COPY.choose}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

function FileField({ label, hint, inputRef }) {
  const id = useId();
  return (
    <div className="reg-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" aria-describedby={`${id}-hint`} />
      <p id={`${id}-hint`} className="reg-hint">{hint}</p>
    </div>
  );
}
