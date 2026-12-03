// Settings (super admin only): the master registration switch and the public contact / payment text.
import { Suspense } from "react";
import { requireAdmin } from "@/lib/server/auth";
import { updateSettings } from "../../actions";
import { Gate, Loading, Notice } from "@/components/AdminUI";
import ConfirmButton from "@/components/AdminConfirm";

export const metadata = { title: "Settings" };

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<Loading />}>
      <Settings searchParams={searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }) {
  const a = await requireAdmin(["super_admin"]);
  if (a.state !== "ok") return <Gate state={a.state === "anon" ? "denied" : a.state} />;
  const { data: s, error } = await a.db().from("site_settings").select("*").eq("id", 1).maybeSingle();
  if (error || !s) return <Gate state="unavailable" />;
  return (
    <>
      <div className="adm-head"><h1 className="adm-h1">Settings</h1></div>
      <Notice sp={await searchParams} />
      <form action={updateSettings} className="adm-card adm-form">
        <label className="adm-check">
          <input type="checkbox" name="registration_open" defaultChecked={s.registration_open} />
          <strong>Registration open (master switch)</strong>
        </label>
        <p className="adm-sub">Each program must also be open (Programs). data/site.js REGISTRATION_OPEN must be true in the deployed code too.</p>
        <div className="adm-row">
          <label className="adm-field">UPI ID shown on the payment step<input name="upi_id" maxLength={80} defaultValue={s.upi_id ?? ""} placeholder="college@bank" /></label>
          <label className="adm-field">UPI payee name<input name="upi_payee" maxLength={80} defaultValue={s.upi_payee ?? ""} /></label>
        </div>
        <div className="adm-row">
          <label className="adm-field">Public contact email<input name="contact_email" type="email" maxLength={254} defaultValue={s.contact_email ?? ""} /></label>
          <label className="adm-field">Public contact phone<input name="contact_phone" type="tel" maxLength={20} defaultValue={s.contact_phone ?? ""} /></label>
        </div>
        <label className="adm-field">Announcement banner (optional, 280 characters)<input name="announcement" maxLength={280} defaultValue={s.announcement ?? ""} /></label>
        <div className="adm-actions">
          <ConfirmButton className="adm-btn" message="Save settings? Changes are public immediately.">Save settings</ConfirmButton>
        </div>
      </form>
    </>
  );
}
