// The admin frame: top bar with navigation and Sign out. Every page below re-checks access itself.
import { Suspense } from "react";
import Link from "next/link";
import { getAdmin, ROLE_LABEL } from "@/lib/server/auth";
import { logout } from "../actions";
import AdminNav from "@/components/AdminNav";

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
    ["/admin", "Dashboard"],
    ["/admin/payments", "Payments"],
    ["/admin/registrations", "Registrations"],
    ["/admin/check-in", "Check-in"],
    ["/admin/programs", "Programs"],
    ["/admin/colleges", "Colleges"],
    ...(role === "super_admin" ? [["/admin/settings", "Settings"], ["/admin/users", "Admins"], ["/admin/audit", "Audit log"]] : []),
  ];
  return (
    <>
      <AdminNav items={items} />
      <span className="adm-who">
        {a.profile.full_name} · {ROLE_LABEL[role]}
      </span>
      <form action={logout}>
        <button className="adm-btn adm-btn--ghost" type="submit">Sign out</button>
      </form>
    </>
  );
}
