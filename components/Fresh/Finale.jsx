"use client";

/**
 * ABOUT + FOOTER (2026-12-21 redesign).
 *  - About: the organisers' sentence, word for word, brightening word by word as you scroll
 *    (opacity per word from the scroll; no layout work).
 *  - Footer: a stage-orange sheet slides up; "ASTRA 2027" in huge ink letters rises in letter by
 *    letter as it arrives (scroll-linked), with the big Register button and the facts: when, where
 *    (Google Maps), the coordinators, the policies Razorpay needs, and Back to top.
 * Facts come from data/site.js only (TBA while empty).
 */
import { useEffect, useRef } from "react";
import { site, orTBA } from "@/data/site";
import { aboutCopy } from "@/data/memories";
import { legalLinks } from "@/data/legal";
import { programs } from "@/data/programs";
import { getLenis } from "@/lib/scrollStore";
import { goTo } from "@/lib/curtain";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene } from "./engine";
import { COPY } from "./copy";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOut = (t) => 1 - Math.pow(1 - t, 4);
const fact = (label) => orTBA(site.facts.find((f) => f.label === label)?.value);

const LEAD = aboutCopy.lead.split(" ");
const REST = aboutCopy.rest.split(" ");
const WORD = "ASTRA";
const YEAR = "2027";

export default function Finale() {
  const about = useRef(null);
  const foot = useRef(null);

  useEffect(() => {
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const words = [...about.current.querySelectorAll(".fxa-w")];
    const n = words.length;
    let lastK = -1;
    const offA = addScene(about.current, (S) => {
      // Words light up over the stretch where the text crosses the middle of the screen.
      const t = clamp01((S.y - (S.top - S.vh * 0.6)) / (S.h * 0.75));
      const k = t * n;
      if (Math.abs(k - lastK) < 0.01) return;
      lastK = k;
      words.forEach((w, i) => {
        w.style.opacity = (0.16 + 0.84 * clamp01(k - i)).toFixed(3);
      });
    });
    const letters = [...foot.current.querySelectorAll(".fxf-l")];
    const offF = addScene(foot.current, (S) => {
      letters.forEach((l, i) => {
        const t = easeOut(clamp01((S.e - 0.25 - i * 0.045) / 0.5));
        l.style.transform = `translate3d(0, ${((1 - t) * 105).toFixed(2)}%, 0)`;
      });
    });
    return () => {
      offA();
      offF();
    };
  }, []);

  const toTop = () => {
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(0, { duration: 2.2, easing: (t) => 1 - Math.pow(1 - t, 4) });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const nav = (href, label) => (e) => {
    e.preventDefault();
    goTo(href, label);
  };

  return (
    <>
      <section ref={about} className="fxa" data-tone="dark" aria-labelledby="fxa-title">
        <p id="fxa-title" className="fx-eyebrow">
          <i className="fx-dot" /> {COPY.about.eyebrow}
        </p>
        <p className="fxa-text">
          {LEAD.map((w, i) => (
            <span key={`l${i}`} className="fxa-w fxa-w--lead">
              {w}{" "}
            </span>
          ))}
          {REST.map((w, i) => (
            <span key={`r${i}`} className="fxa-w">
              {w}{" "}
            </span>
          ))}
        </p>
        <dl className="fxa-facts">
          <div>
            <dt>{COPY.footer.when}</dt>
            <dd>{fact("Date")}</dd>
          </div>
          <div>
            <dt>{COPY.footer.where}</dt>
            <dd>{fact("Venue")}</dd>
          </div>
          <div>
            <dt>{COPY.programs.eyebrow}</dt>
            <dd>{programs.length}</dd>
          </div>
        </dl>
      </section>

      <footer ref={foot} className="fxf" data-tone="accent" aria-labelledby="fxf-title">
        <div className="fxf-top">
          <h2 id="fxf-title" className="fxf-cta">
            {COPY.footer.cta.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </h2>
          <div className="fxf-actions">
            <a href="/register" className="fx-btn fx-btn--ink" onClick={nav("/register", COPY.nav.register)} data-cursor="Go">
              {COPY.footer.register} <i>→</i>
            </a>
            <a href="/status" className="fx-link" onClick={nav("/status", COPY.footer.status)}>
              {COPY.footer.status}
            </a>
          </div>
        </div>

        <div className="fxf-cols">
          <div>
            <h3>{COPY.footer.when}</h3>
            <p>{fact("Date")}, 2027</p>
          </div>
          <div>
            <h3>{COPY.footer.findUs}</h3>
            <p>
              {site.location.name}, {site.location.place}
            </p>
            <a href={site.location.mapsHref} target="_blank" rel="noopener noreferrer" className="fx-link">
              Google Maps ↗
            </a>
          </div>
          <div>
            <h3>{COPY.footer.coordinators}</h3>
            <ul>
              {site.coordinators.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Info</h3>
            <ul>
              {legalLinks.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="fx-link" onClick={nav(l.href, l.label)}>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="fxf-word" aria-label={`${WORD} ${YEAR}`}>
          <span className="fxf-word-row" aria-hidden="true">
            {WORD.split("").map((c, i) => (
              <span key={`w${i}`} className="fxf-mask">
                <span className="fxf-l">{c}</span>
              </span>
            ))}
          </span>
        </p>
        <div className="fxf-base">
          <span>{COPY.footer.made}</span>
          <span className="fxf-year">{YEAR}</span>
          <button type="button" onClick={toTop} className="fx-link" data-cursor="Top">
            {COPY.footer.top} ↑
          </button>
        </div>
      </footer>
    </>
  );
}
