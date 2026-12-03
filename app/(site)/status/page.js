// /status: check a registration with the reference code + mobile number.
import Link from "next/link";
import StatusLookup from "@/components/Register/StatusLookup";
import { registerCopy as COPY } from "@/data/register";


export const metadata = {
  title: "Registration status · ASTRA 2027",
  description: "Check your ASTRA 2027 registration status.",
  robots: { index: false },
};

export default function Page() {
  return (
    <main className="reg-page">
      <header className="reg-head">
        <Link href="/" className="reg-home">
          <span aria-hidden="true">←</span> {COPY.home}
        </Link>
        <p className="reg-eyebrow">{COPY.eyebrow}</p>
        <h1 className="reg-title">Status</h1>
      </header>
      <div className="reg">
        <StatusLookup />
      </div>
    </main>
  );
}
