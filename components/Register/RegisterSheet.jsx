"use client";

/**
 * The registration sheet on the home page: a bottom sheet on phones, a side sheet on wider
 * screens. Opened by any Register button (lib/registerSheet.js), URL ?register=<slug>.
 *
 * - Back / Escape / the close button / a tap on the dimmed page close it.
 * - Focus is trapped inside while open and returns to the button that opened it.
 * - Page scroll is paused with Lenis stop/start (native overflow lock under reduced motion).
 * - Keys are caught first (capture phase), so the program detail underneath ignores them.
 * - Motion: one transform + opacity transition from the theme; reduced motion = fade only.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getLenis } from "@/lib/scrollStore";
import { subscribeRegister, registerSnapshot, closeRegister, setRegisterSlug, syncFromUrl } from "@/lib/registerSheet";
import { registerCopy as COPY } from "@/data/register";
import RegisterForm from "./RegisterForm";

const noSubscribe = () => () => {};
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function RegisterSheet() {
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const state = useSyncExternalStore(subscribeRegister, registerSnapshot, () => null);
  const [shown, setShown] = useState(false); // drives the enter / leave transition
  const sheet = useRef(null);
  const opener = useRef(null);

  // ?register= on load, and Back / Forward.
  useEffect(() => {
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const open = Boolean(state);

  // Enter: remember the opener, pause the page scroll, animate in. Leave: the reverse.
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const lenis = getLenis();
    const stoppedHere = lenis && !lenis.isStopped;
    if (stoppedHere) lenis.stop();
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    if (!lenis) html.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => {
      setShown(true);
      sheet.current?.querySelector(".reg-h")?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      setShown(false);
      if (stoppedHere) lenis.start();
      if (!lenis) html.style.overflow = prevOverflow;
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    };
  }, [open]);

  // Keyboard, caught before anything else on the page.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      const el = sheet.current;
      if (!el) return;
      e.stopPropagation(); // the program detail must not react (arrows, Escape, its own Tab trap)
      if (e.key === "Escape") {
        e.preventDefault();
        closeRegister();
      } else if (e.key === "Tab") {
        const f = [...el.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (!el.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!onClient || !open) return null;
  return createPortal(
    <div className="reg-sheet-root" data-shown={shown || undefined}>
      <div className="reg-sheet-dim" aria-hidden="true" onClick={closeRegister} />
      <div ref={sheet} className="reg-sheet" role="dialog" aria-modal="true" aria-labelledby="reg-sheet-h" data-lenis-prevent>
        <div className="reg-sheet-top">
          <p className="reg-eyebrow">{COPY.eyebrow}</p>
          <button type="button" className="reg-sheet-close" aria-label={COPY.close} onClick={closeRegister}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {/* key: a different program starts a fresh form */}
        <RegisterForm key={state.slug ?? "pick"} slug={state.slug} onPick={setRegisterSlug} headingId="reg-sheet-h" />
      </div>
    </div>,
    document.body
  );
}
