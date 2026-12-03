"use client";

/**
 * The Register pill (nav, footer).
 *  - Closed (data/site.js REGISTRATION_OPEN false, or the admin master switch off, or the
 *    server unreachable): a disabled pill, "Opens soon" (aria-disabled, still focusable).
 *  - Open: opens the registration sheet with the program picker first. Without JavaScript the
 *    link still goes to /register.
 * `variant` picks the size: "nav" (small, fixed bar) or "block" (footer).
 */
import { site, REGISTRATION_OPEN, REGISTRATION_URL } from "@/data/site";
import { useLivePrograms } from "@/lib/livePrograms";
import { openRegister } from "@/lib/registerSheet";

export default function RegisterPill({ variant = "nav", className = "" }) {
  const { open } = useLivePrograms();
  const cls = `reg-pill reg-pill--${variant} ${className}`.trim();
  if (REGISTRATION_OPEN && open) {
    return (
      <a
        className={cls}
        href={REGISTRATION_URL}
        data-live="true"
        onClick={(e) => {
          e.preventDefault();
          openRegister(null);
        }}
      >
        <span className="reg-dot" aria-hidden="true" />
        <span className="reg-k">{site.register.label}</span>
      </a>
    );
  }
  return (
    <button type="button" className={cls} aria-disabled="true" aria-label={site.register.srSoon} onClick={(e) => e.preventDefault()}>
      <span className="reg-k">{site.register.label}</span>
      <span className="reg-v">{site.register.soon}</span>
    </button>
  );
}
