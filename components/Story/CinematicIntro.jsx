"use client";

import { useEffect, useRef } from "react";
import { skipEmblemIntro, introStatus } from "@/lib/intro";
import { endIntro } from "@/lib/siteUi";
import gsap from "gsap";
import { getLenis } from "@/lib/scrollStore";
import "./CinematicIntro.css";

export default function CinematicIntro() {
  const shell = useRef(null);

  useEffect(() => {
    let release;
    // Schedule after hydration so React's development effect replay cannot consume first entry.
    const frame = requestAnimationFrame(() => { release = attach(); });
    function attach() {
      const html = document.documentElement;
      if (html.dataset.astraCinematic !== "pending" || location.pathname !== "/") return;
      const root = shell.current;
      const page = document.querySelector("#page-wrapper");
      const nav = document.querySelector(".nav-register");
      const restorePage = page?.inert;
      const restoreNav = nav?.inert;
      const motion = matchMedia("(prefers-reduced-motion: reduce)");
      let stop, timer, exit, exitUnlock, ended = false, handedBack = false;
      // Hand the page back: the programs heading and cards start their rise-in (fresh.css waits for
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
      // Leaving from the ASTRA 2027 title card (a scroll there, Esc, or the end of the film): the
      // date and cue drop away, the title lifts and shrinks, and the dark layer rises off the page
      // like a curtain while the programs rise in underneath. Scrolling stays held until the curtain
      // has mostly cleared, so the gesture that started it cannot fling the page down out of sight.
      const leave = (focus) => {
        const lenis = getLenis();
        lenis?.stop();
        // The programs heading is the first thing under the curtain: start from the top.
        if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
        window.scrollTo(0, 0);
        html.classList.add("fx-locked");
        root.classList.add("is-leaving");
        const q = (s) => root.querySelectorAll(s);
        const unlock = () => {
          html.classList.remove("fx-locked");
          lenis?.start();
        };
        exit = gsap
          .timeline({
            defaults: { overwrite: "auto" },
            onComplete: () => {
              root.classList.remove("is-leaving");
              gsap.set([root, ...q(".astra-cinematic-stack > *")], { clearProps: "all" });
              exit = null;
            },
          })
          .to(q(".astra-cinematic-cue, .astra-cinematic-date"), { y: 26, autoAlpha: 0, duration: 0.35, ease: "power2.in", stagger: 0.05 }, 0)
          .to(q(".astra-cinematic-mark"), { y: -46, autoAlpha: 0, duration: 0.5, ease: "power3.in" }, 0.04)
          .to(q(".astra-cinematic-title"), { yPercent: -38, scale: 0.9, autoAlpha: 0, duration: 0.75, ease: "power3.in" }, 0.1)
          .fromTo(root, { clipPath: "inset(0% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 100% 0%)", duration: 1.05, ease: "power4.inOut" }, 0.22)
          .add(() => handBack(focus), 0.34)
          .add(unlock, 0.95);
        exitUnlock = unlock;
      };
      const finish = ({ focus = false, distance = 0, leave: animated = false } = {}) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        window.removeEventListener("keydown", earlyEscape);
        motion.removeEventListener("change", onMotion);
        stop?.();
        if (animated && !motion.matches && !document.hidden) {
          leave(focus);
          return;
        }
        handBack(focus);
        getLenis()?.start();
        if (distance > 0) requestAnimationFrame(() => {
          const lenis = getLenis();
          if (lenis) lenis.scrollTo(window.scrollY + distance, { immediate: true, force: true });
          else window.scrollBy(0, distance);
        });
      };
      // Before the film has loaded only: once it runs, cinematicRuntime.js owns Skip and Esc.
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
      // Keep the original page usable even if the renderer chunk cannot load.
      timer = setTimeout(finish, 5000);
      import("./cinematicRuntime").then(({ mountCinematicIntro }) => {
        if (ended) return;
        clearTimeout(timer);
        if (motion.matches) { finish(); return; }
        html.dataset.astraCinematic = "playing";
        // Wheel and touch input during the film must not scroll the hidden page underneath
        // (Lenis would, even under overflow: hidden). Started again when the intro hands back.
        getLenis()?.stop();
        stop = mountCinematicIntro(root, finish);
        if (!ended) timer = setTimeout(() => finish({ leave: true }), 60000);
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
      <div className="astra-cinematic-stack" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- same local poster as the original hero */}
        <img className="astra-cinematic-mark" src="/brand/astra-mark.webp" alt="" width="140" height="140" />
        <div className="astra-cinematic-title" data-cinematic-title><span className="line">ASTRA</span>{" "}<span className="line">2027</span></div>
        <p className="astra-cinematic-date"><i />February 5</p>
        <p className="astra-cinematic-cue">Scroll</p>
      </div>
      <canvas className="astra-cinematic-canvas" data-cinematic-canvas aria-hidden="true" />
      <button className="astra-cinematic-skip" data-cinematic-skip type="button">Skip intro</button>
    </div>
  );
}
