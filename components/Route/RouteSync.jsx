"use client";

/**
 * Keeps lib/route.js current as the URL changes, inside the layout that holds the one canvas
 * (app/(site)/(world)/layout.js). Renders nothing.
 *  - registers routeState.navigate (Next's router; scroll handled here, never by Next)
 *  - puts the new page (lib/route.js keeps each page's scroll y)
 *    where it belongs before its first paint: Back / Forward -> where it was, a link -> the top
 *  - html[data-page] = "home" | "programs" | "register" (CSS), and an astra:route event for the canvas
 * A move inside a page (/programs -> /programs/<slug>, ?cat=) is not a page change: nothing happens.
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { routeState, pageOf, ROUTE_EVENT } from "@/lib/route";
import { getLenis, snapSmooth } from "@/lib/scrollStore";
import { arrive } from "@/lib/pageTransition";
import { coverArrive } from "@/lib/registerRoute";
import { preloadLivePrograms } from "@/lib/livePrograms";
import { startWarmup } from "@/lib/warmup";

export default function RouteSync() {
  const pathname = usePathname();
  const router = useRouter();
  const prev = useRef(null);

  useEffect(() => {
    routeState.navigate = (href, { replace = false } = {}) => {
      routeState.lastNav = "push";
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    };
    // Once the page is idle: the register page's code and the live program data (fee, seats, open)
    // are fetched ahead, so pressing Register never waits on the network.
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => {
      router.prefetch("/register");
      preloadLivePrograms();
      // Pictures, reels, cards and the map ahead of time (lib/warmup.js). On a first visit home the
      // intro has usually started this already; this covers loads with no intro (runs once).
      startWarmup();
    }, { timeout: 4000 });
    return () => {
      cancel(id);
      routeState.navigate = null;
    };
  }, [router]);

  // Before the new page's first paint (and before its passive effects, e.g. the hero gate reads scrollY).
  useLayoutEffect(() => {
    const page = pageOf(pathname);
    const html = document.documentElement;
    if (html.dataset.page !== page) html.dataset.page = page;
    const was = prev.current;
    prev.current = page;
    routeState.page = page;
    if (was === null || was === page) return; // first render, or a move inside the same page
    // Back / Forward (lib/route.js listens for popstate); everything else starts at the top.
    const pop = routeState.lastNav === "pop";
    routeState.lastNav = "push";
    const y = pop ? (page === "home" ? routeState.homeY : page === "programs" ? routeState.programsY : 0) : 0;
    // To / from /register (a full-screen page with its own scroll): the cover transition, not the tilt.
    const reg = page === "register" || was === "register";
    routeState.arriving = { at: performance.now(), from: was, pop };
    const lenis = getLenis();
    lenis?.resize();
    window.scrollTo(0, y);
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    snapSmooth(); // the scene is where this page wants it on the first frame (no glide)
    if (reg) coverArrive({ to: page, from: was, pop });
    else arrive({ pop }); // the transition's second half (lib/pageTransition.js)
    window.dispatchEvent(new CustomEvent(ROUTE_EVENT, { detail: { page, from: was, pop } }));
    // The new page's ScrollTriggers measure against its own layout.
    const raf = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  return null;
}
