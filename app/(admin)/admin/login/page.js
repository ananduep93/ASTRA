// /admin/login: email + password, handled by a SERVER ACTION (app/(admin)/admin/actions.js login).
// No public sign-up. 5 failures lock that device / network for 15 minutes (lib/server/session.js loginLimits).
import { Suspense } from "react";
import LoginForm from "@/components/AdminLogin";

export const metadata = { title: "Sign in" };

const REASON = {
  idle: "You were signed out after 30 minutes without activity.",
  out: "You are signed out.",
};

export default function Page({ searchParams }) {
  return (
    <main className="adm-login">
      <h1 className="adm-h1">ASTRA 2027 admin</h1>
      <p className="adm-sub">Organisers only.</p>
      <Suspense fallback={null}>
        <Reason searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </main>
  );
}

async function Reason({ searchParams }) {
  const r = (await searchParams)?.reason;
  return REASON[r] ? <p className="adm-notice" role="status" style={{ marginTop: "1rem" }}>{REASON[r]}</p> : null;
}
