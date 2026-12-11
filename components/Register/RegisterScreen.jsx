"use client";

/**
 * /register as a full-screen page over the one canvas (app/(site)/(world)/register/page.js).
 * A fixed screen with its own scroll (the window and Lenis never move, so Back lands exactly where
 * the visitor was). Rendered into <body> on the client so it sits above the nav and the program
 * detail; html.reg-open hides everything else (also from Tab and screen readers).
 * Close (the × button or Escape): lib/registerRoute.js closeRegisterPage (cover, then Back).
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import "./register.css";
import { closeRegisterPage, backFromRegister, coverBusy } from "@/lib/registerRoute";
import { registerCopy as COPY } from "@/data/register";

const noSubscribe = () => () => {};

export default function RegisterScreen({ children }) {
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const screen = useRef(null);

  useEffect(() => {
    if (!onClient) return;
    const html = document.documentElement;
    html.classList.add("reg-open");
    if (screen.current) screen.current.scrollTop = 0; // a fresh visit starts at the top (Next may keep this page mounted)
    // Focus the page title once the cover is gone (screen readers announce the new page).
    let raf = 0;
    const focus = () => {
      if (coverBusy()) {
        raf = requestAnimationFrame(focus);
        return;
      }
      if (!screen.current?.contains(document.activeElement)) screen.current?.querySelector(".reg-title")?.focus({ preventScroll: true });
    };
    raf = requestAnimationFrame(focus);
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("select")) return; // closing a dropdown
      e.preventDefault();
      closeRegisterPage();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      html.classList.remove("reg-open");
    };
  }, [onClient]);

  const page = (
    <div ref={screen} className="reg-screen" data-lenis-prevent>
      <div className="reg-screen-bar">
        <p className="reg-screen-mark">ASTRA 2027</p>
        {/* Back on the left, on every screen (iPhones have no Back gesture): one step back in the form, or close from the first step. */}
        <button type="button" className="back-btn" onClick={() => backFromRegister()}>
          <span className="back-btn-arrow" aria-hidden="true">←</span>
          {COPY.back}
        </button>
        {/* A link, so it still goes home without JavaScript. */}
        <Link
          href="/"
          className="reg-screen-close"
          aria-label={COPY.close}
          onClick={(e) => {
            e.preventDefault();
            closeRegisterPage();
          }}
        >
          <span className="reg-screen-close-x" aria-hidden="true" />
          <span className="reg-screen-close-k">{COPY.closeShort}</span>
        </Link>
      </div>
      <div className="reg-screen-in">{children}</div>
    </div>
  );
  return onClient ? createPortal(page, document.body) : page;
}
