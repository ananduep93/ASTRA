// /register: one program's registration as its own full-screen page (?program=<slug> skips the
// picker). Inside the world layout, so the canvas, the menu and the page you came from stay mounted:
// a Register button grows into a cover and this page rises in under it (lib/registerRoute.js);
// closing goes Back to exactly where you were. Also the no-JavaScript target of every Register link.
import RegisterPage from "@/components/Register/RegisterPage";
import RegisterScreen from "@/components/Register/RegisterScreen";
import StatusLookup from "@/components/Register/StatusLookup";
import { registerCopy as COPY } from "@/data/register";

export const metadata = {
  title: "Register · ASTRA 2027",
  description: "Register for an ASTRA 2027 program.",
  alternates: { canonical: "/register" },
};

export default function Page() {
  return (
    <RegisterScreen>
      <main className="reg-page">
        <header className="reg-head">
          <p className="reg-eyebrow">{COPY.eyebrow}</p>
          <h1 className="reg-title" tabIndex={-1}>
            {COPY.title}
          </h1>
        </header>
        <div className="reg">
          <section className="reg-card" aria-labelledby="reg-page-h">
            <RegisterPage />
          </section>
          <StatusLookup collapsible />
        </div>
      </main>
    </RegisterScreen>
  );
}
