// The 404 page body, shared by app/global-not-found.js (a URL that matches no route) and
// app/(site)/not-found.js (notFound(), e.g. /programs/<unknown slug>). Self-contained styles from
// lib/theme.js, no client JavaScript, no canvas: it must work even when everything else fails.
import Link from "next/link";
import { colors, fonts } from "@/lib/theme";

export const s = {
  main: {
    minHeight: "100svh",
    display: "grid",
    placeItems: "center",
    padding: "24px",
    background: colors.black,
    color: colors.white,
    fontFamily: fonts.body,
    textAlign: "center",
  },
  box: { maxWidth: 520, display: "grid", justifyItems: "center", gap: 20 },
  code: {
    fontFamily: fonts.display,
    fontWeight: 800,
    fontSize: "clamp(96px, 30vw, 200px)",
    lineHeight: 0.86,
    letterSpacing: "-0.01em",
    margin: 0,
  },
  kicker: {
    margin: 0,
    fontSize: 13,
    letterSpacing: "0.18em",
    textTransform: "uppercase",
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  dot: { width: 8, height: 8, background: colors.accent, display: "inline-block" },
  text: { margin: 0, fontSize: 16, lineHeight: 1.5, opacity: 0.8 },
  links: { display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center", marginTop: 8 },
  link: {
    minHeight: 44,
    padding: "0 20px",
    display: "inline-flex",
    alignItems: "center",
    border: `1px solid ${colors.accent}`,
    color: colors.white,
    textDecoration: "none",
    fontSize: 14,
    letterSpacing: "0.12em",
    textTransform: "uppercase",
  },
};

export default function NotFoundView() {
  return (
    <main style={s.main}>
      <div style={s.box}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a 16 KB mark, no optimiser needed on a 404 */}
        <img src="/brand/astra-mark.webp" alt="ASTRA 2027" width={56} height={56} />
        <p style={s.kicker}>
          <span style={s.dot} aria-hidden="true" />
          Page not found
        </p>
        <h1 style={s.code}>404</h1>
        <p style={s.text}>This page does not exist. The program you are looking for may have moved.</p>
        <nav style={s.links} aria-label="Where to go">
          <Link href="/" style={s.link}>Home</Link>
          <Link href="/programs" style={s.link}>All programs</Link>
        </nav>
      </div>
    </main>
  );
}
