"use client";

/** Admin page pieces that run in the browser: login, sign out, verify / reject a payment. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

export function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const sb = getSupabase();
    if (!sb || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) return setError("Sign-in failed. Check the email and password.");
    router.refresh(); // the server page re-checks admin_profiles
  }

  return (
    <form className="reg-form adm-login-form" onSubmit={submit} aria-busy={busy}>
      <div className="reg-field">
        <label htmlFor="adm-email">Email</label>
        <input id="adm-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="reg-field">
        <label htmlFor="adm-pass">Password</label>
        <input id="adm-pass" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && <p className="reg-error" role="alert">{error}</p>}
      <div className="reg-actions">
        <button className="reg-btn" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </div>
    </form>
  );
}

export function SignOut() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="reg-link"
      onClick={async () => {
        await getSupabase()?.auth.signOut();
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}

export function ReviewPayment({ paymentId }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function review(approve) {
    if (busy) return;
    if (!approve && !reason.trim()) return setError("Give a reason to reject.");
    if (!window.confirm(approve ? "Mark this payment as verified?" : "Reject this payment?")) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await getSupabase().rpc("admin_review_payment", {
      p_payment_id: paymentId,
      p_approve: approve,
      p_reason: reason.trim() || null,
    });
    setBusy(false);
    if (err || !data?.ok) return setError(`Could not save (${data?.error ?? "network"}).`);
    router.refresh();
  }

  return (
    <div className="adm-review">
      <label className="sr-only" htmlFor={`reason-${paymentId}`}>Reason (needed to reject)</label>
      <input id={`reason-${paymentId}`} placeholder="Reason (needed to reject)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="reg-actions">
        <button type="button" className="reg-btn" disabled={busy} onClick={() => review(true)}>Verify</button>
        <button type="button" className="reg-btn reg-btn--ghost" disabled={busy} onClick={() => review(false)}>Reject</button>
      </div>
      {error && <p className="reg-error" role="alert">{error}</p>}
    </div>
  );
}
