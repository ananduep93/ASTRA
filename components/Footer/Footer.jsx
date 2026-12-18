"use client";

/**
 * The footer, after the finale: an off-white page section in normal flow.
 *
 * THE WIPE: the finale is a fixed layer; the footer simply scrolls up over it,
 * so its off-white top edge rising is the black -> white wipe (pure scroll,
 * no tween, no grey: #FAFAFA straight over the black). The finale's story ends
 * exactly where this edge enters the screen (lib/journey.js setFinaleEnd, `c`),
 * so the wordmark is fully formed under it. The nav switches to dark-on-light as the
 * edge passes it (lib/siteUi.js footerUi / chromeTone).
 *
 * THE ENTRANCE (phase G, docs/FOOTER.md), all from one per-frame read of the
 * footer's top (a cached page offset minus the shared scroll: no layout reads):
 *  - the finale RECEDES as the edge rises (live world only): the canvas and the
 *    finale scale down, a veil darkens them, and a bone mat with rounded corners
 *    closes in around them, so the last screen becomes a card on the footer's paper;
 *  - the top edge is SHAPED (cut corners and a centre notch, a static clip-path);
 *    its two lines draw outward from the notch and a dot lights in it;
 *  - then the content (emblem, wordmark, blocks) enters with a short stagger.
 * Once the footer covers the screen, the canvas stops rendering (Scene.jsx).
 *
 * Content (all text from data/site.js; unconfirmed facts are TBA, empty contacts
 * and socials hidden): emblem, wordmark, the line, the roster with program counts,
 * date / venue / fee, contacts, socials, sponsors, Register, back to top, credits.
 * Reveals are state-based (lib/reveal.js): transform and opacity only.
 */
import { useRef } from "react";
import Image from "next/image";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { site, footerCopy as COPY, orTBA, filled, registrationLive } from "@/data/site";
import { ease, duration, footerMotion as FM, tripDuration, prefersReducedMotion } from "@/lib/motion";
import { brand } from "@/lib/theme";
import { setFinaleEnd, toVh } from "@/lib/journey";
import { scrollState, getLenis, startTrip } from "@/lib/scrollStore";
import { stateReveal, isJump } from "@/lib/reveal";
import { footerUi, menuUi } from "@/lib/siteUi";
import RegisterPill from "@/components/Nav/RegisterPill";
import Link from "next/link";
import { legalLinks, legalCopy } from "@/data/legal";
import FooterMap from "./FooterMap";
import FooterWordmark from "./FooterWordmark";
import { routeHeld } from "@/lib/route";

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

const RC = FM.recede;
const isLive = () => document.documentElement.dataset.world === "live";

/**
 * The finale receding under the rising footer. Returns update(p), p = how far the footer
 * has risen (0: its top at the bottom of the screen, 1: at the top). Transform and opacity
 * only; the mat is one static ring (border + radius) that is only scaled, so it is drawn once.
 */
