"use client";

// A page of the site crashed while rendering: a message with a way on, never an empty screen.
// Same look as the 404 (components/NotFound/NotFoundView.jsx). Plain links (full page loads), since
// the app's own state may be what broke.
import { useEffect } from "react";
import { s } from "@/components/NotFound/NotFoundView";

export default function SiteError({ error, retry }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main style={s.main}>
      <div style={s.box}>
        <p style={s.kicker}>
          <span style={s.dot} aria-hidden="true" />
          Something went wrong
        </p>
        <h1 style={{ ...s.code, fontSize: "clamp(40px, 10vw, 72px)" }}>This page did not load</h1>
        <p style={s.text}>Try again. If it keeps happening, go back to the programs and open it once more.</p>
        <div style={s.links}>
          <button type="button" onClick={() => retry()} style={{ ...s.link, background: "none", font: "inherit", fontSize: 14, cursor: "pointer" }}>
            Try again
          </button>
          <a href="/programs" style={s.link}>All programs</a>
        </div>
      </div>
    </main>
  );
}
