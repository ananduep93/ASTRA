"use client";

/**
 * One program's registration: pick (only when no program was chosen) -> brief -> form -> pay -> done.
 * Used on /register (a full-screen page, components/Register/RegisterScreen.jsx).
 *
 * The browser only talks to our server (/api/register...). Price, seats and status are decided in
 * the database; the server re-checks every field. Draft answers (not phone / email) survive a
 * refresh in sessionStorage; a started payment resumes too, with its phone (2026-12-18: kept in this
 * tab's sessionStorage, gone when the tab closes, so the pay step never asks for it a second time;
 * the field still shows if it is somehow missing).
 *
 * Payment, two ways (the student picks on the pay step). No payment gateway:
 *  - UPI QR: the college QR image (public/payments/upi-qr.png) is shown with the exact fee. The student pays in
 *    any UPI app, then sends the UTR (transaction ID), the UPI ID and name they paid from, and an optional
 *    screenshot. The registration then shows "Awaiting verification"; an organiser checks it against the bank
 *    statement in /admin/payments and approves it (Paid).
 *  - Cash at the desk: the registration stays Unpaid (marked cash) and a QR pass is shown. The desk
 *    scans it in /admin/scan and saves the cash payment; this page checks every few seconds and
 *    turns into the receipt as soon as it is Paid.
 * The receipt (done) carries the same QR, so the desk can scan every registered student.
 */
import "./register.css";
import { useEffect, useId, useRef, useState } from "react";
import { registerBack } from "@/lib/registerRoute";
import { useLivePrograms, reloadLivePrograms, rupees } from "@/lib/livePrograms";
import { BASE_FIELDS, formFor } from "@/data/registration-forms";
import { prizeRows } from "@/lib/prizes";
import { messageFor, post } from "@/lib/messages";
import { registerCopy as COPY, statusLabel } from "@/data/register";
import { cardImageUrl } from "@/lib/cardImage";
import { UPI_QR_ON } from "@/data/site";
import { colors } from "@/lib/theme";
import HoldButton from "@/components/HoldButton/HoldButton";
import SlideCommit from "@/components/SlideCommit/SlideCommit";
import PassQR from "./PassQR";
import SuggestField from "./SuggestField";
import CollegeField, { collegeFrom, collegePayload } from "./CollegeField";
import { programs as PROGRAM_DATA } from "@/data/programs";

// The program's character (the same cut-outs as the program cards), or null for the 4 without one.
const cardFor = (id) => PROGRAM_DATA.find((p) => p.id === id)?.card ?? null;

const QR_SRC = "/payments/upi-qr.png"; // the college UPI QR (the server also sends the path)
const CHECKOUT_JS = "https://checkout.razorpay.com/v1/checkout.js"; // Razorpay Standard Checkout
// Valid under the browser's "v" regex flag (a bare "-" inside [...] is not).
export const PHONE_PATTERN = String.raw`(\+?91|0)?[\s\-]*[6-9]([\s\-]*[0-9]){9}\s*`;
const DRAFT = (slug) => `astra27-draft:${slug}`;
const PENDING = "astra27-pending";
const FIELD_OF = { invalid_phone: "phone", invalid_email: "email", invalid_name: "student_name", invalid_college: "college", invalid_student_id: "student_id", invalid_course: "course", invalid_team_name: "team_name" };
const DRAFT_KEYS = ["student_name", "course", "year", "team_name"]; // never phone / email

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

/** Where a saved (pending) registration resumes: receipt, cash QR, or the payment choice. */
const stepFor = (p) => (p.done ? "done" : p.payWay === "cash" ? "cash" : "pay");

