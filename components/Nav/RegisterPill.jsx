"use client";

/**
 * The Register pill (nav, footer). One switch in data/site.js:
 *  - REGISTRATION_OPEN false (or no URL): a disabled pill, "Opens soon"
 *    (aria-disabled, still focusable so screen readers find it, does nothing)
 *  - open with a URL: a real link to the form
 * The page at /register talks to Supabase. `variant` picks the size: "nav" (small, fixed bar) or "block" (footer).
 */
import { site, registrationLive, REGISTRATION_URL } from "@/data/site";

export default function RegisterPill({ variant = "nav", className = "" }) {
  const cls = `reg-pill reg-pill--${variant} ${className}`.trim();
  if (registrationLive()) {
    return (
      // "/register" (our own page) opens in the same tab; an outside form link in a new tab.
      <a
        className={cls}
        href={REGISTRATION_URL}
        {...(REGISTRATION_URL.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })}
        data-live="true"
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
