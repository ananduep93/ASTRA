// /register: the same per-program form as the home page sheet, as a plain page (direct links,
// no-JavaScript fallback of the Register pill). ?program=<slug> skips the picker.
import Link from "next/link";
import RegisterPage from "@/components/Register/RegisterPage";
import StatusLookup from "@/components/Register/StatusLookup";
import { registerCopy as COPY } from "@/data/register";


export const metadata = {
  title: "Register · ASTRA 2027",
  description: "Register for an ASTRA 2027 program.",
  alternates: { canonical: "/register" },
};

export default function Page() {
  return (
    <main className="reg-page">
      <header className="reg-head">
        <Link href="/" className="reg-home">
          <span aria-hidden="true">←</span> {COPY.home}
        </Link>
        <p className="reg-eyebrow">{COPY.eyebrow}</p>
        <h1 className="reg-title">{COPY.title}</h1>
      </header>
      <div className="reg">
        <section className="reg-card" aria-labelledby="reg-page-h">
          <RegisterPage />
        </section>
        <StatusLookup />
      </div>
    </main>
  );
}
