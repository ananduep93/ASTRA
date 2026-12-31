"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { skipEmblemIntro, introStatus } from "@/lib/intro";
import { endIntro } from "@/lib/siteUi";
import gsap from "gsap";
import { getLenis } from "@/lib/scrollStore";
import { preloadIntro } from "./introPreload";
import "./CinematicIntro.css";

// THE LOADER (2026-12-21): "the constellation". While the film's photos and videos download, twelve
// stars around the ASTRA mark light up one by one and a line links them, the mark fills from the
// bottom and a counter shows the real percentage (bytes received, introPreload.js). At 100 the
// stars fall into the mark, the mark flares and the loader fades into the film's first frame.
// It is in the server HTML, so it shows from the first paint, before any script has loaded.
const STARS = Array.from({ length: 12 }, (_, i) => {
  const a = (-90 + i * 30 + ((i * 37) % 11) - 5) * (Math.PI / 180);
  const r = 74 + ((i * 53) % 17);
  return { x: +(Math.cos(a) * r).toFixed(2), y: +(Math.sin(a) * r * 0.9).toFixed(2), big: i % 3 === 0 };
});
// The link visits the stars in a zig-zag, so it reads as a constellation, not a circle.
const LINK = [0, 2, 1, 3, 5, 4, 6, 8, 7, 9, 11, 10, 0].map((i) => `${STARS[i].x},${STARS[i].y}`).join(" ");
// How long the loader waits for the media before the film starts anyway (it then streams).
const LOADER_CAP_MS = 12000;

