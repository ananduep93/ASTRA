// The admin frame: top bar with the five everyday pages, "More", and Sign out.
// Every page below re-checks access itself (lib/server/auth.js, one cached check per request).
import { Suspense } from "react";
import Link from "next/link";
import { getAdmin, ROLE_LABEL } from "@/lib/server/auth";
import { logout } from "../actions";
import AdminNav from "@/components/AdminNav";
import { SubmitButton } from "@/components/AdminConfirm";

export default function PanelLayout({ children }) {
  return (
    <div className="adm-shell">
      <header className="adm-bar">
        <Link className="adm-brand" href="/admin">ASTRA 2027 · Admin</Link>
        <Suspense fallback={null}>
          <Who />
        </Suspense>
      </header>
      <main className="adm-main" id="main">{children}</main>
    </div>
  );
}

async function Who() {
  const a = await getAdmin();
  if (a.state !== "ok") return null;
  const role = a.profile.role;
  const items = [
    ["/admin", "Home"],
    ["/admin/scan", "Scan QR"],
    ["/admin/registrations", "Registrations"],
    ["/admin/check-in", "Check-in"],
    ["/admin/programs", "Programs"],
  ];
  const more = [
    ["/admin/payments", "Old UPI payments"],
    ...(role === "super_admin" ? [["/admin/settings", "Settings"]] : []),
    ["/admin/colleges", "College names"],
    ...(role === "super_admin" ? [["/admin/users", "Admins"], ["/admin/audit", "History (audit log)"]] : []),
  ];
  return (
    <>
      <AdminNav items={items} more={more} />
      <span className="adm-who">
        {a.profile.full_name} · {ROLE_LABEL[role]}
      </span>
      <form action={logout}>
        <SubmitButton className="adm-btn adm-btn--ghost" pendingText="Signing out…">Sign out</SubmitButton>
      </form>
    </>
  );
}
