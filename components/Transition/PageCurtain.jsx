"use client";

/**
 * The page-change curtain (lib/curtain.js). Mounted once in the root layout, so it stays on screen
 * while Next swaps the page (and even the layout) under it:
 *   1. a stage-orange panel wipes up from the bottom edge (clip-path, ~0.7 s), a label rises in it
 *   2. under full cover: router.push(href)
 *   3. once the new path has rendered (two frames after the path changes): it wipes off the top
 * Reduced motion: no curtain, a plain navigation. A fail-safe lifts it if the page never changes.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";
import { CURTAIN_EVENT, curtainState } from "@/lib/curtain";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import "./curtain.css";

export default function PageCurtain() {
  const router = useRouter();
  const pathname = usePathname();
  const root = useRef(null);
  const [label, setLabel] = useState("");
  const pending = useRef(null); // { from, at } while covering for a navigation

  useEffect(() => {
    const el = root.current;
    const onGo = (e) => {
      const { href, label: text } = e.detail || {};
      if (!href) return;
      if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
        router.push(href);
        return;
      }
      curtainState.busy = true;
      setLabel(text || "");
      pending.current = { from: window.location.pathname + window.location.search, href };
      gsap.killTweensOf(el);
      el.style.visibility = "visible";
      gsap.fromTo(
        el,
        { clipPath: "inset(100% 0% 0% 0%)" },
        {
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 0.75,
          ease: "power4.inOut",
          onComplete: () => {
            router.push(href);
            // Same path (a query change only): lift after a moment; fail-safe otherwise.
            const target = new URL(href, window.location.href);
            if (target.pathname === window.location.pathname) setTimeout(lift, 350);
            else setTimeout(() => pending.current && lift(), 4000);
          },
        }
      );
      el.querySelector(".curtain-label")?.animate(
        [
          { transform: "translateY(110%)", opacity: 0 },
          { transform: "translateY(0)", opacity: 1 },
        ],
        { duration: 600, delay: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" }
      );
    };
    const lift = () => {
      if (!pending.current) return;
      pending.current = null;
      gsap.to(el, {
        clipPath: "inset(0% 0% 100% 0%)",
        duration: 0.8,
        delay: 0.05,
        ease: "power4.inOut",
        onComplete: () => {
          el.style.visibility = "hidden";
          curtainState.busy = false;
        },
      });
    };
    PageCurtain.lift = lift;
    window.addEventListener(CURTAIN_EVENT, onGo);
    return () => window.removeEventListener(CURTAIN_EVENT, onGo);
  }, [router]);

  // The new page is in: lift once it has painted.
  useEffect(() => {
    if (!pending.current) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => PageCurtain.lift?.());
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [pathname]);

  return (
    <div ref={root} className="page-curtain" aria-hidden="true">
      <div className="curtain-inner">
        <span className="curtain-mark">ASTRA 2027</span>
        <span className="curtain-label-wrap">
          <span className="curtain-label">{label}</span>
        </span>
      </div>
    </div>
  );
}