export default function RegisterForm({ slug, onPick, headingId }) {
  const live = useLivePrograms();
  const [pending, setPending] = useState(() => {
    const p = read(PENDING);
    return p && (!slug || p.slug === slug) ? p : null;
  });
  // Plain /register resuming a saved registration: its program (Back from Pay goes to its details).
  const programId = slug || (pending && !pending.done ? pending.slug : null);
  const program = programId ? live.programs.find((p) => p.id === programId) : null;
  const [step, setStep] = useState(() => (pending ? stepFor(pending) : slug ? "info" : "pick"));
  const [error, setError] = useState(null);
  const heading = useRef(null);

  const go = (next) => {
    setError(null);
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: false }));
  };

  // The top Back button (RegisterScreen) steps back one step: cash pass -> payment choice -> details (filled in,
  // a resubmit updates the same Unpaid registration in the database) -> brief -> program list. Only the first
  // step (and the receipt) closes the page.
  useEffect(() => {
    registerBack.handler =
      step === "cash" ? () => finishPending({ ...pending, payWay: null })
      : step === "pay" && program ? () => go("form")
      : step === "form" ? () => go("info")
      : step === "info" && onPick ? () => { onPick(null); go("pick"); }
      : null;
    return () => {
      registerBack.handler = null;
    };
    // go only sets state and focuses the heading: it never needs to re-register
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, onPick, pending, program]);

  function finishPending(p) {
    write(PENDING, p); // with the phone (this tab only): the pay step must not ask for it again
    setPending(p);
    go(stepFor(p));
  }

  function restart() {
    write(PENDING, null);
    setPending(null);
    reloadLivePrograms();
    go(slug ? "info" : "pick");
  }

  const title = COPY.titles[step];
  const stepIndex = { pick: 0, info: 0, form: 1, pay: 2, cash: 2, done: 3 }[step];

  const stepNo = String(stepIndex + 1).padStart(2, "0");
  const total = String(COPY.steps.length).padStart(2, "0");

  return (
    <div className="reg-flow" data-step={step}>
      {/* The mission file: which program, and where you are in the four steps. */}
      <aside className="reg-side" aria-label={COPY.summary}>
        {program ? <MissionFile program={program} /> : <p className="reg-side-pick">{COPY.titles.pick}</p>}
        <ol className="reg-steps" aria-label={COPY.progress} style={{ "--reg-progress": (stepIndex + 1) / COPY.steps.length }}>
          {COPY.steps.map((s, i) => (
            <li key={s} data-state={i < stepIndex ? "done" : i === stepIndex ? "now" : "next"} aria-current={i === stepIndex ? "step" : undefined}>
              <span className="reg-step-n">{String(i + 1).padStart(2, "0")}</span>
              <span className="reg-step-t">{s}</span>
            </li>
          ))}
        </ol>
      </aside>

      <div className="reg-main">
        {step !== "done" && (
          <p className="reg-kicker" aria-hidden="true">
            {COPY.stepOf(stepNo, total)}
          </p>
        )}
        <h2 id={headingId} className="reg-h" tabIndex={-1} ref={heading}>
          {title}
        </h2>
        {error && (
          <p className="reg-error" role="alert">
            {error}
          </p>
        )}

        {step === "pick" && <Picker live={live} onPick={(s) => { onPick?.(s); go("info"); }} />}
        {step === "info" && <Brief live={live} program={program} onNext={() => go("form")} />}
        {step === "form" && program && (
          <DetailsForm
            program={program}
            initial={pending?.slug === program.id && !pending.done ? pending.form : null}
            prior={pending?.slug === program.id && !pending.done ? pending.reference : null}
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
          <PayStep pending={pending} onDone={(p) => finishPending(p)} setError={setError} />
        )}
        {step === "cash" && pending && (
          <CashPass pending={pending} onDone={(p) => finishPending(p)} onOnline={() => finishPending({ ...pending, payWay: null })} setError={setError} />
        )}
        {step === "done" && pending && <Done pending={pending} onAnother={restart} />}
      </div>
    </div>
  );
}

/** The program's card in the side column: its poster, or the card drawn from its details
 *  (lib/cardImage.js), the same card the mission list and the mission file show. */
function CardArt({ program }) {
  // The program's character (2026-12-21): replaces the old poster in this side card.
  const char = cardFor(program.id);
  // The drawn card (when there is no poster), remembered with the program it belongs to.
  const [drawn, setDrawn] = useState({ id: null, url: null });
  useEffect(() => {
    if (char || program.poster) return undefined;
    let alive = true;
    cardImageUrl(program.id).then((u) => alive && u && setDrawn({ id: program.id, url: u }));
    return () => {
      alive = false;
    };
  }, [char, program.id, program.poster]);
  const url = char || program.poster || (drawn.id === program.id ? drawn.url : null);
  return (
    <div className="reg-file-art" data-poster="" data-char={char ? "" : undefined}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a fixed-size card image (WebP / blob)
        <img className="reg-file-img" src={url} alt="" draggable={false} decoding="async" width={810} height={1080} />
      ) : (
        <span className="reg-file-img reg-file-wait" aria-hidden="true" />
      )}
    </div>
  );
}

