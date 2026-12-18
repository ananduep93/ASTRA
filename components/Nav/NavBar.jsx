"use client";

/**
 * The top-right bar: [Programs] [Register].
 *
 * - Programs: every mission as a poster card. On home it opens the cards overlay
 *   (components/Programs/CardsOverlay.jsx), the same view the hero's old "Browse all
 *   missions" link opened. On /programs you are already looking at every mission, so it
 *   just marks itself as the current page. A real link: without JavaScript (or with a
 *   modifier key) the hash still opens the cards view on load.
 * - Register: components/Nav/RegisterPill.jsx.
 * - Both follow the background tone (black page / white flash / white footer).
 *
 * This replaced the Menu button (components/Menu/Menu.jsx, no longer mounted).
 */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import gsap from "gsap";
import { navGlass as NG, ease } from "@/lib/motion";
import { brand } from "@/lib/theme";
import { canLiquid, liquidMap } from "@/lib/liquidGlass";
import { navCopy } from "@/data/site";
import { setCards, CARDS_HASH } from "@/lib/missionIndex";
import { chromeTone } from "@/lib/siteUi";
import { onHome, ROUTE_EVENT } from "@/lib/route";
import RegisterPill from "@/components/Nav/RegisterPill";

export default function NavBar() {
  const bar = useRef(null);
  const glass = useRef(null);
  const filterRef = useRef(null);
  const [home, setHome] = useState(true);

  // Tone follows the background, read every frame (cheap: only writes when it changes).
  // The glass capsule shows once the page has left the top, and follows the same tone.
  useEffect(() => {
    let last = "";
    let on = null;
    const g = glass.current;
    const edge = g.querySelector(".nav-glass-edge");
    const sheen = g.querySelector(".nav-glass-sheen");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    // The liquid lens (Chromium): its displacement map follows the capsule's size.
    const L = NG.liquid;
    let ro = null;
    if (canLiquid()) {
      g.dataset.liquid = "";
      const f = filterRef.current;
      const img = f.querySelector("feImage");
      f.querySelectorAll("feDisplacementMap").forEach((m, i) =>
        m.setAttribute("scale", String(L.scale + L.fringe[i])),
      );
      f.querySelector("feGaussianBlur").setAttribute(
        "stdDeviation",
        String(L.frost),
      );
      const fit = () => {
        const w = g.offsetWidth;
        const h = g.offsetHeight;
        if (w && h) img.setAttribute("href", liquidMap(w, h, L));
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(g);
    }

    const show = (next) => {
      on = next;
      // The capsule carries its own logo: the HUD's (under the page) would show bent through the glass.
      document.documentElement.toggleAttribute("data-nav-glass", next);
      gsap.killTweensOf([g, edge, sheen]);
      if (reduce.matches) {
        gsap.set(g, { scaleX: 1, y: 0 });
        gsap.to(g, {
          autoAlpha: next ? 1 : 0,
          duration: next ? NG.inDur : NG.outDur,
          ease: ease.out,
        });
        return;
      }
      if (next) {
        // A drop of liquid landing: it falls in narrow, then spreads to full width and settles.
        gsap.fromTo(
          g,
          { autoAlpha: 0, scaleX: NG.fromScaleX, y: NG.fromY },
          {
            autoAlpha: 1,
            scaleX: 1,
            y: 0,
            duration: NG.inDur,
            ease: ease.expo,
          },
        );
        gsap.fromTo(
          edge,
          { opacity: 0 },
          {
            opacity: 1,
            duration: NG.edgeDur,
            delay: NG.edgeDelay,
            ease: ease.out,
          },
        );
        gsap.fromTo(
          sheen,
          { xPercent: -120 },
          {
            xPercent: 120,
            duration: NG.sheenDur,
            delay: NG.edgeDelay,
            ease: ease.inOut,
          },
        );
      } else {
        gsap.to(g, {
          autoAlpha: 0,
          scaleX: 0.9,
          y: NG.fromY * 0.5,
          duration: NG.outDur,
          ease: ease.out,
        });
      }
    };
    const tick = () => {
      const tone = chromeTone();
      if (tone !== last && bar.current) {
        last = tone;
        bar.current.dataset.tone = tone;
        g.dataset.tone = tone;
      }
      const want = window.scrollY > NG.showAfter;
      if (want !== on) show(want);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      ro?.disconnect();
    };
  }, []);

  // Which page we are on (home or /programs), for aria-current.
  useEffect(() => {
    const sync = () => setHome(onHome());
    sync();
    window.addEventListener(ROUTE_EVENT, sync);
    return () => window.removeEventListener(ROUTE_EVENT, sync);
  }, []);

  const onPrograms = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    e.preventDefault();
    setCards(true);
  };

  return (
    <>
      {/* The glass bar behind the logo and the pills (its own copy of the logo: the HUD's sits under the page). */}
      {/* The liquid lens: used by .nav-glass[data-liquid] as its backdrop-filter (lib/liquidGlass.js). */}
      <svg className="nav-glass-svg" aria-hidden="true" focusable="false">
        <filter
          ref={filterRef}
          id="nav-liquid"
          colorInterpolationFilters="sRGB"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
        >
          <feImage
            x="0"
            y="0"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="map"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dr"
          />
          <feColorMatrix
            in="dr"
            type="matrix"
            values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"
            result="r"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dg"
          />
          <feColorMatrix
            in="dg"
            type="matrix"
            values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0"
            result="g"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            xChannelSelector="R"
            yChannelSelector="G"
            result="db"
          />
          <feColorMatrix
            in="db"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"
            result="b"
          />
          <feBlend in="r" in2="g" mode="screen" result="rg" />
          <feBlend in="rg" in2="b" mode="screen" result="out" />
          <feGaussianBlur in="out" stdDeviation="0.6" />
        </filter>
      </svg>
      <div
        ref={glass}
        className="nav-glass"
        data-tone="dark"
        aria-hidden="true"
      >
        <span className="nav-glass-sheen" />
        <Image
          className="nav-glass-mark"
          src={brand.mark}
          width={brand.markSize[0]}
          height={brand.markSize[1]}
          alt=""
          unoptimized
        />
        <span className="nav-glass-edge" />
      </div>
      <div ref={bar} className="nav-register" data-tone="dark">
        <a
          href={CARDS_HASH}
          className="reg-pill reg-pill--nav nav-programs"
          onClick={onPrograms}
          aria-current={home ? undefined : "page"}
        >
          <span className="nav-programs-grid" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="reg-k">{navCopy.programs}</span>
        </a>
        <RegisterPill variant="nav" />
      </div>
    </>
  );
}
