"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { registerBack } from "@/lib/registerRoute";
import { registerCopy as COPY } from "@/data/register";
import "./register.css";

export default function RegisterScreen({ children }) {
  const router = useRouter();
  function back() {
    if (registerBack.handler) return registerBack.handler();
    // Only return to a same-origin entry. Direct arrivals get the festival lineup.
    const nav = window.navigation;
    if (nav?.canGoBack && nav.currentEntry?.index > 0) router.back();
    else router.push("/#programs");
  }
  return (
    <div className="reg-screen">
      <div className="reg-screen-bar">
        <button type="button" className="back-btn" onClick={back}>
          <span aria-hidden="true">←</span> {COPY.back}
        </button>
        <p className="reg-screen-mark">ASTRA 2027</p>
        <Link href="/" className="reg-screen-close" aria-label={COPY.close}>
          <span className="reg-screen-close-x" aria-hidden="true" />
          {COPY.closeShort}
        </Link>
      </div>
      <div className="reg-screen-in">{children}</div>
    </div>
  );
}
