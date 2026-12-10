"use client";

/**
 * The Register pill (nav, footer).
 *  - Closed (data/site.js REGISTRATION_OPEN false, or the admin master switch off, or the
 *    server unreachable): a disabled pill, "Opens soon" (aria-disabled, still focusable).
 *  - Open: opens the registration page (/register, the program picker first) with the cover
 *    transition (lib/registerRoute.js). Without JavaScript the link still goes to /register.
 * `variant` picks the size: "nav" (small, fixed bar) or "block" (footer).
 */
import { site, REGISTRATION_URL } from "@/data/site";
import { useLivePrograms } from "@/lib/livePrograms";
import { openRegisterPage } from "@/lib/registerRoute";

export default function RegisterPill({ variant = "nav", className = "" }) {
  const { open, status } = useLivePrograms();
  const cls = `reg-pill reg-pill--${variant} ${className}`.trim();
  // Still asking the server (first render, server HTML included): show the label without the
  // "Opens soon" text, so a open registration does not flash "Opens soon" on every page load.
  if (status === "idle" || status === "loading") {
    return (
      <button type="button" className={cls} aria-disabled="true" aria-busy="true" aria-label={site.register.label} onClick={(e) => e.preventDefault()}>
        <span className="reg-k">{site.register.label}</span>
      </button>
    );
  }
  if (open) {
    return (
      <a
        className={cls}
        href={REGISTRATION_URL}
        data-live="true"
        onClick={(e) => {
          e.preventDefault();
          openRegisterPage(null, e.currentTarget);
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
