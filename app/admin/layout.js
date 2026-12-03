// /admin: not linked from the public site, not indexed by search engines.
import "../register/register.css";
import "./admin.css";

export const metadata = {
  title: "Admin · ASTRA 2027",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }) {
  return <main className="reg-page adm">{children}</main>;
}