function makeRecede(veil, mat) {
  const curve = gsap.parseEase(RC.curve);
  const ORIGIN = `50% ${RC.originY * 100}%`;
  let targets = [];
  let on = false;
  let lastP = -1; // the last progress written (writes are skipped while it does not change)
  let extra = 0; // how much bigger than the content the hole starts (its corners start off screen)

  const layout = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const s = RC.scale;
    const ox = W / 2;
    const oy = H * RC.originY;
    const r = W < 640 ? RC.radius.phone : RC.radius.desktop;
    // The hole fits the content at the end: the screen scaled by s about (ox, oy).
    const holeL = ox * (1 - s);
    const holeT = oy * (1 - s);
    // A ring wide enough to reach every screen edge and corner around the hole.
    const B = Math.ceil(Math.max(W, H) * (1 - s) + 2 * r + 8);
    Object.assign(mat.style, {
      left: `${holeL - B}px`,
      top: `${holeT - B}px`,
      width: `${W * s + 2 * B}px`,
      height: `${H * s + 2 * B}px`,
      borderWidth: `${B}px`,
      borderRadius: `${r + B}px`,
      transformOrigin: `${ox - holeL + B}px ${oy - holeT + B}px`,
    });
    // Start: every edge of the hole half a radius past the screen, so no corner shows; then they slide in.
    extra = r / Math.min(ox, oy);
  };

  const set = (active) => {
    on = active;
    lastP = -1;
    if (active) {
      // The 3D scene scales itself (footerUi.scale, a camera view offset in Scene.jsx); the finale's
      // DOM (the streak and the button) follows with a plain transform (it is a fixed layer already).
      targets = [document.querySelector(".finale")].filter(Boolean);
      layout();
    }
    for (const t of targets) {
      t.style.transformOrigin = active ? ORIGIN : "";
      if (!active) t.style.transform = "";
    }
    mat.style.willChange = active ? "transform" : "";
    veil.style.willChange = active ? "opacity" : "";
    footerUi.originY = RC.originY;
    if (!active) footerUi.scale = 1;
    mat.parentElement.style.visibility = active ? "visible" : "hidden";
  };

  const update = (p) => {
    if (p <= 0 || !isLive() || prefersReducedMotion()) {
      if (on) set(false);
      return;
    }
    p = Math.min(1, p);
    if (on && Math.abs(p - lastP) < 1e-4) return; // the scroll did not move: no style writes this frame
    if (!on) set(true);
    lastP = p;
    const e = curve(p);
    const s = 1 - (1 - RC.scale) * e;
    footerUi.scale = s;
    for (const t of targets) t.style.transform = `scale(${s})`;
    mat.style.transform = `scale(${(s + extra * (1 - e)) / RC.scale})`;
    veil.style.opacity = String(RC.dim * e);
  };
  update.layout = () => {
    if (!on) return;
    layout();
    lastP = -1; // redraw at the new size
  };
  update.off = () => on && set(false);
  return update;
}

