"use client";

/**
 * The new home's shell (2026-12-21 redesign): the loader, the nav (its colour follows the part
 * under it), the scroll progress line and the custom cursor, around the page's sections.
 *
 * It also cleans up after the old (world) pages when you come back from /register or /programs:
 * their scroll leash, route state and html classes must not hold this page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import Image from "next/image";
import { getLenis } from "@/lib/scrollStore";
import { indexLeash } from "@/lib/journey";
import { routeState } from "@/lib/route";
import { goTo } from "@/lib/curtain";
import { brand } from "@/lib/theme";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene, readY } from "./engine";
import { COPY } from "./copy";

const SEEN = "astra:fx-seen";
const SCROLL = "astra:fx-scroll";

// Before the first paint: the scroll-driven layouts switch on (fx-js), and a repeat visit in this
// tab (fx-seen: back from /register) skips the loader.
const EARLY = `(function(){try{var d=document.documentElement;d.classList.add("fx-js");if(sessionStorage.getItem("${SEEN}")==="1")d.classList.add("fx-seen")}catch(e){}})()`;

function lockScroll(on) {
  const lenis = getLenis();
  if (on) lenis?.stop();
  else lenis?.start();
  document.documentElement.classList.toggle("fx-locked", on);
}

function Loader({ onDone }) {
  const root = useRef(null);
  useEffect(() => {
    const el = root.current;
    const html = document.documentElement;
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN) === "1";
    } catch {
      /* private mode */
    }
    if (seen || !el) {
      onDone(false);
      return undefined;
    }
    window.scrollTo(0, 0);
    lockScroll(true);
    const num = el.querySelector(".fxl-count-num");
    const counter = { v: 0 };
    let target = 0;
    let finished = false;
    const show = () => {
      num.textContent = String(Math.round(counter.v)).padStart(3, "0");
    };
    const tick = () => {
      counter.v += (target - counter.v) * 0.12;
      if (target - counter.v < 0.4) counter.v = target;
      show();
    };
    gsap.ticker.add(tick);

    // Real work: fonts and the hero photo. Each finished task moves the counter on.
    const img = document.querySelector(".fxh-photo");
    const tasks = [document.fonts?.ready ?? Promise.resolve(), img?.decode?.().catch(() => {}) ?? Promise.resolve()];
    let done = 0;
    tasks.forEach((t) => t.then(() => (target = Math.max(target, 20 + (++done / tasks.length) * 70))));
    const minWait = new Promise((r) => setTimeout(r, reduced ? 200 : 1500));
    target = 12;

    const finish = () => {
      if (finished) return;
      finished = true;
      target = 100;
      try {
        sessionStorage.setItem(SEEN, "1");
      } catch {
        /* ignore */
      }
      if (reduced) {
        gsap.to(el, {
          opacity: 0,
          duration: 0.4,
          onComplete: () => {
            el.style.display = "none";
            lockScroll(false);
            onDone(true);
          },
        });
        return;
      }
      const tl = gsap.timeline({
        delay: 0.35,
        onComplete: () => {
          el.style.display = "none";
          gsap.ticker.remove(tick);
        },
      });
      tl.to(el.querySelectorAll(".fxl-rise"), { yPercent: -120, duration: 0.6, ease: "power3.in", stagger: 0.05 }, 0)
        .to(el.querySelectorAll(".fxl-col"), { yPercent: -100, duration: 1.0, ease: "power4.inOut", stagger: 0.07 }, 0.35)
        .add(() => {
          lockScroll(false);
          onDone(true);
        }, 0.75);
    };
    Promise.all([Promise.all(tasks), minWait]).then(finish);
    const failsafe = setTimeout(finish, 5000);
    html.classList.add("fx-loading");
    return () => {
      clearTimeout(failsafe);
      gsap.ticker.remove(tick);
      html.classList.remove("fx-loading");
      lockScroll(false);
    };
  }, [onDone]);

  return (
    <div ref={root} className="fxl" aria-hidden="true">
      <div className="fxl-cols">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="fxl-col" />
        ))}
      </div>
      <div className="fxl-center">
        <span className="fxl-mask">
          <Image className="fxl-mark fxl-rise" src={brand.mark} width={brand.markSize[0]} height={brand.markSize[1]} alt="" priority unoptimized />
        </span>
        <span className="fxl-mask">
          <span className="fxl-name fxl-rise">ASTRA 2027</span>
        </span>
      </div>
      <div className="fxl-foot">
        <span className="fxl-mask">
          <span className="fxl-rise fxl-tag">{COPY.loader.tag}</span>
        </span>
        <span className="fxl-mask fxl-count">
          <span className="fxl-rise">
            <span className="fxl-count-num">000</span>
          </span>
        </span>
      </div>
    </div>
  );
}

