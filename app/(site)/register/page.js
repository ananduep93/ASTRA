// Registration page. Server component: the form itself is a client component.
import Link from "next/link";
import RegisterFlow from "@/components/Register/RegisterFlow";
import { registerCopy as COPY } from "@/data/register";
import "./register.css";

export const metadata = {
  title: "Register · ASTRA 2027",
  description: "Register for an ASTRA 2027 program.",
};

export default function RegisterPage() {
  return (
    <main className="reg-page">
      <header className="reg-head">
        <Link href="/" className="reg-home">
          <span aria-hidden="true">←</span> {COPY.home}
        </Link>
        <p className="reg-eyebrow">{COPY.eyebrow}</p>
        <h1 className="reg-title">{COPY.title}</h1>
      </header>
      <RegisterFlow />
    </main>
  );
}
