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
    const bar = el.querySelector(".fxl-track i");
    const abort = new AbortController();
    const { signal } = abort;
    let target = 0, progress = 0, finished = false, timeline, hold;
    const worlds = el.querySelectorAll(".fxl-planet");
    const started = performance.now();
    const tick = () => {
      const goal = Math.min(target, (performance.now()-started)/23);
      progress += (goal - progress) * .12;
      if (goal - progress < .5) progress = goal;
      if (!reduced) {
        const gap = 47 * (1 - progress/100);
        worlds.forEach((world,i) => {
          const side = i ? 1 : -1;
          world.style.transform = `translateX(${side*(50+gap)}%)`;
        });
      }
      num.textContent = String(Math.round(progress)).padStart(3, "0");
      bar.style.transform = "scaleX(" + progress/100 + ")";
      if (progress === 100 && !finished) {
        finished = true;
        gsap.ticker.remove(tick);
        // Let a fully painted 100% survive the burst, even on slow displays.
        hold = setTimeout(finish, 520);
      }
    };
    gsap.ticker.add(tick);
    const decode = (src, priority = "auto") => {
      const image = new window.Image();
      image.fetchPriority = priority;
      image.src = src;
      return image.decode();
    };
    const art = ["threshold-hq.webp", "sanctum-hq.webp"].map(name => decode("/gate/" + name, "high"));
    art.push(...["verdant","ember"].map(name => decode("/gate/"+name+".webp","high")));
    const gallery = Array.from(document.querySelectorAll(".fxt-photo img"), photo => {
      photo.loading = "eager";
      return photo.decode();
    });
    // Use the same URLs for playback. Keep only compressed bytes in memory,
    // so slower phones don't have to run three decoders on the loading screen.
    const localReels=[];
    const reels = Array.from(document.querySelectorAll(".fxr video"), async video=>{
      const response=await fetch(video.src,{signal,priority:"low"});
      if (!response.ok) return;
      const data=await response.blob();
      if (signal.aborted || finished || !video.paused) return;
      const url=URL.createObjectURL(data);
      localReels.push(url);
      video.src=url;
    });
    const posters = Array.from(document.querySelectorAll(".fxr video[poster]"), video => decode(video.poster));
    const world = new Promise(resolve => {
      if (document.querySelector(".worldShell[data-live]")) resolve();
      else window.addEventListener("astra:world-ready", resolve, { signal, once: true });
    });
    const palace = new Promise(resolve => {
      const stage = document.querySelector(".palace");
      if (!stage || stage.dataset.ready) resolve();
      else window.addEventListener("astra:palace-ready",resolve,{signal,once:true});
    });
    // Weight the first rendered WebGL frame separately from the gallery.
    const groups = [
      [art, 34], [[document.fonts.ready, decode(brand.mark), decode("/gate/cloud-bank.svg"), decode("/gate/citadel.webp"),decode("/gate/ward.webp","high")], 10],
      [[...gallery, ...posters], 10], [reels,20], [[world, palace], 25],
    ];
    const tasks = groups.flatMap(([items, weight]) =>
      items.map(task => task.catch(() => {}).then(() => {
        if (!finished) target = Math.min(99, target + weight / items.length);
      }))
    );
    const finish = () => {
      if (signal.aborted) return;
      try { sessionStorage.setItem(SEEN, "1"); } catch { /* private mode */ }
      timeline = gsap.timeline({
        delay: 0,
        onComplete() {

          el.style.display = "none";
          gsap.ticker.remove(tick);
          html.classList.remove("fx-loading");
          getLenis()?.scrollTo(0, { immediate: true, force: true });
          window.scrollTo(0, 0);
          lockScroll(false);
          onDone(true);
        }
      });
      if (reduced) timeline.to(el, { opacity: 0, duration: 0.15 });
      else timeline
        .to(el.querySelector(".fxl-system"),{scale:1.13,duration:.56,ease:"power2.in"},0)
        .to(el.querySelector(".fxl-rift"),{opacity:1,scaleY:1,duration:.37},0)
        .to(el.querySelector(".fxl-caption"),{opacity:0,duration:.35},0)
        .to(el.querySelector(".fxl-wave"),{scale:1,opacity:1,duration:.7,ease:"power3.out"},.3)
        .to(el.querySelector(".fxl-burst"),{opacity:1,duration:.36},.25)
        .to(el,{opacity:0,duration:.72,ease:"power2.out"},.62);
    };
    const minWait = new Promise(resolve => setTimeout(resolve, reduced ? 0 : 2450));
    // Never force the hero open while a world is still preparing.
    const retry = el.querySelector(".fxl-retry");
    const failsafe = setTimeout(() => { retry.hidden = false; }, 90000);
    Promise.all([...tasks, minWait]).then(() => {
      if (signal.aborted) return;
      clearTimeout(failsafe);
      retry.hidden = true;
      target = 100;
    });
    html.classList.add("fx-loading");
    return () => {
      finished = true;
      abort.abort();
      localReels.forEach(url=>URL.revokeObjectURL(url));
      clearTimeout(failsafe);
      clearTimeout(hold);
      timeline?.kill();
      gsap.ticker.remove(tick);
      html.classList.remove("fx-loading");
      lockScroll(false);
    };
  }, [onDone, gateway]);

  if (!gateway) return null;
  return (
    <div ref={root} className="fxl" role="status" aria-label="Loading ASTRA 2027">
      <button hidden type="button" className="fxl-retry" onClick={() => location.reload()}>Loading slowly? Retry</button>
      <div className="fxl-center" aria-hidden="true">
        <div className="fxl-system">
          <div className="fxl-planet verdant" />
          <div className="fxl-planet ember" />
        </div>
        <div className="fxl-rift" />
        <div className="fxl-wave" />
        <div className="fxl-burst" />
        <div className="fxl-caption">
          <span className="fxl-name">ASTRA</span>
          <span className="fxl-track"><i /></span>
          <span className="fxl-count"><span className="fxl-count-num">000</span>%</span>
        </div>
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
        <Link href="/#enlist" className="fx-nav-link astra-return"><span aria-hidden="true">←</span> Back</Link>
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
    if (!html.classList.contains("fx-loading")) getLenis()?.start();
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
