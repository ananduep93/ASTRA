// Admin users (super admin only): create an admin with a temporary password, set role and program
// scope, deactivate. The FIRST super admin is created with SQL (docs/ADMIN.md); there is no sign-up.
import { Suspense } from "react";
import { requireAdmin, ROLES, ROLE_LABEL } from "@/lib/server/auth";
import { createAdmin, updateAdminUser } from "../../actions";
import { Gate, Loading, Notice } from "@/components/AdminUI";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Admins" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Users searchParams={searchParams} />
    </Suspense>
  );
}

function ScopeSelect({ programs, value }) {
  return (
    <label className="adm-field">
      Programs (coordinator / viewer; none selected = all)
      <select name="program_slugs" multiple defaultValue={value ?? []}>
        {programs.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
      </select>
    </label>
  );
}

async function Users({ searchParams }) {
  const a = await requireAdmin(["super_admin"]);
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const c = a.db();
  const [{ data: admins, error }, { data: programs }, { data: users }] = await Promise.all([
    c.from("admins").select("*").order("created_at"),
    c.from("programs").select("slug, name").order("name"),
    c.auth.admin.listUsers({ page: 1, perPage: 200 }),
  ]);
  if (error || !programs) return <Gate state="unavailable" />;
  const emailOf = new Map((users?.users ?? []).map((u) => [u.id, u.email]));

  return (
    <>
      <div className="adm-head"><h1 className="adm-h1">Admins</h1></div>
      <Notice sp={await searchParams} />
      <div style={{ display: "grid", gap: "0.75rem" }}>
        {admins.map((p) => (
          <form key={p.user_id} action={updateAdminUser} className="adm-card adm-form">
            <input type="hidden" name="user_id" value={p.user_id} />
            <p><strong>{p.full_name}</strong> · {emailOf.get(p.user_id) ?? "(email unknown)"} {!p.is_active && <span className="adm-flag">inactive</span>}</p>
            <div className="adm-row">
              <label className="adm-field">Role
                <select name="role" defaultValue={p.role}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
              </label>
              <ScopeSelect programs={programs} value={p.program_slugs} />
              <label className="adm-check"><input type="checkbox" name="is_active" defaultChecked={p.is_active} /> Active</label>
            </div>
            <div className="adm-actions">
              <ConfirmButton className="adm-btn adm-btn--ghost" message={`Save ${p.full_name}'s access? (audited)`}>Save</ConfirmButton>
            </div>
          </form>
        ))}
      </div>

      <h2 className="adm-h2">Add an admin</h2>
      <form action={createAdmin} className="adm-card adm-form" style={{ marginTop: "0.5rem" }}>
        <div className="adm-row">
          <label className="adm-field">Full name<input name="full_name" required minLength={2} maxLength={80} /></label>
          <label className="adm-field">Email<input name="email" type="email" required maxLength={254} autoComplete="off" /></label>
          <label className="adm-field">Temporary password (12+ characters)<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
          <label className="adm-field">Role
            <select name="role" defaultValue="coordinator">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
          </label>
        </div>
        <ScopeSelect programs={programs} value={[]} />
        <div className="adm-actions">
          <ConfirmButton className="adm-btn" message="Create this admin account?">Create admin</ConfirmButton>
        </div>
      </form>
    </>
  );
}
