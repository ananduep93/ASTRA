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
      // The animated exit (2026-12-21, v2). The page now starts with the hero (components/Fresh/
      // TitleHero.jsx), which draws this same ASTRA 2027 card in the same place. So the exit is a
      // short crossfade at the top of the page: the film's last frame melts into the hero and the
      // scroll is handed straight back, so the next scroll moves the page (the programs slide up
      // over the hero). Scrolling back to the top later shows the hero again.
      const leave = (focus) => {
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
        window.scrollTo(0, 0);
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
