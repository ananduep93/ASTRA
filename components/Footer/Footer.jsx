"use client";

/**
 * The footer, after the finale: an off-white page section in normal flow.
 *
 * THE WIPE: the finale is a fixed layer; the footer simply scrolls up over it,
 * so its off-white top edge rising is the black -> white wipe (pure scroll,
 * no tween, no grey: #FAFAFA straight over the black). The finale's story ends
 * exactly where this edge enters the screen (lib/journey.js setFinaleEnd, `c`),
 * so the logo is fully formed under it. The nav switches to dark-on-light as the
 * edge passes it (lib/siteUi.js footerUi / chromeTone).
 *
 * Content (all text from data/site.js; unconfirmed facts are TBA, empty contacts
 * and socials hidden): wordmark, the line, the squads with their program counts,
 * date / venue / fee, contacts, socials, sponsors, Register, back to top, credits.
 * Reveals are state-based (lib/reveal.js): transform and opacity only.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { site, footerCopy as COPY, orTBA, filled, registrationLive } from "@/data/site";
import { SQUADS, programsBySquad } from "@/data/programs";
import { ease, footerMotion as FM, tripDuration, prefersReducedMotion } from "@/lib/motion";
import { setFinaleEnd, toVh } from "@/lib/journey";
import { scrollState, getLenis, startTrip } from "@/lib/scrollStore";
import { stateReveal } from "@/lib/reveal";
import { footerUi, menuUi } from "@/lib/siteUi";
import RegisterPill from "@/components/Nav/RegisterPill";

const CONTACTS = filled(site.contacts, "value");
const SOCIALS = filled(site.socials);

/** Back to top: the page and the scene travel together (like a menu trip), so nothing is leashed or skipped. */
function backToTop() {
  const lenis = getLenis();
  if (!lenis || prefersReducedMotion()) {
    window.scrollTo(0, 0);
  } else {
    const duration = tripDuration(toVh(scrollState.smooth) + 100);
    const easing = gsap.parseEase(ease.inOut);
    if (document.documentElement.dataset.world === "live") startTrip(0, duration, easing);
    lenis.scrollTo(0, { duration, easing, force: true });
  }
  // Focus lands at the top of the page (the skip-to target for keyboard users).
  document.getElementById("top")?.focus({ preventScroll: true });
}

export default function Footer() {
  const root = useRef(null);

  // Where the finale ends (the footer's top at the bottom of the screen), and the edge position for the nav tone.
  useEffect(() => {
    const el = root.current;
    const st = ScrollTrigger.create({
      trigger: el,
      start: "top bottom",
      onRefresh: (self) => setFinaleEnd(self.start),
    });
    setFinaleEnd(st.start);
    const tick = () => {
      if (menuUi.frozen) return; // the page is tilted away under the menu: rects are not real
      const top = el.getBoundingClientRect().top;
      footerUi.top = top < window.innerHeight ? top : Infinity;
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      st.kill();
      footerUi.top = Infinity;
    };
  }, []);

  useGSAP(
    () => {
      const el = root.current;
      const reduced = prefersReducedMotion();
      const word = el.querySelectorAll(".footer-word-in");
      const blocks = el.querySelectorAll(".footer-reveal");
      const tl = gsap.timeline({ paused: true });
      if (reduced) tl.from([...word, ...blocks], { opacity: 0, duration: FM.rise * 0.5, ease: ease.out });
      else {
        tl.from(word, { yPercent: 105, duration: FM.rise, ease: ease.expo, stagger: FM.stagger });
        tl.from(blocks, { opacity: 0, y: 16, duration: FM.rise * 0.6, ease: ease.out, stagger: FM.stagger }, 0.15);
      }
      const r = stateReveal(() => tl);
      const tick = () => {
        if (menuUi.frozen) return;
        const top = el.getBoundingClientRect().top;
        r.set(top < window.innerHeight * FM.revealAt);
      };
      gsap.ticker.add(tick);
      return () => gsap.ticker.remove(tick);
    },
    { scope: root }
  );

  return (
    <footer ref={root} className="site-footer" aria-labelledby="footer-title">
      <div className="footer-inner">
        <p className="footer-kicker footer-reveal">{COPY.label}</p>
        <h2 id="footer-title" className="footer-word">
          <span className="footer-word-mask">
            <span className="footer-word-in">ASTRA</span>
          </span>
          <span className="footer-word-mask">
            <span className="footer-word-in">2027</span>
          </span>
        </h2>
        <p className="footer-tagline footer-reveal">{site.tagline}</p>

        <div className="footer-grid">
          <section className="footer-col footer-reveal" aria-labelledby="footer-roster">
            <h3 id="footer-roster" className="footer-h">
              {COPY.squads}
            </h3>
            {/* The same plain index as the menu's squad list (no dots, no pills). */}
            <ul className="squad-index squad-index--plain">
              {SQUADS.map((squad, i) => (
                <li key={squad} className="squad-row">
                  <span className="squad-num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="squad-name">{squad}</span>
                  <span className="squad-count">{COPY.count(programsBySquad(squad).length)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="footer-col footer-reveal" aria-labelledby="footer-details">
            <h3 id="footer-details" className="footer-h">
              {COPY.details}
            </h3>
            <dl className="footer-facts">
              {site.facts.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{orTBA(f.value)}</dd>
                </div>
              ))}
            </dl>
            <p className="footer-sponsors">{site.sponsors.length ? `Sponsors: ${site.sponsors.join(", ")}` : site.sponsorsSoon}</p>
          </section>

          <section className="footer-col footer-col--cta footer-reveal" aria-label={site.register.label}>
            {CONTACTS.length > 0 && (
              <div>
                <h3 className="footer-h">{COPY.contact}</h3>
                <ul className="footer-links">
                  {CONTACTS.map((c) => (
                    <li key={c.label}>
                      {c.label}: {c.href ? <a href={c.href}>{c.value}</a> : c.value}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {SOCIALS.length > 0 && (
              <div>
                <h3 className="footer-h">{COPY.follow}</h3>
                <ul className="footer-links">
                  {SOCIALS.map((s) => (
                    <li key={s.label}>
                      <a href={s.href} target="_blank" rel="noopener noreferrer">
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!registrationLive() && <p className="footer-status">{site.status}</p>}
            <RegisterPill variant="block" />
          </section>
        </div>

        <div className="footer-bottom">
          <p>{site.credits}</p>
          <button type="button" className="footer-top" onClick={backToTop}>
            {COPY.backToTop}
            <span aria-hidden="true">↑</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
