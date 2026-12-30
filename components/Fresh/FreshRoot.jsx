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
import Link from "next/link";
import Image from "next/image";
import { getLenis } from "@/lib/scrollStore";
import { indexLeash } from "@/lib/journey";
import { routeState } from "@/lib/route";
import { goTo } from "@/lib/curtain";
import { brand } from "@/lib/theme";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene, readY } from "./engine";
import { COPY } from "./copy";
import { SEEN, LOADER_ON } from "./early";

// Per page (home and /programs both use this shell): each comes back where you left it.
const SCROLL = "astra:fx-scroll";
const scrollKey = () => SCROLL + ":" + location.pathname;

function lockScroll(on) {
  const lenis = getLenis();
  if (on) lenis?.stop();
  else lenis?.start();
  document.documentElement.classList.toggle("fx-locked", on);
}

function Loader({ onDone,gateway }) {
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
    if (seen || !el || !LOADER_ON || !gateway) {
      if(el)el.style.display="none";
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
    const abort=new AbortController();
    if(gateway){
      // Warm the first gallery frame and the reel posters, not the video streams.
      const photos=[...document.querySelectorAll(".fxt-photo img")].slice(0,2);
      for(const photo of photos){photo.loading="eager";tasks.push(photo.decode().catch(()=>{}));}
      for(const video of document.querySelectorAll(".fxr video[poster]")){
        const poster=new window.Image();poster.src=video.poster;tasks.push(poster.decode().catch(()=>{}));
      }
      for(const name of ["threshold.webp","overseer.jpg","throne.webp","regent.svg"]){
        const art=new window.Image();art.src="/gate/"+name;
        tasks.push(art.decode().catch(()=>{}));
      }
      tasks.push(new Promise(resolve=>{
        if(document.querySelector(".worldShell[data-live]"))resolve();
        else window.addEventListener("astra:world-ready",resolve,{signal:abort.signal,once:true});
      }));
    }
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
        gsap.ticker.remove(tick);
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
    const failsafe = setTimeout(finish, 15000);
    html.classList.add("fx-loading");
    return () => {
      finished=true;abort.abort();clearTimeout(failsafe);
      gsap.ticker.remove(tick);
      html.classList.remove("fx-loading");
      lockScroll(false);
    };
  }, [onDone,gateway]);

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
          <span className="fxl-rise fxl-tag">{gateway?"Opening the citadel":COPY.loader.tag}</span>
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
        if (bar.current) bar.current.style.transform = `scaleX(${(S.p || 0).toFixed(4)})`;
      },
      { always: true, onMeasure: measureParts }
    );
    return off;
  }, []);

  const toRegister = (e) => {
    e.preventDefault();
    goTo("/register", COPY.nav.register);
  };

  return (
    <header ref={root} className="fx-nav" data-tone="dark">
      <Link className="fx-nav-brand" href="/" aria-label="ASTRA home">
        <Image src={brand.mark} width={brand.markSize[0]} height={brand.markSize[1]} alt="" unoptimized />
        <span>ASTRA<em>’27</em></span>
      </Link>
      <nav className="fx-nav-links" aria-label="Main">
        <Link href="/programs" className="fx-nav-link">Programs</Link>
        <Link href="/#enlist" className="fx-nav-link">Back</Link>
        <a href="/register" onClick={toRegister} className="fx-nav-cta">
          <span>{COPY.nav.register}</span>
        </a>
      </nav>
      <span className="fx-nav-progress" aria-hidden="true">
        <span ref={bar} />
      </span>
    </header>
  );
}


export default function FreshRoot({ children, gateway = false }) {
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
      y = +(sessionStorage.getItem(scrollKey()) || 0);
      sessionStorage.removeItem(scrollKey());
    } catch {
      /* ignore */
    }
    // The page is not full height in its first frames (cards, pins and images still settling), so a
    // single jump falls short: keep placing it for ~1.2 s until it holds. Your own scroll stops it.
    let restoreFrame = 0;
    const stopRestore = () => {
      cancelAnimationFrame(restoreFrame);
      window.removeEventListener("wheel", stopRestore);
      window.removeEventListener("touchstart", stopRestore);
      window.removeEventListener("keydown", stopRestore);
    };
    if (y > 0 && html.classList.contains("fx-seen")) {
      const until = performance.now() + 1200;
      let held = 0;
      const place = () => {
        const lenis = getLenis();
        lenis?.resize();
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
        else window.scrollTo(0, y);
        held = Math.abs(window.scrollY - y) < 2 ? held + 1 : 0;
        if (held < 6 && performance.now() < until) restoreFrame = requestAnimationFrame(place);
        else stopRestore();
      };
      window.addEventListener("wheel", stopRestore, { passive: true });
      window.addEventListener("touchstart", stopRestore, { passive: true });
      window.addEventListener("keydown", stopRestore);
      restoreFrame = requestAnimationFrame(place);
    }
    // Remember where you were whenever you leave for another page.
    const save = () => {
      try {
        sessionStorage.setItem(scrollKey(), String(Math.round(readY())));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("astra:curtain", save);
    window.addEventListener("pagehide", save);
    return () => {
      stopRestore();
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
      <Loader onDone={onLoaded} gateway={gateway} />
      {!gateway && <Nav />}
      <main className="fx-main" data-revealed={revealed ? "true" : "false"}>
        {children}
      </main>
    </div>
  );
}