function Nav() {
  const root = useRef(null);
  const bar = useRef(null);
  useEffect(() => {
    const el = root.current;
    // Where each part starts and ends (page px), measured with the engine (resize / height change).
    let parts = [];
    const measureParts = () => {
      const y = window.scrollY;
      parts = [...document.querySelectorAll("main [data-tone]")].map((s) => {
        const r = s.getBoundingClientRect();
        return { top: r.top + y, bottom: r.bottom + y, tone: s.dataset.navTone || s.dataset.tone };
      });
    };
    let tone = "";
    let hidden = false;
    let lastY = 0;
    // The bar's colour follows the part under it; it hides while scrolling down fast, back on the way up.
    const off = addScene(
      document.querySelector(".fx"),
      (S) => {
        const probe = S.y + 36;
        let t = "dark";
        // The last part in page order that covers the bar wins (each part slides over the one before).
        for (const s of parts) if (probe >= s.top && probe < s.bottom) t = s.tone;
        if (t !== tone) {
          tone = t;
          el.dataset.tone = t;
        }
        const down = S.y > lastY + 2;
        const up = S.y < lastY - 2;
        lastY = S.y;
        const h = S.y > S.vh * 0.8 && down ? true : up || S.y < 40 ? false : hidden;
        if (h !== hidden) {
          hidden = h;
          el.dataset.hidden = h ? "true" : "false";
        }
        if (bar.current) bar.current.style.transform = `scaleX(${(S.p || 0).toFixed(4)})`;
      },
      { always: true, onMeasure: measureParts }
    );
    return off;
  }, []);

  const toPrograms = (e) => {
    e.preventDefault();
    const target = document.getElementById("programs");
    const lenis = getLenis();
    if (!target) return;
    if (lenis) lenis.scrollTo(target, { duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4) });
    else target.scrollIntoView({ behavior: "smooth" });
  };
  const toRegister = (e) => {
    e.preventDefault();
    goTo("/register", COPY.nav.register);
  };

  return (
    <header ref={root} className="fx-nav" data-tone="dark">
      <a className="fx-nav-brand" href="#top" aria-label="ASTRA 2027, back to the top" data-cursor="Top">
        <Image src={brand.mark} width={brand.markSize[0]} height={brand.markSize[1]} alt="" unoptimized />
        <span>ASTRA<em>’27</em></span>
      </a>
      <nav className="fx-nav-links" aria-label="Main">
        <a href="#programs" onClick={toPrograms} className="fx-nav-link">
          {COPY.nav.programs}
        </a>
        <a href="#memories" className="fx-nav-link fx-nav-link--wide">
          {COPY.nav.memories}
        </a>
        <a href="/register" onClick={toRegister} className="fx-nav-cta" data-cursor="Go">
          <span>{COPY.nav.register}</span>
          <i aria-hidden="true">→</i>
        </a>
      </nav>
      <span className="fx-nav-progress" aria-hidden="true">
        <span ref={bar} />
      </span>
    </header>
  );
}

/** Desktop only (a fine pointer): a dot that trails the mouse and grows into a label over [data-cursor]. */
function Cursor() {
  const root = useRef(null);
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return undefined;
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const el = root.current;
    const label = el.querySelector("span");
    const pos = { x: window.innerWidth / 2, y: window.innerHeight / 2, tx: -100, ty: -100 };
    let on = false;
    let text = "";
    const move = (e) => {
      pos.tx = e.clientX;
      pos.ty = e.clientY;
      if (!on) {
        on = true;
        pos.x = pos.tx;
        pos.y = pos.ty;
        el.dataset.on = "true";
      }
      const t = e.target instanceof Element ? e.target.closest("[data-cursor]") : null;
      const next = t ? t.dataset.cursor : "";
      if (next !== text) {
        text = next;
        label.textContent = next;
        el.dataset.big = next ? "true" : "false";
      }
    };
    const leave = () => {
      on = false;
      el.dataset.on = "false";
    };
    const tick = () => {
      pos.x += (pos.tx - pos.x) * 0.22;
      pos.y += (pos.ty - pos.y) * 0.22;
      el.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`;
    };
    document.documentElement.classList.add("fx-cursor");
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    gsap.ticker.add(tick);
    return () => {
      document.documentElement.classList.remove("fx-cursor");
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      gsap.ticker.remove(tick);
    };
  }, []);
  return (
    <div ref={root} className="fx-cursor-dot" aria-hidden="true">
      <span />
    </div>
  );
}

export default function FreshRoot({ children }) {
  const [revealed, setRevealed] = useState(false);
  const onLoaded = useCallback(() => setRevealed(true), []);

  // Coming back from an old (world) page: drop what it left behind.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove("route-held", "menu-engaged");
    for (const k of ["hero", "heroRise", "world", "intro"]) delete html.dataset[k];
    html.dataset.page = "home";
    html.dataset.fresh = "";
    routeState.page = "home";
    indexLeash.on = false;
    getLenis()?.start();
    // Back from /register: the place you left.
    let y = 0;
    try {
      y = +(sessionStorage.getItem(SCROLL) || 0);
      sessionStorage.removeItem(SCROLL);
    } catch {
      /* ignore */
    }
    if (y > 0 && html.classList.contains("fx-seen")) {
      requestAnimationFrame(() => {
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
        else window.scrollTo(0, y);
      });
    }
    // Remember where you were whenever you leave for another page.
    const save = () => {
      try {
        sessionStorage.setItem(SCROLL, String(Math.round(readY())));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("astra:curtain", save);
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("astra:curtain", save);
      window.removeEventListener("pagehide", save);
      delete html.dataset.fresh;
      window.__fxRevealed = false;
    };
  }, []);

  useEffect(() => {
    if (!revealed) return;
    window.__fxRevealed = true;
    window.dispatchEvent(new CustomEvent("fx:revealed"));
  }, [revealed]);

  return (
    <div className="fx" id="fx-root">
      <script dangerouslySetInnerHTML={{ __html: EARLY }} />
      <Loader onDone={onLoaded} />
      <Nav />
      <Cursor />
      <main className="fx-main" data-revealed={revealed ? "true" : "false"}>
        {children}
      </main>
    </div>
  );
}
