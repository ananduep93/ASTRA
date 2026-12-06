"use client";

/**
 * The finale, after the programs section (a fixed overlay, not pinned, driven
 * by the shared scroll value; the programs section scrolls away above it).
 *
 * Live: the dots already on screen (the last mission's shape, ProgramField behind)
 * dissolve and gather into the ASTRA logo in the ".finale-logo" area (sampled from
 * this layout, so it fits every screen). A comet streak sweeps through, then the
 * disabled "Registration opens soon" button fades up beneath it, and the page ends.
 * The sweep follows scroll; the button's reveal is state-based (lib/reveal.js).
 * Transform and opacity only. The heading is for screen readers (the logo is the visual).
 *
 * Static (low tier, reduced motion, no JS): the logo image fades in, then the
 * button, as a plain black section (lib/staticCss.js).
 */
import { useRef } from "react";
import Image from "next/image";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { finale as copy } from "@/data/story";
import { brand } from "@/lib/theme";
import { ease, duration } from "@/lib/motion";
import { scrollState } from "@/lib/scrollStore";
import { toVh, finaleTextAt } from "@/lib/journey";
import { stateReveal, isJump } from "@/lib/reveal";

const isStatic = () => document.documentElement.dataset.world === "static";
// The streak's box (.finale-sweep-clip) is 1 / 0.55 streak widths wide (.finale-sweep width: 55%).
const SWEEP_BOX = 1 / 0.55;

export default function Finale() {
  const root = useRef(null);

  useGSAP(
    () => {
      const el = root.current;
      const sweep = el.querySelector(".finale-sweep");
      const cta = el.querySelector(".finale-cta");

      const ctaTl = gsap.timeline({ paused: true }).from(cta, { opacity: 0, yPercent: 40, duration: duration.base, ease: ease.out });
      const ctaR = stateReveal(() => ctaTl);

      // Static mode: the logo image simply fades in (then the button) as it comes on screen.
      const logoImg = el.querySelector(".finale-static-logo");
      const logoTl = gsap.timeline({ paused: true }).from(logoImg, { opacity: 0, duration: duration.slow, ease: ease.out });
      const logoR = stateReveal(() => logoTl);

      let last = {};
      let prevS = 0;
      const tick = () => {
        const live = !isStatic();
        const s = toVh(scrollState.smooth);
        const jumped = isJump(prevS, s);
        prevS = s;
        const t = live ? finaleTextAt(s) : { visible: true, cta: 1, sweep: 0 };
        if (t.visible !== last.visible) {
          el.style.visibility = t.visible ? "visible" : "hidden";
          // Its own layer only while it can move (drawn upright, the compositor tilts it: see .finale-sweep).
          sweep.style.willChange = t.visible ? "transform, opacity" : "auto";
        }
        // Text: shown / hidden by state (never rests half-clipped); the sweep stays tied to scroll.
        if (live) {
          ctaR.set(t.cta > 0.5, jumped);
        } else {
          const shown = logoImg.getBoundingClientRect().top < window.innerHeight * 0.85;
          logoR.set(shown);
          ctaR.set(shown);
        }
        if (t.sweep !== last.sweep) {
          // Streak travels along the logo's own comet angle; bright in the middle of its run.
          // No clipping box (a rotated clip cost a 300 ms GPU stall the first time it was drawn,
          // docs/FOOTER.md): the streak fades by the share of it still inside the logo's box instead.
          const x = -0.6 + t.sweep * 2.2; // left end, in streak widths (the box is SWEEP_BOX widths)
          const inside = Math.min(1, Math.max(0, Math.min(x + 1, SWEEP_BOX) - Math.max(x, 0)));
          sweep.style.transform = `translate3d(${x * 100}%, 0, 0)`;
          sweep.style.opacity = String(Math.sin(Math.PI * t.sweep) * inside);
        }
        last = t;
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
      };
    },
    { scope: root }
  );

  return (
    <section ref={root} className="finale" data-tone="dark" aria-labelledby="finale-title">
      {/* Where the dots draw the logo (sampled from this box). */}
      <div className="finale-stage" aria-hidden="true">
        <div className="finale-logo">
          <div className="finale-sweep-clip">
            <span className="finale-sweep" />
          </div>
        </div>
      </div>
      {/* Static mode only: the logo as an image. */}
      <Image
        className="finale-static-logo"
        src={brand.mark}
        width={brand.markSize[0]}
        height={brand.markSize[1]}
        alt="ASTRA logo"
        unoptimized
      />
      <div className="finale-copy">
        <h2 id="finale-title" className="sr-only">
          ASTRA 2027
        </h2>
        <button type="button" className="finale-cta" disabled aria-disabled="true">
          {copy.cta}
        </button>
      </div>
    </section>
  );
}
