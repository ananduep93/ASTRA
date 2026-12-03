"use client";

/** The login form. The password goes to a Server Action; nothing talks to Supabase from here. */
import { useActionState } from "react";
import { login } from "@/app/(admin)/admin/actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="adm-form adm-card" style={{ marginTop: "1rem" }} aria-busy={pending}>
      <label className="adm-field">
        Email
        <input name="email" type="email" autoComplete="username" required maxLength={254} />
      </label>
      <label className="adm-field">
        Password
        <input name="password" type="password" autoComplete="current-password" required maxLength={200} />
      </label>
      {state?.error && <p className="adm-notice" data-kind="err" role="alert">{state.error}</p>}
      <div className="adm-actions">
        <button className="adm-btn" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      </div>
    </form>
  );
}