export default function CinematicIntro() {
  const shell = useRef(null);

  useEffect(() => {
    let release;
    // Schedule after hydration so React's development effect replay cannot consume first entry.
    const frame = requestAnimationFrame(() => { release = attach(); });
    function attach() {
      const html = document.documentElement;
      if (html.dataset.astraCinematic !== "pending" || location.pathname !== "/festival") return;
      const root = shell.current;
      const page = document.querySelector("#page-wrapper");
      const nav = document.querySelector(".nav-register");
      const restorePage = page?.inert;
      const restoreNav = nav?.inert;
      const motion = matchMedia("(prefers-reduced-motion: reduce)");
      let stop, timer, exit, exitUnlock, ended = false, handedBack = false;
      let loaderFrame = 0, loaderExit = null, preloads = null, job = null;
      // Hand the page back: the hero's sweep and the programs' entrances start (fresh.css waits for
      // html[data-astra-cinematic] to go).
      const handBack = (focus) => {
        if (handedBack) return;
        handedBack = true;
        if (page) page.inert = restorePage;
        if (nav) nav.inert = restoreNav;
        const restoreFocus = focus || root.contains(document.activeElement);
        delete html.dataset.astraCinematic;
        endIntro();
        if (restoreFocus) document.querySelector("#top")?.focus({ preventScroll: true });
      };
      // The animated exit (2026-12-21, v2; used when the film is left before it lands). The page now starts with the hero (components/Fresh/
      // TitleHero.jsx), which draws this same ASTRA 2027 card in the same place. So the exit is a
      // short crossfade at the top of the page: the film's last frame melts into the hero and the
      // scroll is handed straight back, so the next scroll moves the page (the programs slide up
      // over the hero). Scrolling back to the top later shows the hero again.
      const leave = (focus) => {
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
        window.scrollTo(0, 0);
        // The film landed on the hero itself (introFilm.js): the overlay is already see-through, so
        // there is nothing to fade. Hand back at once; the next scroll moves the page.
        if (root.classList.contains("is-landed")) {
          root.classList.remove("is-landed");
          handBack(focus);
          html.classList.remove("fx-locked");
          lenis?.start();
          return;
        }
        root.classList.add("is-leaving");
        const unlock = () => {
          html.classList.remove("fx-locked");
          lenis?.start();
        };
        handBack(focus);
        exit = gsap.to(root, {
          autoAlpha: 0,
          duration: 0.45,
          ease: "power1.out",
          overwrite: "auto",
          onComplete: () => {
            root.classList.remove("is-leaving");
            gsap.set(root, { clearProps: "all" });
            exit = null;
          },
        });
        // A beat for the swap, then scrolling is live again.
        gsap.delayedCall(0.12, unlock);
        exitUnlock = unlock;
      };
      const finish = ({ focus = false, distance = 0, leave: animated = false } = {}) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        window.removeEventListener("keydown", earlyEscape);
        motion.removeEventListener("change", onMotion);
        stop?.();
        cancelAnimationFrame(loaderFrame);
        loaderExit?.kill();
        preloads?.abort();
        // The film has let go of the media (stop): free the downloaded copies.
        job?.revoke();
        if (animated && !motion.matches && !document.hidden) {
          leave(focus);
          return;
        }
        root.classList.remove("is-landed");
        handBack(focus);
        getLenis()?.start();
        if (distance > 0) requestAnimationFrame(() => {
          const lenis = getLenis();
          if (lenis) lenis.scrollTo(window.scrollY + distance, { immediate: true, force: true });
          else window.scrollBy(0, distance);
        });
      };
      // Before the film has loaded only: once it runs, introFilm.js owns Skip and Esc.
      const earlyEscape = (event) => {
        if (!stop && event.key === "Escape") { event.preventDefault(); finish({ focus: true }); }
      };
      const onMotion = () => { if (motion.matches) finish(); };
      const skip = root.querySelector("[data-cinematic-skip]");
      const button = () => {
        if (!stop) finish({ focus: true });
      };
      skip.addEventListener("click", button);
      window.addEventListener("keydown", earlyEscape);
      motion.addEventListener("change", onMotion);
      if (page) page.inert = true;
      if (nav) nav.inert = true;
      // The previous intro and comet settle behind the overlay instead of playing again on exit.
      skipEmblemIntro();
      introStatus.variant = "none";
      introStatus.state = "done";
      endIntro();
      // ---- the loader: real progress, then the film
      // "loading", not "pending": the early safety in lib/introCss.js only clears "pending".
      html.dataset.astraCinematic = "loading";
      const loader = root.querySelector("[data-loader]");
      const countEl = loader.querySelector("[data-loader-count]");
      const starEls = [...loader.querySelectorAll(".astra-loader-star")];
      const linkEl = loader.querySelector(".astra-loader-link");
      loader.classList.add("is-live");
      let target = 0;
      let shown = 0;
      let chunk = 0;
      let mediaShare = 0;
      const aim = () => {
        target = Math.max(target, 0.08 * chunk + 0.92 * mediaShare);
      };
      let last = performance.now();
      const tick = (now = performance.now()) => {
        // Time-based, so a phone that draws few frames is not slowed down: it closes ~1/4 of the
        // gap every 50 ms, and never crawls slower than 15% a second.
        const dt = Math.min(Math.max(now - last, 0), 500) / 1000;
        last = now;
        const d = target - shown;
        shown = d < 0.002 ? target : shown + Math.min(d, Math.max(d * (1 - Math.exp(-dt * 5.5)), 0.15 * dt));
        countEl.textContent = String(Math.round(shown * 100)).padStart(2, "0");
        loader.style.setProperty("--p", shown.toFixed(4));
        linkEl.style.strokeDashoffset = (1 - shown).toFixed(4);
        starEls.forEach((el, i) => el.classList.toggle("is-lit", shown >= (i + 1) / (starEls.length + 1)));
        if (!ended) loaderFrame = requestAnimationFrame(tick);
      };
      loaderFrame = requestAnimationFrame(tick);
      const counted = () =>
        new Promise((resolve) => {
          // A hidden tab gets no animation frames: then the count is skipped, not waited for.
          const check = () => (ended || shown >= 1 || document.hidden ? resolve() : requestAnimationFrame(check));
          check();
        });

      // The film starts: stars fall into the mark, it flares, the loader fades over the first frame.
      const start = async (runtime, media) => {
        target = 1;
        await counted();
        if (ended) return;
        clearTimeout(timer);
        cancelAnimationFrame(loaderFrame);
        if (motion.matches) { finish(); return; }
        html.dataset.astraCinematic = "playing";
        // Wheel and touch input during the film must not scroll the hidden page underneath
        // (Lenis would, even under overflow: hidden). Started again when the intro hands back.
        getLenis()?.stop();
        // The film gets itself ready (shaders, letters) behind the loader, which holds at 100%; then
        // the loader leaves as the film's clock starts. 8 s at most (a slow phone must not see a black screen).
        const ready = new Promise((resolve) => {
          root.addEventListener("astra:film-ready", resolve, { once: true });
          setTimeout(resolve, 8000);
        });
        stop = runtime.mountCinematicIntro(root, finish, media);
        if (!ended) timer = setTimeout(() => finish({ leave: true }), 60000);
        await ready;
        if (ended) return;
        const q = (sel) => loader.querySelectorAll(sel);
        loaderExit = gsap
          .timeline({ onComplete: () => loader.classList.add("is-done") })
          .to(starEls, { attr: { cx: 0, cy: 0 }, scale: 0.4, autoAlpha: 0, duration: 0.55, ease: "power3.in", stagger: { each: 0.025, from: "random" } }, 0)
          .to(linkEl, { autoAlpha: 0, duration: 0.3 }, 0)
          .to(q(".astra-loader-foot"), { y: 14, autoAlpha: 0, duration: 0.35, ease: "power2.in" }, 0)
          .to(q(".astra-loader-mark"), { scale: 1.14, duration: 0.5, ease: "power2.in" }, 0.15)
          .to(q(".astra-loader-flare"), { autoAlpha: 1, scale: 1.6, duration: 0.35, ease: "power2.out" }, 0.45)
          .to(loader, { autoAlpha: 0, duration: 0.6, ease: "power1.inOut" }, 0.62);
      };

      preloads = new AbortController();
      // If the film's code itself cannot load, the page is not held: the hero shows.
      timer = setTimeout(finish, 20000);
      import("./introFilm").then((runtime) => {
        if (ended) return;
        // The film's code is here: the safety timer's job is done (the media has its own cap).
        clearTimeout(timer);
        chunk = 1;
        aim();
        job = preloadIntro(runtime.MEDIA, (f) => { mediaShare = f; aim(); }, { signal: preloads.signal });
        let capTimer;
        const cap = new Promise((resolve) => {
          capTimer = setTimeout(() => {
            const ready = job.partial();
            preloads.abort();
            resolve(ready);
          }, LOADER_CAP_MS);
        });
        return Promise.race([job.done, cap]).then((media) => {
          clearTimeout(capTimer);
          return start(runtime, media);
        });
      }).catch(() => finish());
      return () => {
        skip.removeEventListener("click", button);
        finish();
        // Leaving the page mid-exit: finish the hand-back at once.
        exit?.kill();
        exitUnlock?.();
        handBack(false);
        root.classList.remove("is-leaving");
      };
    }
    return () => {
      cancelAnimationFrame(frame);
      release?.();
    };
  }, []);

  return (
    <div ref={shell} className="astra-cinematic" role="group" aria-label="ASTRA 2027 intro">
      <div className="astra-loader" data-loader role="status" aria-label="Loading the ASTRA 2027 intro">
        <div className="astra-loader-stage" aria-hidden="true">
          <svg className="astra-loader-sky" viewBox="-100 -100 200 200">
            <polyline className="astra-loader-link" points={LINK} pathLength="1" />
            {STARS.map((st, i) => (
              <circle
                key={i}
                className={`astra-loader-star${st.big ? " is-big" : ""}`}
                cx={st.x}
                cy={st.y}
                r={st.big ? 2.4 : 1.6}
                style={{ "--d": `${(i * 0.37) % 2.2}s` }}
              />
            ))}
          </svg>
          <div className="astra-loader-mark">
            {/* eslint-disable-next-line @next/next/no-img-element -- the same mark as the title card */}
            <img className="astra-loader-base" src="/brand/astra-mark.webp" alt="" width="140" height="140" />
            {/* eslint-disable-next-line @next/next/no-img-element -- the lit copy, filled from the bottom */}
            <img className="astra-loader-fill" src="/brand/astra-mark.webp" alt="" width="140" height="140" />
            <span className="astra-loader-flare" />
          </div>
        </div>
        <div className="astra-loader-foot" aria-hidden="true">
          <p className="astra-loader-count">
            <span data-loader-count>00</span>
            <small>%</small>
          </p>
          <p className="astra-loader-label">Assembling the squad</p>
        </div>
      </div>
      <Link href="/#enlist" className="intro-return">← Back</Link>
      <button className="astra-cinematic-skip" data-cinematic-skip type="button">Skip intro</button>
    </div>
  );
}
