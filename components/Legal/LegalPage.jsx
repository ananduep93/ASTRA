/**
 * One policy page (contact, terms, privacy, refunds, shipping): text from data/legal.js.
 * Server component, no client code. Same shell as /status (the reg-page classes), plain readable
 * text, and the other policies linked at the bottom.
 */
import Link from "next/link";
import { legalPages, legalLinks, legalCopy as COPY, LEGAL_UPDATED } from "@/data/legal";
import "@/components/Register/register.css";
import "./legal.css";

/** Next.js metadata for a page key. */
export const legalMetadata = (key) => ({
  title: `${legalPages[key].title} · ASTRA 2027`,
  description: legalPages[key].description,
  alternates: { canonical: `/${key}` },
});

export default function LegalPage({ page }) {
  const p = legalPages[page];
  return (
    <main className="reg-page legal">
      <header className="reg-head">
        <Link href="/" className="reg-home">
          <span aria-hidden="true">←</span> {COPY.home}
        </Link>
        <p className="reg-eyebrow">{COPY.eyebrow}</p>
        <h1 className="reg-title">{p.title}</h1>
        <p className="legal-updated">
          {COPY.updated}: {LEGAL_UPDATED}
        </p>
      </header>
      <article className="legal-body">
        <p className="legal-intro">{p.intro}</p>
        {p.sections.map((s) => (
          <section key={s.heading} className="legal-section">
            <h2 className="legal-h">{s.heading}</h2>
            {s.body?.map((t) => (
              <p key={t}>{t}</p>
            ))}
            {s.list && (
              <ul className="legal-list">
                {s.list.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </article>
      <nav className="legal-nav" aria-label={COPY.nav}>
        <ul>
          {legalLinks.map((l) => (
            <li key={l.href}>
              <Link href={l.href} aria-current={l.href === `/${page}` ? "page" : undefined}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
