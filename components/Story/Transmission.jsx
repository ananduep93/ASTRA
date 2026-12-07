"use client";

/**
 * The logo arrival. Time-based, once per page load, right after the dots have formed ASTRA 2027
 * (after "Enter ASTRA", components/Story/EnterGate.jsx):
 *  1. small dots scattered around the screen gather on curved paths into the top-left HUD mark,
 *     one after another (the same dot language as the canvas);
 *  2. as the last ones land, the logo scales up out of them, exactly on the HUD mark,
 *  3. the HUD mark takes over (components/HUD/Hud.jsx); these layers hide.
 * Reloaded mid-page / a repeat visit in this tab session: no arrival, the mark simply shows.
 * A menu jump ends it at once (SKIP_EVENT); { finish: true } plays the rest quickly.
 * Static mode (low tier, reduced motion, no JS): nothing here is shown (lib/staticCss.js).
 * Transform and opacity only.
 */
import { useRef } from "react";
import Image from "next/image";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { transmission as T, ease, duration } from "@/lib/motion";
import { brand } from "@/lib/theme";
import { storyStatus } from "@/lib/storyStatus";
import { SKIP_EVENT, introSeen, markIntroSeen } from "@/lib/siteUi";
import { introFormed } from "@/lib/intro";
import { exitState } from "@/lib/heroExit";
import { seededRandom } from "@/lib/textTargets";

const isStatic = () => document.documentElement.dataset.world === "static";

export default function Transmission() {
  const root = useRef(null);

  useGSAP(
    () => {
      const wrap = root.current;
      const logo = wrap.querySelector(".transmission-comet");
      const dots = [...wrap.querySelectorAll(".transmission-trail i")];
      let tl = null;
      const seen = introSeen(); // read once, at load

      /** The HUD mark's centre and size: where the dots gather. */
      const markBox = () => {
        const mark = document.querySelector(".hud-mark");
        const r = mark ? mark.getBoundingClientRect() : { left: 16, top: 16, width: 32, height: 26 };
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
      };

      function play() {
        storyStatus.transmission = "gather";
        const W = window.innerWidth;
        const H = window.innerHeight;
        const end = markBox();
        const diag = Math.hypot(W, H);
        const rand = seededRandom(77);
        // Each dot starts somewhere below and to the right of the mark (over the headline), and bows
        // on its way in, so they read as gathering rather than sliding along one line.
        const paths = dots.map(() => {
          const ang = (0.08 + rand() * 0.42) * Math.PI; // 15..90 degrees, down-right from the mark
          const d = diag * (T.spread[0] + rand() * (T.spread[1] - T.spread[0]));
          const a = [end.x + Math.cos(ang) * d, end.y + Math.sin(ang) * d];
          const bow = (rand() - 0.5) * 0.5 * d;
          const mid = [(a[0] + end.x) / 2 - Math.sin(ang) * bow, (a[1] + end.y) / 2 + Math.cos(ang) * bow];
          return { a, mid, s: 0.6 + rand() * 0.8 };
        });
        const logoW = logo.offsetWidth || end.w;
        gsap.set(logo, { x: end.x, y: end.y, xPercent: -50, yPercent: -50, scale: (end.w / logoW) * 0.2, opacity: 0 });

        tl = gsap.timeline({
          delay: T.delay,
          onComplete: () => {
            storyStatus.transmission = "done";
            markIntroSeen();
          },
        });
        dots.forEach((dot, k) => {
          const p = paths[k];
          const st = { t: 0 };
          const draw = () => {
            const t = st.t;
            const u = 1 - t;
            const x = u * u * p.a[0] + 2 * u * t * p.mid[0] + t * t * end.x;
            const y = u * u * p.a[1] + 2 * u * t * p.mid[1] + t * t * end.y;
            dot.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${p.s * (1 - 0.6 * t)})`;
            dot.style.opacity = String(Math.min(1, t * 5) * (1 - Math.max(0, (t - 0.85) / 0.15)));
          };
          tl.to(st, { t: 1, duration: T.gather, ease: ease.inOut, onUpdate: draw }, k * T.stagger);
        });
        const landed = T.gather * 0.8 + (dots.length - 1) * T.stagger;
        tl.to(logo, { opacity: 1, scale: end.w / logoW, duration: T.markIn, ease: ease.out }, landed);
        tl.to(logo, { opacity: 0, duration: duration.fast, ease: ease.out });
      }

      function skip() {
        storyStatus.transmission = "skipped";
      }

      // Wait for the headline to form (or for the static page / a skipped intro).
      const tick = () => {
        if (isStatic()) {
          gsap.ticker.remove(tick);
          return;
        }
        if (storyStatus.transmission === "waiting") {
          if (storyStatus.heroRunning && storyStatus.heroSkipped) skip();
          else if (storyStatus.heroForm >= 1 && introFormed()) (seen ? skip : play)();
        }
        // These layers belong to the hero sheet: they fade with it (lib/heroExit.js).
        if (storyStatus.transmission !== "waiting") wrap.style.opacity = String(exitState.sheet.opacity);
      };
      gsap.ticker.add(tick);

      // A menu jump / the safety nets: stop where it is, show the end state.
      const onSkip = (e) => {
        const t = storyStatus.transmission;
        if (t === "done" || t === "skipped") return;
        if (e.detail?.finish && tl) {
          const left = tl.duration() - tl.time();
          if (left > 0.35) tl.timeScale(left / 0.35);
          return;
        }
        tl?.kill();
        tl = null;
        gsap.set([logo, ...dots], { opacity: 0 });
        skip();
      };
      window.addEventListener(SKIP_EVENT, onSkip);

      return () => {
        gsap.ticker.remove(tick);
        window.removeEventListener(SKIP_EVENT, onSkip);
        tl?.kill();
      };
    },
    { scope: root }
  );

  return (
    <div ref={root} className="transmission" aria-hidden="true">
      <div className="transmission-trail">
        {Array.from({ length: T.dots }, (_, k) => (
          <i key={k} data-red={k % T.redEvery === 1 ? "" : undefined} />
        ))}
      </div>
      <Image
        className="transmission-comet"
        src={brand.mark}
        width={brand.markSize[0]}
        height={brand.markSize[1]}
        alt=""
        unoptimized
        priority
      />
    </div>
  );
}