/** The program's file in the side column: its card, name, fee and team. */
function MissionFile({ program }) {
  return (
    <div className="reg-file">
      <CardArt program={program} />
      <div className="reg-file-text">
        <p className="reg-file-squad">{program.squad}</p>
        <p className="reg-file-name">{program.name}</p>
        <dl className="reg-file-meta">
          <div><dt>{COPY.fee}</dt><dd>{program.fee}</dd></div>
          <div><dt>{COPY.team}</dt><dd>{teamText(program)}</dd></div>
        </dl>
      </div>
    </div>
  );
}

/** The live program info could not be loaded: say so, and let the visitor load it again. */
function Offline() {
  return (
    <div className="reg-form">
      <p className="reg-error" role="alert">{COPY.offline}</p>
      <div className="reg-actions">
        <button type="button" className="reg-btn reg-btn--ghost" onClick={reloadLivePrograms}>{COPY.tryAgain}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ pick */
function Picker({ live, onPick }) {
  if (live.status === "loading") return <p className="reg-note" aria-live="polite">{COPY.loading}</p>;
  if (live.status === "failed") return <Offline />;
  if (!live.open) return <p className="reg-note">{COPY.closedNote}</p>;
  return (
    <ul className="reg-picks">
      {live.programs.map((p) => {
        const full = p.seatsLeft === 0;
        const disabled = !p.open || full;
        return (
          <li key={p.id}>
            <button type="button" className={`reg-option${cardFor(p.id) ? " has-char" : ""}`} disabled={disabled} onClick={() => onPick(p.id)}>
              {cardFor(p.id) && (
                // eslint-disable-next-line @next/next/no-img-element -- small local cut-out
                <img className="reg-option-char" src={cardFor(p.id)} alt="" width="60" height="80" loading="lazy" />
              )}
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

function Brief({ live, program, onNext }) {
  if (live.status === "loading") return <p className="reg-note" aria-live="polite">{COPY.loading}</p>;
  if (!program) return <p className="reg-note">{COPY.offline}</p>;
  const full = program.seatsLeft === 0;
  return (
    <div className="reg-form">
      {live.status === "failed" && <Offline />}
      <dl className="reg-specs">
        <div><dt>{COPY.fee}</dt><dd>{program.fee}</dd></div>
        <div><dt>{COPY.team}</dt><dd>{teamText(program)}</dd></div>
        <div className="reg-spec-wide"><dt>{COPY.prizes}</dt><dd>{prizeLine(program)}</dd></div>
        <div><dt>{COPY.date}</dt><dd>{program.date}</dd></div>
        <div><dt>{COPY.venue}</dt><dd>{program.venue}</dd></div>
        {program.open && program.seatsLeft != null && (
          <div><dt>{COPY.seats}</dt><dd>{full ? COPY.soldOut : COPY.seatsLeft(program.seatsLeft)}</dd></div>
        )}
      </dl>
      <div className="reg-rules">
        <p className="reg-label">{COPY.rules}</p>
        <p className="reg-pre">{program.rules}</p>
      </div>
      <p className="reg-coord">
        <span className="reg-label">{COPY.coordinator}</span>
        <span>
          {program.coordinatorName || "TBA"}
          {program.coordinatorPhone && (
            <>
              {" · "}
              <a href={`tel:+91${program.coordinatorPhone}`}>{program.coordinatorPhone}</a>
            </>
          )}
        </span>
      </p>
      {!program.open && <p className="reg-note">{COPY.closedTitle}.</p>}
      {program.open && full && <p className="reg-error" role="alert">{messageFor("sold_out")}</p>}
      <div className="reg-actions">
        <button type="button" className="reg-btn" disabled={!program.open || full} onClick={onNext}>
          {program.open ? COPY.next : COPY.opensSoon}
          {program.open && <span className="reg-btn-arrow" aria-hidden="true">→</span>}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ form */
function DetailsForm({ program, initial, prior, onDone, onError }) {
  const config = formFor(program.id); // this program's own form (data/registration-forms.js)
  const extra = config.fields ?? [];
  const extraKeys = extra.map((f) => f.key);
  // Team size from the database. Not confirmed yet (NULL, test mode only) = not enforced: 0 to 19 extra members.
  const minExtra = program.isTeam && program.minTeam != null ? Math.max(0, program.minTeam - 1) : 0;
  const maxExtra = program.isTeam ? (program.maxTeam != null ? Math.max(0, program.maxTeam - 1) : 19) : 0;
  const [form, setForm] = useState(() => {
    if (initial) return { ...initial, college: collegeFrom(initial), website: "" }; // Back from the pay step: what was sent, to edit
    const d = read(DRAFT(program.id)) ?? {};
    const members = Array.from({ length: Math.max(minExtra, Math.min(maxExtra, d.members?.length ?? 0)) }, (_, i) => ({
      name: d.members?.[i]?.name ?? "",
      phone: "",
      student_id: d.members?.[i]?.student_id ?? "",
    }));
    const base = Object.fromEntries(DRAFT_KEYS.map((k) => [k, d[k] ?? ""]));
    return { ...base, college: collegeFrom(d), phone: "", email: "", extra: d.extra ?? {}, members, website: "" };
  });
  const [bad, setBad] = useState(null); // field key with a server error
  const [askRef, setAskRef] = useState(false); // "duplicate": the reference code lets its owner change it
  const [refCode, setRefCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [tapHint, setTapHint] = useState(false); // a quick tap on the hold button shows "press and hold"
  const formRef = useRef(null);
  const [idemKey] = useState(() => crypto.randomUUID()); // one key per attempt: retries return the same registration

  // Non-sensitive answers survive a refresh (never phone / email).
  useEffect(() => {
    write(DRAFT(program.id), {
      ...Object.fromEntries(DRAFT_KEYS.map((k) => [k, form[k]])),
      college: form.college,
      // never store phone numbers (type "tel")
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
      ...collegePayload(form.college), // college_id or college_other, never a listed college's name
      course: form.course,
      year: form.year,
      team_name: form.team_name,
      team_members: form.members,
      // Only this program's own questions: the server rejects any other key.
      extra: Object.fromEntries(extraKeys.map((k) => [k, form.extra[k] ?? ""])),
      website: form.website,
      // Editing a saved registration: its reference code proves that it is ours.
      ...(prior || refCode.trim() ? { prior_reference: refCode.trim() || prior } : {}),
    });
    setBusy(false);
    if (!res.ok) {
      setBad(FIELD_OF[res.error] ?? null);
      if (res.error === "duplicate") setAskRef(true);
      return onError(res.error);
    }
    write(DRAFT(program.id), null);
    onDone({
      slug: program.id,
      program: program.name,
      reference: res.reference,
      amountPaise: res.amountPaise,
      provider: res.payment?.provider ?? "upi_qr", // chosen by the server
      upiId: res.payment?.upiId ?? null, // shown beside the QR (admin Settings), if set
      upiPayee: res.payment?.upiPayee ?? null,
      online: Boolean(res.payment?.online), // Razorpay Checkout offered (its keys are set on the server)
      isTest: Boolean(res.isTest),
      phone: form.phone, // kept in this tab's sessionStorage only (cleared when the tab closes)
      form: { ...form, website: "" }, // what was sent: Back from the pay step fills the form with it
      done: res.status !== "pending_payment", // a free program is confirmed at once
      status: res.status,
    });
  }

  return (
    <form ref={formRef} onSubmit={submit} className="reg-form reg-form--details" aria-busy={busy} noValidate={false}>
      {BASE_FIELDS.map((f) => f.type === "college" ? (
        <CollegeField
          key={f.key}
          label={f.label}
          value={form.college}
          onChange={(next) => setForm((x) => ({ ...x, college: typeof next === "function" ? next(x.college) : next }))}
          invalid={bad === f.key}
        />
      ) : f.options ? (
        <SuggestField
          key={f.key}
          label={f.label}
          options={f.options}
          value={form[f.key]}
          onChange={(v) => setForm((x) => ({ ...x, [f.key]: v }))}
          required={f.required}
          minLength={f.min}
          maxLength={f.max}
          placeholder={f.placeholder}
          invalid={bad === f.key}
        />
      ) : (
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
          suggest={f.suggest}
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
      {askRef && (
        <Field
          label={COPY.priorRef}
          hint={COPY.priorRefHint}
          value={refCode}
          onChange={(e) => setRefCode(e.target.value)}
          autoComplete="off"
          placeholder="AST27-XXXXXX"
          pattern="\s*[Aa][Ss][Tt]27-[A-Za-z0-9]{6}\s*"
          maxLength={20}
        />
      )}
      <p className="reg-note">{COPY.holdNote}</p>
      <div className="reg-actions">
        {/* Hold to confirm: a full hold submits the form (requestSubmit runs the browser's own field checks first). */}
        <HoldButton
          className="reg-hold"
          size="lg"
          disabled={busy}
          doneLabel={COPY.working}
          onHold={() => {
            setTapHint(false);
            formRef.current?.requestSubmit();
          }}
          onTap={() => setTapHint(true)}
        >
          {busy ? COPY.working : COPY.holdSeatHold}
        </HoldButton>
      </div>
      {tapHint && !busy && <p className="reg-note" role="status">{COPY.holdTapHint}</p>}
    </form>
  );
}

/* ------------------------------------------------------------ pay */
// Razorpay's checkout script, loaded once, only when someone picks "Pay online".
let checkoutScript = null;
function loadCheckout() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  checkoutScript ??= new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = CHECKOUT_JS;
    s.async = true;
    s.onload = () => resolve(Boolean(window.Razorpay));
    s.onerror = () => {
      checkoutScript = null; // allow a retry
      s.remove();
      resolve(false);
    };
    document.head.appendChild(s);
  });
  return checkoutScript;
}

function PayStep({ pending, onDone, setError }) {
  const [phone, setPhone] = useState(pending.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [utr, setUtr] = useState("");
  const [payerUpi, setPayerUpi] = useState("");
  const [payerName, setPayerName] = useState("");
  const [qrMissing, setQrMissing] = useState(false);
  const file = useRef(null);
  const isTest = pending.provider === "test";
  const [way, setWay] = useState(null); // "online" | "upi" | "cash": how the student will pay
  const [note, setNote] = useState(null); // Razorpay: cancelled / failed, shown under the choice
  const order = useRef(null); // the Razorpay order (memory only, never stored)
  // "Pay online" (Razorpay) when the server offers it. In TEST MODE the same choice shows the
  // simulate buttons instead: no real gateway for test registrations (lib/server/payments).
  const online = Boolean(pending.online) && !isTest;
  const showOnline = online || isTest;

  // Warm the script up once "Pay online" is picked, so the window opens fast.
  useEffect(() => {
    if (way === "online") loadCheckout();
  }, [way]);

  // Keep the pending registration across a refresh (with the phone, this tab only).
  useEffect(() => {
    write(PENDING, /\d{10}/.test(phone.replace(/\D/g, "")) ? { ...pending, phone } : pending); // a whole number only
  }, [pending, phone]);

  const fail = (code) => {
    setBusy(false);
    if (code === "already_paid") return onDone({ ...pending, done: true, status: "confirmed" });
    setError(messageFor(code));
  };

  // Cash at the desk: stays Unpaid (marked cash); the next screen is the QR pass.
  async function chooseCash() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await post("/api/register/payment", { action: "cash", reference: pending.reference, phone });
    setBusy(false);
    if (!res.ok) return setError(messageFor(res.error));
    if (res.status === "confirmed") return onDone({ ...pending, done: true, status: "confirmed" });
    onDone({ ...pending, phone, payWay: "cash" });
  }

  // TEST MODE: two buttons, no money, no payment provider.
  async function simulate(outcome) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await post("/api/register/payment", { action: "simulate", reference: pending.reference, phone, outcome });
    setBusy(false);
    if (!res.ok) return setError(res.error === "payment_failed" ? COPY.testFailed : messageFor(res.error));
    onDone({ ...pending, done: true, status: res.status });
  }

  // Razorpay: our server checks the signature and asks Razorpay before it shows Paid.
  async function verify(r) {
    const res = await post("/api/register/payment", {
      action: "verify",
      reference: pending.reference,
      orderId: r.razorpay_order_id,
      paymentId: r.razorpay_payment_id,
      signature: r.razorpay_signature,
    });
    // "unavailable": our server could not double-check with Razorpay right now; the webhook still
    // records the payment, so show the status page, not the pay step again.
    if (res.ok || res.error === "unavailable") return onDone({ ...pending, phone, done: true, status: res.ok ? res.status : "processing", paidBy: "online" });
    fail(res.error);
  }

  async function payOnline() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    if (!order.current) {
      const res = await post("/api/register/payment", { action: "order", reference: pending.reference, phone });
      if (!res.ok) return fail(res.error);
      order.current = res.checkout;
    }
    if (!(await loadCheckout())) return fail("unavailable");
    const c = order.current;
    const rzp = new window.Razorpay({
      key: c.key,
      order_id: c.orderId,
      amount: c.amount,
      currency: c.currency,
      name: "ASTRA 2027",
      description: c.description,
      prefill: c.prefill,
      notes: { reference: c.reference },
      theme: { color: colors.accentDeep },
      handler: (r) => verify(r),
      modal: {
        ondismiss: () => {
          setBusy(false);
          setNote(COPY.payCancelled);
        },
      },
    });
    rzp.on("payment.failed", () => setNote(COPY.payFailed)); // Razorpay's window lets them retry
    rzp.open();
  }

  // UPI QR: the student already paid in their UPI app; this sends the UTR for an organiser to verify.
  async function submitUpi(e) {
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
    const shot = file.current?.files?.[0];
    if (shot) fd.set("screenshot", shot);
    const res = await post("/api/register/payment", fd);
    if (!res.ok) return fail(res.error);
    setBusy(false);
    onDone({ ...pending, phone, done: true, status: res.status });
  }

  return (
    <div className="reg-form" aria-busy={busy}>
      <div className="reg-bill">
        <div className="reg-bill-row">
          <span className="reg-label">{COPY.reference}</span>
          <span className="reg-mono">{pending.reference}</span>
        </div>
        <div className="reg-bill-row">
          <span className="reg-label">{COPY.statusLabel}</span>
          <span className="reg-chip" data-s="unpaid">{statusLabel.pending_payment}</span>
        </div>
        <div className="reg-bill-total">
          <span className="reg-label">{COPY.amount}</span>
          <span className="reg-bill-amount">{rupees(pending.amountPaise)}</span>
        </div>
      </div>
      {!pending.phone && (
        <Field label={COPY.phoneAgain} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" required pattern={PHONE_PATTERN} maxLength={20} />
      )}
      {/* How to pay: online (Razorpay: UPI, card, net banking) or cash at the desk on the day.
          The UPI QR choice is off (UPI_QR_ON, data/site.js), here and on the server. */}
      <fieldset className="reg-ways">
        <legend className="reg-label">{COPY.payHow}</legend>
        {[
          showOnline && ["online", COPY.wayOnline, COPY.wayOnlineNote],
          UPI_QR_ON && ["upi", COPY.wayUpi, COPY.wayUpiNote],
          ["cash", COPY.wayCash, COPY.wayCashNote],
        ].filter(Boolean).map(([id, label, hint]) => (
          <label key={id} className="reg-way" data-on={way === id ? "" : undefined}>
            <input type="radio" name="pay-way" value={id} checked={way === id} onChange={() => { setWay(id); setError(null); setNote(null); }} disabled={busy} />
            <span className="reg-way-t">{label}</span>
            <span className="reg-way-h">{hint}</span>
          </label>
        ))}
      </fieldset>
      {way === "online" && online && (
        <>
          <p className="reg-note">{COPY.payNote}</p>
          {note && <p className="reg-note" role="status">{note}</p>}
          {/* Slide to commit (SlideCommit): a deliberate gesture before Razorpay's window opens. */}
          <div className="reg-actions reg-actions--slide">
            <SlideCommit label={note ? COPY.slideAgain : COPY.slideToPay(rupees(pending.amountPaise))} busyLabel={COPY.working} busy={busy} disabled={!phone} hint={COPY.slideHint} onCommit={payOnline} />
          </div>
        </>
      )}
      {way === "online" && isTest && (
        <>
          <div className="reg-testpay" role="region" aria-label={COPY.testPayTitle}>
            <p className="reg-testpay-title">{COPY.testPayTitle}</p>
            <p className="reg-note">{COPY.testPayNote}</p>
          </div>
          <div className="reg-actions reg-actions--slide">
            <SlideCommit label={COPY.testSlide} busyLabel={COPY.working} busy={busy} disabled={!phone} hint={COPY.slideHint} onCommit={() => simulate("success")} />
            <button type="button" className="reg-btn reg-btn--ghost" disabled={busy || !phone} onClick={() => simulate("failure")}>{COPY.testFailure}</button>
          </div>
        </>
      )}
      {way === "upi" && !isTest && (
        <form className="reg-form reg-upi-form" onSubmit={submitUpi} aria-busy={busy}>
          <div className="reg-upi">
            {qrMissing ? (
              <p className="reg-note">{COPY.qrMissing}</p>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- the college's own QR file, shown as it is (never resized or recoloured)
              <img src={QR_SRC} alt={COPY.qrAlt} width={280} height={280} onError={() => setQrMissing(true)} />
            )}
          </div>
          <dl className="reg-facts">
            <div><dt>{COPY.upiAmount}</dt><dd className="reg-mono">{rupees(pending.amountPaise)}</dd></div>
            {pending.upiId && <div><dt>{COPY.upiId}</dt><dd className="reg-mono">{pending.upiId}</dd></div>}
          </dl>
          <p className="reg-note">{COPY.upiNote(rupees(pending.amountPaise), pending.reference)}</p>
          <Field label={COPY.utr} value={utr} onChange={(e) => setUtr(e.target.value)} required autoComplete="off" pattern="[A-Za-z0-9\s]{8,40}" hint={COPY.utrHint} />
          <Field label={COPY.payerUpi} value={payerUpi} onChange={(e) => setPayerUpi(e.target.value)} required autoComplete="off" inputMode="email" maxLength={95} placeholder="name@okaxis" hint={COPY.payerHint} />
          <Field label={COPY.payerName} value={payerName} onChange={(e) => setPayerName(e.target.value)} required minLength={2} maxLength={80} autoComplete="off" />
          <FileField label={COPY.screenshot} hint={COPY.screenshotHint} inputRef={file} />
          <div className="reg-actions">
            <button type="submit" className="reg-btn" disabled={busy || !phone}>{busy ? COPY.working : COPY.submitUtr}</button>
          </div>
        </form>
      )}
      {way === "cash" && (
        <>
          <p className="reg-note">{COPY.cashNote(rupees(pending.amountPaise))}</p>
          {/* Slide to commit (SlideCommit): a deliberate gesture before taking a cash pass. */}
          <div className="reg-actions reg-actions--slide">
            <SlideCommit label={COPY.slideCash} busyLabel={COPY.working} busy={busy} disabled={!phone} hint={COPY.slideHint} onCommit={chooseCash} />
          </div>
        </>
      )}
    </div>
  );
}

function FileField({ label, hint, inputRef }) {
  const id = useId();
  return (
    <div className="reg-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" aria-describedby={id + "-hint"} />
      <p id={id + "-hint"} className="reg-hint">{hint}</p>
    </div>
  );
}

/* ------------------------------------------------------------ cash pass */
const POLL_MS = 8000;
const POLL_FOR_MS = 45 * 60 * 1000; // stop asking after 45 min on one screen ("Check again" still works)

function CashPass({ pending, onDone, onOnline, setError }) {
  const [phone, setPhone] = useState(pending.phone ?? "");
  const [checking, setChecking] = useState(false);
  const [stopped, setStopped] = useState(false);
  const started = useRef(0);
  const cb = useRef({ onDone, setError }); // the parent's callbacks, without restarting the timer
  useEffect(() => {
    cb.current = { onDone, setError };
  }, [onDone, setError]);
  const ok = /\d{10}/.test(phone.replace(/\D/g, ""));

  // Keep it across a refresh (with the phone, this tab only).
  useEffect(() => {
    write(PENDING, /\d{10}/.test(phone.replace(/\D/g, "")) ? { ...pending, phone } : pending); // a whole number only
  }, [pending, phone]);

  // Ask "paid yet?" every few seconds while the page is visible; the desk's save flips it to the receipt.
  useEffect(() => {
    if (!ok || stopped) return;
    let live = true;
    let timer = null;
    if (!started.current) started.current = Date.now();
    const paid = (res) => cb.current.onDone({ ...pending, phone, done: true, status: "confirmed", paidBy: res.paymentMethod === "cash" ? "cash" : res.paymentMethod === "gateway" ? "online" : "upi" });
    const stop = (msg) => {
      cb.current.setError(msg);
      setStopped(true);
    };
    async function tick() {
      if (!live) return;
      if (Date.now() - started.current > POLL_FOR_MS) return setStopped(true);
      if (document.visibilityState === "visible") {
        const res = await post("/api/register/payment", { action: "pass", reference: pending.reference, phone });
        if (!live) return;
        if (res.ok && res.status === "confirmed") return paid(res);
        if (res.ok && res.status !== "pending_payment") return stop(statusLabel[res.status] ?? res.status);
        if (!res.ok && res.error === "not_found") return stop(messageFor("not_found"));
        timer = setTimeout(tick, res.error === "rate_limited" ? POLL_MS * 4 : POLL_MS);
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    }
    timer = setTimeout(tick, POLL_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ok, stopped, phone, pending]);

  async function checkNow() {
    if (checking || !ok) return;
    setChecking(true);
    setError(null);
    const res = await post("/api/register/payment", { action: "pass", reference: pending.reference, phone });
    setChecking(false);
    if (!res.ok) return setError(messageFor(res.error));
    if (res.status === "confirmed") return onDone({ ...pending, phone, done: true, status: "confirmed", paidBy: res.paymentMethod === "cash" ? "cash" : res.paymentMethod === "gateway" ? "online" : "upi" });
    started.current = Date.now();
    setStopped(false);
  }

  return (
    <div className="reg-form reg-done">
      <article className="reg-pass" aria-label={COPY.cashPassLabel}>
        <header className="reg-pass-head">
          <span className="reg-pass-brand">ASTRA 2027</span>
          <span className="reg-pass-kind">{COPY.cashPassKind}</span>
        </header>
        <p className="reg-pass-program">{pending.program}</p>
        <span className="reg-pass-stamp">{statusLabel.pending_payment}</span>
        <div className="reg-pass-cut" aria-hidden="true" />
        <PassQR reference={pending.reference} label={COPY.qrLabel} />
        <dl className="reg-pass-facts">
          <div><dt>{COPY.cashToPay}</dt><dd>{rupees(pending.amountPaise)}</dd></div>
          <div><dt>{COPY.payWayLabel}</dt><dd>{COPY.wayCash}</dd></div>
        </dl>
      </article>
      <p className="reg-note">{COPY.cashPassNote(rupees(pending.amountPaise))}</p>
      {!pending.phone && (
        <Field label={COPY.phoneAgain} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel-national" required pattern={PHONE_PATTERN} maxLength={20} />
      )}
      <p className="reg-note" role="status" aria-live="polite">{ok && !stopped ? COPY.cashWaiting : COPY.cashCheckHint}</p>
      <div className="reg-actions">
        <button type="button" className="reg-btn reg-btn--ghost" onClick={checkNow} disabled={checking || !ok}>{checking ? COPY.working : COPY.checkAgain}</button>
        <button type="button" className="reg-link" onClick={onOnline}>{COPY.payUpiInstead}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ done */
function Done({ pending, onAnother }) {
  const [copied, setCopied] = useState(false);
  const paid = pending.status === "confirmed";
  async function copy() {
    try {
      await navigator.clipboard.writeText(pending.reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the code is on screen to copy by hand */
    }
  }
  return (
    <div className="reg-form reg-done">
      <article className="reg-pass" aria-label={COPY.passLabel}>
        <header className="reg-pass-head">
          <span className="reg-pass-brand">ASTRA 2027</span>
          <span className="reg-pass-kind">{COPY.passKind}</span>
        </header>
        <p className="reg-pass-program">{pending.program}</p>
        <span className="reg-pass-stamp" data-paid={paid ? "" : undefined}>
          {statusLabel[pending.status] ?? pending.status}
        </span>
        <div className="reg-pass-cut" aria-hidden="true" />
        <p className="reg-label">{COPY.yourReference}</p>
        <div className="reg-pass-refrow">
          <p className="reg-ref">{pending.reference}</p>
          <button type="button" className="reg-pass-copy" onClick={copy}>
            {copied ? COPY.copied : COPY.copy}
          </button>
        </div>
        <dl className="reg-pass-facts">
          <div><dt>{COPY.amount}</dt><dd>{rupees(pending.amountPaise)}</dd></div>
          <div><dt>{COPY.statusLabel}</dt><dd>{statusLabel[pending.status] ?? pending.status}</dd></div>
          {paid && pending.amountPaise > 0 && <div><dt>{COPY.payWayLabel}</dt><dd>{pending.paidBy === "cash" ? COPY.paidCash : pending.paidBy === "online" ? COPY.paidOnline : COPY.paidUpi}</dd></div>}
        </dl>
        <PassQR reference={pending.reference} label={COPY.qrLabel} />
      </article>
      <p className="reg-note">{paid ? (pending.paidBy === "cash" ? COPY.doneCashNote : COPY.doneNote) : COPY.processingNote}</p>
      <div className="reg-actions">
        <a className="reg-btn reg-btn--ghost" href="/status">{COPY.checkStatus}</a>
        <button type="button" className="reg-link" onClick={onAnother}>{COPY.another}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ fields */
export function Field({ label, hint, invalid, suggest, ...input }) {
  const id = useId();
  return (
    <div className="reg-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={invalid || undefined} aria-describedby={hint ? `${id}-hint` : undefined} list={suggest ? `${id}-list` : undefined} {...input} />
      {suggest && (
        <datalist id={`${id}-list`}>
          {suggest.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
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
