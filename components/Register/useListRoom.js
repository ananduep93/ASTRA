"use client";

/**
 * A list under a text box (College, Year): on a phone the box moves up under the top bar when the list
 * opens, and the list stays inside the part of the screen the keyboard leaves free (--reg-list-room).
 */
import { useEffect } from "react";
import { prefersReducedMotion, TOUCH_QUERY } from "@/lib/motion";

export function useListRoom(showing, wrap, panel) {
  useEffect(() => {
    if (!showing) return undefined;
    const vv = window.visualViewport;
    const touch = window.matchMedia(TOUCH_QUERY).matches;
    const fit = () => {
      const top = panel.current?.getBoundingClientRect().top;
      if (top == null) return;
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      panel.current.style.setProperty("--reg-list-room", `${Math.max(170, Math.round(bottom - top - 12))}px`);
    };
    const place = () => {
      if (touch) wrap.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      fit();
    };
    place();
    const scroller = wrap.current?.closest(".reg-screen");
    vv?.addEventListener("resize", place);
    scroller?.addEventListener("scroll", fit, { passive: true });
    return () => {
      vv?.removeEventListener("resize", place);
      scroller?.removeEventListener("scroll", fit);
    };
  }, [showing, wrap, panel]);
}