export default function Footer() {
  const root = useRef(null);

  useGSAP(
    () => {
      const el = root.current;
      const reduced = prefersReducedMotion();

      // Where the finale ends (the footer's top at the bottom of the screen = st.start), and the
      // footer's top on the page, both measured at refresh only: per frame it is pure arithmetic.
      // A section placed between the finale and the footer (data-finale-end, e.g. "Last year at
      // ASTRA") ends the finale instead: its top edge is where the wordmark must be formed.
      let docTop = 0;
      const endEl = document.querySelector("[data-finale-end]");
      const endSt = endEl && ScrollTrigger.create({ trigger: endEl, start: "top bottom" });
      const measure = (self) => {
        if (!el.getClientRects().length || routeHeld()) return; // hidden / held by a page transition: not a real measure
        setFinaleEnd(endSt ? endSt.start : self.start);
        docTop = self.start + window.innerHeight;
      };
      const st = ScrollTrigger.create({
        trigger: el,
        start: "top bottom",
        onRefresh: measure,
      });
      measure(st);

      // The shaped edge: lines draw outward from the notch, then the dot lights.
      const lines = el.querySelectorAll(".footer-edge-line");
      const beacon = el.querySelector(".footer-edge-beacon");
      const edgeTl = gsap.timeline({ paused: true });
      if (reduced)
        edgeTl.from([...lines, beacon], {
          opacity: 0,
          duration: duration.fast,
          ease: ease.out,
        });
      else {
        edgeTl.from(lines, {
          scaleX: 0,
          duration: FM.edge.draw,
          ease: ease.expo,
        });
        edgeTl.from(beacon, { scale: 0, opacity: 0, duration: duration.fast, ease: ease.out }, FM.edge.beaconAt);
      }

      // The content, after the edge: emblem, the wordmark out of its mask, then the blocks.
      const emblem = el.querySelector(".footer-emblem");
      const word = el.querySelectorAll(".footer-word-in");
      const blocks = el.querySelectorAll(".footer-reveal");
      const tl = gsap.timeline({ paused: true });
      if (reduced)
        tl.from([emblem, ...word, ...blocks], {
          opacity: 0,
          duration: FM.rise * 0.5,
          ease: ease.out,
        });
      else {
        const d = FM.edge.contentDelay;
        tl.from(
          emblem,
          {
            opacity: 0,
            y: 24,
            scale: 0.92,
            duration: duration.base,
            ease: ease.out,
          },
          d,
        );
        tl.from(
          word,
          {
            yPercent: 105,
            duration: FM.rise,
            ease: ease.expo,
            stagger: FM.stagger,
          },
          d + 0.1,
        );
        tl.from(
          blocks,
          {
            opacity: 0,
            y: 16,
            duration: FM.rise * 0.6,
            ease: ease.out,
            stagger: FM.stagger,
          },
          d + 0.25,
        );
      }
      const edgeR = stateReveal(() => edgeTl);
      const r = stateReveal(() => tl);
      const recede = makeRecede(
        el.parentElement.querySelector(".footer-recede-veil"),
        el.parentElement.querySelector(".footer-recede-mat"),
      );
      const onResize = () => recede.layout();
      window.addEventListener("resize", onResize);

      let prev = null;
      const tick = () => {
        if (menuUi.frozen) return; // the page is tilted away under the menu: leave everything as it is
        const vh = window.innerHeight;
        const top = docTop - scrollState.scroll;
        footerUi.top = top < vh ? top : Infinity;
        const jumped = prev !== null && Math.abs(top - prev) > vh; // menu trip / reload: no leftover animation
        prev = top;
        edgeR.set(top < vh * FM.edgeAt, jumped);
        r.set(top < vh * FM.revealAt, jumped);
        recede(1 - top / vh);
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
        window.removeEventListener("resize", onResize);
        recede.off();
        st.kill();
        endSt?.kill();
        footerUi.top = Infinity;
      };
    },
    { scope: root },
  );

  return (
    <>
      {/* The finale receding under the rising footer (scaled and faded by makeRecede above). */}
      <div className="footer-recede" aria-hidden="true">
        <div className="footer-recede-veil" />
        <div className="footer-recede-mat" />
      </div>
      <footer ref={root} className="site-footer" aria-labelledby="footer-title">
        {/* The shaped top edge: cut corners and a centre notch; lines draw out from the notch. */}
        <div className="footer-edge" aria-hidden="true">
          <span className="footer-edge-shape" />
          <span className="footer-edge-line footer-edge-line--l" />
          <span className="footer-edge-line footer-edge-line--r" />
          <span className="footer-edge-beacon" />
        </div>
        <div className="footer-inner">
          {/* The wrapper moves; the darkening filter stays on the still image inside it (drawn once).
              An animated element WITH a filter cost 45-126 ms GPU stalls per frame (docs/FOOTER.md). */}
          <div className="footer-emblem">
            <Image src={brand.mark} width={brand.markSize[0]} height={brand.markSize[1]} alt="" unoptimized />
          </div>
          {/* The letters thin out under the mouse (FooterWordmark: pressure, adapted from React Bits). */}
          <FooterWordmark id="footer-title" />
          <p className="footer-tagline footer-reveal">{site.tagline}</p>

          <div className="footer-grid">
            {/* Only what matters (2026-12-08): where, who to ask, the key facts and Register. */}
            <section className="footer-col footer-reveal" aria-labelledby="footer-location">
              <h3 id="footer-location" className="footer-h">
                {COPY.location}
              </h3>
              <p className="footer-place">
                <span className="footer-place-name">{site.location.name}</span>
                <span>{site.location.place}</span>
              </p>
              {/* A small map of the college (Google's own embed): started only once you stop on it (FooterMap). */}
              <FooterMap src={site.location.embedHref} title={`Map: ${site.location.name}, ${site.location.place}`} />
              <a className="footer-maps" href={site.location.mapsHref} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path
                    d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"
                    fill="currentColor"
                  />
                </svg>
                {COPY.maps}
                <span aria-hidden="true">↗</span>
              </a>
            </section>

            <section className="footer-col footer-reveal" aria-labelledby="footer-coordinators">
              <h3 id="footer-coordinators" className="footer-h">
                {COPY.coordinators}
              </h3>
              <ul className="footer-people">
                {site.coordinators.map((name) => (
                  <li key={name}>{name}</li>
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
            {/* Contact, terms, privacy, refunds, delivery (data/legal.js): Razorpay checks these links. */}
            <nav className="footer-legal" aria-label={legalCopy.nav}>
              <ul>
                {legalLinks.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
            <button type="button" className="footer-top" onClick={backToTop}>
              {COPY.backToTop}
              <span aria-hidden="true">↑</span>
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}
